import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useTable } from "@/lib/fin-data";
import { actions, useAction } from "@/lib/fin-actions";
import { money, shortDate, daysBetween, titleCase } from "@/lib/format";
import {
  PageHeader,
  Panel,
  Pill,
  Metric,
  Loading,
  EmptyState,
  ErrorState,
  TableShell,
  Th,
  Td,
  statusTone,
  AutomationNote,
  SegmentedTabs,
} from "@/components/fin/primitives";
import { DocumentDialog, PaymentDialog, EntityDialog, RowAction, useVoid, useDeleteRow, type EntityField } from "@/components/fin/forms";
import { Input } from "@/components/ui/input";
import { CreditNoteDialog } from "@/components/fin/credit-note-dialog";
import { Button } from "@/components/ui/button";
import { useRole } from "@/hooks/use-role";

export const Route = createFileRoute("/_app/sales")({
  validateSearch: (search: Record<string, unknown>) => ({ action: typeof search['action'] === "string" ? search['action'] : "" }),
  head: () => ({
    meta: [
      { title: "Sales · Qyoo · Autonomous Finance OS" },
      {
        name: "description",
        content:
          "Sales orders, invoices, receipts and receivables ageing for Al Noor Manufacturing — invoiced, posted and matched automatically.",
      },
      { property: "og:title", content: "Sales · Qyoo" },
      { property: "og:description", content: "Orders to cash, posted automatically." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Sales,
});

const TABS = ["Invoices", "Orders", "Delivery notes", "Receipts", "Credit notes", "Customers", "Ageing"] as const;

const AGEING_BUCKETS = [
  { label: "Current", min: -99999, max: 0 },
  { label: "1–30 days", min: 1, max: 30 },
  { label: "31–60 days", min: 31, max: 60 },
  { label: "61–90 days", min: 61, max: 90 },
  { label: "90+ days", min: 91, max: 99999 },
];

const CUSTOMER_FIELDS: EntityField[] = [
  { key: "name", label: "Name", span: 2, required: true },
  { key: "code", label: "Code" },
  { key: "trn", label: "TRN" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "payment_terms_days", label: "Payment terms (days)", type: "number" },
  { key: "credit_limit", label: "Credit limit (AED)", type: "number" },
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

function Sales() {
  const { canEdit } = useRole();
  const { action } = Route.useSearch();
  const invoices = useTable<any>("invoices", ["s"], (q: any) => q.order("invoice_date", { ascending: false }).order("number", { ascending: false }));
  const orders = useTable<any>("sales_orders", ["s"], (q: any) => q.order("order_date", { ascending: false }));
  const deliveries = useTable<any>("delivery_notes", ["s"], (q: any) => q.order("delivery_date", { ascending: false }));
  const payments = useTable<any>("customer_payments", ["s"], (q: any) => q.order("payment_date", { ascending: false }));
  const customers = useTable<any>("customers", ["s"], (q: any) => q.order("name"));
  const navigate = useNavigate();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Invoices");
  const [term, setTerm] = useState("");
  const [newInvoice, setNewInvoice] = useState(false);
  const [newOrder, setNewOrder] = useState(false);
  const [payDoc, setPayDoc] = useState<any | null>(null);
  const [credit, setCredit] = useState<{ party_id: string; doc_id: string } | null | false>(false);
  const notes = useTable<any>("credit_notes", ["s"], (q: any) => q.eq("kind", "sales_credit").order("note_date", { ascending: false }));

  const [custRow, setCustRow] = useState<any | null>(null);
  const { askVoid, dialog: voidDialog } = useVoid();
  const { askDelete, dialog: delDialog } = useDeleteRow("customers", "Customer");
  const postDraft = useAction((id: string) => actions.postDraftInvoice(id), { success: "Invoice posted" });

  useEffect(() => {
    if (action === "new-invoice") setNewInvoice(true);
    if (action === "new-order") setNewOrder(true);
    if (action) navigate({ to: "/sales", search: { action: "" }, replace: true });
  }, [action, navigate]);

  const nameById = useMemo(() => {
    const m = new Map<string, string>();
    (customers.data ?? []).forEach((c: any) => m.set(c.id, c.name));
    return m;
  }, [customers.data]);

  const live = (invoices.data ?? []).filter((i: any) => i.status !== "cancelled");
  const revenue = live.reduce((s: number, i: any) => s + Number(i.subtotal) - Number(i.discount), 0);
  const ar = live.reduce((s: number, i: any) => s + Number(i.balance), 0);
  const overdue = live.filter((i: any) => Number(i.balance) > 0 && daysBetween(i.due_date, new Date()) > 0);
  const dso = revenue ? Math.round((ar / revenue) * 231) : 0;
  const openInvoices = live.filter((i: any) => Number(i.balance) > 0);

  const ageing = useMemo(() => {
    const rows = AGEING_BUCKETS.map((bucket) => ({ label: bucket.label, total: 0 }));
    openInvoices.forEach((invoice: any) => {
      const daysPastDue = daysBetween(invoice.due_date, new Date());
      const bucketIndex = AGEING_BUCKETS.findIndex(
        (bucket) => daysPastDue >= bucket.min && daysPastDue <= bucket.max,
      );
      const bucket = rows[bucketIndex];
      if (bucket) bucket.total += Number(invoice.balance);
    });
    return rows;
  }, [invoices.data]);

  const byCustomer = useMemo(() => {
    const rows = new Map<string, { id: string; name: string; buckets: number[]; total: number }>();
    openInvoices.forEach((invoice: any) => {
      const customerId = invoice.customer_id as string;
      const current = rows.get(customerId) ?? {
        id: customerId,
        name: nameById.get(customerId) ?? "—",
        buckets: [0, 0, 0, 0, 0],
        total: 0,
      };
      const daysPastDue = daysBetween(invoice.due_date, new Date());
      const bucketIndex = AGEING_BUCKETS.findIndex(
        (bucket) => daysPastDue >= bucket.min && daysPastDue <= bucket.max,
      );
      if (bucketIndex >= 0) current.buckets[bucketIndex] = (current.buckets[bucketIndex] ?? 0) + Number(invoice.balance);
      current.total += Number(invoice.balance);
      rows.set(customerId, current);
    });
    return [...rows.values()].sort((a, b) => b.total - a.total);
  }, [invoices.data, nameById]);

  const filter = (s: string) => s.toLowerCase().includes(term.toLowerCase());
  const visibleInvoices = (invoices.data ?? []).filter((i: any) => filter(i.number) || filter(nameById.get(i.customer_id) ?? ""));

  return (
    <>
      <PageHeader
        title="Sales"
        subtitle="Order to cash — invoices raise, post and reconcile without intervention"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setCustRow({ status: "active", payment_terms_days: 30, credit_limit: 0 })}>
              New customer
            </Button>
            <Button size="sm" variant="outline" onClick={() => setNewOrder(true)}>
              New sales order
            </Button>
            <Button size="sm" onClick={() => setNewInvoice(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New invoice
            </Button>

          </>
        }
      />

      <AutomationNote>
        {live.length} invoices raised this year; {(payments.data ?? []).length} receipts matched to them
        automatically. {overdue.length} invoices are past due and reflected in the exception queue.
      </AutomationNote>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Revenue YTD" value={money(revenue, true)} hint="Net of discounts" />
        <Metric label="Receivables" value={money(ar, true)} hint={`${overdue.length} overdue invoices`} />
        <Metric label="Days sales outstanding" value={`${dso} days`} hint="Rolling estimate" />
        <Metric label="Active customers" value={String((customers.data ?? []).length)} hint="With trading history" />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        <SegmentedTabs items={TABS} value={tab} onChange={setTab} label="Sales sections" />
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Filter…" className="ml-auto h-8 w-[220px] text-[13px]" />
      </div>

      {invoices.isLoading ? (
        <Loading rows={10} />
      ) : tab === "Invoices" && invoices.isError ? (
        <ErrorState title="Invoices could not be loaded" retry={() => { void invoices.refetch(); }} />
      ) : tab === "Invoices" ? (
        <Panel>
          {visibleInvoices.length === 0 ? (
            <EmptyState
              title={(invoices.data ?? []).length ? "No invoices match your filter" : "No invoices yet"}
              hint={(invoices.data ?? []).length ? "Try another invoice number or customer name." : "Add a customer, then create an invoice or deliver goods from a sales order. Review the invoice before posting."}
              action={(invoices.data ?? []).length ? <Button size="sm" variant="outline" onClick={() => setTerm("")}>Clear filter</Button> : canEdit ? <Button size="sm" onClick={() => setNewInvoice(true)}>Create your first invoice</Button> : undefined}
            />
          ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th>Customer</Th>
                <Th>Date</Th>
                <Th>Due</Th>
                <Th right>Total</Th>
                <Th right>Balance</Th>
                <Th>Status</Th>
                <Th right>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {visibleInvoices
                .slice(0, 150)
                .map((i: any) => {
                  const late = Number(i.balance) > 0 && i.status !== "cancelled" && daysBetween(i.due_date, new Date()) > 0;
                  return (
                    <tr
                      key={i.id}
                      className="row-hover cursor-pointer hover:bg-secondary/40"
                      onClick={() => navigate({ to: "/invoices/$id", params: { id: i.id } })}
                    >
                      <Td>
                        <span className="num font-medium">{i.number}</span>
                      </Td>
                      <Td>{nameById.get(i.customer_id) ?? "—"}</Td>
                      <Td>{shortDate(i.invoice_date)}</Td>
                      <Td>
                        <span className={late ? "text-critical" : undefined}>
                          {shortDate(i.due_date)}
                          {late ? ` · ${daysBetween(i.due_date, new Date())}d` : ""}
                        </span>
                      </Td>
                      <Td right>{money(i.total)}</Td>
                      <Td right>{money(i.balance)}</Td>
                      <Td>
                        <Pill tone={statusTone(late ? "overdue" : i.status)}>{titleCase(late ? "overdue" : i.status)}</Pill>
                      </Td>
                      <Td right>
                        <div className="flex justify-end gap-0.5">
                          {i.status === "draft" ? <RowAction onClick={() => postDraft.mutate(i.id)}>Post</RowAction> : null}
                          {Number(i.balance) > 0 && i.status !== "draft" && i.status !== "cancelled" ? (
                            <RowAction onClick={() => setPayDoc(i)}>Receive</RowAction>
                          ) : null}
                          {i.status !== "draft" && i.status !== "cancelled" ? (
                            <RowAction onClick={() => setCredit({ party_id: i.customer_id, doc_id: i.id })}>Credit</RowAction>
                          ) : null}
                          {i.status !== "cancelled" ? (
                            <RowAction tone="danger" onClick={() => askVoid({ type: "invoice", id: i.id, label: i.number })}>
                              Void
                            </RowAction>
                          ) : null}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
            </tbody>
          </TableShell>
          )}
        </Panel>
      ) : tab === "Orders" ? (
        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Customer</Th>
                <Th>Ordered</Th>
                <Th>Expected delivery</Th>
                <Th right>Total</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {(orders.data ?? [])
                .filter((o: any) => filter(o.number) || filter(nameById.get(o.customer_id) ?? ""))
                .slice(0, 120)
                .map((o: any) => (
                  <tr
                    key={o.id}
                    className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/sales/$id", params: { id: o.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{o.number}</span>
                    </Td>

                    <Td>{nameById.get(o.customer_id) ?? "—"}</Td>
                    <Td>{shortDate(o.order_date)}</Td>
                    <Td>{shortDate(o.expected_delivery)}</Td>
                    <Td right>{money(o.total)}</Td>
                    <Td>
                      <Pill tone={statusTone(o.status)}>{titleCase(o.status)}</Pill>
                    </Td>
                  </tr>
                ))}
            </tbody>
          </TableShell>
        </Panel>
      ) : tab === "Delivery notes" ? (
        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>Delivery note</Th>
                <Th>Customer</Th>
                <Th>Delivered</Th>
                <Th right>Cost value</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {(deliveries.data ?? [])
                .filter((d: any) => filter(d.number) || filter(nameById.get(d.customer_id) ?? ""))
                .slice(0, 120)
                .map((d: any) => (
                  <tr
                    key={d.id}
                    className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/docs/$type/$id", params: { type: "dn", id: d.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{d.number}</span>
                    </Td>
                    <Td>{nameById.get(d.customer_id) ?? "—"}</Td>
                    <Td>{shortDate(d.delivery_date)}</Td>
                    <Td right>{money(d.total_value)}</Td>
                    <Td>
                      <Pill tone={statusTone(d.status)}>{titleCase(d.status)}</Pill>
                    </Td>
                  </tr>
                ))}
              {!(deliveries.data ?? []).length ? (
                <tr>
                  <Td className="text-muted-foreground">No delivery notes yet — deliver goods from a sales order.</Td>
                </tr>
              ) : null}
            </tbody>
          </TableShell>
        </Panel>
      ) : tab === "Receipts" ? (

        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>Receipt</Th>
                <Th>Customer</Th>
                <Th>Date</Th>
                <Th>Method</Th>
                <Th>Reference</Th>
                <Th right>Amount</Th>
              </tr>
            </thead>
            <tbody>
              {(payments.data ?? [])
                .filter((p: any) => filter(p.number) || filter(nameById.get(p.customer_id) ?? ""))
                .slice(0, 120)
                .map((p: any) => (
                  <tr
                    key={p.id}
                    className="row-hover cursor-pointer hover:bg-secondary/40"
                    onClick={() => navigate({ to: "/docs/$type/$id", params: { type: "receipt", id: p.id } })}
                  >
                    <Td>
                      <span className="num font-medium">{p.number}</span>
                    </Td>
                    <Td>{nameById.get(p.customer_id) ?? "—"}</Td>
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
      ) : tab === "Credit notes" ? (
        <Panel
          title="Credit notes"
          actions={
            <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => setCredit(null)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> New credit note
            </Button>
          }
        >
          {!(notes.data ?? []).length ? (
            <EmptyState title="No credit notes yet" hint="Raise one here or from an invoice's Credit action." />
          ) : (
            <TableShell>
              <thead>
                <tr><Th>Credit note</Th><Th>Customer</Th><Th>Date</Th><Th>Reason</Th><Th right>Total</Th><Th right>Applied</Th></tr>
              </thead>
              <tbody>
                {(notes.data ?? [])
                  .filter((n: any) => filter(n.number) || filter(nameById.get(n.customer_id) ?? ""))
                  .map((n: any) => (
                    <tr key={n.id} className="row-hover cursor-pointer hover:bg-secondary/40" onClick={() => navigate({ to: "/notes/$id", params: { id: n.id } })}>
                      <Td><span className="num font-medium">{n.number}</span></Td>
                      <Td>{nameById.get(n.customer_id) ?? "—"}</Td>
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
      ) : tab === "Customers" ? (
        <Panel>
          <TableShell>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>Code</Th>
                <Th>TRN</Th>
                <Th>Terms</Th>
                <Th right>Credit limit</Th>
                <Th right>Open balance</Th>
                <Th right>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {(customers.data ?? [])
                .filter((c: any) => filter(c.name))
                .map((c: any) => {
                  const bal = live.filter((i: any) => i.customer_id === c.id).reduce((s: number, i: any) => s + Number(i.balance), 0);
                  return (
                    <tr key={c.id} className="row-hover cursor-pointer hover:bg-secondary/40" onClick={() => navigate({ to: "/statement/$party/$id", params: { party: "customer", id: c.id } })}>
                      <Td>{c.name}</Td>
                      <Td>
                        <span className="num text-muted-foreground">{c.code}</span>
                      </Td>
                      <Td>
                        <span className="num text-muted-foreground">{c.trn ?? "—"}</span>
                      </Td>
                      <Td>{c.payment_terms_days} days</Td>
                      <Td right>{money(c.credit_limit)}</Td>
                      <Td right>
                        <span className={bal > Number(c.credit_limit) ? "text-critical" : undefined}>{money(bal)}</span>
                      </Td>
                      <Td right>
                        <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                          <RowAction onClick={() => setCustRow(c)}>Edit</RowAction>
                          <RowAction tone="danger" onClick={() => askDelete(c)}>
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
      ) : (
        <Panel title="Receivables ageing" description="Open balances by days past due">
          <div className="grid gap-px bg-border sm:grid-cols-5">
            {ageing.map((b) => (
              <div key={b.label} className="bg-card px-4 py-5">
                <div className="label-xs">{b.label}</div>
                <div className="num mt-2 text-[18px] font-medium">{money(b.total)}</div>
                <div className="mt-2 h-1 w-full bg-secondary">
                  <div className="h-1 bg-foreground" style={{ width: `${Math.min(100, (b.total / (ar || 1)) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <TableShell>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th right>Current</Th>
                <Th right>1–30 days</Th>
                <Th right>31–60 days</Th>
                <Th right>61–90 days</Th>
                <Th right>90+ days</Th>
                <Th right>Total</Th>
              </tr>
            </thead>
            <tbody>
              {byCustomer.map((row) => (
                <tr key={row.id} className="row-hover cursor-pointer hover:bg-secondary/40" onClick={() => navigate({ to: "/statement/$party/$id", params: { party: "customer", id: row.id } })}>
                  <Td>{row.name}</Td>
                  {row.buckets.map((value, index) => (
                    <Td key={index} right>{money(value)}</Td>
                  ))}
                  <Td right>
                    <span className="font-medium">{money(row.total)}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          {!byCustomer.length ? <EmptyState title="No open receivables" /> : null}
        </Panel>
      )}

      <DocumentDialog kind="invoice" open={newInvoice} onOpenChange={setNewInvoice} />
      <DocumentDialog
        kind="so"
        open={newOrder}
        onOpenChange={setNewOrder}
        onCreated={(id) => navigate({ to: "/sales/$id", params: { id } })}
      />

      <CreditNoteDialog kind="sales_credit" open={credit !== false} preset={credit || null} onOpenChange={(v) => !v && setCredit(false)} onCreated={(id) => navigate({ to: "/notes/$id", params: { id } })} />
      <PaymentDialog kind="invoice" doc={payDoc} onOpenChange={(v) => !v && setPayDoc(null)} />
      <EntityDialog table="customers" title="Customer" fields={CUSTOMER_FIELDS} row={custRow} onOpenChange={(v) => !v && setCustRow(null)} />
      {voidDialog}
      {delDialog}
    </>
  );
}
