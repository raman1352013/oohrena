import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowLeft, FileText } from "lucide-react";
import {
  ASSET_REVIEW,
  BUSINESS_TYPE_LABEL,
  EXECUTION_SERVICE_LABEL,
  INDIAN_STATES,
  KYC_DOC_LABEL,
  RATE_CARD_REVIEW,
  REQUIRED_KYC_DOCS,
  REVIEW_CHECKS,
  VENDOR_CATEGORY_LABEL,
  reviewHasRejection,
  vendorReviewInput,
  type VendorReview,
  type VendorReviewInput,
} from "@oohrena/shared";
import { assetUrl, fieldLabel } from "@/lib/api";
import { addressLine, fmtDate, fmtDay } from "@/lib/format";
import {
  useAdminVendor,
  useKycDecision,
  useSaveVendorReview,
  type AdminVendorDetail,
} from "@/lib/inventory-api";
import { Btn, Empty, KCard, Loading, Pill, Row } from "@/components/app/kit";
import { KycPill } from "@/components/app/status";
import { ListingReviewQueue } from "@/components/app/admin/ReviewQueues";
import { VendorAgreementCard } from "@/components/app/agreements/Agreements";
import { ask } from "@/components/app/ask";
import { FormError } from "@/components/app/AuthShell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/vendors/$vendorId")({
  head: ({ params }) => ({ meta: [{ title: `${params.vendorId} — OOHRENA` }] }),
  component: VendorReviewPage,
});

function VendorReviewPage() {
  const { vendorId } = Route.useParams();
  const d = useAdminVendor(vendorId);
  if (d.isPending) return <Loading />;
  if (d.isError)
    return (
      <div className="p-16 text-center text-[13px]">
        <div className="text-destructive">{d.error.message}</div>
        <Btn variant="secondary" className="mt-3" onClick={() => void d.refetch()}>
          Try again
        </Btn>
      </div>
    );
  return <Workspace v={d.data} />;
}

