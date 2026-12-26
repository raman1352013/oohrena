import { useState } from "react";
import { toast } from "sonner";
import { Camera } from "lucide-react";
import {
  ALL_CLEAR_CHECKS,
  ALL_CLEAR_CHECK_LABEL,
  ALL_CLEAR_DEADLINE_KIND_LABEL,
  ALL_CLEAR_DEADLINE_OPEN,
  ALL_CLEAR_STATUS_LABEL,
  MAX_PROOF_BYTES,
  PROOF_FLAG_LABEL,
  dayMs,
  fromDay,
  toDay,
  todayIST,
  type AllClearCheck,
  type AllClearStatus,
  type ProofFlag,
} from "@oohrena/shared";
import { ApiError, assetUrl, photoSrc } from "@/lib/api";
import { fmtDate, fmtDay } from "@/lib/format";
import { getPosition } from "@/lib/execution-api";
import { useAllClearActions, useAllClears, type AllClearView } from "@/lib/all-clear-api";
import { Field, FormError } from "@/components/app/AuthShell";
import { Btn, Empty, KCard, Loading, Pill, Tabs } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { Textarea } from "@/components/ui/textarea";

type Audience = "vendor" | "staff";

const tone = (s: AllClearStatus) =>
  s === "verified"
    ? "verified"
    : s === "submitted"
      ? "hold"
      : s === "due" || s === "cancelled"
        ? "neutral"
        : "danger";

const OPEN: AllClearStatus[] = ["due", "overdue", "escalated", "rejected"];

/** Vendor: the All Clear tasks this organisation must answer. */
export function VendorAllClear() {
  const q = useAllClears();
  const open = q.data?.filter((t) => OPEN.includes(t.status)) ?? [];
  const sent = q.data?.filter((t) => !OPEN.includes(t.status) && t.submissions > 0) ?? [];
  return (
    <>
      <KCard
        title="All Clear"
        bodyClass="divide-y divide-line"
        right={open.length ? <Pill tone="saffron">{open.length} to send</Pill> : undefined}
      >
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <Empty title="Couldn't load All Clear tasks" />
        ) : !open.length ? (
          <Empty title="No All Clear due" />
        ) : (
          open.map((t) => <AllClearRow key={t.allClearId} t={t} audience="vendor" />)
        )}
      </KCard>
      {sent.length > 0 && (
        <KCard title="Sent" bodyClass="divide-y divide-line">
          {sent.map((t) => (
            <AllClearRow key={t.allClearId} t={t} audience="vendor" />
          ))}
        </KCard>
      )}
    </>
  );
}

const ADMIN_VIEWS = [
  { id: "submitted", label: "To review" },
  { id: "late", label: "Overdue" },
  { id: "due", label: "Due" },
  { id: "all", label: "All" },
] as const;
type AdminView = (typeof ADMIN_VIEWS)[number]["id"];

/** Admin / Ops (Monitoring Manager): review submitted reports and follow up overdue ones. */
export function AdminAllClear({ show }: { show?: string | undefined } = {}) {
  const [view, setView] = useState<AdminView>(show === "late" ? "late" : "submitted");
  const q = useAllClears();
  const rows = (q.data ?? []).filter((t) =>
    view === "all"
      ? true
      : view === "late"
        ? t.status === "overdue" || t.status === "escalated"
        : view === "due"
          ? t.status === "due" || t.status === "rejected"
          : t.status === "submitted",
  );
  const n = (v: AdminView) =>
    (q.data ?? []).filter((t) =>
      v === "late"
        ? t.status === "overdue" || t.status === "escalated"
        : v === "submitted"
          ? t.status === "submitted"
          : false,
    ).length;
  return (
    <KCard title="Reports" bodyClass="divide-y divide-line">
      <div className="px-5 py-3">
        <Tabs
          value={view}
          onChange={setView}
          tabs={ADMIN_VIEWS.map((v) => ({ id: v.id, label: v.label, n: n(v.id) || undefined }))}
        />
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Empty title="Couldn't load All Clear" />
      ) : !rows.length ? (
        <Empty title="No All Clear here" />
      ) : (
        rows.map((t) => <AllClearRow key={t.allClearId} t={t} audience="staff" />)
      )}
    </KCard>
  );
}

