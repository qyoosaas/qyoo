import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import qyooLogo from "@/assets/qyoo-logo.png.asset.json";

type PrintParty = { name?: string | null; legal_name?: string | null; trn?: string | null; address?: string | null; country?: string | null; email?: string | null; phone?: string | null };

export function PrintButton({ disabled = false }: { disabled?: boolean }) {
  return <Button size="sm" variant="outline" disabled={disabled} onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print / PDF</Button>;
}

export function PrintDocument({ title, reference, company, party, partyLabel, details, children }: {
  title: string; reference: string; company: PrintParty | null | undefined; party: PrintParty | null | undefined;
  partyLabel: string; details: ReactNode; children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;
  return createPortal(
    <article id="print-area" className="commercial-print" aria-label={`${title} print document`}>
      <header className="print-header">
        <div><img src={qyooLogo.url} alt="Qyoo" className="print-logo" /><h2>{company?.legal_name ?? company?.name ?? "—"}</h2>
          {company?.trn && <div>TRN: {company.trn}</div>}{company?.address && <div>{company.address}</div>}
          {company?.country && <div>{company.country}</div>}
          {[company?.email, company?.phone].filter(Boolean).join(" · ")}
        </div>
        <div className="print-reference"><h1>{title}</h1><strong>{reference}</strong><div>{details}</div></div>
      </header>
      <section className="print-party"><h3>{partyLabel}</h3><strong>{party?.name ?? "—"}</strong>
        {party?.trn && <div>TRN: {party.trn}</div>}{party?.address && <div>{party.address}</div>}
        {party?.email && <div>{party.email}</div>}
      </section>
      {children}
      <footer className="print-footer">Qyoo · Finance flows forward.</footer>
    </article>, document.body,
  );
}

export function PrintTotals({ rows }: { rows: { label: string; value: ReactNode; strong?: boolean }[] }) {
  return <dl className="print-totals">{rows.map((r) => <div key={r.label} className={r.strong ? "print-total-strong" : undefined}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>;
}