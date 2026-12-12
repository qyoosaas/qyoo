"""Self-hosted OCR bridge. No accounting access, paid APIs or retained uploads."""
import asyncio
from contextlib import asynccontextmanager
import hmac
import os
from pathlib import Path
import tempfile
from typing import Annotated

from bs4 import BeautifulSoup
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

VERSION = "1.0.0"
MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 20
SUPPORTED = {".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff"}
engine = None
engine_name = os.environ.get("DOC_AI_PROVIDER", "paddle")
lock = asyncio.Lock()


def load_engine():
    if engine_name == "paddle":
        from paddleocr import PPStructureV3
        return PPStructureV3(device="cpu", use_doc_orientation_classify=False,
                             use_doc_unwarping=False)
    if engine_name == "docling":
        from docling.document_converter import DocumentConverter
        return DocumentConverter()
    raise RuntimeError("DOC_AI_PROVIDER must be paddle or docling")


@asynccontextmanager
async def lifespan(app):
    global engine
    if len(os.environ.get("DOC_AI_TOKEN", "")) < 32:
        raise RuntimeError("Set a random DOC_AI_TOKEN of at least 32 characters")
    engine = await run_in_threadpool(load_engine)
    yield
    engine = None


app = FastAPI(title="Qyoo self-hosted document reader", lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)


def authorize(authorization: Annotated[str | None, Header()] = None):
    token = os.environ.get("DOC_AI_TOKEN", "")
    if len(token) < 32 or not hmac.compare_digest(authorization or "", "Bearer " + token):
        raise HTTPException(401, "Unauthorized")


def plain_text(markdown: str) -> str:
    """Flatten tables without dropping their values; Qyoo owns field parsing."""
    soup = BeautifulSoup(markdown, "html.parser")
    for row in soup.find_all("tr"):
        row.replace_with("\n" + "  ".join(cell.get_text(" ", strip=True)
                                         for cell in row.find_all(["th", "td"])) + "\n")
    text = soup.get_text(" ")
    return "\n".join(line.strip().strip("| ").replace("|", "  ")
                     for line in text.splitlines() if line.strip())


def read_document(path: Path):
    if engine is None:
        raise HTTPException(503, "Reader not ready")
    if engine_name == "docling":
        result = engine.convert(path, max_num_pages=MAX_PAGES,
                                max_file_size=MAX_BYTES).document
        return plain_text(result.export_to_markdown()), len(result.pages)
    pages = []
    for result in engine.predict(str(path)):
        if len(pages) >= MAX_PAGES:
            raise HTTPException(422, "Limit is 20 pages per document")
        markdown = result.markdown
        pages.append(str(markdown.get("markdown_texts", "")))
    return plain_text("\n".join(pages)), len(pages)


@app.get("/health", dependencies=[Depends(authorize)])
def health():
    if engine is None:
        raise HTTPException(503, "Reader not ready")
    return {"status": "ready", "version": VERSION,
            "engines": {"paddle": engine_name == "paddle",
                        "docling": engine_name == "docling"}}


@app.post("/v1/extract", dependencies=[Depends(authorize)])
@app.post("/v1/docling/extract", dependencies=[Depends(authorize)])
async def extract(file: Annotated[UploadFile, File()]):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in SUPPORTED:
        raise HTTPException(415, "Upload a PDF, JPEG, PNG or TIFF")
    # Do not queue unbounded OCR requests or run the shared engine concurrently.
    if lock.locked():
        raise HTTPException(503, "Reader busy; retry shortly")
    async with lock:
        with tempfile.TemporaryDirectory(prefix="qyoo-read-") as directory:
            path = Path(directory) / ("document" + suffix)
            size = 0
            with path.open("wb") as target:
                while chunk := await file.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise HTTPException(413, "Limit is 20 MB per document")
                    target.write(chunk)
            if not size:
                raise HTTPException(422, "Document is empty")
            try:
                text, pages = await run_in_threadpool(read_document, path)
            except HTTPException:
                raise
            except Exception:
                # Never return file contents, paths or model traces to callers.
                raise HTTPException(422, "Document could not be read") from None
            if not text.strip():
                raise HTTPException(422, "No readable text found")
            return {"raw_text": text[:200000], "page_count": pages,
                    "processor_version": VERSION}