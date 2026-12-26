import { useState } from "react";
import { toast } from "sonner";
import { Camera } from "lucide-react";
import {
  ISSUE_SEVERITIES,
  MAX_PROOF_BYTES,
  MIN_MONITORING_PHOTOS,
  MONITORING_CHECKS,
  MONITORING_CHECK_LABEL,
  MONITORING_OUTCOME_LABEL,
  MONITORING_STATUS_LABEL,
  PROOF_FLAG_LABEL,
  type IssueSeverity,
  type MonitoringCheck,
  type MonitoringStatus,
  type ProofFlag,
  type SwoItem,
} from "@oohrena/shared";
import { ApiError, assetUrl, photoSrc } from "@/lib/api";
import { fmtDate, selectCls } from "@/lib/format";
import { getPosition } from "@/lib/execution-api";
import {
  useInspections,
  useMonitoringActions,
  useMyInspections,
  type MonitoringView,
} from "@/lib/monitoring-api";
import { Field, FormError } from "@/components/app/AuthShell";
import { Btn, Empty, KCard, Loading, Pill, Tabs } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { Textarea } from "@/components/ui/textarea";

const tone = (s: MonitoringStatus) =>
  s === "verified" ? "verified" : s === "rejected" ? "danger" : "hold";

/** One report: status, outcome, checks, findings and photos. */
function Report({ m }: { m: MonitoringView }) {
  const s = m.latest;
  return (
    <div className="space-y-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[12px]">{m.inspectionId}</span>
        <span className="font-mono text-[12px] text-mute">{m.inventoryId}</span>
        <Pill tone={tone(m.status)}>{MONITORING_STATUS_LABEL[m.status]}</Pill>
        <Pill tone={m.outcome === "satisfactory" ? "verified" : "danger"}>
          {MONITORING_OUTCOME_LABEL[m.outcome]}
        </Pill>
        {s.severity !== "none" && <Pill tone="danger">Severity {s.severity}</Pill>}
        {s.reinspectionRequired && <Pill tone="saffron">Reinspection needed</Pill>}
      </div>
      <div>
        {s.inspectorName} · {fmtDate(s.submittedAt)}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MONITORING_CHECKS.map((k) => (
          <Pill key={k} tone={s.checks[k] ? "verified" : "danger"}>
            {MONITORING_CHECK_LABEL[k]}
          </Pill>
        ))}
        {s.flags.map((f) => (
          <Pill key={f.code} tone="danger">
            {PROOF_FLAG_LABEL[f.code as ProofFlag] ?? f.code}
            {f.detail ? ` · ${f.detail}` : ""}
          </Pill>
        ))}
      </div>
      {s.findings && <div className="text-mute">{s.findings}</div>}
      {s.reinspectionReason && (
        <div className="text-mute">Reinspection: {s.reinspectionReason}</div>
      )}
      {m.status === "rejected" && m.decisionReason && (
        <div className="text-destructive">{m.decisionReason}</div>
      )}
      <div className="flex gap-3 overflow-x-auto pb-1">
        {s.photos.map((p) => (
          <a
            key={p.fileId}
            href={assetUrl(p.url)}
            target="_blank"
            rel="noreferrer"
            className="shrink-0"
          >
            <img
              src={photoSrc(p.url, 640)}
              alt="Inspection"
              loading="lazy"
              className="h-28 w-40 object-cover rounded-lg border border-line"
            />
          </a>
        ))}
      </div>
    </div>
  );
}

/** Partner: one row per site of a monitoring work order, with the inspection form. */
export function MonitoringSites({ w }: { w: SwoItem }) {
  const q = useMyInspections(w.serviceWorkOrderId);
  if (q.isPending) return <Loading rows={1} />;
  if (q.isError) return <div className="text-destructive text-[13px]">{q.error.message}</div>;
  const by = new Map(q.data.map((m) => [m.inventoryId, m]));
  return (
    <div className="space-y-3">
      {w.inventoryIds.map((inv) => {
        const m = by.get(inv);
        const canSend =
          (w.status === "in_progress" && (!m || m.status === "rejected")) ||
          (w.status === "completed" && m?.status === "rejected");
        return (
          <div key={inv} className="rounded-lg border border-line p-3 space-y-2">
            {m ? <Report m={m} /> : <div className="font-mono text-[12px]">{inv}</div>}
            {canSend && (
              <InspectionForm swoId={w.serviceWorkOrderId} inventoryId={inv} resend={!!m} />
            )}
          </div>
        );
      })}
    </div>
  );
}

