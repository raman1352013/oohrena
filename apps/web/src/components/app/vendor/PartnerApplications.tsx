import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Upload } from "lucide-react";
import {
  EXECUTION_WORK,
  EXECUTION_WORK_LABEL,
  PARTNER_APP_EDITABLE,
  PARTNER_APP_STATUS_LABEL,
  PARTNER_CATEGORIES,
  PARTNER_CATEGORY_LABEL,
  PARTNER_CHECK_LABEL,
  PARTNER_CHECKS,
  PARTNER_DOC_LABEL,
  PARTNER_DOC_TYPES,
  PARTNER_REQUIRED_DOCS,
  PRINT_MATERIALS,
  PRINT_MATERIAL_LABEL,
  RATE_UNITS,
  RATE_UNIT_LABEL,
  partnerApplicationGaps,
  partnerCapabilityInput,
  rateCardLineInput,
  type PartnerAppStatus,
  type PartnerApplicationItem,
  type PartnerCategory,
  type PartnerDocType,
  type RateCardLineInput,
  type RateUnit,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Notice, Pill } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { Label } from "@/components/ui/label";
import { assetUrl } from "@/lib/api";
import { fmtDate, inr, selectCls } from "@/lib/format";
import {
  useMyPartnerApplications,
  useSavePartnerApplication,
  useStartPartnerApplication,
  useSubmitPartnerApplication,
  useUploadPartnerDoc,
} from "@/lib/partners-api";
import { cn } from "@/lib/utils";
import { PartnerRates } from "@/components/app/vendor/PartnerNetworkVendor";

export const PARTNER_TONE: Record<
  PartnerAppStatus,
  "neutral" | "hold" | "saffron" | "verified" | "danger" | "navy"
> = {
  draft: "neutral",
  submitted: "saffron",
  under_review: "saffron",
  documents_required: "hold",
  approved: "navy",
  rejected: "danger",
  active: "verified",
  suspended: "danger",
  deactivated: "neutral",
};

/** Official Partner programme: one application per category, built on top of the vendor account. */
export function PartnerApplications({ kycApproved }: { kycApproved: boolean }) {
  const list = useMyPartnerApplications();
  const start = useStartPartnerApplication();

  if (list.isPending) return <Loading />;
  if (list.isError) return <div className="text-destructive text-[13px]">{list.error.message}</div>;

  const latest = (c: PartnerCategory) => list.data.find((a) => a.category === c);

  return (
    <div className="space-y-5">
      {!kycApproved && (
        <Notice tone="hold">KYC must be approved before any category can be approved.</Notice>
      )}
      {PARTNER_CATEGORIES.map((c) => {
        const a = latest(c);
        const closed = !a || a.status === "rejected" || a.status === "deactivated";
        return (
          <KCard
            key={c}
            title={PARTNER_CATEGORY_LABEL[c]}
            right={
              <>
                {a && (
                  <Pill tone={PARTNER_TONE[a.status]}>{PARTNER_APP_STATUS_LABEL[a.status]}</Pill>
                )}
                {closed && (
                  <Btn
                    size="sm"
                    variant={a ? "secondary" : "primary"}
                    loading={start.isPending && start.variables === c}
                    onClick={() => start.mutate(c, { onError: (e) => toast.error(e.message) })}
                  >
                    <Plus size={15} />
                    Apply
                  </Btn>
                )}
              </>
            }
          >
            {a ? <Application a={a} /> : <Empty title="No application" />}
          </KCard>
        );
      })}
    </div>
  );
}

function Application({ a }: { a: PartnerApplicationItem }) {
  const editable = PARTNER_APP_EDITABLE.includes(a.status);
  const submit = useSubmitPartnerApplication();
  const gaps = partnerApplicationGaps(a);
  const last = a.history[a.history.length - 1];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-mute">
        <span>{a.applicationId}</span>
        {a.submittedAt && <span>Submitted {fmtDate(a.submittedAt)}</span>}
        {a.activatedAt && <span>Active since {fmtDate(a.activatedAt)}</span>}
      </div>
      {last?.reason &&
        (a.status === "documents_required" ||
          a.status === "rejected" ||
          a.status === "suspended") && <Notice tone="hold">{last.reason}</Notice>}

      {a.status !== "draft" && (
        <div className="flex flex-wrap gap-2">
          {PARTNER_CHECKS.map((c) => (
            <Pill
              key={c}
              tone={
                a.checks[c].result === "verified"
                  ? "verified"
                  : a.checks[c].result === "rejected"
                    ? "danger"
                    : "neutral"
              }
            >
              {PARTNER_CHECK_LABEL[c]}: {a.checks[c].result}
            </Pill>
          ))}
        </div>
      )}

      {(a.status === "approved" || a.status === "active") && <PartnerRates a={a} />}

      <CapabilityForm a={a} editable={editable} />
      <RateCardForm a={a} editable={editable} />
      <Documents a={a} editable={editable} />

      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          {gaps.length > 0 && (
            <span className="text-[12px] text-mute">Missing: {gaps.join(", ")}</span>
          )}
          <Btn
            disabled={gaps.length > 0}
            loading={submit.isPending}
            onClick={() =>
              submit.mutate(a.applicationId, {
                onSuccess: () => toast.success("Application submitted"),
                onError: (e) => toast.error(e.message),
              })
            }
          >
            Submit for review
          </Btn>
        </div>
      )}
    </div>
  );
}

