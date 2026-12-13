import { Link } from "@tanstack/react-router";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { useCompany, useTable } from "@/lib/fin-data";
import { setupDataAvailable } from "@/lib/setup-guide";
import { useRole } from "@/hooks/use-role";
import { Button } from "@/components/ui/button";
import { Pill } from "./primitives";

export function SetupGuide() {
  const company = useCompany();
  const tax = useTable("tax_rates", ["setup"]);
  const banks = useTable("bank_accounts", ["ov"]);
  const { canEdit, isAdmin } = useRole();
  const available = setupDataAvailable({ company: company.data, taxRateCount: tax.data?.length ?? 0, bankAccountCount: banks.data?.length ?? 0 });
  const status = (ready: boolean, loading: boolean, error: boolean) => (
    <Pill tone={error ? "warning" : "muted"}>{error ? "Could not check" : loading ? "Checking…" : ready ? "Data available" : "Needs setup"}</Pill>
  );

  return (
    <details className="panel overflow-hidden" open={undefined}>
      <summary className="cursor-pointer px-4 py-3 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ClipboardCheck className="mr-2 inline h-4 w-4 align-text-bottom" /> Getting started · setup checklist
        <span className="mt-1 block pl-6 text-xs font-normal text-muted-foreground">Review your company, VAT, banking and team before using real transactions.</span>
      </summary>
      <div className="space-y-4 border-t border-border px-4 py-4">
        <p className="text-xs leading-relaxed text-muted-foreground">These indicators show available data, not completed setup. Sample records do not confirm your company's details or opening balances. This guide never changes records or posts to the ledger.</p>
        <ol className="grid gap-3 md:grid-cols-2">
          <li className="rounded-sm border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[13px] font-medium">1. Review company details</h3>{status(available.company, company.isLoading, company.isError)}</div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Check the legal name, currency, financial year and TRN if VAT registered. The company panel is currently read-only; do not treat the demo company as your own.</p>
            <Button asChild size="sm" variant="ghost" className="mt-2 px-0"><Link to="/settings">Review company <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
          </li>
          <li className="rounded-sm border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[13px] font-medium">2. Review VAT rates</h3>{status(available.tax, tax.isLoading, tax.isError)}</div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">An admin can add or edit rates in Settings. Choose the correct standard, zero-rated or exempt treatment on each transaction; do not assume every expense has VAT.</p>
            <Button asChild size="sm" variant="ghost" className="mt-2 px-0"><Link to="/settings">Review VAT rates <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
          </li>
          <li className="rounded-sm border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[13px] font-medium">3. Review bank balances</h3>{status(available.banking, banks.isLoading, banks.isError)}</div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Check each account and its opening position with your accountant. Import a statement, review allocations, then reconcile. Never write off an unexplained difference.</p>
            <Button asChild size="sm" variant="ghost" className="mt-2 px-0"><Link to="/banking" search={{ action: canEdit ? "import" : "" }}>{canEdit ? "Import a statement" : "Review banking"} <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
          </li>
          <li className="rounded-sm border border-border p-3">
            <h3 className="text-[13px] font-medium">4. Review team access</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Admins manage settings and the team. Editors handle transactions. Viewers read and export only. Ask an admin to invite your team with the appropriate access.</p>
            <Button asChild size="sm" variant="ghost" className="mt-2 px-0"><Link to="/settings">{isAdmin ? "Manage team" : "Review access"} <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
          </li>
        </ol>
        <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">Start with a CSV or Excel bank statement, or a PDF with selectable text. Scans and photos need your self-hosted reader. Review extracted values and explicitly approve any posting.</p>
          <Button asChild size="sm" variant="outline"><Link to="/documents" search={{ action: canEdit ? "upload" : "" }}>{canEdit ? "Upload your first document" : "Review documents"}</Link></Button>
        </div>
      </div>
    </details>
  );
}