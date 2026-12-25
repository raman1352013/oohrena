import { useState } from "react";
import { toast } from "sonner";
import {
  SALES_LEAD_KINDS,
  SALES_LEAD_KIND_LABEL,
  SALES_SOURCES,
  SALES_SOURCE_LABEL,
  SELECTABLE_VENDOR_CATEGORIES,
  VENDOR_CATEGORY_LABEL,
  type SalesLeadCreateInput,
  type SalesLeadDetail,
  type SalesLeadKind,
  type SalesSource,
  type SelectableVendorCategory,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import {
  AreaField,
  FormDialog,
  SelectField,
  WhenField,
  problemsOf,
  type Errors,
} from "@/components/app/fields";
import { LocalityField } from "@/components/app/LocationFields";
import { Notice } from "@/components/app/kit";
import { ApiError } from "@/lib/api";
import { useCan, useSession } from "@/lib/auth";
import { useAddSalesLead, useSalesActions } from "@/lib/crm-api";
import { istIso, istLocal } from "@/lib/location";
import { useMyCities } from "@/lib/management-api";
import { useAssignable } from "@/lib/staff-api";

type Contact = {
  businessName: string;
  contactName: string;
  mobile: string;
  email: string;
  area: string;
  categories: SelectableVendorCategory[];
  industry: string;
  source: SalesSource | "";
  campaign: string;
  expectedValue: string;
};
const value = (v: string) => (v.trim() ? Math.round(Number(v)) : null);

/** What they do, as tick boxes. */
export function CategoryBoxes({
  value: chosen,
  onChange,
  error,
}: {
  value: readonly string[];
  onChange: (v: SelectableVendorCategory[]) => void;
  error?: string | undefined;
}) {
  return (
    <fieldset className="space-y-1.5 text-[13px] text-ink">
      <legend className="mb-1.5">
        What they do{" "}
        <span aria-hidden className="text-destructive">
          *
        </span>
      </legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-lg border border-line p-3">
        {SELECTABLE_VENDOR_CATEGORIES.map((c) => (
          <label key={c} className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4"
              checked={chosen.includes(c)}
              onChange={(e) =>
                onChange(
                  SELECTABLE_VENDOR_CATEGORIES.filter((x) =>
                    x === c ? e.target.checked : chosen.includes(x),
                  ),
                )
              }
            />
            {VENDOR_CATEGORY_LABEL[c]}
          </label>
        ))}
      </div>
      {error && <p className="text-[12px] text-destructive">{error}</p>}
    </fieldset>
  );
}

function ContactFields({
  kind,
  city,
  f,
  set,
  errors,
}: {
  kind: SalesLeadKind;
  city: string;
  f: Contact;
  set: (p: Partial<Contact>) => void;
  errors: Errors;
}) {
  const text = (
    k: "businessName" | "contactName" | "mobile" | "email" | "industry" | "campaign",
    label: string,
    more: Pick<React.InputHTMLAttributes<HTMLInputElement>, "required" | "type" | "inputMode"> = {},
  ) => (
    <Field
      id={`lead-${k}`}
      label={label}
      value={f[k]}
      error={errors[k]}
      onChange={(e) => set({ [k]: e.target.value })}
      {...more}
    />
  );
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {text("businessName", "Business name", { required: true })}
        {text("contactName", "Contact person", { required: true })}
        {text("mobile", "Mobile", { required: true, type: "tel", inputMode: "tel" })}
        {text("email", "Email", { type: "email" })}
        <LocalityField
          id="lead-area"
          label="Area"
          city={city}
          value={f.area}
          error={errors["area"]}
          onChange={(e) => set({ area: e.target.value })}
        />
        {kind === "advertiser" && text("industry", "Industry")}
        <SelectField
          id="lead-source"
          label="Source"
          required
          value={f.source}
          onChange={(v) => set({ source: v as SalesSource })}
          empty="Select source"
          options={SALES_SOURCES.map((s) => ({ value: s, label: SALES_SOURCE_LABEL[s] }))}
          error={errors["source"]}
        />
        {text("campaign", "Marketing activity")}
        <Field
          id="lead-value"
          label="Expected value (₹)"
          type="number"
          min={0}
          value={f.expectedValue}
          error={errors["expectedValue"]}
          onChange={(e) => set({ expectedValue: e.target.value })}
        />
      </div>
      {kind === "vendor" && (
        <CategoryBoxes
          value={f.categories}
          onChange={(categories) => set({ categories })}
          error={errors["categories"]}
        />
      )}
    </>
  );
}

