import type { ApiError as ApiErrorBody, ErrorCode, PhotoWidth } from "@oohrena/shared";
import { withCityFilter } from "./city-filter";

/**
 * Thin client for the OOHRENA REST API (/api/v1).
 * Dev: Vite proxies /api to the Express server, so requests are same-origin and the
 * HttpOnly session cookie is sent automatically. Deployed: set VITE_API_URL to the API origin.
 */
const BASE = `${(import.meta.env["VITE_API_URL"] as string | undefined)?.replace(/\/$/, "") ?? ""}/api/v1`;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode | "NETWORK_ERROR",
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
  /** zod flatten() field errors from VALIDATION_ERROR responses, keyed by field name. */
  get fieldErrors(): Record<string, string[]> {
    const d = this.details as { fieldErrors?: Record<string, string[]> } | undefined;
    return d?.fieldErrors ?? {};
  }
}

const ACRONYMS: Record<string, string> = {
  gstin: "GSTIN",
  pan: "PAN",
  ifsc: "IFSC",
  pin: "PIN",
  upi: "UPI",
  gst: "GST",
  url: "URL",
  id: "ID",
};
/** "accountNoConfirm" → "Account no confirm", "gstin" → "GSTIN". */
export function fieldLabel(key: string) {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_.]/g, " ")
    .toLowerCase()
    .split(" ")
    .filter(Boolean);
  const out = words.map((w) => ACRONYMS[w] ?? w).join(" ");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * Test report 14 Dec: many forms said "Please check the highlighted fields" with nothing highlighted.
 * The message now names every field the server refused and why, so even a form that doesn't map
 * field errors shows what to fix; forms that do map them still get `fieldErrors`.
 */
export function withFieldProblems(message: string, details: unknown) {
  const fe = (details as { fieldErrors?: Record<string, string[] | undefined> } | undefined)
    ?.fieldErrors;
  // "site.title" says more than "site", which holds the same problems without their field.
  const inside = Object.keys(fe ?? {}).filter((k) => k.includes("."));
  const parts = Object.entries(fe ?? {})
    .filter(([k, v]) => v?.length && !inside.some((i) => i.startsWith(`${k}.`)))
    .map(([k, v]) => `${fieldLabel(k)}: ${v![0]}`);
  return parts.length ? `${message.replace(/\.?$/, "")} — ${parts.join("; ")}` : message;
}

/** Turns an API-relative URL from a response (e.g. /api/v1/files/…) into one the browser can load. */
export const assetUrl = (u: string) =>
  u.startsWith("/api/v1") ? `${BASE}${u.slice("/api/v1".length)}` : u;
/** The API's photo in the width a page shows it in; a phone photo itself is 3–8 MB. Links open the photo itself (`assetUrl`). */
export const photoSrc = (u: string, w: PhotoWidth) =>
  u.startsWith("/api/v1") ? `${assetUrl(u)}${u.includes("?") ? "&" : "?"}w=${w}` : u;

type ApiInit = {
  method?: string;
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
  idempotencyKey?: string | undefined;
};

const RETRY_DELAYS_MS = [1000, 3000, 8000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * T-059 (poor network at sites): a request carrying an Idempotency-Key is retried with backoff when the
 * connection drops or a gateway times out. The server applies a key once, so a retry never duplicates a record.
 */
export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  for (let attempt = 0, reauthed = false; ; attempt++) {
    try {
      return await apiOnce<T>(path, init);
    } catch (e) {
      // Sensitive actions (bank change, payment verify) need the password again: ask once, then retry.
      if (
        e instanceof ApiError &&
        e.code === "REAUTH_REQUIRED" &&
        !reauthed &&
        path !== "/auth/reauth"
      ) {
        reauthed = true;
        if (await reauthenticate()) continue;
        throw e;
      }
      const transient =
        e instanceof ApiError &&
        (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504);
      if (
        !init.idempotencyKey ||
        !transient ||
        attempt >= RETRY_DELAYS_MS.length ||
        init.signal?.aborted
      )
        throw e;
      await sleep(RETRY_DELAYS_MS[attempt]!);
    }
  }
}

/** Asks for the password in the app's dialog and refreshes the session's re-auth time. False if the user backs out. */
async function reauthenticate(): Promise<boolean> {
  const { ask } = await import("@/components/app/ask");
  for (;;) {
    const r = await ask({ title: "Confirm it's you", action: "Confirm", password: true });
    if (!r) return false;
    try {
      await apiOnce("/auth/reauth", {
        body: { password: r.password, ...(r.code ? { code: r.code } : {}) },
      });
      return true;
    } catch (e) {
      const { toast } = await import("sonner");
      toast.error(e instanceof ApiError ? e.message : "Couldn't confirm your password");
    }
  }
}

/** A fresh key for one user action (one form submit). */
export const newIdempotencyKey = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

async function apiOnce<T>(path: string, init: ApiInit): Promise<T> {
  let res: Response;
  const hasBody = init.body !== undefined || init.form !== undefined;
  const method = init.method ?? (hasBody ? "POST" : "GET");
  try {
    res = await fetch(`${BASE}${method === "GET" ? withCityFilter(path) : path}`, {
      method,
      credentials: "include",
      cache: "no-store",
      // For FormData the browser sets the multipart boundary itself.
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        // Money/booking writes: a retry with the same key is applied once on the server.
        ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
      },
      body: init.form ?? (init.body === undefined ? null : JSON.stringify(init.body)),
      signal: init.signal ?? null,
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Can't reach the OOHRENA server. Check your connection and try again.",
    );
  }
  const json = (await res.json().catch(() => null)) as ({ data: T } & Partial<ApiErrorBody>) | null;
  if (!res.ok || !json || json.error) {
    const e = json?.error;
    throw new ApiError(
      res.status,
      e?.code ?? "INTERNAL_ERROR",
      withFieldProblems(e?.message ?? `Request failed (${res.status})`, e?.details),
      e?.details,
    );
  }
  return json.data;
}

/** Saves a file the server makes on request (a POST, so it can't be a plain link). Asks for the password if needed. */
export async function download(path: string, fallbackName: string): Promise<void> {
  for (let reauthed = false; ; reauthed = true) {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => null);
    if (!res) throw new ApiError(0, "NETWORK_ERROR", "Can't reach the OOHRENA server. Try again.");
    if (res.ok) {
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name ?? fallbackName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return;
    }
    const e = ((await res.json().catch(() => null)) as Partial<ApiErrorBody> | null)?.error;
    if (e?.code === "REAUTH_REQUIRED" && !reauthed && (await reauthenticate())) continue;
    throw new ApiError(res.status, e?.code ?? "INTERNAL_ERROR", e?.message ?? "Download failed");
  }
}