function Workspace({ v }: { v: AdminVendorDetail }) {
  const missing = REQUIRED_KYC_DOCS.filter((t) => !v.documents.some((d) => d.type === t)).length;
  return (
    <main className="max-w-[1280px] mx-auto px-4 md:px-8 py-6 space-y-5">
      <Link
        to="/admin"
        search={{ tab: "vendors" }}
        className="inline-flex items-center gap-1 text-[13px] text-mute hover:text-ink"
      >
        <ArrowLeft size={14} /> Vendors
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold">{v.legalName}</h1>
        <span className="font-mono text-[12px] text-mute">{v.vendorId}</span>
        <KycPill status={v.kycStatus} missing={missing} />
        {v.onboarding?.submittedAt && (
          <span className="text-[12px] text-mute">
            Submitted {fmtDate(v.onboarding.submittedAt)}
          </span>
        )}
        {v.duplicateFlags.map((f) => (
          <Pill key={f} tone="danger">
            {f}
          </Pill>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <div className="space-y-5 min-w-0">
          <KCard title="Contact" bodyClass="px-5 divide-y divide-line">
            <Row k="Name" v={v.contact?.name ?? "—"} />
            <Row k="Email" v={v.contact?.email ?? "—"} />
            <Row k="Mobile" v={v.contact?.mobile ?? "—"} />
            <Row k="City" v={v.city} />
            <Row k="Registered" v={fmtDate(v.createdAt)} />
          </KCard>
          <Section title="Business" data={v.business} />
          <Section title="Category" data={v.category} />
          <Section title="Territory" data={v.territory} />
          <Section title="Execution" data={v.execution} />
          <Section title="Availability & SLA" data={v.sla} />
          <Documents v={v} />
          <KCard title="Bank" bodyClass="px-5 divide-y divide-line">
            {v.bank ? (
              <>
                <Row k="Account name" v={v.bank.accountName} />
                <Row k="Account no." v={<span className="font-mono">{v.bank.accountNo}</span>} />
                <Row k="IFSC" v={v.bank.ifsc} />
              </>
            ) : (
              <Empty title="No bank details" />
            )}
          </KCard>
          <Section title="Declaration" data={v.declaration} />
        </div>

        <div className="lg:sticky lg:top-20 space-y-4">
          <VendorAgreementCard vendorId={v.vendorId} />
          <ReviewForm v={v} />
        </div>
      </div>

      <ListingReviewQueue vendorId={v.vendorId} />
    </main>
  );
}

/* ---------- Read-only onboarding sections ---------- */

/** Plain labels for stored onboarding keys whose split name reads badly ("Response Time H"). */
const KEY_LABEL: Record<string, string> = {
  responseTimeH: "Response time (hours)",
  emergencyResponseH: "Emergency response (hours)",
  maxHoldH: "Longest hold (hours)",
  proofTimeH: "Proof upload time (hours)",
  proofWithinSla: "Proof within agreed time",
  canHold: "Can hold sites",
  approxSites: "Approx. sites",
  networkSize: "Network size",
  dailyCapacity: "Daily capacity",
  teamSize: "Team size",
  gstin: "GSTIN",
  udyam: "Udyam no.",
  statesServed: "States served",
  citiesCovered: "Cities covered",
  otherCities: "Other cities",
  otherCategory: "Other category",
  primaryCity: "Primary city",
  primaryDistrict: "Primary district",
  outsideCity: "Works outside the city",
  usesSubcontractors: "Uses subcontractors",
  subcontractedServices: "Subcontracted services",
  updateFrequency: "Availability updates",
  blackoutDates: "Blackout dates",
  escalationContact: "Escalation contact",
  executionContact: "Execution contact",
  pan: "PAN",
  whatsapp: "WhatsApp",
  stateCode: "State",
  accepted: "Statements accepted",
  signatoryName: "Signed by",
  signedAt: "Signed on",
  ip: "IP address",
};
/** Answers stored as codes, in the words the vendor picked them by. */
const STATE_LABEL = Object.fromEntries(INDIAN_STATES.map((s) => [s.code, s.name]));
const ANSWER_LABEL: Record<string, Record<string, string>> = {
  businessType: BUSINESS_TYPE_LABEL,
  categories: VENDOR_CATEGORY_LABEL,
  services: EXECUTION_SERVICE_LABEL,
  subcontractedServices: EXECUTION_SERVICE_LABEL,
  stateCode: STATE_LABEL,
  statesServed: STATE_LABEL,
};
const humanize = (k: string) => KEY_LABEL[k] ?? fieldLabel(k);

function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.length ? v.map((x) => show(key, x)).join(", ") : "—";
  if (typeof v === "object") {
    const parts = Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== "");
    if (key === "accepted") return `${parts.filter(([, x]) => x).length} of ${parts.length}`;
    // An address or a contact person, on one line.
    return addressLine(...parts.map(([k, x]) => show(k, x)));
  }
  const text = String(v);
  if (ANSWER_LABEL[key]?.[text]) return ANSWER_LABEL[key][text];
  if (/^\d{4}-\d\d-\d\dT/.test(text)) return fmtDate(text);
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return fmtDay(text);
  // Other stored values (on_request) read as words; IDs, codes and free text stay as typed.
  return /^[a-z]+(_[a-z]+)*$/.test(text) ? humanize(text) : text;
}

function Section({ title, data }: { title: string; data: Record<string, unknown> | null }) {
  return (
    <KCard title={title} bodyClass="px-5 divide-y divide-line">
      {data ? (
        Object.entries(data).map(([k, x]) => (
          <Row key={k} k={humanize(k)} v={<span className="break-words">{show(k, x)}</span>} />
        ))
      ) : (
        <Empty title="Not filled" />
      )}
    </KCard>
  );
}

function Documents({ v }: { v: AdminVendorDetail }) {
  return (
    <KCard title="Documents" bodyClass="divide-y divide-line">
      {v.documents.length ? (
        v.documents.map((doc) => (
          <a
            key={doc.docId}
            href={assetUrl(`/api/v1/files/${doc.fileId}`)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 px-5 py-3 text-[13px] hover:bg-canvas"
          >
            <FileText size={15} className="text-mute" aria-hidden />
            <span className="font-medium text-ink">{KYC_DOC_LABEL[doc.type]}</span>
            <span className="ml-auto text-[12px] text-mute">
              {fmtDate(doc.uploadedAt)} · {doc.status}
            </span>
          </a>
        ))
      ) : (
        <Empty title="No documents" />
      )}
    </KCard>
  );
}

/* ---------- §L checklist + KYC decision ---------- */

const LABEL: Record<string, string> = {
  pending: "Pending",
  verified: "Verified",
  rejected: "Rejected",
  partial: "Partial",
  approved: "Approved",
  clarification: "Clarification",
  no: "No",
  yes: "Yes",
};

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[12px] font-medium text-ink">{label}</div>
      <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-muted p-0.5">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => onChange(o)}
            className={cn(
              "flex-1 h-8 rounded-md text-[12px] transition-colors",
              value === o
                ? o === "rejected"
                  ? "bg-destructive text-white font-semibold"
                  : "bg-card text-ink font-semibold shadow-sm"
                : "text-mute hover:text-ink",
            )}
          >
            {LABEL[o] ?? o}
          </button>
        ))}
      </div>
    </div>
  );
}

const fromSaved = (r: VendorReview | null): VendorReviewInput => ({
  identity: r?.identity ?? "pending",
  ownership: r?.ownership ?? "pending",
  assets: r?.assets ?? "pending",
  permission: r?.permission ?? "pending",
  rateCard: r?.rateCard ?? "pending",
  siteVisitRequired: r?.siteVisitRequired ?? false,
  territoryNote: r?.territoryNote ?? "",
  remarks: r?.remarks ?? "",
  nextReviewDate: r?.nextReviewDate ?? null,
  ...(r?.reason ? { reason: r.reason } : {}),
});

