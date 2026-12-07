export const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"] as const;
export type VatTreatment = "standard" | "zero" | "exempt" | "reverse" | "outside" | "mixed" | "mixed_exempt";
export type VatSource = {
  id: string; number: string; date: string; side: "output" | "input"; net: number; vat: number;
  standardNet: number; zeroNet: number; treatment: VatTreatment | ""; emirate: string;
  recovery: number | null; issue?: string;
};
export type VatBox = { code: string; label: string; amount: number; vat: number; adjustment: number };
export type VatOverrides = Record<string, { amount: number; vat: number; adjustment: number }>;
export const roundVat = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const isVatPosted = (status: string) => ["posted", "paid", "partially_paid", "overdue"].includes(status);
export function buildVatReturn(sources: VatSource[], overrides: VatOverrides = {}) {
  const boxes: VatBox[] = EMIRATES.map((e, i) => ({ code: `1${String.fromCharCode(97 + i)}`, label: `Standard-rated supplies · ${e}`, amount: 0, vat: 0, adjustment: 0 }));
  const labels = ["Tax refunds provided to tourists", "Supplies subject to reverse charge", "Zero-rated supplies", "Exempt supplies", "Goods imported into the UAE", "Adjustments to imported goods", "Total outputs", "Standard-rated expenses", "Reverse-charge inputs", "Total inputs", "Total due tax", "Total recoverable tax", "Payable / (recoverable) tax"];
  labels.forEach((label, i) => boxes.push({ code: String(i + 2), label, amount: 0, vat: 0, adjustment: 0 }));
  const get = (code: string) => boxes.find(b => b.code === code);
  const add = (code: string, amount: number, vat: number) => { const b = get(code); if (b) { b.amount += amount; b.vat += vat; } };
  const issues: string[] = [];
  for (const s of sources) {
    if (s.issue) issues.push(`${s.number}: ${s.issue}`);
    if (!s.treatment) { issues.push(`${s.number}: choose zero-rated, exempt or outside scope`); continue; }
    if (s.treatment === "outside") continue;
    if (s.side === "output") {
      if (s.treatment === "standard" || s.treatment === "mixed" || s.treatment === "mixed_exempt") {
        const index = EMIRATES.findIndex(e => e === s.emirate);
        if (index < 0) issues.push(`${s.number}: supply emirate missing`);
        else add(`1${String.fromCharCode(97 + index)}`, s.treatment.startsWith("mixed") ? s.standardNet : s.net, s.vat);
      }
      if (s.treatment === "zero" || s.treatment === "mixed") add("4", s.treatment === "mixed" ? s.zeroNet : s.net, 0);
      if (s.treatment === "exempt") add("5", s.net, 0);
      if (s.treatment === "mixed_exempt") add("5", s.zeroNet, 0);
      if (s.treatment === "reverse") issues.push(`${s.number}: sales reverse-charge treatment requires tax review; excluded`);
    } else if (s.treatment === "standard" || s.treatment.startsWith("mixed") || s.treatment === "reverse") {
      if (s.treatment === "reverse") add("3", s.net, s.vat);
      if (s.recovery === null) issues.push(`${s.number}: recoverable VAT not confirmed`);
      else if (s.recovery > 0) add(s.treatment === "reverse" ? "10" : "9", s.treatment.startsWith("mixed") ? s.standardNet : s.net, s.vat * s.recovery / 100);
    }
  }
  for (const [code, value] of Object.entries(overrides)) {
    const b = get(code);
    if (b && !["8", "11", "12", "13", "14"].includes(code)) { b.amount += value.amount; b.vat += value.vat; b.adjustment += value.adjustment; }
  }
  const sum = (codes: string[], key: "amount" | "vat" | "adjustment") => codes.reduce((n, code) => n + (get(code)?.[key] ?? 0), 0);
  const outputCodes = [...EMIRATES.map((_, i) => `1${String.fromCharCode(97 + i)}`), "3", "4", "5", "6", "7"];
  const totalOutput = get("8"); const totalInput = get("11");
  if (totalOutput) for (const key of ["amount", "vat", "adjustment"] as const) totalOutput[key] = sum(outputCodes, key) - (get("2")?.[key] ?? 0);
  if (totalInput) for (const key of ["amount", "vat", "adjustment"] as const) totalInput[key] = sum(["9", "10"], key);
  const due = roundVat(sum(["8"], "vat") + sum(["8"], "adjustment"));
  const recoverable = roundVat(sum(["11"], "vat") + sum(["11"], "adjustment"));
  for (const [code, value] of [["12", due], ["13", recoverable], ["14", roundVat(due - recoverable)]] as const) { const b = get(code); if (b) b.vat = value; }
  return { boxes: boxes.map(b => ({ ...b, amount: roundVat(b.amount), vat: roundVat(b.vat), adjustment: roundVat(b.adjustment) })), issues, due, recoverable, net: roundVat(due - recoverable) };
}
export function vatCsv(boxes: VatBox[], from: string, to: string, trn: string, issues: number) {
  const cell = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [["Qyoo VAT201 DRAFT", "Not submitted", `${issues} review issues`], ["TRN", trn], ["Period", from, to], ["Box", "Description", "Amount AED", "VAT AED", "Adjustment AED"], ...boxes.map(b => [b.code, b.label, b.amount.toFixed(2), b.vat.toFixed(2), b.adjustment.toFixed(2)])];
  return '\uFEFF' + rows.map(r => r.map(cell).join(",")).join("\r\n");
}
