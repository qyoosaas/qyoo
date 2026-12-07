import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, AlertTriangle, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCompany } from "@/lib/fin-data";
import { COMPANY_ID, money, longDate } from "@/lib/format";
import { buildVatReturn, EMIRATES, isVatPosted, roundVat, vatCsv, type VatSource, type VatOverrides, type VatTreatment } from "@/lib/vat-return";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "./forms";
import { Panel, Loading, TableShell, Th, Td } from "./primitives";
import { PrintButton, PrintDocument } from "./print-document";
import { type Period, periodCaption } from "./period-picker";

type StoredDoc = { id: string; number: string; status: string; subtotal?: number; amount?: number; discount?: number; vat: number; invoice_date?: string; bill_date?: string; expense_date?: string; note_date?: string; kind?: string; tax_code?: string; vat_rate?: number; has_document?: boolean; items?: { quantity: number; unit_price: number; discount?: number; vat_rate: number }[] };
async function readPeriod(table: string, dateKey: string, select: string, period: Period): Promise<StoredDoc[]> {
  const rows: StoredDoc[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await (supabase as any).from(table).select(select).eq("company_id", COMPANY_ID).gte(dateKey, period.from).lte(dateKey, period.to).order(dateKey).order("id").range(offset, offset + 499);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}
function normalize(d: StoredDoc, side: "input" | "output", sign = 1): VatSource {
  const net = roundVat((Number(d.subtotal ?? d.amount ?? 0) - Number(d.discount ?? 0)) * sign);
  const vat = roundVat(Number(d.vat) * sign);
  let standardNet = 0, zeroNet = 0;
  for (const line of d.items ?? []) {
    const base = (Number(line.quantity) * Number(line.unit_price) - Number(line.discount ?? 0)) * sign;
    if (Number(line.vat_rate) > 0) standardNet += base;
    else zeroNet += base;
  }
  const hasLines = Boolean(d.items?.length);
  const mixed = hasLines && Math.abs(standardNet) > 0.005 && Math.abs(zeroNet) > 0.005;
  const exempt = /exempt/i.test(d.tax_code ?? "");
  const zero = /zero/i.test(d.tax_code ?? "");
  let issue = mixed ? "zero-VAT lines need zero-rated / exempt review" : "";
  if (hasLines && Math.abs(standardNet + zeroNet - net) > 0.05) issue = "line totals differ from document net; review classification";
  if (side === "input" && d.has_document === false) issue = "supporting expense document missing";
  return { id:d.id, number:d.number, date:d.invoice_date ?? d.bill_date ?? d.expense_date ?? d.note_date ?? "", side, net, vat,
    standardNet:roundVat(hasLines ? standardNet : net), zeroNet:roundVat(zeroNet), treatment: mixed ? "mixed" : Math.abs(vat) > 0.005 ? "standard" : exempt ? "exempt" : zero ? "zero" : "", emirate:"", recovery:null, ...(issue ? { issue } : {}) };
}
const MANUAL_BOXES = [
  { code:"2", label:"Tourist refunds · FTA portal figures" },
  { code:"3", label:"Other reverse-charge purchases · output tax" },
  { code:"6", label:"Imports · customs / FTA portal figures" },
  { code:"7", label:"Import corrections (+ / −)" },
  { code:"10", label:"Other reverse-charge inputs · recoverable tax" },
];
export function VatReturn({ period }: { period: Period }) {
  // Remount the working draft for each period; review choices never carry into a different return.
  return <VatDraft key={`${period.from}:${period.to}`} period={period} />;
}
function VatDraft({ period }: { period: Period }) {
  const company = useCompany();
  const [reviews, setReviews] = useState<Record<string, Partial<VatSource>>>({});
  const [overrides, setOverrides] = useState<VatOverrides>({});
  const [emirate, setEmirate] = useState("");
  const [recovery, setRecovery] = useState("");
  const [filter, setFilter] = useState("all");
  const [manualReviewed, setManualReviewed] = useState(false);
  const valid = Boolean(period.from && period.to && period.from <= period.to);
  const query = useQuery({ queryKey:["vat201",period.from,period.to], enabled:valid, queryFn:async () => {
    const [invoices,bills,expenses,notes] = await Promise.all([
      readPeriod("invoices","invoice_date","*,items:invoice_items(*)",period),
      readPeriod("supplier_bills","bill_date","*,items:supplier_bill_items(*)",period),
      readPeriod("expenses","expense_date","*",period),
      readPeriod("credit_notes","note_date","*,items:credit_note_items(*)",period),
    ]);
    return [...invoices.filter(d=>isVatPosted(d.status)).map(d=>normalize(d,"output")),...bills.filter(d=>isVatPosted(d.status)).map(d=>normalize(d,"input")),...expenses.filter(d=>isVatPosted(d.status)).map(d=>normalize(d,"input")),...notes.filter(d=>isVatPosted(d.status)).map(d=>normalize(d,d.kind === "sales_credit" ? "output" : "input",-1))];
  }});
  const sources = useMemo(() => (query.data ?? []).map(s => ({ ...s, ...reviews[s.id] })),[query.data,reviews]);
  const report = useMemo(() => buildVatReturn(sources,overrides),[sources,overrides]);
  const companyIssue = !company.data?.trn || !/^\d{15}$/.test(company.data.trn);
  const issues = [...report.issues, ...(companyIssue ? ["Company TRN must contain 15 digits"] : []), ...(!manualReviewed ? ["Confirm imports, reverse-charge purchases, tourist refunds and tax adjustments"] : [])];
  const update = (id: string, patch: Partial<VatSource>) => setReviews(old => ({...old,[id]:{...old[id],...patch}}));
  const manual = (code: string, field: "amount" | "vat" | "adjustment", value: string) => { setManualReviewed(false); setOverrides(old=>({...old,[code]:{amount:0,vat:0,adjustment:0,...old[code],[field]:Number(value)||0}})); };
  const exportReturn = () => {
    const blob = new Blob([vatCsv(report.boxes,period.from,period.to,company.data?.trn ?? "",issues.length)],{type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href=url; a.download=`Qyoo_VAT201_DRAFT_${period.from}_${period.to}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  if (!valid) return <p role="alert" className="text-sm text-critical">Choose a valid start and end date.</p>;
  if (query.isPending || company.isPending) return <Loading rows={12} />;
  if (query.isError || company.isError) return <div role="alert" className="space-y-2"><p className="text-sm text-critical">VAT records could not be loaded. No return has been exported.</p><Button variant="outline" size="sm" onClick={()=>{void query.refetch();void company.refetch();}}>Retry</Button></div>;
  const visible = sources.filter(s => filter === "all" || s.side === filter);
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-heading text-lg">VAT201 · Working draft</h2><p className="text-xs text-muted-foreground">{company.data?.legal_name ?? company.data?.name} · TRN {company.data?.trn ?? "missing"} · {periodCaption(period)}</p><p className="mt-1 text-xs text-muted-foreground">Not submitted · review changes are unsaved and reset when the period changes.</p></div>
      <div className="flex gap-2"><Button size="sm" variant="outline" onClick={exportReturn}><Download className="h-3.5 w-3.5" /> Export VAT201 CSV</Button><PrintButton /></div>
    </div>
    <div role="status" className="flex items-start gap-2 border border-border bg-secondary/40 p-3 text-sm">
      {issues.length ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-critical" /> : <Check className="mt-0.5 h-4 w-4 shrink-0 text-signal" />}
      <div><strong>{issues.length ? `${issues.length} items require tax review` : "Draft review complete"}</strong><p className="text-xs text-muted-foreground">{sources.length} posted documents · drafts and cancelled records excluded · human approval required before filing.</p>
      {issues.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-xs">Review issues</summary><ul className="mt-2 max-h-48 overflow-auto pl-4 text-xs">{issues.map((issue,i)=><li key={i} className="list-disc">{issue}</li>)}</ul></details>}</div>
    </div>
    <Panel title="VAT on sales and all other outputs / expenses and inputs" description="FTA Form VAT201 · all amounts in AED">
      <div id="report-table"><TableShell><thead><tr><Th>Box</Th><Th>Description</Th><Th right>Amount</Th><Th right>VAT / recoverable VAT</Th><Th right>Adjustment</Th></tr></thead><tbody>
        {report.boxes.map(b=><tr key={b.code} className={["8","11","12","13","14"].includes(b.code)?"font-medium bg-secondary/40":undefined}><Td>{b.code}</Td><Td>{b.label}</Td><Td right>{Number(b.code)>=12 ? "—" : money(b.amount)}</Td><Td right>{money(b.vat)}</Td><Td right>{Number(b.code)>=12 ? "—" : money(b.adjustment)}</Td></tr>)}
      </tbody></TableShell></div>
      <p className="px-4 py-3 text-sm font-medium">Net VAT {report.net < 0 ? "recoverable" : "payable"}: {money(Math.abs(report.net))}</p>
    </Panel>
    <Panel title="Document tax review" description="Supply emirate follows the establishment connected to the supply, not the customer's address.">
      <div className="flex flex-wrap items-end gap-3 p-4">
        <label className="space-y-1 text-xs">Supply emirate<NativeSelect aria-label="Supply emirate" value={emirate} onChange={setEmirate}><option value="">Choose emirate</option>{EMIRATES.map(e=><option key={e}>{e}</option>)}</NativeSelect></label>
        <Button size="sm" variant="outline" disabled={!emirate} onClick={()=>setReviews(old=>{const next={...old};sources.filter(s=>s.side==="output"&&!s.emirate).forEach(s=>{next[s.id]={...next[s.id],emirate};});return next;})}>Apply to unassigned sales</Button>
        <label className="space-y-1 text-xs">Input VAT recovery<NativeSelect aria-label="Input VAT recovery" value={recovery} onChange={setRecovery}><option value="">Choose recovery</option><option value="100">Fully recoverable</option><option value="0">Not recoverable</option></NativeSelect></label>
        <Button size="sm" variant="outline" disabled={recovery === ""} onClick={()=>setReviews(old=>{const next={...old};sources.filter(s=>s.side==="input"&&s.recovery===null).forEach(s=>{next[s.id]={...next[s.id],recovery:Number(recovery)};});return next;})}>Confirm unreviewed inputs</Button>
        <NativeSelect value={filter} onChange={setFilter} aria-label="Document side"><option value="all">All documents</option><option value="output">Sales / credit notes</option><option value="input">Purchases / expenses / debit notes</option></NativeSelect>
      </div>
      <TableShell><thead><tr><Th>Document / date</Th><Th right>Net</Th><Th right>VAT</Th><Th>Treatment</Th><Th>Emirate / recovery</Th></tr></thead><tbody>{visible.map(s=><tr key={s.id}><Td><span className="num">{s.number}</span><div className="text-xs text-muted-foreground">{longDate(s.date)}</div>{s.issue && <label className="mt-1 flex items-center gap-1 text-xs text-critical"><input type="checkbox" checked={false} onChange={()=>update(s.id,{issue:""})} />{s.issue} · confirm reviewed</label>}</Td><Td right>{money(s.net)}</Td><Td right>{money(s.vat)}</Td><Td><NativeSelect aria-label={`Tax treatment ${s.number}`} value={s.treatment} onChange={v=>update(s.id,{treatment:v as VatTreatment})}><option value="">Choose treatment</option>{Math.abs(s.vat)>0.005 && !(s.zeroNet !== 0 && Math.abs(s.standardNet)>0.005) && <option value="standard">Standard-rated</option>}{Math.abs(s.vat)<=0.005 && <><option value="zero">Zero-rated</option><option value="exempt">Exempt</option></>}{s.zeroNet !== 0 && Math.abs(s.standardNet)>0.005 && <><option value="mixed">Standard + zero-rated</option><option value="mixed_exempt">Standard + exempt</option></>}{s.side === "input" && <option value="reverse">Reverse-charge purchase</option>}<option value="outside">Outside scope</option></NativeSelect></Td><Td>{s.side === "output" ? <NativeSelect aria-label={`Supply emirate ${s.number}`} value={s.emirate} onChange={v=>update(s.id,{emirate:v})}><option value="">Unassigned</option>{EMIRATES.map(e=><option key={e}>{e}</option>)}</NativeSelect> : <div className="flex items-center gap-1"><Input aria-label={`Recovery percentage ${s.number}`} type="number" min="0" max="100" className="h-8 w-24" placeholder="Review %" value={s.recovery ?? ""} onChange={e=>update(s.id,{recovery:e.target.value === "" ? null : Math.min(100,Math.max(0,Number(e.target.value)))})}/><span className="text-xs">%</span></div>}</Td></tr>)}</tbody></TableShell>
      {!visible.length && <p className="p-4 text-sm text-muted-foreground">No posted documents in this selection.</p>}
    </Panel>
    <Panel title="FTA portal figures and tax adjustments" description="Additional figures only; do not duplicate documents already included above.">
      <TableShell><thead><tr><Th>Box / item</Th><Th right>Amount AED</Th><Th right>VAT AED</Th></tr></thead><tbody>{MANUAL_BOXES.map(b=><tr key={b.code}><Td>{b.code} · {b.label}</Td>{(["amount","vat"] as const).map(field=><Td right key={field}><Input type="number" step="0.01" min={b.code === "7" ? undefined : 0} aria-label={`Box ${b.code} ${field}`} className="h-8 min-w-28 text-right" value={overrides[b.code]?.[field] ?? 0} onChange={e=>manual(b.code,field,e.target.value)} /></Td>)}</tr>)}</tbody></TableShell>
      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">{EMIRATES.map((e,i)=>{const code=`1${String.fromCharCode(97+i)}`;return <label key={e} className="space-y-1 text-xs">{e} · output tax adjustment<Input type="number" step="0.01" max="0" value={overrides[code]?.adjustment ?? 0} onChange={ev=>manual(code,"adjustment",String(Math.min(0,Number(ev.target.value))))} /></label>;})}<label className="space-y-1 text-xs">Box 9 · input VAT adjustment (+ / −)<Input type="number" step="0.01" value={overrides['9']?.adjustment ?? 0} onChange={e=>manual("9","adjustment",e.target.value)} /></label></div>
      <label className="flex items-start gap-2 p-4 text-sm"><input className="mt-1" type="checkbox" checked={manualReviewed} onChange={e=>setManualReviewed(e.target.checked)} />I have checked imports, reverse charge, tourist refunds and tax adjustments against supporting records; zero means none apply.</label>
      <p className="px-4 pb-4 text-xs text-muted-foreground">CSV is a review worksheet, not an EmaraTax upload file. Submit the approved figures through the FTA portal. Refund requests and e-commerce reporting, where applicable, are completed there.</p>
      <a className="block px-4 pb-4 text-xs text-signal" href="https://tax.gov.ae/en/content/filing.vat.returns.and.making.payments.aspx" target="_blank" rel="noreferrer">FTA VAT return guidance ↗</a>
    </Panel>
    <PrintDocument title="VAT201 · Draft" reference={`${period.from} to ${period.to}`} company={company.data} party={company.data ? {name:company.data.name,trn:company.data.trn} : null} partyLabel="Taxable person" details={<>{periodCaption(period)}<br />Not submitted · {issues.length} review issues</>}>
      <table className="print-table"><thead><tr><th>Box</th><th>Description</th><th>Amount AED</th><th>VAT AED</th><th>Adjustment AED</th></tr></thead><tbody>{report.boxes.map(b=><tr key={b.code}><td>{b.code}</td><td>{b.label}</td><td>{Number(b.code)>=12?"—":money(b.amount)}</td><td>{money(b.vat)}</td><td>{Number(b.code)>=12?"—":money(b.adjustment)}</td></tr>)}</tbody></table>
      <p>Working draft. Not filed. {sources.length} posted documents. {issues.length} outstanding review items.</p>{issues.length>0 && <ul>{issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul>}
    </PrintDocument>
  </div>;
}
