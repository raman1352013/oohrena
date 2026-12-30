import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LEAD_SOURCE_LABEL, MOBILE_RE, type RateCardItem } from "@oohrena/shared";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import {
  DEFAULT_SERVICE_FEE_PCT,
  PRICING_UNIT_LABEL,
  WO_STATUS_LABEL,
  computeQuoteTotals,
  defaultBillableUnits,
  serviceLineAmount,
  RATE_UNIT_LABEL,
  todayIST,
  type CancellationPreview,
  type PricingUnit,
  type WorkOrderStatus,
} from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { dayRange, fmtDate, inr, inrRate } from "@/lib/format";
import {
  allConfirmed,
  fetchCancellation,
  holdState,
  useLeadActions,
  useLeadDetail,
  type LeadDetail,
  type QuoteItemInput,
  type QuoteServiceInput,
  type QuoteView,
} from "@/lib/deals-api";
import { useRateCards } from "@/lib/partner-network-api";
import { Btn, Empty, KCard, Loading, Notice, Pill, Row } from "@/components/app/kit";
import { CampaignStagesCard } from "@/components/app/campaign/CampaignStages";
import { useCan } from "@/lib/auth";
import { ask } from "@/components/app/ask";
import { QuoteBreakdown, QuotePill } from "@/components/app/QuoteBreakdown";
import { Field } from "@/components/app/AuthShell";
import { Textarea } from "@/components/ui/textarea";
import { AdminPaymentStatus } from "@/components/app/FinanceCards";
import { Creatives } from "@/components/app/Creatives";
import { CancellationFee } from "@/components/app/CancellationFee";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/leads/$leadId")({
  head: ({ params }) => ({ meta: [{ title: `${params.leadId} — OOHRENA` }] }),
  component: LeadPage,
});

const errMsg = (e: Error) => {
  const p =
    e instanceof ApiError
      ? (e.details as { problems?: string[] } | undefined)?.problems
      : undefined;
  return p?.length ? `${e.message}: ${p.join("; ")}` : e.message;
};
const LEAD_TONE: Record<string, "neutral" | "hold" | "saffron" | "verified" | "danger"> = {
  new: "saffron",
  under_review: "hold",
  assigned: "hold",
  quoted: "saffron",
  won: "verified",
  lost: "danger",
  closed: "neutral",
};

function LeadPage() {
  const { leadId } = Route.useParams();
  const lead = useLeadDetail(leadId);
  if (lead.isPending) return <Loading />;
  if (lead.isError)
    return (
      <div className="p-16 text-center text-[13px]">
        <div className="text-destructive">{lead.error.message}</div>
        <Link to="/admin" search={{ tab: "inbox" }} className="text-saffron-deep">
          Inbox
        </Link>
      </div>
    );
  return <LeadWorkspace l={lead.data} />;
}