type Errs = Partial<
  Record<"photos" | "findings" | "reinspectionReason" | "inspectorName", string[]>
>;

function InspectionForm({
  swoId,
  inventoryId,
  resend,
}: {
  swoId: string;
  inventoryId: string;
  resend: boolean;
}) {
  const act = useMonitoringActions();
  const [open, setOpen] = useState(false);
  const [checks, setChecks] = useState<Record<MonitoringCheck, boolean>>(
    Object.fromEntries(MONITORING_CHECKS.map((k) => [k, true])) as Record<MonitoringCheck, boolean>,
  );
  const [severity, setSeverity] = useState<IssueSeverity>("none");
  const [findings, setFindings] = useState("");
  const [reinspect, setReinspect] = useState(false);
  const [reinspectWhy, setReinspectWhy] = useState("");
  const [name, setName] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [withGps, setWithGps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ message?: string | undefined; fields: Errs }>({ fields: {} });
  const key = `${swoId}-${inventoryId}`;

  if (!open)
    return (
      <Btn variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Camera size={13} />
        {resend ? "Resend inspection" : "Add inspection"}
      </Btn>
    );

  async function send() {
    const fields: Errs = {};
    if (photos.length < MIN_MONITORING_PHOTOS)
      fields.photos = [
        `Add at least ${MIN_MONITORING_PHOTOS} photos (wide and close; night if lit)`,
      ];
    if (photos.some((p) => p.size > MAX_PROOF_BYTES))
      fields.photos = ["Each photo must be 25 MB or smaller"];
    const problem = severity !== "none" || MONITORING_CHECKS.some((k) => !checks[k]);
    if (problem && findings.trim().length < 10)
      fields.findings = ["Describe what you found (at least 10 characters)"];
    if (reinspect && reinspectWhy.trim().length < 5)
      fields.reinspectionReason = ["Say why a reinspection is needed"];
    if (name.trim().length < 2) fields.inspectorName = ["Enter the inspector's name"];
    if (Object.keys(fields).length) return setErr({ fields });
    setErr({ fields: {} });
    setBusy(true);
    const pos = withGps ? await getPosition() : undefined;
    if (withGps && !pos)
      toast.message("Location not available — the report will say “Location not captured”.");
    act.submit.mutate(
      {
        swoId,
        inventoryId,
        photos,
        checks,
        severity,
        findings: findings.trim() || undefined,
        reinspectionRequired: reinspect,
        reinspectionReason: reinspect ? reinspectWhy.trim() : undefined,
        inspectorName: name.trim(),
        ...(pos ?? {}),
      },
      {
        onSuccess: (m) => {
          toast.success(`Inspection ${m.inspectionId} sent for review`);
          setOpen(false);
        },
        onError: (e) =>
          setErr({ message: e.message, fields: e instanceof ApiError ? e.fieldErrors : {} }),
        onSettled: () => setBusy(false),
      },
    );
    return undefined;
  }

  return (
    <div className="rounded-lg border border-line p-3 space-y-3 text-[13px]">
      <FormError message={err.message} />
      <div className="space-y-1.5">
        <label htmlFor={`${key}-photos`} className="text-ink block">
          Photos: wide, close, night if lit (2–10)
        </label>
        <input
          id={`${key}-photos`}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="block w-full text-[12px]"
          onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, 10))}
        />
        {photos.length > 0 && <div className="text-[12px] text-mute">{photos.length} selected</div>}
        {err.fields.photos?.[0] && (
          <p className="text-[12px] text-destructive">{err.fields.photos[0]}</p>
        )}
      </div>
      <div className="grid gap-1.5">
        {MONITORING_CHECKS.map((k) => (
          <label key={k} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={checks[k]}
              disabled={busy}
              onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })}
            />
            {MONITORING_CHECK_LABEL[k]}
          </label>
        ))}
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${key}-sev`} className="text-ink block">
          Issue severity
        </label>
        <select
          id={`${key}-sev`}
          className={selectCls}
          value={severity}
          disabled={busy}
          onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
        >
          {ISSUE_SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {s === "none" ? "No issue" : s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${key}-findings`} className="text-ink block">
          Findings
        </label>
        <Textarea
          id={`${key}-findings`}
          value={findings}
          disabled={busy}
          onChange={(e) => setFindings(e.target.value)}
        />
        {err.fields.findings?.[0] && (
          <p className="text-[12px] text-destructive">{err.fields.findings[0]}</p>
        )}
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={reinspect}
          disabled={busy}
          onChange={(e) => setReinspect(e.target.checked)}
        />
        Reinspection needed
      </label>
      {reinspect && (
        <Field
          id={`${key}-why`}
          label="Why"
          value={reinspectWhy}
          error={err.fields.reinspectionReason?.[0]}
          onChange={(e) => setReinspectWhy(e.target.value)}
        />
      )}
      <Field
        id={`${key}-name`}
        label="Inspector name"
        value={name}
        error={err.fields.inspectorName?.[0]}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-[12px] text-mute flex items-center gap-1">
          <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} />
          attach location
        </label>
        <span className="ml-auto flex gap-2">
          <Btn variant="ghost" size="sm" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Btn>
          <Btn variant="dark" size="sm" disabled={busy} onClick={() => void send()}>
            Send
          </Btn>
        </span>
      </div>
    </div>
  );
}

