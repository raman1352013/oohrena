import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LocateFixed, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  CATEGORY_DEFS,
  ILLUMINATION_OPTS,
  MAX_SURVEY_PHOTOS,
  PHOTO_KINDS,
  PHOTO_KIND_LABEL,
  PRICING_UNIT_LABEL,
  SURVEY_STATUS_LABEL,
  can,
  categoryDef,
  type AttrDef,
  type InventoryCreateInput,
  type PhotoKind,
  type PricingUnit,
  type SurveyDetail,
  type SurveyGpsInput,
  type SurveyItem,
  type SurveyStatus,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, FormDialog, SelectField, problemsOf } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Pill } from "@/components/app/kit";
import { CascadingCityPicker, LocalityField } from "@/components/app/LocationFields";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { assetUrl, photoSrc } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { fmtDate, fmtDay } from "@/lib/format";
import { captureLocation } from "@/lib/location";
import {
  surveyPhotoUrl,
  useSurvey,
  useSurveyActions,
  useSurveyVendors,
  useSurveys,
} from "@/lib/surveys-api";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "saffron" | "hold" | "verified" | "danger";
const TONE: Record<SurveyStatus, Tone> = {
  draft: "neutral",
  submitted: "saffron",
  accepted: "verified",
  returned: "danger",
  cancelled: "neutral",
};
const StatusPill = ({ status }: { status: SurveyStatus }) => (
  <Pill tone={TONE[status]}>{SURVEY_STATUS_LABEL[status]}</Pill>
);
const FILTERS: { id: SurveyStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft" },
  { id: "returned", label: "Returned" },
  { id: "submitted", label: "Submitted" },
  { id: "accepted", label: "Accepted" },
];

