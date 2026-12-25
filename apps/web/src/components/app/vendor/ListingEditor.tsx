import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, MapPin, X } from "lucide-react";
import type { ZodIssue } from "zod";
import {
  CATEGORY_DEFS,
  ILLUMINATION_LABEL,
  ILLUMINATION_OPTS,
  MAX_PHOTOS_PER_LISTING,
  MAX_PHOTO_BYTES,
  OWNERSHIP_LABEL,
  OWNERSHIP_OPTS,
  PHOTO_KINDS,
  PHOTO_KIND_LABEL,
  PRICING_UNIT_LABEL,
  categoryDef,
  inventoryCreateInput,
  inventoryUpdateInput,
  type CategoryId,
  type PhotoKind,
  type PricingUnit,
} from "@oohrena/shared";
import { ApiError, photoSrc } from "@/lib/api";
import {
  useCreateListing,
  useRemovePhoto,
  useTagPhoto,
  useSubmitListing,
  useWithdrawListing,
  useUpdateListing,
  useUploadPhotos,
  type Listing,
} from "@/lib/inventory-api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Btn, Empty } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { CascadingCityPicker, LocalityField } from "@/components/app/LocationFields";
import { ListingPill } from "@/components/app/status";
import { PermitSection } from "@/components/app/Permits";
import { SiteGpsSection } from "@/components/app/SiteGps";
import { ListingOwnership } from "@/components/app/vendor/PartnerNetworkVendor";
import { selectCls } from "@/lib/format";

type Form = {
  category: CategoryId;
  title: string;
  description: string;
  city: string;
  /** Only once the place is chosen here: a saved listing already knows its state. */
  stateCode: string;
  locality: string;
  landmark: string;
  address: string;
  pin: string;
  lat: string;
  lng: string;
  rate: string;
  pricingUnit: PricingUnit;
  quantity: string;
  faces: string;
  faceDirection: string;
  trafficSide: string;
  illumination: "" | "yes" | "no" | "na";
  minBookingDays: string;
  leadTimeDays: string;
  nextFreeDate: string;
  ownership: "" | "owned" | "agreement" | "authorised" | "other";
  printingRate: string;
  mountingRate: string;
  gstApplicable: boolean;
  gstRatePct: string;
  rateValidUntil: string;
  minBookingValue: string;
  rateIncludes: { printing: boolean; mounting: boolean; permission: boolean; transport: boolean };
  attributes: Record<string, string | boolean>;
};

const blank = (): Form => ({
  category: "hoarding",
  title: "",
  description: "",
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
  quantity: "1",
  faces: "",
  faceDirection: "",
  trafficSide: "",
  illumination: "",
  minBookingDays: "",
  leadTimeDays: "",
  nextFreeDate: "",
  ownership: "",
  printingRate: "",
  mountingRate: "",
  gstApplicable: false,
  gstRatePct: "",
  rateValidUntil: "",
  minBookingValue: "",
  rateIncludes: { printing: false, mounting: false, permission: false, transport: false },
  attributes: {},
});

const fromListing = (l: Listing): Form => ({
  category: l.category as CategoryId,
  title: l.title,
  description: l.description ?? "",
  city: l.city,
  stateCode: "",
  locality: l.locality,
  landmark: l.landmark ?? "",
  address: l.address,
  pin: l.pin,
  lat: String(l.lat),
  lng: String(l.lng),
  rate: String(l.rate),
  pricingUnit: l.pricingUnit,
  quantity: String(l.quantity),
  faces: l.faces != null ? String(l.faces) : "",
  faceDirection: l.faceDirection ?? "",
  trafficSide: l.trafficSide ?? "",
  illumination: l.illumination ?? "",
  minBookingDays: l.minBookingDays != null ? String(l.minBookingDays) : "",
  leadTimeDays: l.leadTimeDays != null ? String(l.leadTimeDays) : "",
  nextFreeDate: l.nextFreeDate ?? "",
  ownership: l.ownership ?? "",
  printingRate: l.printingRate != null ? String(l.printingRate) : "",
  mountingRate: l.mountingRate != null ? String(l.mountingRate) : "",
  gstApplicable: Boolean(l.gstApplicable),
  gstRatePct: l.gstRatePct != null ? String(l.gstRatePct) : "",
  rateValidUntil: l.rateValidUntil ?? "",
  minBookingValue: l.minBookingValue != null ? String(l.minBookingValue) : "",
  rateIncludes: {
    printing: Boolean(l.rateIncludes?.printing),
    mounting: Boolean(l.rateIncludes?.mounting),
    permission: Boolean(l.rateIncludes?.permission),
    transport: Boolean(l.rateIncludes?.transport),
  },
  attributes: Object.fromEntries(
    Object.entries(l.attributes).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)]),
  ),
});