function LeadWorkspace({ l }: { l: LeadDetail }) {
  const act = useLeadActions(l.leadId);
  const monitor = useCan("campaigns.monitor");
  const latest = l.quotes[0];
  const run = (p: Promise<unknown>, ok: string) =>
    p.then(() => toast.success(ok)).catch((e: Error) => toast.error(errMsg(e)));
  const close = async (status: "lost" | "closed") => {
    const r = await ask({
      title: status === "lost" ? "Mark as lost" : "Close lead",
      action: status === "lost" ? "Mark lost" : "Close",
      danger: true,
    });
    if (r) void run(act.status.mutateAsync({ status, reason: r.reason }), `Lead marked ${status}`);
  };

  return (
    <main className="max-w-[1216px] mx-auto p-4 md:p-8 space-y-5">
      <Link
        to="/admin"
        search={{ tab: "inbox" }}
        className="text-[13px] text-mute flex items-center gap-1 hover:text-ink"
      >
        <ArrowLeft size={14} />
        Inbox
      </Link>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-72">
          <h1 className="text-[22px] font-semibold font-mono">{l.leadId}</h1>
          <p className="text-[13px] mt-1">{l.requirement}</p>
        </div>
        <Pill className="text-[13px]">{LEAD_SOURCE_LABEL[l.source] ?? l.source}</Pill>
        <Pill tone={LEAD_TONE[l.status] ?? "neutral"} className="text-[13px]">
          {l.status.replace("_", " ")}
        </Pill>
        {l.status === "new" && (
          <Btn
            variant="dark"
            className="h-9"
            onClick={() =>
              void run(act.status.mutateAsync({ status: "under_review" }), "Marked under review")
            }
          >
            Start review
          </Btn>
        )}
        {!["won", "lost", "closed"].includes(l.status) && (
          <>
            <Btn variant="secondary" className="h-9" onClick={() => close("lost")}>
              Mark lost
            </Btn>
            <Btn variant="ghost" className="h-9" onClick={() => close("closed")}>
              Close
            </Btn>
          </>
        )}
      </div>
      {l.possibleDuplicates.length > 0 && (
        <div className="rounded-lg border border-hold/40 bg-hold-soft px-4 py-2.5 text-[13px] flex items-center gap-2">
          <AlertTriangle size={15} className="text-hold" />
          Possible duplicate of{" "}
          {l.possibleDuplicates.map((d) => (
            <Link
              key={d}
              to="/admin/leads/$leadId"
              params={{ leadId: d }}
              className="font-mono underline"
            >
              {d}
            </Link>
          ))}
        </div>
      )}

      {monitor && <CampaignStagesCard leadId={l.leadId} />}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <KCard title="Client">
          <Row k="Company" v={l.client?.companyName ?? l.contact?.company ?? "—"} />
          <Row k="Contact" v={l.contact?.name ?? "—"} />
          <Row k="Email" v={l.contact?.email ?? "—"} />
          <Row
            k="Mobile"
            v={
              <span className="inline-flex items-center gap-2">
                {l.contact?.mobile ?? "—"}
                {l.contact?.mobile && !MOBILE_RE.test(l.contact.mobile.replace(/[\s-]/g, "")) && (
                  <Pill tone="danger">Invalid mobile</Pill>
                )}
              </span>
            }
          />
          <Row k="GSTIN" v={l.client?.gstin ?? "—"} />
        </KCard>
        <KCard title="Requirement">
          <Row k="Dates" v={dayRange(l.from, l.to)} />
          <Row k="Quantity" v={l.qty} />
          <Row k="Budget" v={l.budget ? inr(l.budget) : "—"} />
          <Row k="City" v={l.city ?? l.items[0]?.city ?? "—"} />
        </KCard>
        <AssignCard l={l} />
      </div>

      <KCard title="Requested media" bodyClass="divide-y divide-line">
        {l.items.length ? (
          l.items.map((i) => {
            const v = l.vendors.find((x) => x.vendorId === i.vendorId);
            return (
              <div
                key={i.inventoryId}
                className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]"
              >
                <span className="font-mono text-[12px]">{i.inventoryId}</span>
                <span className="font-semibold flex-1 min-w-48">
                  {i.title}
                  <span className="text-mute font-normal">
                    {" "}
                    · {i.locality}, {i.city}
                  </span>
                </span>
                <span>
                  {i.mediaRate ? (
                    <>
                      Client {inrRate(i.mediaRate.clientRate)} · vendor{" "}
                      {inrRate(i.mediaRate.negotiated)} {PRICING_UNIT_LABEL[i.pricingUnit]}
                    </>
                  ) : (
                    <Link
                      to="/admin"
                      search={{ tab: "media-rates", show: i.inventoryId }}
                      className="hover:underline"
                    >
                      <Pill tone="danger">No approved rate</Pill>
                    </Link>
                  )}
                </span>
                <span className="text-mute">
                  {v?.legalName} ({v?.kycStatus})
                </span>
                <Pill tone={i.availabilityMode === "managed" ? "verified" : "hold"}>
                  {i.availabilityMode === "managed" ? "Live calendar" : "Needs vendor confirmation"}
                </Pill>
              </div>
            );
          })
        ) : (
          <Empty title="No specific media chosen" />
        )}
      </KCard>

      <QuoteSection l={l} latest={latest} />
      {l.booking ? (
        <BookingSection l={l} />
      ) : (
        latest?.status === "approved" && (
          <KCard title="Booking">
            <p className="text-[13px] mb-3">
              The client approved <b className="font-mono">{latest.quoteId}</b> ({inr(latest.total)}
              ). Creating the booking turns the hold into booked dates.
            </p>
            <SiteConfirmations holds={l.latestQuoteHolds} />
            <Btn
              onClick={() => void run(act.book.mutateAsync(latest.quoteId), "Booking created")}
              disabled={act.book.isPending || !allConfirmed(l.latestQuoteHolds)}
            >
              Create booking
            </Btn>
          </KCard>
        )
      )}
    </main>
  );
}

