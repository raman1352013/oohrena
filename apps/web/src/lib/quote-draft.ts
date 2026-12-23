import type { DayAvailability } from "@oohrena/shared";

/**
 * A visitor who opens "Sign in" halfway through the quote form comes back to the same listing with
 * what they typed: the draft waits in this tab's sessionStorage, keyed by the sites, and is used once.
 */
const DRAFT_KEY = "oohrena.quoteDraft";

export type QuoteLength = "1" | "3" | "6" | "custom";
export type QuoteBudget = "none" | "50000" | "100000" | "250000" | "500000";
export type QuoteDraft = {
  sites: string;
  from: string;
  length: QuoteLength;
  customTo: string;
  qty: string;
  budget: QuoteBudget;
  note: string;
};

export const sitesKey = (ids: string[]) => [...ids].sort().join(",");

export function readQuoteDraft(ids: string[]): QuoteDraft | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const d = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as QuoteDraft | null;
    return d && d.sites === sitesKey(ids) ? d : undefined;
  } catch {
    return undefined;
  }
}

/** Reads the draft for these sites and removes it, so it fills the form only once. */
export function takeQuoteDraft(ids: string[]): QuoteDraft | undefined {
  const d = readQuoteDraft(ids);
  if (d) window.sessionStorage.removeItem(DRAFT_KEY);
  return d;
}

export function saveQuoteDraft(d: QuoteDraft) {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* storage full or blocked: the visitor only loses the typed form */
  }
}

/** True when this tab holds an unsent quote form for exactly these sites (opens the form again). */
export const hasQuoteDraft = (ids: string[]) => !!readQuoteDraft(ids);

/** Days in from..to that the calendar shows as booked or blocked (no unit left). */
export function takenDays(days: DayAvailability[] | undefined, from: string, to: string) {
  if (!days?.length) return [];
  return days.filter(
    (d) =>
      d.date >= from &&
      d.date <= to &&
      (d.state === "booked" ||
        d.state === "blocked" ||
        (d.free <= 0 && d.state !== "available" && d.state !== "expired")),
  );
}