const VIEWS = [
  { id: "submitted", label: "To review" },
  { id: "rejected", label: "Sent back" },
  { id: "verified", label: "Verified" },
] as const;

/** Admin/Ops (Monitoring Manager): Layer 3 reports to verify or send back. */
export function AdminMonitoring() {
  const [view, setView] = useState<MonitoringStatus>("submitted");
  const q = useInspections(view);
  const act = useMonitoringActions();

  const decide = async (m: MonitoringView, decision: "verify" | "reject") => {
    let reason: string | undefined;
    if (decision === "reject" || m.latest.flags.length > 0) {
      const r = await ask({
        title: decision === "reject" ? "Send back inspection" : "Verify flagged inspection",
        action: decision === "reject" ? "Send back" : "Verify",
        danger: decision === "reject",
        body: decision === "reject" ? "The monitoring partner sees this reason." : undefined,
      });
      if (!r) return;
      reason = r.reason;
    }
    act.decide.mutate(
      { id: m.inspectionId, decision, reason },
      {
        onSuccess: () =>
          toast.success(
            decision === "verify" ? `${m.inspectionId} verified` : `${m.inspectionId} sent back`,
          ),
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <KCard title="Inspections" bodyClass="divide-y divide-line">
      <div className="px-5 py-3">
        <Tabs value={view} onChange={setView} tabs={VIEWS} />
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Empty title="Couldn't load inspections" />
      ) : !q.data.length ? (
        <Empty title="No inspections here" />
      ) : (
        q.data.map((m) => (
          <div key={m.inspectionId} className="p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-[12px] text-mute">
                {m.serviceWorkOrderId} · {m.bookingId} · partner {m.vendorId}
              </span>
              {m.bookingCancelled && <Pill tone="danger">Booking cancelled</Pill>}
            </div>
            <Report m={m} />
            {m.status === "submitted" && (
              <div className="flex gap-2">
                <Btn
                  needs="monitoring.decide"
                  variant="secondary"
                  size="sm"
                  disabled={act.decide.isPending}
                  onClick={() => void decide(m, "reject")}
                >
                  Send back…
                </Btn>
                <Btn
                  needs="monitoring.decide"
                  variant="dark"
                  size="sm"
                  disabled={act.decide.isPending}
                  onClick={() => void decide(m, "verify")}
                >
                  Verify
                </Btn>
              </div>
            )}
          </div>
        ))
      )}
    </KCard>
  );
}