const HOLD_PILL = {
  confirmed: ["verified", "Vendor confirmed"],
  waiting: ["hold", "Waiting for vendor"],
  declined: ["danger", "Vendor declined"],
  lapsed: ["neutral", "Hold lapsed — release a new version"],
} as const;

function SiteConfirmations({ holds }: { holds: LeadDetail["latestQuoteHolds"] }) {
  if (!holds.length) return null;
  return (
    <ul className="mb-3 divide-y divide-line rounded-lg border border-line text-[13px]">
      {holds.map((h) => {
        const [tone, label] = HOLD_PILL[holdState(h)];
        return (
          <li key={h.holdId} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="font-mono text-[12px]">{h.inventoryId}</span>
            <Pill tone={tone}>{label}</Pill>
          </li>
        );
      })}
    </ul>
  );
}

function AssignCard({ l }: { l: LeadDetail }) {
  const act = useLeadActions(l.leadId);
  const [vid, setVid] = useState("");
  const active = l.assignments.filter((a) => a.status === "active");
  const suggestions = l.vendors.filter((v) => !active.some((a) => a.vendorId === v.vendorId));
  const assign = (vendorId: string) =>
    act.assign
      .mutateAsync({ vendorId })
      .then(() => {
        toast.success(`Assigned ${vendorId}`);
        setVid("");
      })
      .catch((e: Error) => toast.error(e.message));
  const open = !["won", "lost", "closed"].includes(l.status);
  return (
    <KCard title="Vendor assignment">
      <div className="space-y-2 text-[13px]">
        {active.length ? (
          active.map((a) => {
            const v = l.vendors.find((x) => x.vendorId === a.vendorId);
            return (
              <div key={a.vendorId} className="flex items-center gap-2">
                <Pill tone="verified" className="shrink-0">
                  Assigned
                </Pill>
                <span className="flex-1 min-w-0">
                  {v?.legalName ?? a.vendorId}{" "}
                  <span className="font-mono text-[11px] text-mute">{a.vendorId}</span>
                </span>
                {open && (
                  <button
                    className="text-[12px] text-mute hover:text-destructive"
                    onClick={() =>
                      act.unassign
                        .mutateAsync(a.vendorId)
                        .then(() => toast("Assignment removed"))
                        .catch((e: Error) => toast.error(e.message))
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })
        ) : (
          <p className="text-mute">No vendor assigned</p>
        )}
        {open &&
          suggestions.map((v) => (
            <Btn
              key={v.vendorId}
              variant={v.kycStatus === "approved" ? "dark" : "secondary"}
              className="h-8 px-3 text-[12px] w-full"
              onClick={() => void assign(v.vendorId)}
            >
              Assign {v.legalName}
              {v.kycStatus !== "approved" ? ` (KYC ${v.kycStatus})` : ""}
            </Btn>
          ))}
        {open && (
          <div className="flex gap-2 pt-1">
            <input
              value={vid}
              onChange={(e) => setVid(e.target.value.toUpperCase())}
              placeholder="Vendor ID"
              aria-label="Vendor ID"
              className="flex-1 min-w-0 h-8 rounded-md border border-line px-2 text-[12px]"
            />
            <Btn
              variant="secondary"
              className="h-8 px-3 text-[12px]"
              disabled={!vid}
              onClick={() => void assign(vid)}
            >
              Assign
            </Btn>
          </div>
        )}
        {l.assignments.some((a) => a.status === "removed") && (
          <p className="text-[11px] text-mute">
            History:{" "}
            {l.assignments
              .map((a) => `${a.vendorId} ${a.status} ${fmtDate(a.assignedAt)}`)
              .join(" · ")}
          </p>
        )}
      </div>
    </KCard>
  );
}

type Line = {
  inventoryId: string;
  title: string;
  pricingUnit: PricingUnit;
  attrs: Record<string, unknown>;
  from: string;
  to: string;
  qty: string;
  billableUnits: string;
  production: string;
  installation: string;
  /** Approved rates in use today (Module 08); they can't be typed here. null = nothing approved. */
  approved: { negotiated: number; clientRate: number } | null;
};

function linesFrom(l: LeadDetail, q?: QuoteView): Line[] {
  if (q)
    return q.items.map((i) => ({
      inventoryId: i.inventoryId,
      title: i.title,
      pricingUnit: i.pricingUnit,
      attrs: l.items.find((x) => x.inventoryId === i.inventoryId)?.attributes ?? {},
      from: i.from,
      to: i.to,
      qty: String(i.qty),
      billableUnits: String(i.billableUnits),
      production: String(i.production),
      installation: String(i.installation),
      approved: l.items.find((x) => x.inventoryId === i.inventoryId)?.mediaRate ?? null,
    }));
  return l.items.map((i) => {
    const bu = defaultBillableUnits(i.pricingUnit, l.from, l.to, i.attributes);
    return {
      inventoryId: i.inventoryId,
      title: i.title,
      pricingUnit: i.pricingUnit,
      attrs: i.attributes,
      from: l.from,
      to: l.to,
      qty: String(l.qty),
      billableUnits: String(bu),
      production: "0",
      installation: "0",
      approved: i.mediaRate,
    };
  });
}

function QuoteSection({ l, latest }: { l: LeadDetail; latest: QuoteView | undefined }) {
  const act = useLeadActions(l.leadId);
  const draft = latest?.status === "draft" ? latest : undefined;
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState<string | undefined>(latest?.quoteId);
  useEffect(() => setView(latest?.quoteId), [latest?.quoteId]);
  const shown = l.quotes.find((q) => q.quoteId === view) ?? latest;
  const canStart =
    !latest && ["under_review", "assigned", "quoted"].includes(l.status) && l.items.length > 0;
  const run = (p: Promise<unknown>, ok: string) =>
    p.then(() => toast.success(ok)).catch((e: Error) => toast.error(errMsg(e)));

  if (editing) return <QuoteEditor l={l} draft={draft} onDone={() => setEditing(false)} />;
  return (
    <KCard title="Quotation" right={shown && <QuotePill status={shown.status} />}>
      {!latest ? (
        canStart ? (
          <div className="text-[13px] space-y-3">
            {/* Saving a draft needs an assigned vendor; ask for that first (test report 14 Dec). */}
            {l.assignments.some((a) => a.status === "active") ? (
              <Btn onClick={() => setEditing(true)}>Build quotation</Btn>
            ) : (
              <Notice tone="hold">Assign a vendor before building the quotation</Notice>
            )}
          </div>
        ) : (
          <Empty title={l.status === "new" ? "No quotation" : "No media to quote"} />
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            {l.quotes
              .slice()
              .reverse()
              .map((q) => (
                <button
                  key={q.quoteId}
                  onClick={() => setView(q.quoteId)}
                  className={cn(
                    "h-8 px-3 rounded-md border font-mono",
                    q.quoteId === shown?.quoteId
                      ? "bg-navy text-navy-foreground border-navy"
                      : "border-line bg-card",
                  )}
                >
                  V{q.version} · {q.status.replace("_", " ")}
                </button>
              ))}
            <span className="ml-auto font-mono text-mute">{shown?.quoteId}</span>
          </div>
          {shown && <QuoteBreakdown q={shown} showCost />}
          {shown?.decisionComment && (
            <p className="text-[13px] rounded-lg bg-muted px-3 py-2">
              Client{" "}
              {shown.decision === "revise"
                ? "asked for a revision"
                : shown.decision === "reject"
                  ? "rejected"
                  : "approved"}
              {shown.decidedAt ? ` on ${fmtDate(shown.decidedAt)}` : ""}: “{shown.decisionComment}”
            </p>
          )}
          {shown?.quoteId === latest.quoteId && (
            <div className="flex flex-wrap gap-2">
              {latest.status === "draft" && (
                <>
                  <Btn variant="secondary" className="h-9" onClick={() => setEditing(true)}>
                    Edit draft
                  </Btn>
                  <Btn
                    className="h-9"
                    disabled={act.release.isPending}
                    onClick={() =>
                      void run(
                        act.release.mutateAsync(latest.quoteId),
                        "Released to client · dates held for 48 h",
                      )
                    }
                  >
                    Approve pricing & release to client
                  </Btn>
                </>
              )}
              {["released", "revision_requested", "rejected", "expired"].includes(
                latest.status,
              ) && (
                <Btn
                  variant="secondary"
                  className="h-9"
                  onClick={() =>
                    void run(act.revise.mutateAsync(latest.quoteId), "New version created")
                  }
                >
                  Create revision (V{latest.version + 1})
                </Btn>
              )}
              {latest.status === "expired" && (
                <Btn
                  variant="ghost"
                  className="h-9"
                  onClick={async () => {
                    const r = await ask({
                      title: `Extend ${latest.quoteId}`,
                      action: "Extend",
                      date: { label: "Valid until", min: todayIST() },
                      body: "Overrides are logged permanently.",
                    });
                    if (!r) return;
                    const { date: to, reason } = r;
                    void run(
                      act.override.mutateAsync({
                        entity: "quote",
                        entityId: latest.quoteId,
                        field: "validUntil",
                        newValue: to,
                        reason,
                      }),
                      "Validity extended (override logged)",
                    );
                  }}
                >
                  Extend validity (override)
                </Btn>
              )}
            </div>
          )}
        </div>
      )}
    </KCard>
  );
}

function QuoteEditor({
  l,
  draft,
  onDone,
}: {
  l: LeadDetail;
  draft: QuoteView | undefined;
  onDone: () => void;
}) {
  const act = useLeadActions(l.leadId);
  const [typed, setLines] = useState<Line[]>(() => linesFrom(l, draft));
  // The approved rate always comes from the inquiry, so a rate approved meanwhile counts at once.
  const lines = typed.map((x) => ({
    ...x,
    approved: l.items.find((i) => i.inventoryId === x.inventoryId)?.mediaRate ?? null,
  }));
  const noRate = lines.filter((x) => !x.approved);
  /** Without every rent the sum would be wrong, so none is shown (and the API refuses the draft). */
  const sum = (v: number) => (noRate.length ? "—" : inr(v));
  const [fee, setFee] = useState(String(draft?.serviceFeePct ?? DEFAULT_SERVICE_FEE_PCT));
  const [validUntil, setValidUntil] = useState(draft?.validUntil ?? l.newQuoteValidUntil);
  const [terms, setTerms] = useState(draft?.terms ?? "");
  const [services, setServices] = useState<SvcLine[]>(() =>
    (draft?.services ?? []).map((s) => ({
      rateCardId: s.rateCardId ?? "",
      qty: String(s.qty),
      inventoryId: s.inventoryId ?? "",
    })),
  );
  const rates = useRateCards("approved");
  const [err, setErr] = useState<string>();
  const n = (s: string) => Number(s) || 0;
  /** Selling price of each chosen rate card, for the preview only; the server prices the saved draft. */
  const sellingOf = (id: string) => {
    const c = rates.data?.find((r) => r.rateCardId === id);
    return c?.versions.find((v) => v.version === c.approvedVersion)?.clientSelling ?? 0;
  };
  const svcPreview = services.map((s) => ({
    amount: serviceLineAmount(sellingOf(s.rateCardId), n(s.qty)),
  }));
  const preview = computeQuoteTotals(
    lines.map((x) => ({
      rate: x.approved?.clientRate ?? 0,
      qty: n(x.qty),
      billableUnits: n(x.billableUnits),
      production: n(x.production),
      installation: n(x.installation),
    })),
    n(fee),
    svcPreview,
  );
  const set = (i: number, k: keyof Line, v: string) =>
    setLines(
      lines.map((x, j) => {
        if (j !== i) return x;
        const next = { ...x, [k]: v };
        if (k === "from" || k === "to")
          next.billableUnits = String(
            defaultBillableUnits(x.pricingUnit, next.from, next.to, x.attrs),
          );
        return next;
      }),
    );
  const items: QuoteItemInput[] = lines.map((x) => ({
    inventoryId: x.inventoryId,
    from: x.from,
    to: x.to,
    qty: n(x.qty),
    billableUnits: n(x.billableUnits),
    production: n(x.production),
    installation: n(x.installation),
  }));
  const serviceInputs: QuoteServiceInput[] = services
    .filter((s) => s.rateCardId)
    .map((s) => ({
      rateCardId: s.rateCardId,
      qty: n(s.qty),
      ...(s.inventoryId ? { inventoryId: s.inventoryId } : {}),
    }));
  const body = {
    items,
    services: serviceInputs,
    serviceFeePct: n(fee),
    ...(validUntil ? { validUntil } : {}),
    ...(terms.trim() ? { terms: terms.trim() } : {}),
  };
  const save = () => {
    setErr(undefined);
    const p = draft
      ? act.updateQuote.mutateAsync({ id: draft.quoteId, ...body })
      : act.createQuote.mutateAsync(body);
    p.then(() => {
      toast.success("Draft saved — totals computed by the server");
      onDone();
    }).catch((e: Error) => setErr(errMsg(e)));
  };
  const cell = "h-9 w-full rounded-md border border-line bg-card px-2 text-[12px]";
  return (
    <KCard
      title={draft ? `Edit ${draft.quoteId}` : "New quotation"}
      right={
        <Btn variant="ghost" className="h-8" onClick={onDone}>
          Cancel
        </Btn>
      }
    >
      <div className="space-y-4 text-[13px]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px]">
            <thead>
              <tr className="text-left text-[11px] text-mute">
                {[
                  "Media",
                  "From",
                  "To",
                  "Client rate",
                  "Qty",
                  "Billable units",
                  "Production ₹",
                  "Installation ₹",
                  "Vendor cost ₹",
                  "Line",
                ].map((h) => (
                  <th key={h} className="font-normal pb-1 pr-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((x, i) => (
                <tr key={x.inventoryId} className="align-top">
                  <td className="pr-2 py-1 w-56">
                    <div className="font-medium text-[12px]">{x.title}</div>
                    <div className="text-[11px] text-mute">{PRICING_UNIT_LABEL[x.pricingUnit]}</div>
                  </td>
                  {(["from", "to"] as const).map((k) => (
                    <td key={k} className="pr-2 py-1">
                      <input
                        type="date"
                        aria-label={`${x.title} ${k}`}
                        className={cell}
                        value={x[k]}
                        min={todayIST()}
                        onChange={(e) => set(i, k, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className="pr-2 py-1 leading-9 whitespace-nowrap">
                    {x.approved ? (
                      inrRate(x.approved.clientRate)
                    ) : (
                      <Pill tone="danger">No approved rate</Pill>
                    )}
                  </td>
                  {(
                    [
                      ["qty", "quantity"],
                      ["billableUnits", "billable units"],
                      ["production", "production"],
                      ["installation", "installation"],
                    ] as const
                  ).map(([k, name]) => (
                    <td key={k} className="pr-2 py-1">
                      <input
                        inputMode="decimal"
                        aria-label={`${x.title} ${name}`}
                        className={cell}
                        value={x[k]}
                        onChange={(e) => set(i, k, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className="pr-2 py-1 leading-9 whitespace-nowrap">
                    {x.approved ? inr(x.approved.negotiated * n(x.qty) * n(x.billableUnits)) : "—"}
                  </td>
                  <td className="py-1 leading-9 font-semibold whitespace-nowrap">
                    {x.approved ? inr(preview.items[i]?.lineTotal ?? 0) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ServiceLinesEditor
          lines={services}
          onChange={setServices}
          sites={lines.map((x) => ({ id: x.inventoryId, title: x.title }))}
          rates={rates.data}
          loading={rates.isLoading}
          amounts={svcPreview.map((s) => s.amount)}
          cell={cell}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field
            id="fee"
            label="Platform / service fee %"
            inputMode="decimal"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
          <Field
            id="valid"
            label="Valid until"
            type="date"
            min={todayIST()}
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
          />
          <div className="rounded-lg bg-muted p-3 space-y-0.5">
            {preview.servicesTotal > 0 && (
              <div className="flex justify-between">
                <span className="text-mute">Production & services</span>
                <span>{inr(preview.servicesTotal)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-mute">Subtotal</span>
              <span>{sum(preview.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-mute">Fee</span>
              <span>{sum(preview.serviceFee)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-mute">GST 18%</span>
              <span>{sum(preview.gst)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Total</span>
              <span>{sum(preview.total)}</span>
            </div>
          </div>
        </div>
        {!noRate.length && !!l.budget && preview.total > l.budget && (
          <Notice tone="hold">
            Total {inr(preview.total)} is {inr(preview.total - l.budget)} above the client's budget
            of {inr(l.budget)}
          </Notice>
        )}
        <div className="space-y-1.5">
          <label htmlFor="terms" className="font-medium">
            Terms for the client
          </label>
          <Textarea id="terms" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} />
        </div>
        {noRate.length > 0 && (
          <Notice tone="hold">
            <div>No total and no draft until the media rate is approved:</div>
            <ul className="mt-1 space-y-1">
              {noRate.map((x) => (
                <li key={x.inventoryId}>
                  <Link
                    to="/admin"
                    search={{ tab: "media-rates", show: x.inventoryId }}
                    className="font-semibold underline"
                  >
                    {x.title} · {x.inventoryId}
                  </Link>
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {err && <p className="text-destructive text-[12px]">{err}</p>}
        <div className="flex gap-2">
          <Btn
            onClick={save}
            disabled={noRate.length > 0 || act.createQuote.isPending || act.updateQuote.isPending}
          >
            Save draft
          </Btn>
        </div>
      </div>
    </KCard>
  );
}

type SvcLine = { rateCardId: string; qty: string; inventoryId: string };

/** Partner services (P-5): each line picks an approved partner rate; the server stores that rate version. */
function ServiceLinesEditor({
  lines,
  onChange,
  sites,
  rates,
  loading,
  amounts,
  cell,
}: {
  lines: SvcLine[];
  onChange: (l: SvcLine[]) => void;
  sites: { id: string; title: string }[];
  rates: RateCardItem[] | undefined;
  loading: boolean;
  amounts: number[];
  cell: string;
}) {
  const set = (i: number, k: keyof SvcLine, v: string) =>
    onChange(lines.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const approved = (rates ?? []).filter((r) => r.approvedVersion != null);
  const label = (r: RateCardItem) => {
    const v = r.versions.find((x) => x.version === r.approvedVersion);
    return `${r.itemName} · ${r.vendorName ?? r.vendorId} · ${inrRate(v?.clientSelling ?? 0)} ${RATE_UNIT_LABEL[r.unit]} (v${r.approvedVersion})`;
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-medium">Partner services</span>
        <Btn
          variant="secondary"
          size="sm"
          disabled={!approved.length}
          onClick={() => onChange([...lines, { rateCardId: "", qty: "1", inventoryId: "" }])}
        >
          Add service
        </Btn>
      </div>
      {loading ? (
        <Loading />
      ) : !approved.length ? (
        <p className="text-[12px] text-mute">No approved partner rates</p>
      ) : (
        lines.map((s, i) => (
          <div
            key={i}
            className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_180px_90px_100px_auto] items-center"
          >
            <select
              aria-label="Partner rate"
              className={cell}
              value={s.rateCardId}
              onChange={(e) => set(i, "rateCardId", e.target.value)}
            >
              <option value="">Choose a partner rate</option>
              {approved.map((r) => (
                <option key={r.rateCardId} value={r.rateCardId}>
                  {label(r)}
                </option>
              ))}
            </select>
            <select
              aria-label="Site"
              className={cell}
              value={s.inventoryId}
              onChange={(e) => set(i, "inventoryId", e.target.value)}
            >
              <option value="">All sites</option>
              {sites.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
            <input
              aria-label="Quantity"
              inputMode="decimal"
              className={cell}
              value={s.qty}
              onChange={(e) => set(i, "qty", e.target.value)}
            />
            <span className="font-semibold whitespace-nowrap">{inr(amounts[i] ?? 0)}</span>
            <Btn
              variant="ghost"
              size="sm"
              onClick={() => onChange(lines.filter((_, j) => j !== i))}
            >
              Remove
            </Btn>
          </div>
        ))
      )}
    </div>
  );
}

function BookingSection({ l }: { l: LeadDetail }) {
  const act = useLeadActions(l.leadId);
  const b = l.booking!;
  const [instructions, setInstructions] = useState("");
  const vendorsWithoutWO = [...new Set(b.items.map((i) => i.vendorId))].filter(
    (v) => !l.workOrders.some((w) => w.vendorId === v),
  );
  const run = (p: Promise<unknown>, ok: string) =>
    p.then(() => toast.success(ok)).catch((e: Error) => toast.error(errMsg(e)));
  // Opened from Admin → Bookings ("#booking"): the card appears after the inquiry loads, so scroll here.
  useEffect(() => {
    if (window.location.hash === "#booking")
      document.getElementById("booking")?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <div id="booking" className="scroll-mt-20">
      <KCard
        title={
          <span className="flex items-center gap-2">
            Booking <span className="font-mono">{b.bookingId}</span>
          </span>
        }
        right={<Pill tone={b.status === "cancelled" ? "danger" : "verified"}>{b.status}</Pill>}
      >
        <div className="space-y-4 text-[13px]">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Row k="Campaign" v={dayRange(b.start, b.end)} />
            <Row k="Total" v={inr(b.total)} />
            <Row k="From quote" v={<span className="font-mono">{b.quoteId}</span>} />
            <Row k="Created" v={fmtDate(b.createdAt)} />
          </div>
          <AdminPaymentStatus bookingId={b.bookingId} />
          {b.cancellation && (
            <p className="rounded-lg bg-destructive/5 border border-destructive/20 p-3">
              Cancelled {fmtDate(b.cancellation.at)}: {b.cancellation.reason}. {b.cancellation.rule}{" "}
              → fee {inr(b.cancellation.fee)}.
            </p>
          )}
          <div>
            <div className="font-semibold mb-2">Work orders</div>
            {l.workOrders.length ? (
              l.workOrders.map((w) => (
                <div
                  key={w.workOrderId}
                  className="flex flex-wrap gap-3 items-center border border-line rounded-lg px-3 py-2 mb-2"
                >
                  <span className="font-mono text-[12px]">{w.workOrderId}</span>
                  <span className="text-mute">{w.vendorId}</span>
                  <Pill>{WO_STATUS_LABEL[w.status as WorkOrderStatus] ?? w.status}</Pill>
                  <span className="text-[12px] text-mute">
                    {w.acknowledgedAt
                      ? `Acknowledged ${fmtDate(w.acknowledgedAt)}`
                      : "Not yet acknowledged by vendor"}
                  </span>
                  <div className="basis-full">
                    <Creatives
                      workOrderId={w.workOrderId}
                      files={w.creatives}
                      canAdd={!["cancelled", "completed"].includes(w.status)}
                    />
                  </div>
                </div>
              ))
            ) : (
              <Empty title="No work orders" />
            )}
            {b.status === "confirmed" && vendorsWithoutWO.length > 0 && (
              <div className="space-y-2">
                <Textarea
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Instructions"
                  aria-label="Instructions"
                />
                <Btn
                  variant="dark"
                  className="h-9"
                  disabled={instructions.trim().length < 5 || act.workOrder.isPending}
                  onClick={() =>
                    void run(
                      act.workOrder
                        .mutateAsync({ bookingId: b.bookingId, instructions: instructions.trim() })
                        .then(() => setInstructions("")),
                      "Work order issued to vendor",
                    )
                  }
                >
                  Issue work order
                  {vendorsWithoutWO.length > 1 ? `s (${vendorsWithoutWO.length} vendors)` : ""}
                </Btn>
              </div>
            )}
          </div>
          {b.status === "confirmed" && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              <Btn
                variant="secondary"
                className="h-9"
                onClick={async () => {
                  const r = await ask({
                    title: `Reschedule ${b.bookingId}`,
                    action: "Reschedule",
                    date: { label: "New start", min: todayIST(), value: b.start },
                  });
                  if (!r) return;
                  const { date: newFrom, reason } = r;
                  void run(
                    act.reschedule.mutateAsync({ bookingId: b.bookingId, newFrom, reason }),
                    "Rescheduled",
                  );
                }}
              >
                Reschedule
              </Btn>
              <Btn
                variant="ghost"
                className="h-9 text-destructive"
                onClick={async () => {
                  let p: CancellationPreview;
                  try {
                    p = await fetchCancellation(b.bookingId);
                  } catch (e) {
                    toast.error(errMsg(e as Error));
                    return;
                  }
                  const r = await ask({
                    title: `Cancel ${b.bookingId}`,
                    action: "Cancel booking",
                    danger: true,
                    body: <CancellationFee p={p} />,
                  });
                  if (r)
                    void run(
                      act.cancel.mutateAsync({ bookingId: b.bookingId, reason: r.reason }),
                      "Booking cancelled",
                    );
                }}
              >
                Cancel booking
              </Btn>
            </div>
          )}
          {b.history && (
            <p className="text-[11px] text-mute">
              History: {b.history.map((h) => `${h.toStatus} ${fmtDate(h.at)}`).join(" · ")}
            </p>
          )}
        </div>
      </KCard>
    </div>
  );
}
