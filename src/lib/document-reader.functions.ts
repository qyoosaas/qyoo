import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COMPANY_ID } from "@/lib/format";
import { canManageDocumentReader, normalizeDocumentReaderConfig, validateDocumentReaderUrl } from "@/lib/document-reader";

type AuthContext = {
  supabase: any;
  userId: string;
  claims: { email?: string };
};

async function savedConfig(supabase: any) {
  const { data, error } = await supabase
    .from("settings")
    .select("value")
    .eq("company_id", COMPANY_ID)
    .eq("key", "document_intelligence")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return normalizeDocumentReaderConfig(data?.value);
}

function resolvedConfig(saved: ReturnType<typeof normalizeDocumentReaderConfig>) {
  const environmentUrl = process.env["DOC_AI_URL"]?.trim();
  if (environmentUrl) {
    return {
      enabled: true,
      provider: process.env["DOC_AI_PROVIDER"] === "docling" ? "docling" as const : "paddle" as const,
      serviceUrl: environmentUrl,
      managedExternally: true,
    };
  }
  return { ...saved, managedExternally: false };
}

async function requireAdmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("current_app_role");
  if (error) throw new Error(error.message);
  if (!canManageDocumentReader(data)) throw new Error("Only admins can test the document reader connection.");
}

export const getDocumentReaderStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const saved = await savedConfig(context.supabase);
    const resolved = resolvedConfig(saved);
    return {
      managedExternally: resolved.managedExternally,
      tokenConfigured: Boolean(process.env["DOC_AI_TOKEN"]),
      activeMode: resolved.enabled && resolved.serviceUrl ? resolved.provider : "local",
    };
  });

/** Admin-only outbound check. Provider errors are sanitized before reaching the browser. */
export const checkDocumentReader = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as AuthContext);
    const config = resolvedConfig(await savedConfig(context.supabase));
    if (!config.enabled || !config.serviceUrl) {
      return { ok: false, message: "Enable the reader and save its service address first." };
    }

    const base = validateDocumentReaderUrl(config.serviceUrl);
    const token = process.env["DOC_AI_TOKEN"];
    if (!token) return { ok: false, message: "No private access token is configured. Add DOC_AI_TOKEN to Qyoo before testing the reader." };
    const started = Date.now();
    try {
      const response = await fetch(`${base}/health`, {
        method: "GET",
        headers: {
          accept: "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
      });
      if (response.status === 401 || response.status === 403) {
        return { ok: false, message: "The reader refused the access token. Check DOC_AI_TOKEN on both services." };
      }
      if (!response.ok) return { ok: false, message: `The reader returned status ${response.status}. Check its logs and address.` };
      const body = await response.json() as { status?: unknown; version?: unknown; engines?: unknown };
      if (body.status !== "ready") return { ok: false, message: "The reader responded, but its health payload was not recognized." };
      const engines = body.engines && typeof body.engines === "object" && !Array.isArray(body.engines)
        ? Object.entries(body.engines as Record<string, unknown>).filter(([, available]) => available === true).map(([name]) => name)
        : [];
      if (!engines.includes(config.provider)) {
        return { ok: false, message: `The service is reachable, but ${config.provider === "paddle" ? "PaddleOCR / PP-StructureV3" : "Docling"} is not installed.` };
      }
      return {
        ok: true,
        message: `Connected to ${config.provider === "paddle" ? "PaddleOCR / PP-StructureV3" : "Docling"}${typeof body.version === "string" ? ` · version ${body.version}` : ""}.`,
        latencyMs: Date.now() - started,
      };
    } catch {
      return { ok: false, message: "The reader could not be reached. Check HTTPS, DNS, firewall access and that the container is running." };
    }
  });
