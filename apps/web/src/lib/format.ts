import { fieldLabel } from "@/lib/api";

/** "1 site", "2 sites". */
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** A stored value in words: {"widthFt": 20, "lit": true} → "Width ft: 20 · Lit: Yes". */
export function valueText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(valueText).join(", ") || "—";
  if (typeof v === "object")
    return (
      Object.entries(v)
        .map(([k, x]) => `${fieldLabel(k)}: ${valueText(x)}`)
        .join(" · ") || "—"
    );
  return String(v);
}

/** The size of a media face in words ("40 × 20 ft"); null for media sold by vehicle, slot or venue. */
export const sizeText = (attributes: Record<string, unknown>) =>
  attributes["widthFt"] && attributes["heightFt"]
    ? `${String(attributes["widthFt"])} × ${String(attributes["heightFt"])} ft`
    : null;

export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
/** Unit rates keep paise (₹13.5 per sq ft); totals use `inr`. */
export const inrRate = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const lakh = (n: number) => "₹" + (n / 100000).toFixed(1) + "L";
export function left(ms: number) {
  if (ms <= 0) return "Overdue";
  const m = Math.floor(ms / 60000);
  const h = Math.floor(m / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${m % 60}m` : `${m}m left`;
}
export const ist = (t: number) =>
  new Date(t).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }) + " IST";
export const latlng = (lat: number, lng: number) => `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`;
/**
 * Joins address parts without repeats: address "Near Maharaj Bada, Lashkar, Gwalior" with locality
 * "Lashkar" and city "Gwalior" reads once, not "…, Lashkar, Gwalior, Lashkar, Gwalior".
 */
export function addressLine(...parts: (string | null | undefined)[]) {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const t = p?.trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    out.push(t);
    for (const piece of [t, ...t.split(/\s*,\s*/)]) seen.add(piece.toLowerCase());
  }
  return out.join(", ");
}
export const fmtDate = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Kolkata",
      })
    : "—";

/** A calendar day (YYYY-MM-DD) or the Indian day of a moment, as "31 Dec 2027". */
export const fmtDay = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "—";

export const selectCls =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-[13px] focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60";

/** Calendar days (YYYY-MM-DD, stored as UTC midnight) as "11 Dec – 9 Jan 2027". */
export function dayRange(from: string, to: string) {
  const d = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);
  const a = d(from);
  const b = d(to);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return `${from} → ${to}`;
  const f = (x: Date, year: boolean) =>
    x.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      ...(year ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
  return `${f(a, a.getUTCFullYear() !== b.getUTCFullYear())} – ${f(b, true)}`;
}