export function AddLeadDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (id: string) => void;
}) {
  const add = useAddSalesLead();
  const me = useSession().data;
  const assign = useCan("crm.assign");
  const cities = useMyCities().data ?? [];
  const [kind, setKind] = useState<SalesLeadKind>("vendor");
  const [f, setF] = useState<Contact>({
    businessName: "",
    contactName: "",
    mobile: "",
    email: "",
    area: "",
    categories: [],
    industry: "",
    source: "",
    campaign: "",
    expectedValue: "",
  });
  const [picked, setPicked] = useState("");
  const cityId = picked || (cities.length === 1 ? cities[0]!.cityId : "");
  const [ownerId, setOwner] = useState("");
  const [note, setNote] = useState("");
  const [next, setNext] = useState("");
  const [duplicateReason, setDuplicateReason] = useState("");
  const people = useAssignable({ for: "crm", cityId: cityId || null }).data ?? [];
  const p = add.error ? problemsOf(add.error) : undefined;
  const matches =
    add.error instanceof ApiError && add.error.code === "POSSIBLE_DUPLICATE"
      ? ((add.error.details as { matches?: string[] } | undefined)?.matches ?? [p!.message])
      : null;

  function submit() {
    // The server checks every field; an empty choice comes back as a message on that field.
    const body = {
      ...f,
      kind,
      cityId,
      mobile: f.mobile.replace(/\s/g, ""),
      email: f.email.trim() || null,
      categories: kind === "vendor" ? f.categories : [],
      expectedValue: value(f.expectedValue),
      note,
      ownerId: ownerId || null,
      nextFollowUp: next ? { dueAt: istIso(next), note: "" } : null,
      ...(duplicateReason.trim() ? { duplicateReason } : {}),
    } as SalesLeadCreateInput;
    add.mutate(body, {
      onSuccess: (l) => {
        toast.success(`${l.salesLeadId} added`);
        onClose();
        onAdded(l.salesLeadId);
      },
    });
  }

  return (
    <FormDialog
      title="Add lead"
      action={matches ? "Add anyway" : "Add"}
      wide
      busy={add.isPending}
      error={matches ? undefined : p?.message}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SelectField
          id="lead-kind"
          label="Kind"
          value={kind}
          onChange={(v) => setKind(v as SalesLeadKind)}
          options={SALES_LEAD_KINDS.map((k) => ({ value: k, label: SALES_LEAD_KIND_LABEL[k] }))}
        />
        <SelectField
          id="lead-city"
          label="City"
          required
          value={cityId}
          onChange={(v) => {
            setPicked(v);
            setOwner("");
          }}
          empty="Select city"
          options={cities.map((c) => ({ value: c.cityId, label: `${c.city}, ${c.stateCode}` }))}
          error={p?.fields["cityId"]}
        />
      </div>
      <ContactFields
        kind={kind}
        city={cities.find((c) => c.cityId === cityId)?.city ?? ""}
        f={f}
        set={(x) => setF((o) => ({ ...o, ...x }))}
        errors={p?.fields ?? {}}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {assign && (
          <SelectField
            id="lead-owner"
            label="With"
            value={ownerId}
            onChange={setOwner}
            empty="Me"
            options={people
              .filter((x) => x.userId !== me?.userId)
              .map((x) => ({ value: x.userId, label: x.fullName }))}
            error={p?.fields["ownerId"]}
          />
        )}
        <WhenField
          id="lead-next"
          label="First follow-up"
          value={next}
          min={istLocal(Date.now())}
          onChange={setNext}
          error={p?.fields["nextFollowUp"] ?? p?.fields["dueAt"]}
        />
      </div>
      <AreaField id="lead-note" label="Note" value={note} onChange={setNote} rows={2} />
      {matches && (
        <div className="space-y-3">
          <Notice tone="hold">
            {matches.map((m) => (
              <div key={m}>{m}</div>
            ))}
          </Notice>
          <Field
            id="lead-duplicate"
            label="Why this is a new lead"
            required
            value={duplicateReason}
            onChange={(e) => setDuplicateReason(e.target.value)}
          />
        </div>
      )}
    </FormDialog>
  );
}

export function EditLeadDialog({ l, onClose }: { l: SalesLeadDetail; onClose: () => void }) {
  const { edit } = useSalesActions(l.salesLeadId);
  const [f, setF] = useState<Contact>({
    businessName: l.businessName,
    contactName: l.contactName,
    mobile: l.mobile,
    email: l.email ?? "",
    area: l.area,
    categories: l.categories as SelectableVendorCategory[],
    industry: l.industry,
    source: l.source,
    campaign: l.campaign,
    expectedValue: l.expectedValue === null ? "" : String(l.expectedValue),
  });
  const p = edit.error ? problemsOf(edit.error) : undefined;
  return (
    <FormDialog
      title="Edit lead"
      action="Save"
      wide
      busy={edit.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        edit.mutate(
          {
            businessName: f.businessName,
            contactName: f.contactName,
            mobile: f.mobile.replace(/\s/g, ""),
            email: f.email.trim() || null,
            area: f.area,
            campaign: f.campaign,
            industry: f.industry,
            categories: f.categories,
            expectedValue: value(f.expectedValue),
            ...(f.source ? { source: f.source } : {}),
          },
          { onSuccess: onClose },
        )
      }
    >
      <ContactFields
        kind={l.kind}
        city={l.city}
        f={f}
        set={(x) => setF((o) => ({ ...o, ...x }))}
        errors={p?.fields ?? {}}
      />
    </FormDialog>
  );
}
