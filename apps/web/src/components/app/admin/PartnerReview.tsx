import { useState } from "react";
import { toast } from "sonner";
import {
  EXECUTION_WORK_LABEL,
  PARTNER_APP_STATUS_LABEL,
  PARTNER_APP_TRANSITIONS,
  PARTNER_CATEGORY_LABEL,
  PARTNER_CHECK_LABEL,
  PARTNER_CHECKS,
  PARTNER_DOC_LABEL,
  PRINT_MATERIAL_LABEL,
  RATE_UNIT_LABEL,
  can,
  type PartnerAppStatus,
  type PartnerApplicationItem,
  type PartnerCheck,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Pill, Row, Tabs } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { PARTNER_TONE } from "@/components/app/vendor/PartnerApplications";
import { assetUrl } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { fmtDate, inr } from "@/lib/format";
import { usePartnerCheck, usePartnerDecision, usePartnerQueue } from "@/lib/partners-api";

const QUEUE: { id: PartnerAppStatus | "all"; label: string }[] = [
  { id: "submitted", label: "Submitted" },
  { id: "under_review", label: "Under review" },
  { id: "documents_required", label: "Documents required" },
  { id: "approved", label: "Approved" },
  { id: "active", label: "Active" },
  { id: "all", label: "All" },
];

/** Decisions that need a reason (rule 7). */
const NEEDS_REASON: PartnerAppStatus[] = [
  "documents_required",
  "rejected",
  "suspended",
  "deactivated",
];
const ADMIN_ONLY: PartnerAppStatus[] = [
  "approved",
  "rejected",
  "active",
  "suspended",
  "deactivated",
];
const ACTION_LABEL: Partial<Record<PartnerAppStatus, string>> = {
  under_review: "Start review",
  documents_required: "Ask for documents",
  approved: "Approve",
  rejected: "Reject",
  active: "Activate",
  suspended: "Suspend",
  deactivated: "Deactivate",
};

/** Official Partner applications: verify each category separately, then approve and activate. */
export function PartnerReview() {
  const [status, setStatus] = useState<PartnerAppStatus | "all">("submitted");
  const q = usePartnerQueue(status === "all" ? undefined : status);
  const [open, setOpen] = useState<string>();

  return (
    <div className="space-y-4">
      <Tabs
        tabs={QUEUE}
        value={status}
        onChange={(s) => {
          setStatus(s);
          setOpen(undefined);
        }}
      />
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <div className="text-destructive text-[13px]">{q.error.message}</div>
      ) : q.data.length === 0 ? (
        <Empty title="No applications" />
      ) : (
        q.data.map((a) => (
          <KCard
            key={a.applicationId}
            title={
              <button
                type="button"
                className="text-left"
                onClick={() => setOpen(open === a.applicationId ? undefined : a.applicationId)}
              >
                {a.vendorName} · {PARTNER_CATEGORY_LABEL[a.category]}
              </button>
            }
            right={<Pill tone={PARTNER_TONE[a.status]}>{PARTNER_APP_STATUS_LABEL[a.status]}</Pill>}
          >
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-mute">
              <span>{a.applicationId}</span>
              <span>{a.vendorId}</span>
              <span>KYC {a.vendorKycStatus}</span>
              {a.submittedAt && <span>Submitted {fmtDate(a.submittedAt)}</span>}
            </div>
            {open === a.applicationId ? (
              <Detail a={a} />
            ) : (
              <Btn
                size="sm"
                variant="ghost"
                className="mt-2 -ml-3"
                onClick={() => setOpen(a.applicationId)}
              >
                Open
              </Btn>
            )}
          </KCard>
        ))
      )}
    </div>
  );
}

function capabilityRows(a: PartnerApplicationItem): [string, string][] {
  const c = a.capability;
  if (!c) return [];
  const yes = (v: boolean) => (v ? "Yes" : "No");
  const list = (v: readonly string[], labels?: Record<string, string>) =>
    v.map((x) => labels?.[x] ?? x).join(", ");
  switch (c.category) {
    case "printing":
      return [
        ["Facility", `${c.facilityAddress}, ${c.facilityCity}`],
        ["Machines", c.machines],
        ["Max width", `${c.maxPrintWidthFt} ft`],
        ["Materials", list(c.materials, PRINT_MATERIAL_LABEL)],
        ["Daily capacity", `${c.dailyCapacitySqft} sq ft`],
        ["Turnaround", `${c.turnaroundH} h`],
        ["In-house QC", yes(c.inHouseQc)],
        ["Cities", list(c.citiesDelivered)],
      ];
    case "execution":
      return [
        ["Work", list(c.work, EXECUTION_WORK_LABEL)],
        ["Team", String(c.teamSize)],
        ["Sites per day", String(c.sitesPerDay)],
        ["Max height", `${c.maxHeightFt} ft`],
        ["Equipment", c.equipment],
        ["Safety gear", yes(c.safetyGear)],
        ["Turnaround", `${c.turnaroundH} h`],
        ["Cities", list(c.citiesCovered)],
      ];
    case "monitoring":
      return [
        ["Staff", String(c.monitorsCount)],
        ["Visits per day", String(c.visitsPerDay)],
        ["GPS camera", yes(c.gpsCamera)],
        ["Night checks", yes(c.nightChecks)],
        ["Turnaround", `${c.turnaroundH} h`],
        ["Independent of installation", yes(c.independenceDeclared)],
        ["Cities", list(c.citiesCovered)],
      ];
  }
}