/* ---------- capability ---------- */
type Spec =
  | { key: string; label: string; kind: "text" | "number" }
  | { key: string; label: string; kind: "bool" }
  | { key: string; label: string; kind: "list" }
  | {
      key: string;
      label: string;
      kind: "multi";
      options: readonly string[];
      labels: Record<string, string>;
    };

const SPECS: Record<PartnerCategory, Spec[]> = {
  printing: [
    { key: "facilityAddress", label: "Facility address", kind: "text" },
    { key: "facilityCity", label: "Facility city", kind: "text" },
    { key: "machines", label: "Machines", kind: "text" },
    { key: "maxPrintWidthFt", label: "Max print width (ft)", kind: "number" },
    { key: "dailyCapacitySqft", label: "Daily capacity (sq ft)", kind: "number" },
    { key: "turnaroundH", label: "Turnaround (hours)", kind: "number" },
    { key: "citiesDelivered", label: "Cities delivered (comma-separated)", kind: "list" },
    {
      key: "materials",
      label: "Materials",
      kind: "multi",
      options: PRINT_MATERIALS,
      labels: PRINT_MATERIAL_LABEL,
    },
    { key: "inHouseQc", label: "In-house quality check", kind: "bool" },
  ],
  execution: [
    { key: "teamSize", label: "Team size", kind: "number" },
    { key: "sitesPerDay", label: "Sites per day", kind: "number" },
    { key: "maxHeightFt", label: "Max working height (ft)", kind: "number" },
    { key: "turnaroundH", label: "Turnaround (hours)", kind: "number" },
    { key: "equipment", label: "Equipment", kind: "text" },
    { key: "citiesCovered", label: "Cities covered (comma-separated)", kind: "list" },
    {
      key: "work",
      label: "Work",
      kind: "multi",
      options: EXECUTION_WORK,
      labels: EXECUTION_WORK_LABEL,
    },
    { key: "safetyGear", label: "Safety gear for every installer", kind: "bool" },
  ],
  monitoring: [
    { key: "monitorsCount", label: "Monitoring staff", kind: "number" },
    { key: "visitsPerDay", label: "Site visits per day", kind: "number" },
    { key: "turnaroundH", label: "Report turnaround (hours)", kind: "number" },
    { key: "citiesCovered", label: "Cities covered (comma-separated)", kind: "list" },
    { key: "gpsCamera", label: "GPS-stamped camera", kind: "bool" },
    { key: "nightChecks", label: "Night checks", kind: "bool" },
    {
      key: "independenceDeclared",
      label: "I will not verify sites my team installed",
      kind: "bool",
    },
  ],
};

type Draft = Record<string, string | boolean | string[]>;

function toDraft(cat: PartnerCategory, cap: Record<string, unknown> | null): Draft {
  const d: Draft = {};
  for (const s of SPECS[cat]) {
    const v = cap?.[s.key];
    if (s.kind === "bool") d[s.key] = v === true;
    else if (s.kind === "multi") d[s.key] = Array.isArray(v) ? (v as string[]) : [];
    else if (s.kind === "list") d[s.key] = Array.isArray(v) ? (v as string[]).join(", ") : "";
    else d[s.key] = v === undefined || v === null ? "" : String(v);
  }
  return d;
}

function fromDraft(cat: PartnerCategory, d: Draft): Record<string, unknown> {
  const out: Record<string, unknown> = { category: cat };
  for (const s of SPECS[cat]) {
    const v = d[s.key];
    if (s.kind === "number") out[s.key] = v === "" ? undefined : Number(v);
    else if (s.kind === "list")
      out[s.key] = String(v)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    else out[s.key] = v;
  }
  return out;
}

