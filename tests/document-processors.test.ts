import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { getProcessor } from "../src/lib/doc-processors.server";

const originalUrl = process.env["DOC_AI_URL"];
const originalToken = process.env["DOC_AI_TOKEN"];
const originalProvider = process.env["DOC_AI_PROVIDER"];
const fetchSpy = spyOn(globalThis, "fetch");

afterEach(() => {
  fetchSpy.mockReset();
  for (const [key, value] of [["DOC_AI_URL", originalUrl], ["DOC_AI_TOKEN", originalToken], ["DOC_AI_PROVIDER", originalProvider]]) {
    if (!key) continue;
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("self-hosted reader integration", () => {
  it("takes settings changes into account on every call", () => {
    delete process.env["DOC_AI_URL"];
    expect(getProcessor({ enabled: true, provider: "docling", serviceUrl: "https://reader.example.com" }).id).toBe("docling");
    expect(getProcessor({ enabled: false, provider: "docling", serviceUrl: "https://reader.example.com" }).id).toBe("local-reader");
  });

  it("normalizes genuine OCR text with the existing parser and conservative confidence", async () => {
    delete process.env["DOC_AI_URL"];
    process.env["DOC_AI_TOKEN"] = "test-only-token";
    const text = "Supplier: Example LLC\nTax invoice no TEST-123\nInvoice date 07/12/2026\nSubtotal 100.00\nVAT amount 5.00\nGrand total 105.00";
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ raw_text: text, page_count: 2, processor_version: "1.0.0" }), { status: 200 }));
    const extraction = await getProcessor({ enabled: true, provider: "paddle", serviceUrl: "https://reader.example.com" }).process({ fileName: "scan.png", mimeType: "image/png", bytes: new Uint8Array([1]), forceType: "supplier_invoice" });
    expect(extraction.doc_type).toBe("supplier_invoice");
    expect(extraction.fields["total"]?.value).toBe(105);
    expect(extraction.fields["invoice_date"]?.value).toBe("2026-12-07");
    expect(extraction.fields["total"]?.confidence).toBeLessThanOrEqual(85);
    expect(extraction.page_count).toBe(2);
    expect(extraction.processor).toBe("paddleocr");
  });

  it("fails rather than silently inventing data when the reader is unavailable", async () => {
    delete process.env["DOC_AI_URL"];
    process.env["DOC_AI_TOKEN"] = "test-only-token";
    fetchSpy.mockResolvedValue(new Response("busy", { status: 503 }));
    await expect(getProcessor({ enabled: true, provider: "paddle", serviceUrl: "https://reader.example.com" }).process({ fileName: "scan.png", mimeType: "image/png", bytes: new Uint8Array([1]) })).rejects.toThrow(/busy/);
  });

  it("keeps CSV statements local even with a remote reader selected", async () => {
    delete process.env["DOC_AI_URL"];
    delete process.env["DOC_AI_TOKEN"];
    const result = await getProcessor({ enabled: true, provider: "paddle", serviceUrl: "https://reader.example.com" }).process({ fileName: "statement.csv", mimeType: "text/csv", bytes: new TextEncoder().encode("Date,Description,Debit,Credit,Balance\n07/12/2026,Payment,10,0,90") });
    expect(result.processor).toBe("local-reader");
    expect(result.transactions?.[0]?.amount).toBe(10);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});