/** P3B-4, Mandate EMP-006: Admin → Site surveys. */
export function SiteSurveys() {
  const role = useSession().data?.role;
  const [filter, setFilter] = useState<SurveyStatus | "all">("all");
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const q = useSurveys(filter === "all" ? undefined : filter);
  const columns: ColumnDef<SurveyItem>[] = [
    {
      id: "site",
      header: "Site",
      minWidth: 240,
      accessorFn: (s) => `${s.title ?? ""} ${s.surveyId} ${s.inventoryId ?? ""}`,
      sortValue: (s) => s.surveyId,
      sortable: true,
      cell: (s) => (
        <div>
          <button
            type="button"
            className="text-left font-semibold hover:underline"
            onClick={() => setOpen(s.surveyId)}
          >
            {s.title ?? s.inventoryId ?? "Site"}
          </button>
          <div className="text-[12px] text-mute font-mono">
            {s.surveyId}
            {s.inventoryId && ` · ${s.inventoryId}`}
          </div>
        </div>
      ),
    },
    {
      id: "vendor",
      header: "Vendor",
      accessorFn: (s) => `${s.vendorName} ${s.vendorId}`,
      sortable: true,
      cell: (s) => (
        <div>
          <div>{s.vendorName}</div>
          <div className="text-[12px] text-mute font-mono">{s.vendorId}</div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      cell: (s) => <StatusPill status={s.status} />,
    },
    {
      id: "by",
      header: "Surveyed",
      accessorFn: (s) => `${s.surveyedByName ?? ""} ${s.surveyDay}`,
      sortValue: (s) => s.surveyDay,
      sortable: true,
      cell: (s) => (
        <div>
          <div>{s.surveyedByName ?? "—"}</div>
          <div className="text-[12px] text-mute">{fmtDay(s.surveyDay)}</div>
        </div>
      ),
    },
    { id: "city", header: "City", accessorFn: (s) => s.city ?? "—", sortable: true },
  ];
  return (
    <>
      <KCard
        title="Site surveys"
        bodyClass="p-4 space-y-3"
        right={
          role && can(role, "surveys.work") ? (
            <Btn size="sm" onClick={() => setAdding(true)}>
              <Plus size={15} aria-hidden />
              New survey
            </Btn>
          ) : undefined
        }
      >
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <Btn
              key={f.id}
              size="sm"
              variant={filter === f.id ? "dark" : "ghost"}
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </Btn>
          ))}
        </div>
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data ?? []}
            columns={columns}
            keyExtractor={(s) => s.surveyId}
            loading={q.isPending}
            emptyTitle="No surveys"
            searchPlaceholder="Search site, vendor, ID..."
            mobileCard={(s) => (
              <div className="space-y-2 text-[13px]">
                <button
                  type="button"
                  className="text-left font-semibold hover:underline"
                  onClick={() => setOpen(s.surveyId)}
                >
                  {s.title ?? s.inventoryId ?? "Site"}
                </button>
                <div className="text-[12px] text-mute">
                  {s.vendorName} · {fmtDay(s.surveyDay)}
                </div>
                <StatusPill status={s.status} />
              </div>
            )}
          />
        )}
      </KCard>
      {adding && (
        <NewSurveyDialog
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            setOpen(id);
          }}
        />
      )}
      {open && <SurveyDialog id={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

/* ---------- New survey ---------- */
type SiteForm = {
  category: string;
  title: string;
  city: string;
  stateCode: string;
  locality: string;
  landmark: string;
  address: string;
  pin: string;
  lat: string;
  lng: string;
  rate: string;
  pricingUnit: string;
  illumination: string;
  attributes: Record<string, string>;
};
const emptySite: SiteForm = {
  category: "hoarding",
  title: "",
  city: "",
  stateCode: "",
  locality: "",
  landmark: "",
  address: "",
  pin: "",
  lat: "",
  lng: "",
  rate: "",
  pricingUnit: "per_month",
  illumination: "",
  attributes: {},
};
const toSite = (f: SiteForm) =>
  ({
    category: f.category,
    title: f.title,
    city: f.city,
    ...(f.stateCode ? { stateCode: f.stateCode } : {}),
    locality: f.locality,
    ...(f.landmark.trim() ? { landmark: f.landmark } : {}),
    address: f.address,
    pin: f.pin,
    lat: Number(f.lat),
    lng: Number(f.lng),
    rate: Number(f.rate),
    pricingUnit: f.pricingUnit,
    quantity: 1,
    ...(f.illumination ? { illumination: f.illumination } : {}),
    attributes: Object.fromEntries(Object.entries(f.attributes).filter(([, v]) => v !== "")),
  }) as unknown as InventoryCreateInput;

function NewSurveyDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { create } = useSurveyActions();
  const [search, setSearch] = useState("");
  const vendors = useSurveyVendors(search, search.trim().length >= 2);
  const [vendorId, setVendorId] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [existing, setExisting] = useState("");
  const [isNew, setIsNew] = useState(true);
  const [site, setSite] = useState<SiteForm>(emptySite);
  const [metWith, setMetWith] = useState("");
  const [notes, setNotes] = useState("");
  const [fix, setFix] = useState<SurveyGpsInput | null>(null);
  const [locating, setLocating] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<PhotoKind | "">("day");
  const p = create.error ? problemsOf(create.error) : undefined;
  const def = categoryDef(site.category);
  const set = <K extends keyof SiteForm>(k: K, v: SiteForm[K]) =>
    setSite((s) => ({ ...s, [k]: v }));
  const field = (k: string) => p?.fields[`site.${k}`] ?? p?.fields[k];

  async function locate() {
    setLocating(true);
    try {
      const f = await captureLocation();
      setFix({ lat: f.lat, lng: f.lng, accuracyM: Math.round(f.accuracyM) });
      setSite((s) => ({ ...s, lat: String(f.lat), lng: String(f.lng) }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't find the location");
    } finally {
      setLocating(false);
    }
  }

  return (
    <FormDialog
      title="New site survey"
      action="Save draft"
      wide
      busy={create.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        create.mutate(
          {
            body: {
              vendorId,
              inventoryId: isNew ? null : existing.trim().toUpperCase() || null,
              site: isNew ? toSite(site) : null,
              metWith,
              notes,
            },
            fix,
            files,
            kind: kind || null,
          },
          {
            onSuccess: (s) => {
              toast.success(`Survey ${s.surveyId} saved`);
              onCreated(s.surveyId);
            },
          },
        )
      }
    >
      {vendorId ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-[13px]">
          <div>
            <div className="font-semibold">{vendorName}</div>
            <div className="font-mono text-[12px] text-mute">{vendorId}</div>
          </div>
          <Btn type="button" size="sm" variant="ghost" onClick={() => setVendorId("")}>
            Change
          </Btn>
        </div>
      ) : (
        <div className="space-y-2">
          <Field
            id="srv-vendor"
            label="Vendor"
            required
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            error={p?.fields["vendorId"]}
          />
          {search.trim().length >= 2 &&
            (vendors.isPending ? (
              <Loading rows={1} />
            ) : !vendors.data?.length ? (
              <Empty title="No vendor found" />
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                {vendors.data.map((v) => (
                  <li key={v.vendorId}>
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-canvas"
                      onClick={() => {
                        setVendorId(v.vendorId);
                        setVendorName(v.legalName);
                        setSite((s) => ({ ...s, city: s.city || v.city || "" }));
                      }}
                    >
                      <span className="font-semibold">{v.legalName}</span>
                      <span className="text-mute">
                        {" "}
                        · {v.vendorId}
                        {v.city && ` · ${v.city}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      )}
      <div className="flex gap-1">
        <Btn
          type="button"
          size="sm"
          variant={isNew ? "dark" : "ghost"}
          onClick={() => setIsNew(true)}
        >
          New site
        </Btn>
        <Btn
          type="button"
          size="sm"
          variant={!isNew ? "dark" : "ghost"}
          onClick={() => setIsNew(false)}
        >
          Existing site
        </Btn>
      </div>
      {!isNew ? (
        <Field
          id="srv-existing"
          label="Site ID"
          required
          value={existing}
          onChange={(e) => setExisting(e.target.value)}
          error={p?.fields["inventoryId"]}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              id="srv-category"
              label="Category"
              required
              value={site.category}
              onChange={(v) =>
                setSite((s) => ({
                  ...s,
                  category: v,
                  pricingUnit: categoryDef(v)?.units[0] ?? "per_month",
                  attributes: {},
                }))
              }
              options={CATEGORY_DEFS.map((c) => ({ value: c.id, label: c.name }))}
              error={field("category")}
            />
            <Field
              id="srv-title"
              label="Site name"
              required
              value={site.title}
              onChange={(e) => set("title", e.target.value)}
              error={field("title")}
            />
            <CascadingCityPicker
              idPrefix="srv"
              required
              city={site.city}
              state={site.stateCode}
              pin={site.pin}
              onChange={(at) => setSite((s) => ({ ...s, ...at }))}
              cityError={field("city")}
            />
            <LocalityField
              id="srv-locality"
              label="Locality"
              city={site.city}
              required
              value={site.locality}
              onChange={(e) => set("locality", e.target.value)}
              error={field("locality")}
            />
            <Field
              id="srv-address"
              label="Address"
              required
              value={site.address}
              onChange={(e) => set("address", e.target.value)}
              error={field("address")}
            />
            <Field
              id="srv-landmark"
              label="Landmark"
              value={site.landmark}
              onChange={(e) => set("landmark", e.target.value)}
              error={field("landmark")}
            />
            <Field
              id="srv-pin"
              label="PIN"
              required
              inputMode="numeric"
              value={site.pin}
              onChange={(e) => set("pin", e.target.value)}
              error={field("pin")}
            />
            <SelectField
              id="srv-lit"
              label="Illuminated"
              empty="Not known"
              value={site.illumination}
              onChange={(v) => set("illumination", v)}
              options={ILLUMINATION_OPTS.map((o) => ({
                value: o,
                label: o === "yes" ? "Yes" : o === "no" ? "No" : "Not applicable",
              }))}
            />
            <Field
              id="srv-rate"
              label="Vendor's rate (₹)"
              required
              inputMode="numeric"
              value={site.rate}
              onChange={(e) => set("rate", e.target.value)}
              error={field("rate")}
            />
            <SelectField
              id="srv-unit"
              label="Rate per"
              required
              value={site.pricingUnit}
              onChange={(v) => set("pricingUnit", v)}
              options={(def?.units ?? []).map((u) => ({
                value: u,
                label: PRICING_UNIT_LABEL[u as PricingUnit],
              }))}
              error={field("pricingUnit")}
            />
            {((def?.attributes ?? []) as readonly AttrDef[])
              .filter((a) => a.type !== "boolean")
              .map((a) => (
                <Field
                  key={a.key}
                  id={`srv-attr-${a.key}`}
                  label={`${a.label}${a.unit ? ` (${a.unit})` : ""}`}
                  required={a.required}
                  inputMode={a.type === "number" ? "decimal" : undefined}
                  value={site.attributes[a.key] ?? ""}
                  onChange={(e) =>
                    setSite((s) => ({
                      ...s,
                      attributes: { ...s.attributes, [a.key]: e.target.value },
                    }))
                  }
                  error={p?.fields[`site.attributes.${a.key}`] ?? p?.fields[`attributes.${a.key}`]}
                />
              ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
            <Field
              id="srv-lat"
              label="Latitude"
              required
              value={site.lat}
              onChange={(e) => set("lat", e.target.value)}
              error={field("lat")}
            />
            <Field
              id="srv-lng"
              label="Longitude"
              required
              value={site.lng}
              onChange={(e) => set("lng", e.target.value)}
              error={field("lng")}
            />
            <Btn type="button" variant="secondary" loading={locating} onClick={() => void locate()}>
              <LocateFixed size={15} aria-hidden />
              {fix ? `±${fix.accuracyM} m` : "Use this device"}
            </Btn>
          </div>
        </>
      )}
      {!isNew && (
        <Btn type="button" variant="secondary" loading={locating} onClick={() => void locate()}>
          <LocateFixed size={15} aria-hidden />
          {fix ? `Location ±${fix.accuracyM} m` : "Capture location"}
        </Btn>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          id="srv-met"
          label="Met with"
          value={metWith}
          onChange={(e) => setMetWith(e.target.value)}
        />
        <SelectField
          id="srv-kind"
          label="Photo type"
          empty="Not set"
          value={kind}
          onChange={(v) => setKind(v as PhotoKind | "")}
          options={PHOTO_KINDS.map((k) => ({ value: k, label: PHOTO_KIND_LABEL[k] }))}
        />
      </div>
      <PhotoPicker files={files} onFiles={setFiles} />
      <AreaField id="srv-notes" label="Notes" value={notes} onChange={setNotes} />
    </FormDialog>
  );
}

function PhotoPicker({
  files,
  onFiles,
  max = MAX_SURVEY_PHOTOS,
}: {
  files: File[];
  onFiles: (f: File[]) => void;
  max?: number;
}) {
  return (
    <div className="space-y-1">
      <label
        htmlFor="srv-photos"
        className="h-9 px-3 rounded-lg border border-line bg-card inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer hover:bg-canvas"
      >
        {files.length
          ? `${files.length} photo${files.length === 1 ? "" : "s"} · add more`
          : "Add photos"}
      </label>
      <input
        id="srv-photos"
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          onFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, max));
          e.target.value = "";
        }}
      />
    </div>
  );
}

/* ---------- One survey ---------- */
function SurveyDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useSurvey(id);
  const s = q.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{s ? (s.title ?? s.inventoryId ?? "Site survey") : id}</DialogTitle>
        </DialogHeader>
        {q.isError ? <Empty title={q.error.message} /> : !s ? <Loading /> : <SurveyBody s={s} />}
      </DialogContent>
    </Dialog>
  );
}

function SurveyBody({ s }: { s: SurveyDetail }) {
  const a = useSurveyActions();
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<PhotoKind | "">("day");
  const [locating, setLocating] = useState(false);
  const allowed = (x: string) => s.actions.includes(x as never);
  const fail = (e: Error) => toast.error(e.message);
  async function locate() {
    setLocating(true);
    try {
      const f = await captureLocation();
      a.gps.mutate(
        { id: s.surveyId, lat: f.lat, lng: f.lng, accuracyM: Math.round(f.accuracyM) },
        { onError: fail },
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't find the location");
    } finally {
      setLocating(false);
    }
  }
  const rows: [string, string | null][] = [
    ["Survey", s.surveyId],
    ["Site ID", s.inventoryId],
    ["Vendor", `${s.vendorName} · ${s.vendorId}`],
    ["Surveyed by", s.surveyedByName],
    ["Day", fmtDay(s.surveyDay)],
    ["City", s.city],
    ["Met with", s.metWith || null],
    [
      "Location",
      s.gps
        ? `${s.gps.lat.toFixed(5)}, ${s.gps.lng.toFixed(5)} · ±${Math.round(s.gps.accuracyM)} m`
        : null,
    ],
    [
      "Address",
      s.site ? `${s.site.address}, ${s.site.locality}, ${s.site.city} ${s.site.pin}` : null,
    ],
    [
      "Rate",
      s.site
        ? `₹${s.site.rate.toLocaleString("en-IN")} ${PRICING_UNIT_LABEL[s.site.pricingUnit]}`
        : null,
    ],
    ["Decided by", s.decidedByName ? `${s.decidedByName} · ${fmtDate(s.decidedAt)}` : null],
  ];
  return (
    <div className="space-y-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={s.status} />
        {s.inventoryId && s.status === "accepted" && (
          <Link to="/admin" search={{ tab: "inventory" }} className="text-[12px] underline">
            Site {s.inventoryId}
          </Link>
        )}
      </div>
      {s.reason && (s.status === "returned" || s.status === "cancelled") && (
        <div className="rounded-lg bg-destructive/10 text-destructive px-3 py-2">{s.reason}</div>
      )}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1 border-b border-line/60">
              <dt className="text-mute">{k}</dt>
              <dd className={cn("text-right", (k === "Survey" || k === "Site ID") && "font-mono")}>
                {v}
              </dd>
            </div>
          ))}
      </dl>
      {s.notes && <p className="whitespace-pre-wrap">{s.notes}</p>}
      {s.photos.length > 0 && (
        <ul className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {s.photos.map((ph) => (
            <li key={ph.fileId} className="relative">
              <a
                href={assetUrl(surveyPhotoUrl(s.surveyId, ph.fileId))}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src={photoSrc(surveyPhotoUrl(s.surveyId, ph.fileId), 320)}
                  loading="lazy"
                  alt={ph.kind ? PHOTO_KIND_LABEL[ph.kind] : "Site photo"}
                  className="aspect-square w-full rounded-lg object-cover border border-line"
                />
              </a>
              {ph.kind && (
                <Pill className="absolute left-1 top-1">{PHOTO_KIND_LABEL[ph.kind]}</Pill>
              )}
              {allowed("edit") && (
                <button
                  type="button"
                  aria-label="Remove photo"
                  className="absolute right-1 top-1 rounded bg-card/90 p-1 text-mute hover:text-destructive"
                  onClick={() =>
                    a.removePhoto.mutate({ id: s.surveyId, fileId: ph.fileId }, { onError: fail })
                  }
                >
                  <Trash2 size={13} aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {allowed("edit") && (
        <div className="space-y-2 rounded-lg border border-line p-3">
          <div className="flex flex-wrap items-end gap-2">
            <Btn
              type="button"
              size="sm"
              variant="secondary"
              loading={locating || a.gps.isPending}
              onClick={() => void locate()}
            >
              <LocateFixed size={14} aria-hidden />
              {s.gps ? "Capture location again" : "Capture location"}
            </Btn>
            <SelectField
              id="srv-more-kind"
              label="Photo type"
              empty="Not set"
              value={kind}
              onChange={(v) => setKind(v as PhotoKind | "")}
              options={PHOTO_KINDS.map((k) => ({ value: k, label: PHOTO_KIND_LABEL[k] }))}
            />
            <PhotoPicker
              files={files}
              onFiles={setFiles}
              max={MAX_SURVEY_PHOTOS - s.photos.length}
            />
            {files.length > 0 && (
              <Btn
                type="button"
                size="sm"
                loading={a.photos.isPending}
                onClick={() =>
                  a.photos.mutate(
                    { id: s.surveyId, files, kind: kind || null },
                    { onSuccess: () => setFiles([]), onError: fail },
                  )
                }
              >
                Upload
              </Btn>
            )}
          </div>
          {s.problems.length > 0 && (
            <ul className="list-disc pl-5 text-hold">
              {s.problems.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {s.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {allowed("submit") && (
            <Btn
              size="sm"
              disabled={s.problems.length > 0}
              loading={a.submit.isPending}
              onClick={() =>
                a.submit.mutate(s.surveyId, {
                  onSuccess: () => toast.success("Survey submitted"),
                  onError: fail,
                })
              }
            >
              Submit
            </Btn>
          )}
          {allowed("accept") && (
            <Btn
              size="sm"
              loading={a.decide.isPending && a.decide.variables?.decision === "accept"}
              onClick={() =>
                a.decide.mutate(
                  { id: s.surveyId, decision: "accept" },
                  {
                    onSuccess: (d) =>
                      toast.success(
                        d.inventoryId ? `Accepted · site ${d.inventoryId}` : "Accepted",
                      ),
                    onError: fail,
                  },
                )
              }
            >
              Accept
            </Btn>
          )}
          {allowed("return") && (
            <Btn
              size="sm"
              variant="secondary"
              onClick={async () => {
                const r = await ask({
                  title: "Return survey",
                  action: "Return",
                  label: "What to correct",
                });
                if (r)
                  a.decide.mutate(
                    { id: s.surveyId, decision: "return", reason: r.reason },
                    { onError: fail },
                  );
              }}
            >
              Return for correction
            </Btn>
          )}
          {allowed("cancel") && (
            <Btn
              size="sm"
              variant="danger"
              onClick={async () => {
                const r = await ask({
                  title: "Cancel survey",
                  action: "Cancel survey",
                  danger: true,
                });
                if (r) a.cancel.mutate({ id: s.surveyId, reason: r.reason }, { onError: fail });
              }}
            >
              Cancel survey
            </Btn>
          )}
        </div>
      )}
      <ol className="space-y-1 text-[12px] text-mute">
        {s.history.map((h, i) => (
          <li key={`${h.at}-${i}`}>
            {fmtDate(h.at)} · {h.byName} · {h.what}
            {h.note && ` — ${h.note}`}
          </li>
        ))}
      </ol>
    </div>
  );
}