const issueMap = (issues: ZodIssue[]) =>
  Object.fromEntries(issues.map((i) => [i.path.join("."), i.message]));

/** Create/edit a listing. Mandatory fields are validated with the same schema the API uses. */
export function ListingEditor({
  listing,
  open,
  onClose,
}: {
  listing?: Listing | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const create = useCreateListing();
  const update = useUpdateListing();
  const photos = useUploadPhotos();
  const removePhoto = useRemovePhoto();
  const submit = useSubmitListing();
  const tagPhoto = useTagPhoto();
  const withdraw = useWithdrawListing();
  const [current, setCurrent] = useState<Listing | undefined>(listing);
  const [f, setF] = useState<Form>(listing ? fromListing(listing) : blank());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setCurrent(listing);
    setF(listing ? fromListing(listing) : blank());
    setErrors({});
    setFormError(undefined);
  }, [open, listing]);

  const def = categoryDef(f.category)!;
  const status = current?.status;
  const editable =
    !current ||
    status === "draft" ||
    status === "rejected" ||
    status === "approved" ||
    status === "correction_requested" ||
    status === "expired";
  const set =
    (k: keyof Form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });

  function pickCategory(c: CategoryId) {
    const d = categoryDef(c)!;
    setF({
      ...f,
      category: c,
      pricingUnit: (d.units as readonly PricingUnit[]).includes(f.pricingUnit)
        ? f.pricingUnit
        : d.units[0],
      attributes: {},
    });
  }

  function useGps() {
    if (!navigator.geolocation)
      return toast.error("This device can't share its location. Enter coordinates manually.");
    navigator.geolocation.getCurrentPosition(
      (p) =>
        setF((x) => ({
          ...x,
          lat: p.coords.latitude.toFixed(6),
          lng: p.coords.longitude.toFixed(6),
        })),
      () => toast.error("Location permission denied. Enter coordinates manually."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
    return undefined;
  }

  function payload() {
    return {
      category: f.category,
      title: f.title,
      description: f.description || undefined,
      city: f.city,
      ...(f.stateCode ? { stateCode: f.stateCode } : {}),
      locality: f.locality,
      landmark: f.landmark || undefined,
      address: f.address,
      pin: f.pin,
      lat: f.lat,
      lng: f.lng,
      rate: f.rate,
      pricingUnit: f.pricingUnit,
      quantity: f.quantity || 1,
      ...(f.faces ? { faces: f.faces } : {}),
      ...(f.faceDirection ? { faceDirection: f.faceDirection } : {}),
      ...(f.trafficSide ? { trafficSide: f.trafficSide } : {}),
      ...(f.illumination ? { illumination: f.illumination } : {}),
      ...(f.minBookingDays ? { minBookingDays: f.minBookingDays } : {}),
      ...(f.leadTimeDays ? { leadTimeDays: f.leadTimeDays } : {}),
      ...(f.nextFreeDate ? { nextFreeDate: f.nextFreeDate } : {}),
      ...(f.ownership ? { ownership: f.ownership } : {}),
      rateIncludes: f.rateIncludes,
      ...(f.printingRate ? { printingRate: f.printingRate } : {}),
      ...(f.mountingRate ? { mountingRate: f.mountingRate } : {}),
      gstApplicable: f.gstApplicable,
      ...(f.gstRatePct ? { gstRatePct: f.gstRatePct } : {}),
      ...(f.rateValidUntil ? { rateValidUntil: f.rateValidUntil } : {}),
      ...(f.minBookingValue ? { minBookingValue: f.minBookingValue } : {}),
      attributes: Object.fromEntries(Object.entries(f.attributes).filter(([, v]) => v !== "")),
    };
  }

  function onServerError(err: Error) {
    if (err instanceof ApiError && Object.keys(err.fieldErrors).length)
      setErrors(
        Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? ""])),
      );
    setFormError(err.message);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    setFormError(undefined);
    const p = inventoryCreateInput.safeParse(payload());
    if (!p.success) {
      setErrors(issueMap(p.error.issues));
      setFormError("Please fix the highlighted fields");
      return;
    }
    setErrors({});
    if (!current) {
      create.mutate(p.data, {
        onSuccess: (l) => {
          const created = l as Listing;
          setCurrent(created);
          if (!pendingPhotos.length)
            return void toast.success(`Saved as draft ${created.inventoryId}. Now add photos.`);
          photos.mutate(
            { id: created.inventoryId, files: pendingPhotos, onEach: setCurrent },
            {
              onSuccess: () => {
                setPendingPhotos([]);
                toast.success(
                  `Saved as draft ${created.inventoryId} with ${pendingPhotos.length} photo${pendingPhotos.length > 1 ? "s" : ""}`,
                );
              },
              onError: (e) =>
                toast.error(`Draft ${created.inventoryId} saved, but photos failed: ${e.message}`),
            },
          );
        },
        onError: onServerError,
      });
    } else {
      const { category: _c, ...rest } = p.data;
      const patch = inventoryUpdateInput.parse(rest);
      update.mutate(
        { id: current.inventoryId, patch },
        {
          onSuccess: (l) => {
            const next = l as Listing;
            setCurrent(next);
            if (status === "approved" && next.status === "pending")
              toast.message("Saved. Location/price changes send the listing back to admin review.");
            else toast.success("Changes saved");
          },
          onError: onServerError,
        },
      );
    }
  }

  function addPhotos(list: FileList | null) {
    if (!current || !list?.length) return;
    const files = [...list];
    const big = files.find((x) => x.size > MAX_PHOTO_BYTES);
    if (big) return toast.error(`${big.name} is larger than 8 MB`);
    if (current.photos.length + files.length > MAX_PHOTOS_PER_LISTING)
      return toast.error(`A listing can have at most ${MAX_PHOTOS_PER_LISTING} photos`);
    photos.mutate(
      { id: current.inventoryId, files, onEach: setCurrent },
      {
        onSuccess: () => {
          toast.success(`${files.length} photo${files.length > 1 ? "s" : ""} added`);
        },
        onError: (e) => toast.error(e.message),
        onSettled: () => {
          if (fileRef.current) fileRef.current.value = "";
        },
      },
    );
    return undefined;
  }

  const [submitProblems, setSubmitProblems] = useState<string[]>([]);
  // Photos picked before the first save are uploaded right after the draft is created (test report 14 Dec).
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  function sendForReview() {
    if (!current) return;
    setSubmitProblems([]);
    submit.mutate(current.inventoryId, {
      onSuccess: (l) => {
        setCurrent(l as Listing);
        toast.success("Submitted for review");
        onClose();
      },
      onError: (e) => {
        const probs =
          e instanceof ApiError
            ? (e.details as { problems?: string[] } | undefined)?.problems
            : undefined;
        // Shown beside the Submit button, where the vendor is looking (test report 14 Dec).
        setSubmitProblems(probs?.length ? probs : [e.message]);
      },
    });
  }

  const busy = create.isPending || update.isPending;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            {current ? (
              <>
                Edit <span className="font-mono text-[13px] text-mute">{current.inventoryId}</span>{" "}
                <ListingPill status={current.status} />
              </>
            ) : (
              "New media listing"
            )}
          </DialogTitle>
        </DialogHeader>
        {current?.statusReason && (
          <p
            className={`text-[13px] ${current.status === "rejected" ? "text-destructive" : "text-hold"}`}
          >
            {current.status === "rejected" ? "Admin reason: " : ""}
            {current.statusReason}
          </p>
        )}
        {status === "pending" && current && (
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-mute">
            In review. Editing is locked.
            <Btn
              size="sm"
              variant="secondary"
              disabled={withdraw.isPending}
              onClick={() =>
                withdraw.mutate(current.inventoryId, {
                  onSuccess: (l) => {
                    setCurrent(l as Listing);
                    toast.success("Back to draft");
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              Withdraw to edit
            </Btn>
          </div>
        )}
        {status === "approved" && (
          <p className="text-[12px] text-mute">
            Changing location, address, rate, unit or size sends it back to review.
          </p>
        )}
        <FormError message={formError} />

        <form onSubmit={save} noValidate>
          <fieldset
            disabled={!editable || busy}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]"
          >
            <div className="space-y-1.5">
              <Label htmlFor="category" className="text-[13px]">
                Media category
              </Label>
              <select
                id="category"
                className={selectCls}
                value={f.category}
                disabled={!!current}
                onChange={(e) => pickCategory(e.target.value as CategoryId)}
              >
                {CATEGORY_DEFS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="title"
              label="Listing title"
              required
              value={f.title}
              error={errors["title"]}
              onChange={set("title")}
            />
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <CascadingCityPicker
                city={f.city}
                state={f.stateCode}
                pin={f.pin}
                onChange={(at) => setF((x) => ({ ...x, ...at }))}
                disabled={!editable}
                required
                cityError={errors["city"]}
                idPrefix="lst"
              />
            </div>
            <LocalityField
              id="locality"
              required
              city={f.city}
              value={f.locality}
              error={errors["locality"]}
              onChange={set("locality")}
            />
            <Field
              id="address"
              label="Site address"
              required
              className="sm:col-span-2"
              value={f.address}
              error={errors["address"]}
              onChange={set("address")}
            />
            <Field
              id="landmark"
              label="Nearest landmark"
              value={f.landmark}
              error={errors["landmark"]}
              onChange={set("landmark")}
            />
            <Field
              id="pin"
              label="PIN code"
              required
              inputMode="numeric"
              value={f.pin}
              error={errors["pin"]}
              onChange={set("pin")}
            />
            <Field
              id="lat"
              label="Latitude"
              required
              inputMode="decimal"
              value={f.lat}
              error={errors["lat"]}
              onChange={set("lat")}
            />
            <Field
              id="lng"
              label="Longitude"
              required
              inputMode="decimal"
              value={f.lng}
              error={errors["lng"]}
              onChange={set("lng")}
            />
            <button
              type="button"
              onClick={useGps}
              className="sm:col-span-2 -mt-1 text-[12px] text-saffron-deep font-semibold flex items-center gap-1 w-fit"
            >
              <MapPin size={13} />
              Use this device's location (stand at the site)
            </button>

            <Field
              id="rate"
              label="Your rate (₹, private)"
              required
              inputMode="decimal"
              value={f.rate}
              error={errors["rate"]}
              onChange={set("rate")}
            />
            <div className="space-y-1.5">
              <Label htmlFor="pricingUnit" className="text-[13px]">
                Pricing unit
              </Label>
              <select
                id="pricingUnit"
                className={selectCls}
                value={f.pricingUnit}
                onChange={set("pricingUnit")}
              >
                {def.units.map((u) => (
                  <option key={u} value={u}>
                    {PRICING_UNIT_LABEL[u]}
                  </option>
                ))}
              </select>
              {errors["pricingUnit"] && (
                <p className="text-[12px] text-destructive">{errors["pricingUnit"]}</p>
              )}
            </div>
            <Field
              id="quantity"
              label="Quantity available"
              inputMode="numeric"
              value={f.quantity}
              error={errors["quantity"]}
              onChange={set("quantity")}
            />
            <div />

            <div className="sm:col-span-2 pt-2 text-[12px] uppercase tracking-wider text-mute font-semibold">
              Site &amp; rate specifications
            </div>
            <Field
              id="faces"
              label="Faces"
              inputMode="numeric"
              value={f.faces}
              onChange={set("faces")}
            />
            <Field
              id="faceDirection"
              label="Facing direction"
              value={f.faceDirection}
              onChange={set("faceDirection")}
            />
            <Field
              id="trafficSide"
              label="Traffic side"
              value={f.trafficSide}
              onChange={set("trafficSide")}
            />
            <div className="space-y-1.5">
              <Label htmlFor="illumination" className="text-[13px]">
                Illumination
              </Label>
              <select
                id="illumination"
                className={selectCls}
                value={f.illumination}
                onChange={(e) =>
                  setF({ ...f, illumination: e.target.value as Form["illumination"] })
                }
              >
                <option value="">Select</option>
                {ILLUMINATION_OPTS.map((o) => (
                  <option key={o} value={o}>
                    {ILLUMINATION_LABEL[o]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownership" className="text-[13px]">
                Ownership
              </Label>
              <select
                id="ownership"
                className={selectCls}
                value={f.ownership}
                onChange={(e) => setF({ ...f, ownership: e.target.value as Form["ownership"] })}
              >
                <option value="">Select</option>
                {OWNERSHIP_OPTS.map((o) => (
                  <option key={o} value={o}>
                    {OWNERSHIP_LABEL[o]}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="minBookingDays"
              label="Min booking days"
              inputMode="numeric"
              value={f.minBookingDays}
              onChange={set("minBookingDays")}
            />
            <Field
              id="leadTimeDays"
              label="Lead time (days)"
              inputMode="numeric"
              value={f.leadTimeDays}
              onChange={set("leadTimeDays")}
            />
            <Field
              id="nextFreeDate"
              label="Next free date"
              type="date"
              value={f.nextFreeDate}
              onChange={set("nextFreeDate")}
            />
            <Field
              id="printingRate"
              label="Printing rate (₹)"
              inputMode="decimal"
              value={f.printingRate}
              onChange={set("printingRate")}
            />
            <Field
              id="mountingRate"
              label="Mounting rate (₹)"
              inputMode="decimal"
              value={f.mountingRate}
              onChange={set("mountingRate")}
            />
            <Field
              id="minBookingValue"
              label="Min booking value (₹)"
              inputMode="decimal"
              value={f.minBookingValue}
              onChange={set("minBookingValue")}
            />
            <Field
              id="rateValidUntil"
              label="Rate valid until"
              type="date"
              value={f.rateValidUntil}
              onChange={set("rateValidUntil")}
            />
            <label className="flex items-center gap-2 text-[13px] pt-2">
              <input
                type="checkbox"
                checked={f.gstApplicable}
                onChange={(e) => setF({ ...f, gstApplicable: e.target.checked })}
              />
              GST applicable
            </label>
            {f.gstApplicable && (
              <Field
                id="gstRatePct"
                label="GST rate (%)"
                inputMode="decimal"
                value={f.gstRatePct}
                onChange={set("gstRatePct")}
              />
            )}
            <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1 text-[13px]">
              {(["printing", "mounting", "permission", "transport"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1.5 capitalize">
                  <input
                    type="checkbox"
                    checked={f.rateIncludes[k]}
                    onChange={(e) =>
                      setF({ ...f, rateIncludes: { ...f.rateIncludes, [k]: e.target.checked } })
                    }
                  />
                  Includes {k}
                </label>
              ))}
            </div>

            <div className="sm:col-span-2 pt-2 text-[12px] uppercase tracking-wider text-mute font-semibold">
              {def.name} details
            </div>
            {def.attributes.map((a) =>
              a.type === "boolean" ? (
                <label key={a.key} className="flex items-center gap-2 h-11">
                  <input
                    type="checkbox"
                    checked={f.attributes[a.key] === true}
                    onChange={(e) =>
                      setF({ ...f, attributes: { ...f.attributes, [a.key]: e.target.checked } })
                    }
                  />
                  {a.label}
                </label>
              ) : (
                <Field
                  key={a.key}
                  id={`attr-${a.key}`}
                  label={`${a.label}${"unit" in a && a.unit ? ` (${a.unit})` : ""}`}
                  required={a.required}
                  inputMode={a.type === "number" ? "decimal" : "text"}
                  value={String(f.attributes[a.key] ?? "")}
                  error={
                    errors[`attributes.${a.key}`] ??
                    (errors["attributes"] && a.required && !f.attributes[a.key]
                      ? errors["attributes"]
                      : undefined)
                  }
                  onChange={(e) =>
                    setF({ ...f, attributes: { ...f.attributes, [a.key]: e.target.value } })
                  }
                />
              ),
            )}

            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="description" className="text-[13px]">
                Description
              </Label>
              <Textarea
                id="description"
                rows={3}
                value={f.description}
                onChange={set("description")}
              />
            </div>
          </fieldset>
          {!current && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-[13px]">
              <label className="h-9 px-3 rounded-lg border border-line bg-card text-[12px] font-semibold flex items-center gap-2 cursor-pointer">
                <ImagePlus size={14} />
                {pendingPhotos.length
                  ? `${pendingPhotos.length} photo${pendingPhotos.length > 1 ? "s" : ""} chosen`
                  : "Choose photos"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS_PER_LISTING);
                    const big = files.find((x) => x.size > MAX_PHOTO_BYTES);
                    if (big) return void toast.error(`${big.name} is larger than 8 MB`);
                    setPendingPhotos(files);
                  }}
                />
              </label>
              {pendingPhotos.length > 0 && (
                <button
                  type="button"
                  className="text-mute hover:text-ink"
                  onClick={() => setPendingPhotos([])}
                >
                  Clear
                </button>
              )}
            </div>
          )}
          {editable && (
            <Btn type="submit" variant="dark" className="mt-4" disabled={busy || photos.isPending}>
              {busy ? "Saving…" : current ? "Save changes" : "Save as draft"}
            </Btn>
          )}
        </form>

        {current && (
          <section className="border-t border-line pt-4 mt-2 space-y-3">
            <div className="flex items-center gap-3">
              <div className="font-semibold text-[14px] mr-auto">
                Site photos{" "}
                <span className="text-mute font-normal text-[12px]">
                  ({current.photos.length}/{MAX_PHOTOS_PER_LISTING} · JPG, PNG or WebP, max 8 MB)
                </span>
              </div>
              {(status === "draft" ||
                status === "rejected" ||
                status === "approved" ||
                status === "correction_requested" ||
                status === "expired") &&
                current.photos.length < MAX_PHOTOS_PER_LISTING && (
                  <label className="h-9 px-3 rounded-lg border border-line bg-card text-[12px] font-semibold flex items-center gap-2 cursor-pointer">
                    <ImagePlus size={14} />
                    {photos.isPending ? "Uploading…" : "Add photos"}
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      disabled={photos.isPending}
                      onChange={(e) => addPhotos(e.target.files)}
                    />
                  </label>
                )}
            </div>
            {current.photos.length ? (
              <div className="flex flex-wrap gap-3">
                {current.photos.map((p) => (
                  <div key={p.fileId} className="relative">
                    <img
                      src={photoSrc(p.url, 320)}
                      alt={p.kind ? `Site, ${PHOTO_KIND_LABEL[p.kind]}` : "Site"}
                      className="h-24 w-36 object-cover rounded-md border border-line"
                    />
                    <select
                      aria-label="Photo type"
                      className={`${selectCls} mt-1 h-8 w-36 text-[12px]`}
                      value={p.kind ?? ""}
                      disabled={
                        tagPhoto.isPending || status === "pending" || status === "suspended"
                      }
                      onChange={(e) =>
                        tagPhoto.mutate(
                          {
                            id: current.inventoryId,
                            fileId: p.fileId,
                            kind: (e.target.value || null) as PhotoKind | null,
                          },
                          {
                            onSuccess: (l) => setCurrent(l as Listing),
                            onError: (x) => toast.error(x.message),
                          },
                        )
                      }
                    >
                      <option value="">Type</option>
                      {PHOTO_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {PHOTO_KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                    {(status === "draft" ||
                      status === "rejected" ||
                      status === "correction_requested" ||
                      status === "expired") && (
                      <button
                        type="button"
                        aria-label="Remove photo"
                        onClick={() =>
                          removePhoto.mutate(
                            { id: current.inventoryId, fileId: p.fileId },
                            {
                              onSuccess: (l) => setCurrent(l as Listing),
                              onError: (e) => toast.error(e.message),
                            },
                          )
                        }
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-navy text-navy-foreground grid place-items-center"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="No photos" />
            )}

            {(status === "draft" ||
              status === "rejected" ||
              status === "correction_requested" ||
              status === "expired") && (
              <div className="flex items-center gap-3 pt-2">
                <Btn
                  onClick={sendForReview}
                  disabled={submit.isPending || photos.isPending || status === "rejected"}
                >
                  {submit.isPending ? "Submitting…" : "Submit for admin review"}
                </Btn>
              </div>
            )}
            {submitProblems.length > 0 && (
              <ul role="alert" className="list-disc pl-5 text-[12px] text-destructive space-y-0.5">
                {submitProblems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        {current && <PermitSection inventoryId={current.inventoryId} />}
        {current && <SiteGpsSection inventoryId={current.inventoryId} />}
        {current && <ListingOwnership inventoryId={current.inventoryId} />}
      </DialogContent>
    </Dialog>
  );
}
