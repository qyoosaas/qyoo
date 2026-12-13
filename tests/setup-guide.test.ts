import { describe, expect, it } from "bun:test";
import { setupDataAvailable } from "../src/lib/setup-guide";

describe("setup guide data indicators", () => {
  it("does not mark missing company details as available", () => {
    expect(setupDataAvailable({ company: null, taxRateCount: 0, bankAccountCount: 0 })).toEqual({ company: false, tax: false, banking: false });
    expect(setupDataAvailable({ company: { legal_name: " ", currency: "AED", fiscal_year_start: "2026-01-01" }, taxRateCount: 0, bankAccountCount: 0 }).company).toBe(false);
  });
  it("treats a non-VAT-registered company as available without inventing a TRN requirement", () => {
    expect(setupDataAvailable({ company: { legal_name: "Example LLC", currency: "AED", fiscal_year_start: "2026-01-01" }, taxRateCount: 0, bankAccountCount: 0 }).company).toBe(true);
  });
  it("shows presence of tax and bank records without claiming they are verified", () => {
    expect(setupDataAvailable({ company: null, taxRateCount: 3, bankAccountCount: 1 })).toEqual({ company: false, tax: true, banking: true });
  });
});