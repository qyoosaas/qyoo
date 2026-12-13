import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTable } from "@/lib/fin-data";
import { money, shortDate, titleCase, daysBetween } from "@/lib/format";
import {
  PageHeader,
  Panel,
  Pill,
  Metric,
  Loading,
  TableShell,
  Th,
  Td,
  statusTone,
  AutomationNote,
  SegmentedTabs,
  EmptyState,
  ErrorState,
} from "@/components/fin/primitives";
import { Input } from "@/components/ui/input";
import { CreditNoteDialog } from "@/components/fin/credit-note-dialog";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useRole } from "@/hooks/use-role";
import { DocumentDialog, PaymentDialog, EntityDialog, RowAction, useVoid, useDeleteRow, type EntityField } from "@/components/fin/forms";

export const Route = createFileRoute("/_app/purchases")({
  validateSearch: (search: Record<string, unknown>) => ({ action: typeof search['action'] === "string" ? search['action'] : "" }),
  head: () => ({
    meta: [
      { title: "Purchases · Qyoo · Autonomous Finance OS" },
      {
        name: "description",
        content:
          "Purchase orders, goods receipts, supplier bills and payments with automatic three-way matching and tolerance-based exception handling.",
      },
      { property: "og:title", content: "Purchases · Qyoo" },
      { property: "og:description", content: "Three-way matching that runs itself." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Purchases,
});

const TABS = ["Bills", "Orders", "Goods receipts", "Payments", "Debit notes", "Suppliers", "Ageing"] as const;

const SUPPLIER_FIELDS: EntityField[] = [
  { key: "name", label: "Name", span: 2, required: true },
  { key: "code", label: "Code" },
  { key: "trn", label: "TRN" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "payment_terms_days", label: "Payment terms (days)", type: "number" },
  { key: "address", label: "Address", span: 2 },
  {
    key: "status",
    label: "Status",
    type: "select",
    options: [
      { value: "active", label: "Active" },
      { value: "on_hold", label: "On hold" },
      { value: "inactive", label: "Inactive" },
    ],
  },
];

function Purchases() {
  const { canEdit } = useRole();
  const { action } = Route.useSearch();
  const bills = useTable<any>("supplier_bills", ["p"], (q: any) => q.order("bill_date", { ascending: false }));
  const orders = useTable<any>("purchase_orders", ["p"], (q: any) => q.order("order_date", { ascending: false }));
  const receipts = useTable<any>("goods_receipts", ["p"], (q: any) => q.order("receipt_date", { ascending: false }));
  const payments = useTable<any>("supplier_payments", ["p"], (q: any) => q.order("payment_date", { ascending: false }));
  const suppliers = useTable<any>("suppliers", ["p"], (q: any) => q.order("name"));
  const navigate = useNavigate();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Bills");
  const [term, setTerm] = useState("");
  const [newDoc, setNewDoc] = useState<"bill" | "po" | null>(null);
  const [payDoc, setPayDoc] = useState<any | null>(null);
  const [debit, setDebit] = useState<{ party_id: string; doc_id: string } | null | false>(false);
  const notes = useTable<any>("credit_notes", ["p"], (q: any) => q.eq("kind", "purchase_debit").order("note_date", { ascending: false }));
  const [supRow, setSupRow] = useState<any | null>(null);
  const { askVoid, dialog: voidDialog } = useVoid();
  const { askDelete, dialog: delDialog } = useDeleteRow("suppliers", "Supplier");

  useEffect(() => {
    if (action === "new-po") setNewDoc("po");
    if (action === "new-bill") setNewDoc("bill");
    if (action) navigate({ to: "/purchases", search: { action: "" }, replace: true });
  }, [action, navigate]);

  const nameById = useMemo(() => {
    const m = new Map<string, string>();
    (suppliers.data ?? []).forEach((s: any) => m.set(s.id, s.name));
    return m;
  }, [suppliers.data]);

  const ap = (bills.data ?? []).reduce((s: number, b: any) => s + Number(b.balance), 0);
  const spend = (bills.data ?? []).reduce((s: number, b: any) => s + Number(b.subtotal), 0);
  const matched = (bills.data ?? []).filter((b: any) => b.match_status === "matched").length;
  const matchRate = (bills.data ?? []).length ? (matched / (bills.data ?? []).length) * 100 : 0;
  const filter = (s: string) => s.toLowerCase().includes(term.toLowerCase());
  const visibleBills = (bills.data ?? []).filter((b: any) => filter(b.number) || filter(nameById.get(b.supplier_id) ?? ""));

  const BUCKETS = [
    { label: "Current", min: -99999, max: 0 },
    { label: "1–30 days", min: 1, max: 30 },
    { label: "31–60 days", min: 31, max: 60 },
    { label: "61–90 days", min: 61, max: 90 },
    { label: "90+ days", min: 91, max: 99999 },
  ];

  const openBills = (bills.data ?? []).filter((b: any) => b.status !== "cancelled" && Number(b.balance) > 0);

  const ageing = useMemo(() => {
    const rows = BUCKETS.map((b) => ({ label: b.label, total: 0 }));
    openBills.forEach((b: any) => {
      const d = daysBetween(b.due_date, new Date());
      const i = BUCKETS.findIndex((x) => d >= x.min && d <= x.max);
      if (i >= 0) rows[i]!.total += Number(b.balance);
    });
    return rows;
  }, [bills.data]);

  const bySupplier = useMemo(() => {
    const m = new Map<string, { id: string; name: string; buckets: number[]; total: number }>();
    openBills.forEach((b: any) => {
      const key = b.supplier_id as string;
      if (!m.has(key)) m.set(key, { id: key, name: nameById.get(key) ?? "—", buckets: [0, 0, 0, 0, 0], total: 0 });
      const row = m.get(key)!;
      const d = daysBetween(b.due_date, new Date());
      const i = BUCKETS.findIndex((x) => d >= x.min && d <= x.max);
      if (i >= 0) row.buckets[i]! += Number(b.balance);
      row.total += Number(b.balance);
    });
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [bills.data, nameById]);


  return (
    <>
      <PageHeader
        title="Purchases"
        subtitle="Procure to pay — PO, goods receipt and supplier invoice matched line by line"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setSupRow({ status: "active", payment_terms_days: 30 })}>
              New supplier
            </Button>
            <Button size="sm" variant="outline" onClick={() => setNewDoc("po")}>
              New PO
            </Button>
            <Button size="sm" onClick={() => setNewDoc("bill")}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New bill
            </Button>
          </>
        }
      />

      <AutomationNote>
        {matched} of {(bills.data ?? []).length} supplier bills cleared three-way matching within the
        1% / AED 100 tolerance and posted straight to payables. The rest are in Action Required with
        the exact price or quantity difference isolated.
      </AutomationNote>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Payables" value={money(ap, true)} hint="Open supplier balances" />
        <Metric label="Spend YTD" value={money(spend, true)} hint="Net of VAT" />
        <Metric label="Three-way match rate" value={`${matchRate.toFixed(1)}%`} hint="Auto-cleared bills" />
        <Metric label="Suppliers" value={String((suppliers.data ?? []).length)} hint="Active vendors" />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        <SegmentedTabs items={TABS} value={tab} onChange={setTab} label="Purchase sections" />
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Filter…"
          className="ml-auto h-8 w-[220px] text-[13px]"
        />
      </div>

      {bills.isLoading ? (
        <Loading rows={10} />
      ) : tab === "Bills" && bills.isError ? (
        <ErrorState title="Supplier bills could not be loaded" retry={() => { void bills.refetch(); }} />
      ) : tab === "Bills" ? (
        <Panel>
          {visibleBills.length === 0 ? (
            <EmptyState
              title={(bills.data ?? []).length ? "No bills match your filter" : "No supplier bills yet"}
              hint={(bills.data ?? []).length ? "Try another bill number or supplier name." : "Add a supplier, then record a bill. For stock purchases, create a PO and receive goods before matching the supplier bill."}
              action={(bills.data ?? []).length ? <Button size="sm" variant="outline" onClick={() => setTerm("")}>Clear filter</Button> : canEdit ? <Button size="sm" onClick={() => setNewDoc("bill")}>Create your first bill</Button> : undefined}
            />
          ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Bill</Th>
                <Th>Supplier</Th>
                <Th>Supplier ref</Th>
                <Th>Date</Th>
                <Th>Due</Th>
                <Th right>Total</Th>
                <Th right>Balance</Th>
                <Th>Match</Th>
                <Th right>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {visibleBills
                .slice(0, 120)
                .map((b: any) => (
                  <tr key={b.id} className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/docs/$type/$id", params: { type: "bill", id: b.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{b.number}</span>
                    </Td>
                    <Td>{nameById.get(b.supplier_id) ?? "—"}</Td>
                    <Td>
                      <span className="num text-muted-foreground">{b.supplier_ref ?? "—"}</span>
                    </Td>
                    <Td>{shortDate(b.bill_date)}</Td>
                    <Td>
                      <span className={Number(b.balance) > 0 && daysBetween(b.due_date) > 0 ? "text-critical" : undefined}>
                        {shortDate(b.due_date)}
                      </span>
                    </Td>
                    <Td right>{money(b.total)}</Td>
                    <Td right>{money(b.balance)}</Td>
                    <Td>
                      <Pill tone={statusTone(b.status === "cancelled" ? "cancelled" : b.match_status)}>
                        {titleCase(b.status === "cancelled" ? "cancelled" : b.match_status)}
                      </Pill>
                    </Td>
                    <Td right>
                      <div className="flex justify-end gap-0.5">
                        {Number(b.balance) > 0 && b.status !== "cancelled" ? <RowAction onClick={() => setPayDoc(b)}>Pay</RowAction> : null}
                        {b.status !== "cancelled" && b.status !== "draft" ? <RowAction onClick={() => setDebit({ party_id: b.supplier_id, doc_id: b.id })}>Debit</RowAction> : null}
                        {b.status !== "cancelled" ? (
                          <RowAction tone="danger" onClick={() => askVoid({ type: "supplier_bill", id: b.id, label: b.number })}>
                            Void
                          </RowAction>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))}
            </tbody>
          </TableShell>
          )}
        </Panel>
      ) : tab === "Orders" ? (
        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>PO</Th>
                <Th>Supplier</Th>
                <Th>Ordered</Th>
                <Th>Expected</Th>
                <Th right>Total</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {(orders.data ?? [])
                .filter((o: any) => filter(o.number) || filter(nameById.get(o.supplier_id) ?? ""))
                .slice(0, 120)
                .map((o: any) => (
                  <tr
                    key={o.id}
                    className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/purchases/$id", params: { id: o.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{o.number}</span>
                    </Td>
                    <Td>{nameById.get(o.supplier_id) ?? "—"}</Td>
                    <Td>{shortDate(o.order_date)}</Td>
                    <Td>{shortDate(o.expected_date)}</Td>
                    <Td right>{money(o.total)}</Td>
                    <Td>
                      <Pill tone={statusTone(o.status)}>{titleCase(o.status)}</Pill>
                    </Td>
                  </tr>
                ))}
            </tbody>
          </TableShell>
        </Panel>
      ) : tab === "Goods receipts" ? (
        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>GRN</Th>
                <Th>Supplier</Th>
                <Th>Received</Th>
                <Th right>Value</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {(receipts.data ?? [])
                .filter((r: any) => filter(r.number))
                .slice(0, 120)
                .map((r: any) => (
                  <tr key={r.id} className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/docs/$type/$id", params: { type: "grn", id: r.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{r.number}</span>
                    </Td>
                    <Td>{nameById.get(r.supplier_id) ?? "—"}</Td>
                    <Td>{shortDate(r.receipt_date)}</Td>
                    <Td right>{money(r.total_value)}</Td>
                    <Td>
                      <Pill tone={statusTone(r.status)}>{titleCase(r.status)}</Pill>
                    </Td>
                  </tr>
                ))}
            </tbody>
          </TableShell>
        </Panel>
      ) : tab === "Payments" ? (
        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>Payment</Th>
                <Th>Supplier</Th>
                <Th>Date</Th>
                <Th>Method</Th>
                <Th>Reference</Th>
                <Th right>Amount</Th>
              </tr>
            </thead>
            <tbody>
              {(payments.data ?? [])
                .filter((p: any) => filter(p.number))
                .slice(0, 120)
                .map((p: any) => (
                  <tr key={p.id} className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/docs/$type/$id", params: { type: "payment", id: p.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{p.number}</span>
                    </Td>
                    <Td>{nameById.get(p.supplier_id) ?? "—"}</Td>
                    <Td>{shortDate(p.payment_date)}</Td>
                    <Td>{titleCase(p.method)}</Td>
                    <Td>
                      <span className="num text-muted-foreground">{p.reference ?? "—"}</span>
                    </Td>
                    <Td right>{money(p.amount)}</Td>
                  </tr>
                ))}
            </tbody>
          </TableShell>
        </Panel>
      ) : tab === "Debit notes" ? (
        <Panel
          title="Debit notes"
          actions={
            <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => setDebit(null)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> New debit note
            </Button>
          }
        >
          {!(notes.data ?? []).length ? (
            <EmptyState title="No debit notes yet" hint="Raise one here or from a bill's Debit action." />
          ) : (
            <TableShell>
              <thead>
                <tr><Th>Debit note</Th><Th>Supplier</Th><Th>Date</Th><Th>Reason</Th><Th right>Total</Th><Th right>Applied</Th></tr>
              </thead>
              <tbody>
                {(notes.data ?? [])
                  .filter((n: any) => filter(n.number) || filter(nameById.get(n.supplier_id) ?? ""))
                  .map((n: any) => (
                    <tr key={n.id} className="row-hover cursor-pointer hover:bg-secondary/40" onClick={() => navigate({ to: "/notes/$id", params: { id: n.id } })}>
                      <Td><span className="num font-medium">{n.number}</span></Td>
                      <Td>{nameById.get(n.supplier_id) ?? "—"}</Td>
                      <Td>{shortDate(n.note_date)}</Td>
                      <Td className="max-w-[260px] truncate text-muted-foreground">{n.reason ?? "—"}</Td>
                      <Td right>{money(n.total)}</Td>
                      <Td right>{money(n.applied)}</Td>
                    </tr>
                  ))}
              </tbody>
            </TableShell>
          )}
        </Panel>
      ) : tab === "Ageing" ? (
        <Panel title="Payables ageing" description="Open supplier balances by days past due">
          <div className="grid gap-px bg-border sm:grid-cols-5">
            {ageing.map((b) => (
              <div key={b.label} className="bg-card px-4 py-5">
                <div className="label-xs">{b.label}</div>
                <div className="num mt-2 text-[18px] font-medium">{money(b.total)}</div>
                <div className="mt-2 h-1 w-full bg-secondary">
                  <div className="h-1 bg-foreground" style={{ width: `${Math.min(100, (b.total / (ap || 1)) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <TableShell>
            <thead>
              <tr>
                <Th>Supplier</Th>
                <Th right>Current</Th>
                <Th right>1–30 days</Th>
                <Th right>31–60 days</Th>
                <Th right>61–90 days</Th>
                <Th right>90+ days</Th>
                <Th right>Total</Th>
              </tr>
            </thead>
            <tbody>
              {bySupplier.map((r) => (
                <tr key={r.id} className="row-hover cursor-pointer hover:bg-secondary/40" onClick={() => navigate({ to: "/statement/$party/$id", params: { party: "supplier", id: r.id } })}>
                  <Td>{r.name}</Td>
                  {r.buckets.map((v, i) => (
                    <Td key={i} right>
                      {money(v)}
                    </Td>
                  ))}
                  <Td right>
                    <span className="font-medium">{money(r.total)}</span>
                  </Td>
                </tr>
              ))}
              {!bySupplier.length ? (
                <tr>
                  <Td className="text-muted-foreground">No open payables.</Td>
                </tr>
              ) : null}
            </tbody>
          </TableShell>
        </Panel>
      ) : (

        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>Supplier</Th>
                <Th>Code</Th>
                <Th>TRN</Th>
                <Th>Terms</Th>
                <Th right>Open balance</Th>
                <Th right>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {(suppliers.data ?? [])
                .filter((s: any) => filter(s.name))
                .map((s: any) => {
                  const bal = (bills.data ?? [])
                    .filter((b: any) => b.supplier_id === s.id)
                    .reduce((t: number, b: any) => t + Number(b.balance), 0);
                  return (
                    <tr key={s.id} className="row-hover cursor-pointer hover:bg-secondary/40" onClick={() => navigate({ to: "/statement/$party/$id", params: { party: "supplier", id: s.id } })}>
                      <Td>{s.name}</Td>
                      <Td>
                        <span className="num text-muted-foreground">{s.code}</span>
                      </Td>
                      <Td>
                        <span className="num text-muted-foreground">{s.trn ?? "—"}</span>
                      </Td>
                      <Td>{s.payment_terms_days} days</Td>
                      <Td right>{money(bal)}</Td>
                      <Td right>
                        <div className="flex justify-end gap-0.5">
                          <RowAction onClick={() => setSupRow(s)}>Edit</RowAction>
                          <RowAction tone="danger" onClick={() => askDelete(s)}>
                            Delete
                          </RowAction>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
            </tbody>
          </TableShell>
        </Panel>
      )}

      <DocumentDialog kind="bill" open={newDoc === "bill"} onOpenChange={(v) => !v && setNewDoc(null)} />
      <DocumentDialog kind="po" open={newDoc === "po"} onOpenChange={(v) => !v && setNewDoc(null)} />
      <CreditNoteDialog kind="purchase_debit" open={debit !== false} preset={debit || null} onOpenChange={(v) => !v && setDebit(false)} onCreated={(id) => navigate({ to: "/notes/$id", params: { id } })} />
      <PaymentDialog kind="bill" doc={payDoc} onOpenChange={(v) => !v && setPayDoc(null)} />
      <EntityDialog table="suppliers" title="Supplier" fields={SUPPLIER_FIELDS} row={supRow} onOpenChange={(v) => !v && setSupRow(null)} />
      {voidDialog}
      {delDialog}
    </>
  );
}