function CapabilityForm({ a, editable }: { a: PartnerApplicationItem; editable: boolean }) {
  const save = useSavePartnerApplication();
  const [d, setD] = useState<Draft>(() =>
    toDraft(a.category, a.capability as Record<string, unknown> | null),
  );
  const [err, setErr] = useState<string>();
  const set = (k: string, v: Draft[string]) => setD((x) => ({ ...x, [k]: v }));

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    const parsed = partnerCapabilityInput.safeParse(fromDraft(a.category, d));
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      const spec = SPECS[a.category].find((s) => s.key === i?.path[0]);
      return setErr(`${spec?.label ?? "Check the form"}: ${i?.message ?? ""}`);
    }
    save.mutate(
      { id: a.applicationId, capability: parsed.data },
      { onSuccess: () => toast.success("Capability saved"), onError: (e2) => setErr(e2.message) },
    );
  }

  return (
    <form onSubmit={onSave} className="space-y-3">
      <h3 className="font-semibold text-[14px] text-ink">Capability</h3>
      <FormError message={err} />
      <fieldset disabled={!editable} className="grid sm:grid-cols-2 gap-3">
        {SPECS[a.category].map((s) => {
          const id = `${a.applicationId}-${s.key}`;
          if (s.kind === "bool")
            return (
              <label
                key={s.key}
                className="flex items-center gap-2 text-[13px] text-ink sm:col-span-2"
              >
                <input
                  type="checkbox"
                  checked={d[s.key] === true}
                  onChange={(e) => set(s.key, e.target.checked)}
                />
                {s.label}
              </label>
            );
          if (s.kind === "multi") {
            const val = d[s.key] as string[];
            return (
              <div key={s.key} className="space-y-1.5 sm:col-span-2">
                <div className="text-[13px] font-medium text-ink">{s.label}</div>
                <div className="flex flex-wrap gap-2">
                  {s.options.map((o) => {
                    const on = val.includes(o);
                    return (
                      <button
                        key={o}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set(s.key, on ? val.filter((x) => x !== o) : [...val, o])}
                        className={cn(
                          "h-9 px-3.5 rounded-full border text-[13px] disabled:opacity-40",
                          on
                            ? "border-navy bg-navy text-navy-foreground font-semibold"
                            : "border-line bg-card text-ink",
                        )}
                      >
                        {s.labels[o]}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }
          return (
            <Field
              key={s.key}
              id={id}
              label={s.label}
              type={s.kind === "number" ? "number" : "text"}
              inputMode={s.kind === "number" ? "numeric" : undefined}
              value={String(d[s.key] ?? "")}
              onChange={(e) => set(s.key, e.target.value)}
            />
          );
        })}
      </fieldset>
      {editable && (
        <div className="flex justify-end">
          <Btn type="submit" size="sm" variant="secondary" loading={save.isPending}>
            Save capability
          </Btn>
        </div>
      )}
    </form>
  );
}

/* ---------- rate card ---------- */
type Line = { item: string; unit: RateUnit; rate: string; gstPct: string; notes: string };
const blank = (): Line => ({ item: "", unit: "per_sqft", rate: "", gstPct: "18", notes: "" });

function RateCardForm({ a, editable }: { a: PartnerApplicationItem; editable: boolean }) {
  const save = useSavePartnerApplication();
  const [lines, setLines] = useState<Line[]>(() =>
    a.rateCard.length
      ? a.rateCard.map((l) => ({
          item: l.item,
          unit: l.unit,
          rate: String(l.rate),
          gstPct: String(l.gstPct),
          notes: l.notes ?? "",
        }))
      : [blank()],
  );
  const [err, setErr] = useState<string>();
  const upd = (i: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  function onSave() {
    setErr(undefined);
    const out: RateCardLineInput[] = [];
    for (const [i, l] of lines.entries()) {
      const p = rateCardLineInput.safeParse({
        item: l.item,
        unit: l.unit,
        rate: l.rate === "" ? undefined : Number(l.rate),
        gstPct: Number(l.gstPct),
        ...(l.notes.trim() ? { notes: l.notes } : {}),
      });
      if (!p.success) return setErr(`Line ${i + 1}: ${p.error.issues[0]?.message ?? "check it"}`);
      out.push(p.data);
    }
    save.mutate(
      { id: a.applicationId, rateCard: out },
      { onSuccess: () => toast.success("Rate card saved"), onError: (e) => setErr(e.message) },
    );
  }

  if (!editable) {
    return (
      <div className="space-y-2">
        <h3 className="font-semibold text-[14px] text-ink">
          Rate card{" "}
          {a.rateCardVersion > 0 && (
            <span className="text-mute font-normal">v{a.rateCardVersion}</span>
          )}
        </h3>
        {a.rateCard.length === 0 ? (
          <Empty title="No rates" />
        ) : (
          <ul className="divide-y divide-line">
            {a.rateCard.map((l) => (
              <li key={`${l.item}-${l.unit}`} className="py-2 flex justify-between gap-3">
                <span>{l.item}</span>
                <span className="text-mute">
                  {inr(l.rate)} {RATE_UNIT_LABEL[l.unit]} · GST {l.gstPct}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-[14px] text-ink">Rate card (₹, private, before GST)</h3>
      <FormError message={err} />
      {lines.map((l, i) => (
        <div
          key={i}
          className="grid grid-cols-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 items-end"
        >
          <Field
            id={`${a.applicationId}-item-${i}`}
            label="Item"
            value={l.item}
            onChange={(e) => upd(i, "item", e.target.value)}
            className="col-span-2 sm:col-span-1"
          />
          <div className="space-y-1.5">
            <Label htmlFor={`${a.applicationId}-unit-${i}`} className="text-[13px] text-ink">
              Unit
            </Label>
            <select
              id={`${a.applicationId}-unit-${i}`}
              className={selectCls}
              value={l.unit}
              onChange={(e) => upd(i, "unit", e.target.value)}
            >
              {RATE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {RATE_UNIT_LABEL[u]}
                </option>
              ))}
            </select>
          </div>
          <Field
            id={`${a.applicationId}-rate-${i}`}
            label="Rate (₹)"
            type="number"
            inputMode="decimal"
            value={l.rate}
            onChange={(e) => upd(i, "rate", e.target.value)}
          />
          <div className="space-y-1.5">
            <Label htmlFor={`${a.applicationId}-gst-${i}`} className="text-[13px] text-ink">
              GST %
            </Label>
            <select
              id={`${a.applicationId}-gst-${i}`}
              className={selectCls}
              value={l.gstPct}
              onChange={(e) => upd(i, "gstPct", e.target.value)}
            >
              {["0", "5", "12", "18", "28"].map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <Btn
            type="button"
            size="sm"
            variant="ghost"
            aria-label="Remove line"
            disabled={lines.length === 1}
            onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
          >
            <Trash2 size={15} />
          </Btn>
        </div>
      ))}
      <div className="flex justify-between">
        <Btn
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setLines((ls) => [...ls, blank()])}
        >
          <Plus size={15} />
          Add line
        </Btn>
        <Btn type="button" size="sm" variant="secondary" loading={save.isPending} onClick={onSave}>
          Save rate card
        </Btn>
      </div>
    </div>
  );
}

/* ---------- documents ---------- */
function Documents({ a, editable }: { a: PartnerApplicationItem; editable: boolean }) {
  const up = useUploadPartnerDoc();
  const required = PARTNER_REQUIRED_DOCS[a.category];
  const [type, setType] = useState<PartnerDocType>(required[0] ?? "other");

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-[14px] text-ink">Documents</h3>
      <div className="flex flex-wrap gap-2">
        {required.map((t) => (
          <Pill key={t} tone={a.documents.some((d) => d.type === t) ? "verified" : "neutral"}>
            {PARTNER_DOC_LABEL[t]}
          </Pill>
        ))}
      </div>
      {a.documents.length > 0 && (
        <ul className="divide-y divide-line">
          {a.documents.map((d) => (
            <li key={d.docId} className="py-2 flex justify-between gap-3">
              <a
                className="text-navy underline"
                href={assetUrl(`/api/v1/files/${d.fileId}`)}
                target="_blank"
                rel="noreferrer"
              >
                {PARTNER_DOC_LABEL[d.type]}
              </a>
              <span className="text-mute">{fmtDate(d.uploadedAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${a.applicationId}-doctype`} className="text-[13px] text-ink">
              Document (PDF, JPG, PNG, 5 MB)
            </Label>
            <select
              id={`${a.applicationId}-doctype`}
              className={selectCls}
              value={type}
              onChange={(e) => setType(e.target.value as PartnerDocType)}
            >
              {PARTNER_DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {PARTNER_DOC_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          <label
            className={cn(
              "h-9 px-3 rounded-lg border border-line bg-card text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer",
              up.isPending && "opacity-40 pointer-events-none",
            )}
          >
            <Upload size={15} />
            Upload
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  up.mutate(
                    { id: a.applicationId, type, file },
                    {
                      onSuccess: () => toast.success("Uploaded"),
                      onError: (er) => toast.error(er.message),
                    },
                  );
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}
