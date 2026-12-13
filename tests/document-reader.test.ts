import { describe, expect, it } from "bun:test";
import { canManageDocumentReader, normalizeDocumentReaderConfig, validateDocumentReaderUrl } from "../src/lib/document-reader";

describe("document reader settings", () => {
  it("allows only Admin to manage or test the reader", () => {
    expect(canManageDocumentReader("admin")).toBe(true);
    expect(canManageDocumentReader("editor")).toBe(false);
    expect(canManageDocumentReader("viewer")).toBe(false);
    expect(canManageDocumentReader(null)).toBe(false);
  });
  it("defaults to the local reader when the setting is absent", () => {
    expect(normalizeDocumentReaderConfig(null)).toEqual({ enabled: false, provider: "paddle", serviceUrl: "" });
  });

  it("accepts only the two self-hosted engines", () => {
    expect(normalizeDocumentReaderConfig({ enabled: true, provider: "docling", service_url: " https://reader.example.com " })).toEqual({ enabled: true, provider: "docling", serviceUrl: "https://reader.example.com" });
    expect(normalizeDocumentReaderConfig({ provider: "paid-ocr" }).provider).toBe("paddle");
  });

  it("requires HTTPS for a remote reader", () => {
    expect(validateDocumentReaderUrl("https://reader.example.com/")).toBe("https://reader.example.com");
    expect(() => validateDocumentReaderUrl("http://reader.example.com")).toThrow(/HTTPS/);
  });

  it("allows HTTP only for a local test reader", () => {
    expect(validateDocumentReaderUrl("http://localhost:8088")).toBe("http://localhost:8088");
    expect(() => validateDocumentReaderUrl("http://192.168.1.20:8088")).toThrow(/HTTPS/);
  });

  it("rejects credentials embedded in the address", () => {
    expect(() => validateDocumentReaderUrl("https://user:password@reader.example.com")).toThrow(/credentials/);
  });
});
