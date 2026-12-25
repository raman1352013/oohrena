import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

describe("api(): T-059 retry on a poor network", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("retries a keyed request after a dropped connection, with the same key", async () => {
    vi.useFakeTimers();
    const keys: (string | null)[] = [];
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        keys.push(new Headers(init.headers).get("Idempotency-Key"));
        calls++;
        if (calls < 3) throw new TypeError("network down");
        return new Response(JSON.stringify({ data: { ok: true } }), { status: 201 });
      }),
    );
    const p = api<{ ok: boolean }>("/x", { body: {}, idempotencyKey: "ins-abcdefgh" });
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ ok: true });
    expect(calls).toBe(3);
    expect(new Set(keys)).toEqual(new Set(["ins-abcdefgh"]));
  });

  it("never retries a request without a key, or a real error", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        throw new TypeError("network down");
      }),
    );
    await expect(api("/x", { body: {} })).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(calls).toBe(1);

    calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        return new Response(
          JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "bad" } }),
          { status: 400 },
        );
      }),
    );
    await expect(api("/x", { body: {}, idempotencyKey: "ins-abcdefgh" })).rejects.toMatchObject({
      status: 400,
    });
    expect(calls).toBe(1);
  });
});

describe("withFieldProblems(): name the fields the server refused", () => {
  it("lists each field with its first message, labels acronyms, and leaves plain errors alone", async () => {
    const { withFieldProblems, fieldLabel } = await import("./api");
    expect(fieldLabel("accountNoConfirm")).toBe("Account no confirm");
    expect(fieldLabel("gstin")).toBe("GSTIN");
    expect(
      withFieldProblems("Please check the highlighted fields", {
        fieldErrors: {
          gstin: ["Enter a valid GSTIN"],
          mobile: ["Enter a 10-digit mobile", "x"],
          pin: [],
        },
      }),
    ).toBe(
      "Please check the highlighted fields — GSTIN: Enter a valid GSTIN; Mobile: Enter a 10-digit mobile",
    );
    expect(withFieldProblems("Not found", undefined)).toBe("Not found");
    // A problem inside an object names its own field, once.
    expect(
      withFieldProblems("Check", {
        fieldErrors: { site: ["Enter the site name"], "site.title": ["Enter the site name"] },
      }),
    ).toBe("Check — Site title: Enter the site name");
  });
});
