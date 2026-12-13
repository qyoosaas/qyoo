/** Presence checks only: sample data must never imply launch readiness. */
export function setupDataAvailable(input: {
  company: { legal_name?: string | null; currency?: string; fiscal_year_start?: string } | null | undefined;
  taxRateCount: number;
  bankAccountCount: number;
}) {
  return {
    company: !!(input.company?.legal_name?.trim() && input.company.currency && input.company.fiscal_year_start),
    tax: input.taxRateCount > 0,
    banking: input.bankAccountCount > 0,
  };
}