function AllClearRow({ t, audience }: { t: AllClearView; audience: Audience }) {
  const act = useAllClearActions();
  const [open, setOpen] = useState(false);
  const canSend = OPEN.includes(t.status);
  const s = t.latest;

  const decide = async (decision: "verify" | "reject") => {
    const concerns = !!s && (ALL_CLEAR_CHECKS.some((k) => !s.checks[k]) || s.flags.length > 0);
    let reason: string | undefined;
    if (decision === "reject" || concerns) {
      const r = await ask({
        title: decision === "reject" ? "Send back All Clear" : "Verify with concerns",
        action: decision === "reject" ? "Send back" : "Verify",
        danger: decision === "reject",
        body: decision === "reject" ? "The vendor sees this reason." : undefined,
      });
      if (!r) return;
      reason = r.reason;
    }
    act.decide.mutate(
      { id: t.allClearId, decision, reason },
      {
        onSuccess: () =>
          toast.success(
            decision === "verify" ? `${t.allClearId} verified` : `${t.allClearId} sent back`,
          ),
        onError: (e) => toast.error(e.message),
      },
    );
  };

  /** D-07: Admin/Ops move the deadline later; the API decides extension vs Admin-only override. */
  const changeDeadline = async () => {
    const earliest = fromDay(Math.max(toDay(t.dueDate) + dayMs, toDay(todayIST())));
    const r = await ask({
      title: `Change deadline · ${t.allClearId}`,
      action: "Save deadline",
      body: "Admin or Ops can give an extension within the limit; beyond it only Admin can (an override). The vendor sees the new date and the reason.",
      date: { label: "New due date", min: earliest, value: earliest },
    });
    if (!r) return;
    act.deadline.mutate(
      { id: t.allClearId, dueDate: r.date, reason: r.reason },
      {
        onSuccess: (d) => toast.success(`${t.allClearId} now due ${fmtDay(d.dueDate)}`),
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <div className="p-5 space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-[12px]">{t.allClearId}</span>
        <span className="font-semibold">{t.inventoryTitle ?? t.inventoryId}</span>
        <span className="font-mono text-[12px] text-mute">
          {t.inventoryId} · {t.campaignId}
          {audience === "staff" ? ` · ${t.responsibleVendorId ?? "owner not on OOHRENA"}` : ""}
        </span>
        <Pill tone={tone(t.status)}>{ALL_CLEAR_STATUS_LABEL[t.status]}</Pill>
        {t.wasLate && t.status !== "overdue" && t.status !== "escalated" && (
          <Pill tone="danger">Late</Pill>
        )}
        <span className="text-mute">
          {t.installedOn ? `installed ${fmtDay(t.installedOn)} · ` : ""}due {fmtDay(t.dueDate)}
        </span>
        {t.issueId && <span className="font-mono text-[12px] text-destructive">{t.issueId}</span>}
        {audience === "staff" && ALL_CLEAR_DEADLINE_OPEN.includes(t.status) && (
          <Btn
            needs="allclear.decide"
            variant="ghost"
            size="sm"
            disabled={act.deadline.isPending}
            onClick={() => void changeDeadline()}
          >
            Change deadline…
          </Btn>
        )}
        {canSend && !open && (
          <Btn
            needs="allclear.submit"
            variant="secondary"
            size="sm"
            className="ml-auto"
            onClick={() => setOpen(true)}
          >
            <Camera size={13} />
            {audience === "staff"
              ? "Record for owner"
              : t.status === "rejected"
                ? "Resend"
                : "Send All Clear"}
          </Btn>
        )}
      </div>
      {t.status === "rejected" && t.decisionReason && (
        <div className="text-destructive">{t.decisionReason}</div>
      )}
      {t.deadlineChanges.length > 0 && (
        <div className="space-y-0.5 text-[12px] text-mute">
          {t.deadlineChanges.map((c) => (
            <div key={c.at}>
              {ALL_CLEAR_DEADLINE_KIND_LABEL[c.kind]}: {c.fromDue} → {c.toDue} · {c.reason}
              {c.by ? ` · ${c.by}` : ""} · {fmtDate(c.at)}
            </div>
          ))}
        </div>
      )}
      {s && (
        <div className="space-y-2">
          <div>
            {s.declarantName}
            {s.basis === "admin_on_behalf"
              ? ` · recorded by OOHRENA: ${s.onBehalfReason ?? ""}`
              : ""}{" "}
            · {fmtDate(s.submittedAt)}
            {s.late ? " · late" : ""}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ALL_CLEAR_CHECKS.map((k) => (
              <Pill key={k} tone={s.checks[k] ? "verified" : "danger"}>
                {ALL_CLEAR_CHECK_LABEL[k]}
              </Pill>
            ))}
            {s.flags.map((f) => (
              <Pill key={f.code} tone="danger">
                {PROOF_FLAG_LABEL[f.code as ProofFlag] ?? f.code}
                {f.detail ? ` · ${f.detail}` : ""}
              </Pill>
            ))}
          </div>
          {s.remarks && <div className="text-mute">{s.remarks}</div>}
          <div className="flex gap-3 overflow-x-auto pb-1">
            {s.photos.map((p) =>
              p.url ? (
                <a
                  key={p.fileId}
                  href={assetUrl(p.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0"
                >
                  <img
                    src={photoSrc(p.url, 640)}
                    alt="All Clear site"
                    loading="lazy"
                    className="h-32 w-48 object-cover rounded-lg border border-line"
                  />
                </a>
              ) : null,
            )}
          </div>
        </div>
      )}
      {audience === "staff" && t.status === "submitted" && (
        <div className="flex gap-2">
          <Btn
            needs="allclear.decide"
            variant="secondary"
            size="sm"
            disabled={act.decide.isPending}
            onClick={() => void decide("reject")}
          >
            Send back…
          </Btn>
          <Btn
            needs="allclear.decide"
            variant="dark"
            size="sm"
            disabled={act.decide.isPending}
            onClick={() => void decide("verify")}
          >
            Verify
          </Btn>
        </div>
      )}
      {open && canSend && <SendForm t={t} audience={audience} onClose={() => setOpen(false)} />}
    </div>
  );
}

type Errs = Partial<
  Record<"photos" | "declarantName" | "remarks" | "onBehalfReason" | "declaration", string[]>
>;

function SendForm({
  t,
  audience,
  onClose,
}: {
  t: AllClearView;
  audience: Audience;
  onClose: () => void;
}) {
  const act = useAllClearActions();
  const [checks, setChecks] = useState<Record<AllClearCheck, boolean>>(
    // Owner decision D18 (18 Dec 2026): nothing pre-ticked — the sender ticks each item they checked at the site.
    Object.fromEntries(ALL_CLEAR_CHECKS.map((k) => [k, false])) as Record<AllClearCheck, boolean>,
  );
  const [photos, setPhotos] = useState<File[]>([]);
  const [name, setName] = useState("");
  const [remarks, setRemarks] = useState("");
  const [onBehalf, setOnBehalf] = useState("");
  const [declared, setDeclared] = useState(false);
  const [withGps, setWithGps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ message?: string | undefined; fields: Errs }>({ fields: {} });
  const id = t.allClearId;
  // A field's error goes away as soon as it is fixed, not only on the next Send (local test 18 Dec).
  const fix = (k: keyof Errs) =>
    setErr((e) => {
      if (!e.fields[k]) return e;
      const fields = { ...e.fields };
      delete fields[k];
      return { ...e, fields };
    });

  async function send() {
    const fields: Errs = {};
    if (!photos.length) fields.photos = ["Add a photo taken at the site today"];
    if (photos.some((p) => p.size > MAX_PROOF_BYTES))
      fields.photos = ["Each photo must be 25 MB or smaller"];
    if (name.trim().length < 2) fields.declarantName = ["Enter your name"];
    if (ALL_CLEAR_CHECKS.some((k) => !checks[k]) && remarks.trim().length < 10)
      fields.remarks = [
        "Tick every item you checked at the site, or describe the problem (at least 10 characters)",
      ];
    if (audience === "staff" && onBehalf.trim().length < 5)
      fields.onBehalfReason = ["Give a reason (at least 5 characters)"];
    if (!declared) fields.declaration = ["Confirm the declaration"];
    if (Object.keys(fields).length) return setErr({ fields });
    setErr({ fields: {} });
    setBusy(true);
    const pos = withGps ? await getPosition() : undefined;
    if (withGps && !pos)
      toast.message("Location not available — the report will say “Location not captured”.");
    act.submit.mutate(
      {
        id,
        photos,
        checks,
        declarantName: name.trim(),
        remarks: remarks.trim() || undefined,
        onBehalfReason: audience === "staff" ? onBehalf.trim() : undefined,
        ...(pos ?? {}),
      },
      {
        onSuccess: () => {
          toast.success(`All Clear ${id} sent for review`);
          onClose();
        },
        onError: (e) =>
          setErr({ message: e.message, fields: e instanceof ApiError ? e.fieldErrors : {} }),
        onSettled: () => setBusy(false),
      },
    );
    return undefined;
  }

  return (
    <div className="rounded-lg border border-line p-3 space-y-3">
      <FormError message={err.message} />
      <div className="space-y-1.5">
        <label htmlFor={`${id}-photos`} className="text-[13px] text-ink block">
          Fresh site photos (up to 10)
        </label>
        <input
          id={`${id}-photos`}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="block w-full text-[12px]"
          onChange={(e) => {
            setPhotos(Array.from(e.target.files ?? []).slice(0, 10));
            fix("photos");
          }}
        />
        {photos.length > 0 && <div className="text-[12px] text-mute">{photos.length} selected</div>}
        {err.fields.photos?.[0] && (
          <p className="text-[12px] text-destructive">{err.fields.photos[0]}</p>
        )}
      </div>
      <div className="grid gap-1.5">
        <p className="text-[12px] text-mute">Tick each item you checked at the site.</p>
        {ALL_CLEAR_CHECKS.map((k) => (
          <label key={k} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={checks[k]}
              disabled={busy}
              onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })}
            />
            {ALL_CLEAR_CHECK_LABEL[k]}
          </label>
        ))}
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-remarks`} className="text-[13px] text-ink block">
          Remarks
        </label>
        <Textarea
          id={`${id}-remarks`}
          value={remarks}
          disabled={busy}
          onChange={(e) => {
            setRemarks(e.target.value);
            fix("remarks");
          }}
        />
        {err.fields.remarks?.[0] && (
          <p className="text-[12px] text-destructive">{err.fields.remarks[0]}</p>
        )}
      </div>
      <Field
        id={`${id}-name`}
        label={audience === "staff" ? "Owner's name" : "Your name"}
        value={name}
        error={err.fields.declarantName?.[0]}
        onChange={(e) => {
          setName(e.target.value);
          fix("declarantName");
        }}
      />
      {audience === "staff" && (
        <Field
          id={`${id}-behalf`}
          label="Reason for recording (owner not on OOHRENA)"
          value={onBehalf}
          error={err.fields.onBehalfReason?.[0]}
          onChange={(e) => {
            setOnBehalf(e.target.value);
            fix("onBehalfReason");
          }}
        />
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={declared}
          disabled={busy}
          onChange={(e) => {
            setDeclared(e.target.checked);
            fix("declaration");
          }}
        />
        These photos were taken at the site after installation and the checklist is true.
      </label>
      {err.fields.declaration?.[0] && (
        <p className="text-[12px] text-destructive">{err.fields.declaration[0]}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-[12px] text-mute flex items-center gap-1">
          <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} />
          attach location
        </label>
        <span className="ml-auto flex gap-2">
          <Btn variant="ghost" size="sm" disabled={busy} onClick={onClose}>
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