function Detail({ a }: { a: PartnerApplicationItem }) {
  const role = useSession().data?.role;
  const canReview = !!role && can(role, "partners.review");
  const isAdmin = !!role && can(role, "partners.approve");
  const check = usePartnerCheck();
  const decide = usePartnerDecision();

  async function record(c: PartnerCheck, result: "verified" | "rejected") {
    let note: string | undefined;
    if (result === "rejected") {
      const r = await ask({
        title: `Reject ${PARTNER_CHECK_LABEL[c]}`,
        action: "Reject",
        danger: true,
      });
      if (!r) return;
      note = r.reason;
    }
    check.mutate(
      { id: a.applicationId, check: c, result, ...(note ? { note } : {}) },
      { onError: (e) => toast.error(e.message) },
    );
  }

  async function move(to: PartnerAppStatus) {
    let reason: string | undefined;
    if (NEEDS_REASON.includes(to)) {
      const r = await ask({
        title: `${ACTION_LABEL[to]}: ${a.vendorName}`,
        action: ACTION_LABEL[to] ?? "Save",
        danger: to !== "documents_required",
      });
      if (!r) return;
      reason = r.reason;
    }
    decide.mutate(
      { id: a.applicationId, to: to as never, ...(reason ? { reason } : {}) },
      {
        onSuccess: () => toast.success(`${a.applicationId}: ${PARTNER_APP_STATUS_LABEL[to]}`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  const next = PARTNER_APP_TRANSITIONS[a.status].filter(
    (s) => s !== "submitted" && (isAdmin || (canReview && !ADMIN_ONLY.includes(s))),
  );

  return (
    <div className="space-y-5 mt-4">
      <div className="space-y-1">
        <h3 className="font-semibold text-[14px] text-ink">Capability</h3>
        {capabilityRows(a).map(([k, v]) => (
          <Row key={k} k={k} v={v} />
        ))}
      </div>

      <div className="space-y-1">
        <h3 className="font-semibold text-[14px] text-ink">Rate card v{a.rateCardVersion}</h3>
        {a.rateCard.map((l) => (
          <Row
            key={`${l.item}-${l.unit}`}
            k={l.item}
            v={`${inr(l.rate)} ${RATE_UNIT_LABEL[l.unit]} · GST ${l.gstPct}%`}
          />
        ))}
      </div>

      <div className="space-y-1">
        <h3 className="font-semibold text-[14px] text-ink">Documents</h3>
        {a.documents.length === 0 ? (
          <Empty title="No documents" />
        ) : (
          a.documents.map((d) => (
            <Row
              key={d.docId}
              k={PARTNER_DOC_LABEL[d.type]}
              v={
                <a
                  className="text-navy underline"
                  href={assetUrl(`/api/v1/files/${d.fileId}`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {fmtDate(d.uploadedAt)}
                </a>
              }
            />
          ))
        )}
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold text-[14px] text-ink">Checks</h3>
        {PARTNER_CHECKS.map((c) => {
          const v = a.checks[c];
          return (
            <div key={c} className="flex flex-wrap items-center gap-2">
              <span className="w-24 text-ink">{PARTNER_CHECK_LABEL[c]}</span>
              <Pill
                tone={
                  v.result === "verified"
                    ? "verified"
                    : v.result === "rejected"
                      ? "danger"
                      : "neutral"
                }
              >
                {v.result}
              </Pill>
              {v.note && <span className="text-[12px] text-mute">{v.note}</span>}
              {canReview && a.status === "under_review" && (
                <span className="ml-auto flex gap-1.5">
                  <Btn
                    size="sm"
                    variant="secondary"
                    disabled={check.isPending}
                    onClick={() => void record(c, "verified")}
                  >
                    Verify
                  </Btn>
                  <Btn
                    size="sm"
                    variant="danger"
                    disabled={check.isPending}
                    onClick={() => void record(c, "rejected")}
                  >
                    Reject
                  </Btn>
                </span>
              )}
            </div>
          );
        })}
      </div>

      {next.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          {next.map((s) => (
            <Btn
              key={s}
              size="sm"
              variant={
                s === "approved" || s === "active" || s === "under_review"
                  ? "primary"
                  : s === "documents_required"
                    ? "secondary"
                    : "danger"
              }
              disabled={decide.isPending}
              onClick={() => void move(s)}
            >
              {ACTION_LABEL[s]}
            </Btn>
          ))}
        </div>
      )}

      <div className="space-y-1 text-[12px] text-mute">
        {a.history.map((h, i) => (
          <div key={i}>
            {fmtDate(h.at)} · {PARTNER_APP_STATUS_LABEL[h.to]}
            {h.reason ? ` · ${h.reason}` : ""}
          </div>
        ))}
      </div>
    </div>
  );
}