function ReviewForm({ v }: { v: AdminVendorDetail }) {
  const save = useSaveVendorReview(v.vendorId);
  const decide = useKycDecision();
  const [f, setF] = useState<VendorReviewInput>(() => fromSaved(v.review));
  const [error, setError] = useState<string>();
  const set = <K extends keyof VendorReviewInput>(k: K, x: VendorReviewInput[K]) =>
    setF((cur) => ({ ...cur, [k]: x }));

  const rejected = reviewHasRejection(f);
  const missing = REQUIRED_KYC_DOCS.filter((t) => !v.documents.some((d) => d.type === t));
  const waitsFor = !v.pan
    ? "No PAN yet"
    : missing.length
      ? `Missing: ${missing.map((t) => KYC_DOC_LABEL[t]).join(", ")}`
      : undefined;
  const canApprove = v.kycStatus === "pending" && !rejected && !waitsFor;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    const p = vendorReviewInput.safeParse({
      ...f,
      ...(f.reason?.trim() ? { reason: f.reason.trim() } : { reason: undefined }),
    });
    if (!p.success) return setError(p.error.issues[0]?.message ?? "Check the form");
    save.mutate(p.data, {
      onSuccess: () => toast.success("Review saved"),
      onError: (err) => setError(err.message),
    });
    return undefined;
  }

  async function decideKyc(decision: "approve" | "reject") {
    let reason: string | undefined;
    if (decision === "reject") {
      const r = await ask({
        title: `Reject ${v.legalName}`,
        action: "Reject",
        danger: true,
        body: "The vendor sees this reason.",
      });
      if (!r) return;
      reason = r.reason;
    }
    decide.mutate(
      { id: v.vendorId, decision, ...(reason ? { reason } : {}) },
      {
        onSuccess: (r) => toast.success(`KYC ${r.kycStatus}`),
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <>
      {v.kycStatus === "pending" && (
        <KCard title="KYC decision">
          <div className="space-y-3">
            {rejected && (
              <p className="text-[12px] text-destructive">
                An item is rejected. Approve stays off until it is fixed.
              </p>
            )}
            {waitsFor && <p className="text-[12px] text-hold">{waitsFor}</p>}
            <div className="flex gap-2">
              <Btn
                variant="secondary"
                className="flex-1"
                disabled={decide.isPending}
                onClick={() => void decideKyc("reject")}
              >
                Reject
              </Btn>
              <Btn
                className="flex-1"
                disabled={!canApprove || decide.isPending}
                onClick={() => void decideKyc("approve")}
              >
                Approve
              </Btn>
            </div>
          </div>
        </KCard>
      )}
      <KCard title="Review">
        <form onSubmit={submit} className="space-y-4">
          <Segmented
            label="Identity"
            options={REVIEW_CHECKS}
            value={f.identity}
            onChange={(x) => set("identity", x)}
          />
          <Segmented
            label="Ownership / authorisation"
            options={REVIEW_CHECKS}
            value={f.ownership}
            onChange={(x) => set("ownership", x)}
          />
          <Segmented
            label="Assets"
            options={ASSET_REVIEW}
            value={f.assets}
            onChange={(x) => set("assets", x)}
          />
          <Segmented
            label="Permissions"
            options={REVIEW_CHECKS}
            value={f.permission}
            onChange={(x) => set("permission", x)}
          />
          <Segmented
            label="Rate card"
            options={RATE_CARD_REVIEW}
            value={f.rateCard}
            onChange={(x) => set("rateCard", x)}
          />
          <Segmented
            label="Site visit"
            options={["no", "yes"] as const}
            value={f.siteVisitRequired ? "yes" : "no"}
            onChange={(x) => set("siteVisitRequired", x === "yes")}
          />
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-ink">Territory note</span>
            <Input
              value={f.territoryNote}
              maxLength={500}
              onChange={(e) => set("territoryNote", e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-ink">Remarks</span>
            <Textarea
              rows={3}
              value={f.remarks}
              maxLength={2000}
              onChange={(e) => set("remarks", e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-ink">Next review</span>
            <Input
              type="date"
              value={f.nextReviewDate ?? ""}
              onChange={(e) => set("nextReviewDate", e.target.value || null)}
            />
          </label>
          {rejected && (
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-ink">Reason (rejected item)</span>
              <Textarea
                rows={2}
                value={f.reason ?? ""}
                maxLength={1000}
                onChange={(e) => set("reason", e.target.value)}
              />
            </label>
          )}
          <FormError message={error} />
          <Btn type="submit" variant="secondary" className="w-full" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save review"}
          </Btn>
          {v.review && (
            <div className="text-[12px] text-mute">Saved {fmtDate(v.review.reviewedAt)}</div>
          )}
        </form>
      </KCard>
    </>
  );
}
