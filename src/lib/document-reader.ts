export type DocumentReaderProvider = "paddle" | "docling";

/** Used by the server after reading the caller's role from the database. */
export function canManageDocumentReader(role: unknown): boolean {
  return role === "admin";
}

export type DocumentReaderConfig = {
  enabled: boolean;
  provider: DocumentReaderProvider;
  serviceUrl: string;
};

export const DEFAULT_DOCUMENT_READER: DocumentReaderConfig = {
  enabled: false,
  provider: "paddle",
  serviceUrl: "",
};

/** Settings are JSON at rest; normalize them before they reach an outbound request. */
export function normalizeDocumentReaderConfig(value: unknown): DocumentReaderConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_DOCUMENT_READER;
  const row = value as Record<string, unknown>;
  return {
    enabled: row["enabled"] === true,
    provider: row["provider"] === "docling" ? "docling" : "paddle",
    serviceUrl: typeof row["service_url"] === "string" ? row["service_url"].trim() : "",
  };
}

/**
 * Remote documents must travel over HTTPS. Plain HTTP is allowed only for a
 * local development reader; credentials in URLs are never accepted.
 */
export function validateDocumentReaderUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Enter a complete service address, such as https://reader.example.com");
  }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("Use an HTTPS service address. HTTP is allowed only for a local test reader.");
  }
  if (url.username || url.password) throw new Error("Remove credentials from the address; use the private access token instead.");
  if (url.search || url.hash) throw new Error("The service address cannot contain a query string or fragment.");
  return url.toString().replace(/\/$/, "");
}
