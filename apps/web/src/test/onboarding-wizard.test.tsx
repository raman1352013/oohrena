// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECLARATION_ITEMS, WIZARD_STEPS, type WizardStep } from "@oohrena/shared";
import { OnboardingWizard } from "@/components/app/vendor/OnboardingWizard";
import { KycPill } from "@/components/app/status";
import { makeQueryClient } from "@/router";

type Call = { method: string; path: string; body: unknown };

/** The vendor's side of the API, small enough to hold in one place. */
function server(done: WizardStep[]) {
  const steps = new Set(done);
  const calls: Call[] = [];
  const replies: Record<string, () => Response> = {};
  const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
  const me = () => ({
    vendorId: "VND-000001",
    legalName: "Gwalior Hoardings",
    pan: "ABCDE1234F",
    gstin: null,
    city: "Gwalior",
    place: { stateCode: "MP", district: "Gwalior", city: "Gwalior" },
    categories: ["media_owner"],
    kycStatus: "pending",
    kycReason: null,
    approvedAt: null,
    documents: [],
    missingDocuments: steps.has("documents") ? [] : ["pan"],
    bank: null,
    onboarding: null,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace("/api/v1", "");
      const method = init?.method ?? (init?.body ? "POST" : "GET");
      if (method !== "GET") {
        const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
        calls.push({ method, path, body });
      }
      if (replies[path]) return replies[path]();
      if (path === "/vendors/me/documents") steps.add("documents");
      if (path === "/vendors/me") return ok(me());
      if (path === "/vendors/me/onboarding")
        return ok({
          steps: Object.fromEntries(WIZARD_STEPS.map((s) => [s, steps.has(s)])),
          submittedAt: null,
          data: { business: { designation: "Director" } },
        });
      return ok([]);
    }),
  );
  return { calls, replies };
}

describe("vendor onboarding", () => {
  let host: HTMLDivElement;
  let root: Root;
  let qc: QueryClient;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    qc = makeQueryClient();
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));
  const button = (text: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent?.trim().endsWith(text))!;
  async function press(text: string) {
    act(() => button(text).click());
    await settle();
  }
  async function open(step: string) {
    act(() =>
      root.render(
        <QueryClientProvider client={qc}>
          <OnboardingWizard />
        </QueryClientProvider>,
      ),
    );
    await settle();
    await press(step);
  }
  const type = (id: string, value: string) =>
    act(() => {
      const el = host.querySelector(`#${id}`) as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const alert = () => host.querySelector("[role=alert]")?.textContent;

  it("an uploaded document finishes its step at once, so the last step can be sent without a reload", async () => {
    server(WIZARD_STEPS.filter((s) => s !== "documents" && s !== "declaration"));
    await open("Documents");
    expect(host.textContent).toContain("6 / 8 Completed");
    expect(host.textContent).toContain("KYC documents missing");

    act(() => {
      const input = host.querySelector("#docFile") as HTMLInputElement;
      const file = new File(["%PDF-1.4"], "pan.pdf", { type: "application/pdf" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await press("Upload");

    expect(host.textContent).toContain("7 / 8 Completed");
    expect(host.textContent).not.toContain("KYC documents missing");
    await press("Declaration");
    expect(host.textContent).not.toContain("Missing:");
  });

  it("the declaration starts neutral, takes the designation from step 1 and marks what is missing on Submit", async () => {
    const api = server(WIZARD_STEPS.filter((s) => s !== "declaration"));
    await open("Declaration");
    const red = () => host.querySelectorAll("label.text-destructive").length;
    expect((host.querySelector("#signatoryDesignation") as HTMLInputElement).value).toBe(
      "Director",
    );
    expect(red()).toBe(0);

    await press("Submit Onboarding Application");
    expect(alert()).toBe("Check the highlighted fields");
    expect(red()).toBe(DECLARATION_ITEMS.length);
    expect(host.querySelector("#signatoryName-err")?.textContent).toBe("This field is required");
    expect(api.calls).toEqual([]);

    act(() => host.querySelectorAll<HTMLElement>("[role=checkbox]").forEach((c) => c.click()));
    type("signatoryName", "Vikram Vendor");
    expect(red()).toBe(0);
    await press("Submit Onboarding Application");
    expect(api.calls).toMatchObject([
      {
        path: "/vendors/me/onboarding/submit",
        body: { signatoryName: "Vikram Vendor", designation: "Director", place: "Gwalior" },
      },
    ]);
  });

  it("says a problem in words when the form has no field to highlight", async () => {
    const api = server([]);
    const refuse = (fieldErrors: Record<string, string[]>) => () =>
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Please check the highlighted fields",
            details: { fieldErrors },
          },
        }),
        { status: 400 },
      );
    await open("Execution");
    act(() => (host.querySelector("[role=checkbox]") as HTMLElement).click());

    api.replies["/vendors/me/onboarding/execution"] = refuse({ teamSize: ["Enter a number"] });
    await press("Save & Next");
    expect(alert()).toBe("Check the highlighted fields");
    expect(host.querySelector("#teamSize-err")?.textContent).toBe("Enter a number");

    api.replies["/vendors/me/onboarding/execution"] = refuse({
      equipment: ["Use 500 characters or fewer"],
    });
    await press("Save & Next");
    expect(alert()).toContain("Equipment: Use 500 characters or fewer");
  });

  it("KYC is under review only once the documents are there", () => {
    const label = (missing: number) => {
      act(() => root.render(<KycPill status="pending" missing={missing} />));
      return host.textContent;
    };
    expect(label(1)).toBe("KYC documents missing");
    expect(label(0)).toBe("KYC under review");
  });
});
