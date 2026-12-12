# Qyoo self-hosted document reader

This kit runs PaddleOCR / PP-StructureV3 or Docling on your own Linux server.
It reads scans and photos and returns text to Qyoo. Qyoo continues to classify,
parse, match, validate and require a human approval before posting anything.
No paid OCR API, accounting credentials or document storage is used here.

## Server preparation

- Use an x86-64 Linux VM with Docker Engine and Docker Compose v2, at least
  4 CPU cores, 16 GB RAM and 30 GB free disk. CPU OCR is slower than GPU OCR.
- Point a real subdomain you own at the VM's public IP. Allow inbound 80/443
  for Caddy certificate issuance and HTTPS. Do not expose port 8088 publicly.
- Copy `.env.example` to `.env`; set `READER_HOST` to that subdomain.
- Generate a private random token with `openssl rand -hex 32` and put it in
  `DOC_AI_TOKEN` in `.env`. Never commit it, paste it into a URL or share it.
- Choose `DOC_AI_PROVIDER=paddle` (default) or `docling`. The image installs
  only the selected engine; switching requires rebuilding the image.

## Start and verify

```sh
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 reader
```

First boot downloads open-source models and can take several minutes. Model
weights are cached in the `models` volume. The health endpoint returns ready
only after the selected engine has loaded. Do not send real files until the
container is healthy. Model loading and actual OCR have not been validated on
your target VM; run the acceptance checks below before using real documents.

## Connect Qyoo

1. In Qyoo, open Settings → Document intelligence as an Admin.
2. Enter `https://` followed by your actual reader subdomain. Choose the same
   engine as the container, enable the reader and save the connection.
3. Add the identical token to Qyoo's private secrets as `DOC_AI_TOKEN`.
4. Click Test connection. It checks HTTPS reachability, authentication and
   that the selected engine has loaded. It does not prove extraction accuracy.
5. Upload a sample scanned invoice to Documents. Confirm extracted values
   against the original. Correct anything missing; approve only when correct.

Existing deployments may instead use server secrets `DOC_AI_URL` and
`DOC_AI_PROVIDER`. A configured `DOC_AI_URL` overrides the Settings fields;
remove it to use Settings. Never add a `VITE_` prefix to the private token.

## Contract and limits

- Authenticated `GET /health`: `status: ready`, `version`, and an `engines`
  map with `paddle` / `docling` booleans.
- Authenticated multipart `POST /v1/extract` and `/v1/docling/extract`: one
  `file`, returning `raw_text`, `page_count` and `processor_version`.
- PDF/JPEG/PNG/TIFF, at most 20 MB and 20 pages. CSV/XLSX stay in Qyoo's local
  parser. Multi-page files over the limit are rejected, not silently posted.
- One OCR request at a time. Busy requests return 503 for a manual retry.
  Qyoo times out after 120 seconds; split slow documents into smaller files.
- Uploads are written to temporary files and deleted after the request even
  when processing fails. No file content or access token is logged by this app.
  Disable request/body logging on any additional proxy you operate.
- OCR text is not structured financial truth. Missing fields remain missing,
  confidence is conservative and review remains necessary.

## Acceptance checks before production

- Without the Bearer token, health and extraction must return 401.
- Test a scan, photo, digital PDF and a table with the selected real engine.
- Confirm amounts, parties, dates, line quantities and page counts in Qyoo.
- Stop the reader and confirm Qyoo reports failure rather than inventing data.
- Confirm an Editor/Viewer cannot alter the connection or run the health test.
- Ensure no journal is created until a user explicitly approves the document.
- Test TLS renewal, reboot recovery and restoration of configuration/model cache.

## Maintenance

Back up `.env` securely and the Caddy data volume for certificates; protect
these backups as secrets. Model caches can be downloaded again. Qyoo retains
the original uploads and audit history separately. Monitor disk, RAM and
container health. Test dependency/model upgrades on sample documents before
rollout. The kit pins engine package versions; rebuild with tested versions
when updating. Do not expose the container's development port to the internet.

## Sources

- [PaddleOCR PP-StructureV3 official guide](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/pipeline_usage/PP-StructureV3.en.md)
- [Docling official quickstart](https://docling-project.github.io/docling/getting_started/quickstart/)