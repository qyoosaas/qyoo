import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, PlugZap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { applyWrite } from "@/lib/fin-write";
import { useRole } from "@/hooks/use-role";
import { normalizeDocumentReaderConfig, validateDocumentReaderUrl, type DocumentReaderProvider } from "@/lib/document-reader";
import { checkDocumentReader, getDocumentReaderStatus } from "@/lib/document-reader.functions";
import { Panel, Pill } from "./primitives";
import { Field, NativeSelect } from "./forms";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

export function DocumentReaderPanel({ setting }: { setting?: any }) {
  const qc = useQueryClient();
  const { isAdmin } = useRole();
  const getStatus = useServerFn(getDocumentReaderStatus);
  const check = useServerFn(checkDocumentReader);
  const status = useQuery({ queryKey: ["document-reader-status"], queryFn: () => getStatus() });
  const saved = normalizeDocumentReaderConfig(setting?.value);
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);

  useEffect(() => setDraft(saved), [setting?.value]);

  const externallyManaged = status.data?.managedExternally === true;
  const disabled = !isAdmin || externallyManaged || !setting;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  const save = async () => {
    if (!setting) return;
    try {
      if (draft.enabled) validateDocumentReaderUrl(draft.serviceUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check the service address");
      return;
    }
    setBusy(true);
    const savedWrite = await applyWrite(
      () => supabase.from("settings").update({
        value: { enabled: draft.enabled, provider: draft.provider, service_url: draft.serviceUrl.trim() },
      }).eq("id", setting.id).select("id"),
      "Only admins can change the document reader.",
    );
    setBusy(false);
    if (!savedWrite.ok) {
      toast.error(savedWrite.message);
      return;
    }
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["settings"] }),
      qc.invalidateQueries({ queryKey: ["document-reader-status"] }),
    ]);
    setHealth(null);
    toast.success("Document reader settings saved");
  };

  const test = async () => {
    setChecking(true);
    try {
      const result = await check();
      setHealth(result);
      if (result.ok) toast.success("Document reader connected");
      else toast.error(result.message, { duration: 8000 });
    } catch {
      setHealth({ ok: false, message: "The connection check failed. Sign in again or retry." });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Panel
      title="Document intelligence"
      description="Self-hosted OCR for scanned PDFs and photos"
      actions={<Pill tone="neutral">{status.data?.activeMode === "paddle" ? "PaddleOCR selected" : status.data?.activeMode === "docling" ? "Docling selected" : "Local reader"}</Pill>}
    >
      <div className="space-y-4 px-4 py-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Documents stay on infrastructure you control. Extraction still requires review, and nothing posts without approval.
        </p>
        {externallyManaged ? (
          <p className="rounded-sm border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
            This connection is managed by the workspace deployment. The saved fields below are not in use.
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <Field label="Service address">
            <Input
              value={draft.serviceUrl}
              disabled={disabled}
              onChange={(event) => setDraft({ ...draft, serviceUrl: event.target.value })}
              placeholder="https://reader.example.com"
              className="h-8 text-[13px]"
              autoComplete="url"
            />
          </Field>
          <Field label="Reading engine">
            <NativeSelect value={draft.provider} disabled={disabled} onChange={(provider) => setDraft({ ...draft, provider: provider as DocumentReaderProvider })}>
              <option value="paddle">PaddleOCR + PP-StructureV3</option>
              <option value="docling">Docling</option>
            </NativeSelect>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <Checkbox
            checked={draft.enabled}
            disabled={disabled}
            onCheckedChange={(value) => setDraft({ ...draft, enabled: !!value })}
          />
          Use the self-hosted reader for scans and photos
        </label>
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <Button size="sm" onClick={save} disabled={disabled || busy || !changed}>{busy ? "Saving…" : "Save connection"}</Button>
          <Button size="sm" variant="outline" onClick={test} disabled={!isAdmin || checking || changed || status.data?.activeMode === "local"}>
            <PlugZap className="mr-1.5 h-3.5 w-3.5" />{checking ? "Testing…" : "Test connection"}
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <a href="/qyoo-document-ai.zip" download><Download className="mr-1.5 h-3.5 w-3.5" />Deployment kit</a>
          </Button>
        </div>
        {health ? (
          <div role="status" className={`rounded-sm border px-3 py-2 text-xs ${health.ok ? "border-border bg-success-soft text-success" : "border-border bg-critical-soft text-critical"}`}>
            {health.message}{health.latencyMs != null ? ` ${health.latencyMs} ms.` : ""}
          </div>
        ) : null}
        {!isAdmin ? <p className="text-xs text-muted-foreground">Only admins can change or test this connection.</p> : null}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          The deployment kit includes Docker Compose, HTTPS proxy configuration and health checks. Add the same private token as DOC_AI_TOKEN in Qyoo and on your reader server. {status.data ? status.data.tokenConfigured ? "The private token is configured." : "No token is configured in Qyoo yet." : "Token status is unavailable."}
        </p>
      </div>
    </Panel>
  );
}
