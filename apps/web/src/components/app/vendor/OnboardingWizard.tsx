import { useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, AlertCircle, ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import {
  AVAILABILITY_UPDATE_FREQUENCIES,
  BUSINESS_TYPES,
  BUSINESS_TYPE_LABEL,
  COMMUNICATION_LANGUAGES,
  DECLARATION_ITEMS,
  EXECUTION_SERVICES,
  EXECUTION_SERVICE_LABEL,
  SELECTABLE_VENDOR_CATEGORIES,
  type StateCode,
  isSelectableVendorCategory,
  VENDOR_CATEGORY_LABEL,
  WIZARD_STEPS,
  WIZARD_STEP_LABEL,
  type OnboardingBusinessInput,
  type OnboardingCategoryInput,
  type OnboardingDeclarationInput,
  type OnboardingExecutionInput,
  type OnboardingSlaInput,
  type OnboardingStep,
  type OnboardingTerritoryInput,
  type WizardStep,
} from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { useVendorMe, type VendorPlace } from "@/lib/inventory-api";
import {
  useOnboarding,
  useSaveStep,
  useSubmitOnboarding,
  type OnboardingSubmitResult,
} from "@/lib/vendor-onboarding-api";
import { Btn, KCard, Loading, Pill } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { SelectField } from "@/components/app/fields";
import {
  MasterCitiesField,
  MasterCitySelect,
  StateDistrictCityFields,
} from "@/components/app/LocationFields";
import { BankPanel, KycPanel } from "./KycPanel";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { selectCls } from "@/lib/format";
import { cn } from "@/lib/utils";

interface OnboardingWizardProps {
  onSubmitted?: ((result: OnboardingSubmitResult) => void) | undefined;
}

export function OnboardingWizard({ onSubmitted }: OnboardingWizardProps) {
  const meQuery = useVendorMe();
  const onboardingQuery = useOnboarding();
  const [activeStep, setActiveStep] = useState<WizardStep>("business");

  if (meQuery.isPending || onboardingQuery.isPending) return <Loading />;
  if (meQuery.isError) return <div className="p-8 text-destructive">{meQuery.error.message}</div>;
  if (onboardingQuery.isError)
    return <div className="p-8 text-destructive">{onboardingQuery.error.message}</div>;

  const me = meQuery.data;
  const state = onboardingQuery.data;

  // Find prerequisite steps that are missing before declaration
  const prereqSteps: WizardStep[] = [
    "business",
    "category",
    "territory",
    "execution",
    "sla",
    "documents",
    "bank",
  ];
  const missingPrereqs = prereqSteps.filter((s) => !state.steps[s]);

  const stepIndex = WIZARD_STEPS.indexOf(activeStep);
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === WIZARD_STEPS.length - 1;

  function goNext() {
    if (stepIndex < WIZARD_STEPS.length - 1) {
      setActiveStep(WIZARD_STEPS[stepIndex + 1]!);
    }
  }

  function goBack() {
    if (stepIndex > 0) {
      setActiveStep(WIZARD_STEPS[stepIndex - 1]!);
    }
  }

  return (
    <div className="max-w-[1100px] mx-auto py-6 px-4 md:px-8 space-y-6">
      {/* Wizard Header Banner */}
      <div className="bg-card border border-line rounded-xl p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-semibold text-[18px] text-ink">{me.legalName}</span>
            <Pill tone="saffron">Onboarding Setup</Pill>
          </div>
          <p className="text-mute text-[13px]">
            Complete all 8 steps to submit your verified profile for Central Admin review.
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs text-mute font-medium mb-1">Progress</div>
          <div className="text-[15px] font-semibold text-ink tabular-nums">
            {Object.values(state.steps).filter(Boolean).length} / 8 Completed
          </div>
        </div>
      </div>

      {/* The Documents step shows it itself, next to the papers to replace. */}
      {me.kycStatus === "rejected" && activeStep !== "documents" && (
        <div
          role="status"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-[13px] text-destructive"
        >
          <div className="font-semibold">KYC was rejected</div>
          <div className="mt-0.5">Reason: {me.kycReason}</div>
        </div>
      )}

      {/* Main Stepper Layout */}
      <div className="md:grid md:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Step Navigator (Desktop) / Horizontal Bar (Mobile) */}
        <nav
          aria-label="Onboarding Steps"
          className="flex md:flex-col gap-1 overflow-x-auto pb-2 md:pb-0 [scrollbar-width:none] shrink-0"
        >
          {WIZARD_STEPS.map((s, idx) => {
            const isDone = state.steps[s];
            const isActive = activeStep === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setActiveStep(s)}
                className={cn(
                  "flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left text-[13px] transition whitespace-nowrap shrink-0",
                  isActive
                    ? "bg-navy text-navy-foreground font-semibold shadow-sm"
                    : isDone
                      ? "bg-card text-ink hover:bg-canvas border border-line"
                      : "text-mute hover:text-ink hover:bg-card border border-transparent",
                )}
              >
                <span
                  className={cn(
                    "w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0",
                    isActive
                      ? "bg-white text-navy"
                      : isDone
                        ? "bg-verified/15 text-verified"
                        : "bg-muted text-mute",
                  )}
                >
                  {isDone ? <Check size={12} strokeWidth={3} /> : idx + 1}
                </span>
                <span className="truncate">{WIZARD_STEP_LABEL[s]}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Active Step Container */}
        <div className="min-w-0">
          {activeStep === "business" && (
            <BusinessStepForm
              defaultValues={state.data.business}
              legalNameFallback={me.legalName}
              place={me.place}
              panFallback={me.pan}
              onSaved={goNext}
            />
          )}

          {activeStep === "category" && (
            <CategoryStepForm
              defaultValues={state.data.category}
              categoriesFallback={me.categories}
              onSaved={goNext}
              onBack={goBack}
            />
          )}

          {activeStep === "territory" && (
            <TerritoryStepForm
              defaultValues={state.data.territory}
              place={me.place}
              onSaved={goNext}
              onBack={goBack}
            />
          )}

          {activeStep === "execution" && (
            <ExecutionStepForm
              defaultValues={state.data.execution}
              onSaved={goNext}
              onBack={goBack}
            />
          )}

          {activeStep === "sla" && (
            <SlaStepForm defaultValues={state.data.sla} onSaved={goNext} onBack={goBack} />
          )}

          {activeStep === "documents" && (
            <div className="space-y-5">
              <KycPanel me={me} />
              <div className="flex justify-between items-center pt-2">
                <Btn variant="secondary" onClick={goBack}>
                  <ArrowLeft size={15} /> Back
                </Btn>
                <Btn variant="primary" onClick={goNext}>
                  Next: Bank <ArrowRight size={15} />
                </Btn>
              </div>
            </div>
          )}

          {activeStep === "bank" && (
            <div className="space-y-5">
              <BankPanel me={me} />
              <div className="flex justify-between items-center pt-2">
                <Btn variant="secondary" onClick={goBack}>
                  <ArrowLeft size={15} /> Back
                </Btn>
                <Btn variant="primary" onClick={goNext}>
                  Next: Declaration <ArrowRight size={15} />
                </Btn>
              </div>
            </div>
          )}

          {activeStep === "declaration" && (
            <DeclarationStepForm
              city={me.city}
              designation={state.data.business?.designation ?? ""}
              missingPrereqs={missingPrereqs}
              onBack={goBack}
              onSubmitted={onSubmitted}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** The server's answer to a step: each problem on its own field, and in words when the form has no such field. */
function useStepErrors() {
  const [message, setMessage] = useState<string>();
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const onForm = useRef(new Set<string>());
  return {
    message,
    of: (field: string) => {
      onForm.current.add(field);
      return fields[field]?.[0];
    },
    clear: () => {
      setMessage(undefined);
      setFields({});
    },
    show: (err: Error) => {
      const wrong = err instanceof ApiError ? err.fieldErrors : {};
      const names = Object.keys(wrong);
      setFields(wrong);
      setMessage(
        names.length && names.every((n) => onForm.current.has(n))
          ? "Check the highlighted fields"
          : err.message,
      );
    },
  };
}

/** A whole number that starts empty: these answers are the vendor's own, so none is made up. */
function NumberField({
  value,
  onValue,
  ...field
}: Omit<React.ComponentProps<typeof Field>, "value" | "onChange" | "type"> & {
  value: number | undefined;
  onValue: (value: number | undefined) => void;
}) {
  return (
    <Field
      {...field}
      type="number"
      inputMode="numeric"
      value={value ?? ""}
      onChange={(e) => onValue(e.target.value === "" ? undefined : Number(e.target.value))}
    />
  );
}

/* ========================================================================= */
/* 1. Step: Business Form                                                    */
/* ========================================================================= */
type BusinessForm = Omit<
  OnboardingBusinessInput,
  "businessType" | "yearEstablished" | "officeAddress"
> & {
  businessType: OnboardingBusinessInput["businessType"] | "";
  yearEstablished: number | undefined;
  officeAddress: Omit<OnboardingBusinessInput["officeAddress"], "stateCode"> & {
    stateCode: StateCode | "";
  };
};

function BusinessStepForm({
  defaultValues,
  legalNameFallback,
  place,
  panFallback,
  onSaved,
}: {
  defaultValues?: OnboardingBusinessInput | undefined;
  legalNameFallback: string;
  place: VendorPlace;
  panFallback?: string | null | undefined;
  onSaved: () => void;
}) {
  const saveMutation = useSaveStep("business");
  const [form, setForm] = useState<BusinessForm>({
    legalName: defaultValues?.legalName ?? legalNameFallback,
    tradeName: defaultValues?.tradeName ?? "",
    designation: defaultValues?.designation ?? "",
    whatsapp: defaultValues?.whatsapp ?? "",
    website: defaultValues?.website ?? "",
    officeAddress: {
      line1: defaultValues?.officeAddress?.line1 ?? "",
      line2: defaultValues?.officeAddress?.line2 ?? "",
      city: defaultValues?.officeAddress?.city ?? place?.city ?? "",
      district: defaultValues?.officeAddress?.district ?? place?.district ?? "",
      stateCode: defaultValues?.officeAddress?.stateCode ?? place?.stateCode ?? "",
      pin: defaultValues?.officeAddress?.pin ?? "",
    },
    businessType: defaultValues?.businessType ?? "",
    yearEstablished: defaultValues?.yearEstablished,
    pan: defaultValues?.pan ?? (panFallback || ""),
    gstin: defaultValues?.gstin ?? "",
    udyam: defaultValues?.udyam ?? "",
    language: defaultValues?.language ?? "english",
  });
  const errors = useStepErrors();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    errors.clear();

    // What is still empty comes back from the server as a message on its field.
    const payload = {
      ...form,
      tradeName: form.tradeName ? form.tradeName : undefined,
      whatsapp: form.whatsapp ? form.whatsapp : undefined,
      website: form.website ? form.website : undefined,
      gstin: form.gstin ? form.gstin : undefined,
      udyam: form.udyam ? form.udyam : undefined,
      officeAddress: {
        ...form.officeAddress,
        line2: form.officeAddress.line2 ? form.officeAddress.line2 : undefined,
      },
    } as OnboardingBusinessInput;

    saveMutation.mutate(payload, {
      onSuccess: () => {
        toast.success("Business details saved");
        onSaved();
      },
      onError: errors.show,
    });
  }

  return (
    <KCard title="Step 1 — Business Details">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormError message={errors.message} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field
            id="legalName"
            label="Legal Company Name"
            value={form.legalName}
            error={errors.of("legalName")}
            onChange={(e) => setForm({ ...form, legalName: e.target.value })}
            required
          />
          <Field
            id="tradeName"
            label="Trade / Brand Name"
            value={form.tradeName ?? ""}
            error={errors.of("tradeName")}
            onChange={(e) => setForm({ ...form, tradeName: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SelectField
            id="businessType"
            label="Business Type"
            required
            value={form.businessType}
            onChange={(v) => setForm({ ...form, businessType: v as BusinessForm["businessType"] })}
            empty="Select type"
            options={BUSINESS_TYPES.map((bt) => ({ value: bt, label: BUSINESS_TYPE_LABEL[bt] }))}
            error={errors.of("businessType")}
          />

          <NumberField
            id="yearEstablished"
            label="Year Established"
            min={1900}
            max={new Date().getFullYear()}
            value={form.yearEstablished}
            error={errors.of("yearEstablished")}
            onValue={(yearEstablished) => setForm({ ...form, yearEstablished })}
            required
          />

          <Field
            id="designation"
            label="Your Designation"
            value={form.designation}
            error={errors.of("designation")}
            onChange={(e) => setForm({ ...form, designation: e.target.value })}
            required
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field
            id="pan"
            label="Company PAN"
            value={form.pan}
            error={errors.of("pan")}
            onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
            maxLength={10}
            required
          />
          <Field
            id="gstin"
            label="GSTIN (Optional)"
            value={form.gstin ?? ""}
            error={errors.of("gstin")}
            onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
            maxLength={15}
          />
          <Field
            id="udyam"
            label="Udyam Number (Optional)"
            placeholder="UDYAM-XX-00-0000000"
            value={form.udyam ?? ""}
            error={errors.of("udyam")}
            onChange={(e) => setForm({ ...form, udyam: e.target.value.toUpperCase() })}
          />
        </div>

        <div className="border-t border-line pt-3">
          <h3 className="font-semibold text-[14px] text-ink mb-3">Office Address</h3>
          <div className="space-y-3">
            <Field
              id="line1"
              label="Address Line 1"
              value={form.officeAddress.line1}
              error={errors.of("officeAddress.line1")}
              onChange={(e) =>
                setForm({
                  ...form,
                  officeAddress: { ...form.officeAddress, line1: e.target.value },
                })
              }
              required
            />
            <Field
              id="line2"
              label="Address Line 2 (Optional)"
              value={form.officeAddress.line2 ?? ""}
              error={errors.of("officeAddress.line2")}
              onChange={(e) =>
                setForm({
                  ...form,
                  officeAddress: { ...form.officeAddress, line2: e.target.value },
                })
              }
            />
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <StateDistrictCityFields
                stateCode={form.officeAddress.stateCode}
                district={form.officeAddress.district}
                city={form.officeAddress.city}
                stateId="stateCode"
                districtId="district"
                cityId="city"
                required
                stateError={errors.of("officeAddress.stateCode")}
                districtError={errors.of("officeAddress.district")}
                cityError={errors.of("officeAddress.city")}
                onChange={(next) =>
                  setForm({
                    ...form,
                    officeAddress: {
                      ...form.officeAddress,
                      ...next,
                    },
                  })
                }
              />
              <Field
                id="pin"
                label="PIN Code"
                value={form.officeAddress.pin}
                error={errors.of("officeAddress.pin")}
                onChange={(e) =>
                  setForm({
                    ...form,
                    officeAddress: { ...form.officeAddress, pin: e.target.value },
                  })
                }
                maxLength={6}
                required
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-line pt-3">
          <Field
            id="whatsapp"
            label="WhatsApp Contact (Optional)"
            placeholder="+919876543210"
            value={form.whatsapp ?? ""}
            error={errors.of("whatsapp")}
            onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
          />
          <Field
            id="website"
            label="Website (Optional)"
            placeholder="https://..."
            value={form.website ?? ""}
            error={errors.of("website")}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
          />
          <div className="space-y-1.5">
            <Label htmlFor="language" className="text-[13px] text-ink">
              Preferred Language
            </Label>
            <select
              id="language"
              value={form.language}
              onChange={(e) =>
                setForm({
                  ...form,
                  language: e.target.value as OnboardingBusinessInput["language"],
                })
              }
              className={selectCls}
            >
              {COMMUNICATION_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l.charAt(0).toUpperCase() + l.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t border-line">
          <Btn type="submit" variant="primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving..." : "Save & Next"} <ArrowRight size={15} />
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

/* ========================================================================= */
/* 2. Step: Category Form                                                    */
/* ========================================================================= */
function CategoryStepForm({
  defaultValues,
  categoriesFallback,
  onSaved,
  onBack,
}: {
  defaultValues?: OnboardingCategoryInput | undefined;
  categoriesFallback?: readonly string[] | undefined;
  onSaved: () => void;
  onBack: () => void;
}) {
  const saveMutation = useSaveStep("category");
  const [selected, setSelected] = useState<OnboardingCategoryInput["categories"]>(() => {
    // Older sign-ups may hold "proposed_super_vendor"; it is no longer selectable, so drop it here.
    const saved = (defaultValues?.categories ?? categoriesFallback ?? []).filter(
      isSelectableVendorCategory,
    );
    return saved.length ? saved : ["media_owner"];
  });
  const [otherCategory, setOtherCategory] = useState(defaultValues?.otherCategory ?? "");
  const [error, setError] = useState<string>();

  function toggle(cat: OnboardingCategoryInput["categories"][number]) {
    if (selected.includes(cat)) {
      setSelected(selected.filter((c) => c !== cat));
    } else {
      setSelected([...selected, cat]);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (selected.length === 0) {
      return setError("Select at least one category");
    }
    if (selected.includes("other") && !otherCategory.trim()) {
      return setError("Please describe the other category");
    }

    const payload: OnboardingCategoryInput = {
      categories: selected,
      otherCategory: selected.includes("other") ? otherCategory : undefined,
    };

    saveMutation.mutate(payload, {
      onSuccess: () => {
        toast.success("Category details saved");
        onSaved();
      },
      onError: (err) => setError(err.message),
    });
  }

  return (
    <KCard title="Step 2 — Business Category">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormError message={error} />
        <p className="text-[13px] text-mute mb-2">
          Select all categories that apply to your outdoor media operations:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SELECTABLE_VENDOR_CATEGORIES.map((cat) => {
            const checked = selected.includes(cat);
            return (
              <label
                key={cat}
                className={cn(
                  "flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition select-none",
                  checked
                    ? "bg-navy/5 border-navy text-ink"
                    : "bg-card border-line text-mute hover:text-ink hover:bg-canvas",
                )}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => toggle(cat)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-[13px] text-ink leading-tight">
                    {VENDOR_CATEGORY_LABEL[cat]}
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {selected.includes("other") && (
          <div className="pt-2">
            <Field
              id="otherCategory"
              label="Describe Other Category"
              value={otherCategory}
              onChange={(e) => setOtherCategory(e.target.value)}
              required
            />
          </div>
        )}

        <div className="flex justify-between items-center pt-3 border-t border-line">
          <Btn type="button" variant="secondary" onClick={onBack}>
            <ArrowLeft size={15} /> Back
          </Btn>
          <Btn type="submit" variant="primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving..." : "Save & Next"} <ArrowRight size={15} />
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

/* ========================================================================= */
/* 3. Step: Territory Form                                                   */
/* ========================================================================= */
type TerritoryForm = Omit<
  OnboardingTerritoryInput,
  "stateCode" | "networkSize" | "approxSites" | "responseTimeH"
> & {
  stateCode: StateCode | "";
  networkSize: number | undefined;
  approxSites: number | undefined;
  responseTimeH: number | undefined;
};

function TerritoryStepForm({
  defaultValues,
  place,
  onSaved,
  onBack,
}: {
  defaultValues?: OnboardingTerritoryInput | undefined;
  place: VendorPlace;
  onSaved: () => void;
  onBack: () => void;
}) {
  const saveMutation = useSaveStep("territory");
  const [form, setForm] = useState<TerritoryForm>({
    primaryCity: defaultValues?.primaryCity ?? place?.city ?? "",
    primaryDistrict: defaultValues?.primaryDistrict ?? place?.district ?? "",
    stateCode: defaultValues?.stateCode ?? place?.stateCode ?? "",
    otherCities: defaultValues?.otherCities ?? [],
    statesServed: defaultValues?.statesServed ?? [],
    networkSize: defaultValues?.networkSize,
    approxSites: defaultValues?.approxSites,
    outsideCity: defaultValues?.outsideCity ?? false,
    responseTimeH: defaultValues?.responseTimeH,
  });
  const errors = useStepErrors();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    errors.clear();

    const { stateCode, statesServed } = form;
    const payload = {
      ...form,
      statesServed: !stateCode || statesServed.includes(stateCode) ? statesServed : [stateCode],
    } as OnboardingTerritoryInput;

    saveMutation.mutate(payload, {
      onSuccess: () => {
        toast.success("Territory details saved");
        onSaved();
      },
      onError: errors.show,
    });
  }

  return (
    <KCard title="Step 3 — Operational Territory">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormError message={errors.message} />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StateDistrictCityFields
            stateCode={form.stateCode}
            district={form.primaryDistrict}
            city={form.primaryCity}
            stateId="tStateCode"
            districtId="primaryDistrict"
            cityId="primaryCity"
            districtLabel="Primary District"
            cityLabel="Primary City"
            required
            stateError={errors.of("stateCode")}
            districtError={errors.of("primaryDistrict")}
            cityError={errors.of("primaryCity")}
            onChange={(next) =>
              setForm({
                ...form,
                stateCode: next.stateCode,
                primaryDistrict: next.district,
                primaryCity: next.city,
              })
            }
          />
        </div>

        <MasterCitiesField
          id="otherCities"
          label="Other cities"
          value={form.otherCities}
          state={form.stateCode}
          error={errors.of("otherCities")}
          onChange={(otherCities) => setForm({ ...form, otherCities })}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <NumberField
            id="networkSize"
            label="Total Network Media Count"
            min={0}
            value={form.networkSize}
            error={errors.of("networkSize")}
            onValue={(networkSize) => setForm({ ...form, networkSize })}
            required
          />
          <NumberField
            id="approxSites"
            label="Approx Geographic Sites"
            min={0}
            value={form.approxSites}
            error={errors.of("approxSites")}
            onValue={(approxSites) => setForm({ ...form, approxSites })}
            required
          />
          <NumberField
            id="responseTimeH"
            label="Response Time (Hours)"
            min={1}
            max={720}
            value={form.responseTimeH}
            error={errors.of("responseTimeH")}
            onValue={(responseTimeH) => setForm({ ...form, responseTimeH })}
            required
          />
        </div>

        <label className="flex items-center gap-2.5 pt-2 cursor-pointer select-none">
          <Checkbox
            checked={form.outsideCity}
            onCheckedChange={(checked) => setForm({ ...form, outsideCity: !!checked })}
          />
          <span className="text-[13px] text-ink">
            Available for execution outside primary city limits (highways & district boundaries)
          </span>
        </label>

        <div className="flex justify-between items-center pt-3 border-t border-line">
          <Btn type="button" variant="secondary" onClick={onBack}>
            <ArrowLeft size={15} /> Back
          </Btn>
          <Btn type="submit" variant="primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving..." : "Save & Next"} <ArrowRight size={15} />
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

/* ========================================================================= */
/* 4. Step: Execution Form                                                   */
/* ========================================================================= */
function ExecutionStepForm({
  defaultValues,
  onSaved,
  onBack,
}: {
  defaultValues?: OnboardingExecutionInput | undefined;
  onSaved: () => void;
  onBack: () => void;
}) {
  const saveMutation = useSaveStep("execution");
  const [services, setServices] = useState<OnboardingExecutionInput["services"]>(
    defaultValues?.services ?? [],
  );
  const [teamSize, setTeamSize] = useState(defaultValues?.teamSize);
  const [dailyCapacity, setDailyCapacity] = useState(defaultValues?.dailyCapacity);
  const [emergencyResponseH, setEmergencyResponseH] = useState(defaultValues?.emergencyResponseH);
  const [equipment, setEquipment] = useState(defaultValues?.equipment ?? "");
  const [usesSubcontractors, setUsesSubcontractors] = useState(
    defaultValues?.usesSubcontractors ?? false,
  );
  const [execContact, setExecContact] = useState(
    defaultValues?.executionContact ?? { name: "", mobile: "" },
  );
  const [missing, setMissing] = useState<string>();
  const errors = useStepErrors();

  function toggleService(srv: OnboardingExecutionInput["services"][number]) {
    if (services.includes(srv)) {
      setServices(services.filter((s) => s !== srv));
    } else {
      setServices([...services, srv]);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    errors.clear();
    setMissing(services.length ? undefined : "Select at least one execution service");
    if (!services.length) return;

    const payload = {
      services,
      subcontractedServices: [],
      teamSize,
      citiesCovered: [],
      dailyCapacity,
      emergencyResponseH,
      equipment: equipment.trim() ? equipment.trim() : undefined,
      usesSubcontractors,
      executionContact: {
        name: execContact.name.trim(),
        mobile: execContact.mobile.trim(),
      },
    } as OnboardingExecutionInput;

    saveMutation.mutate(payload, {
      onSuccess: () => {
        toast.success("Execution capabilities saved");
        onSaved();
      },
      onError: errors.show,
    });
  }

  return (
    <KCard title="Step 4 — Execution & Field Operations">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormError message={missing ?? errors.message} />

        <div>
          <Label className="text-[13px] text-ink mb-2 block font-semibold">Services Offered</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {EXECUTION_SERVICES.map((srv) => {
              const checked = services.includes(srv);
              return (
                <label
                  key={srv}
                  className={cn(
                    "flex items-center gap-3 p-3 rounded-lg border cursor-pointer select-none transition text-[13px]",
                    checked
                      ? "bg-navy/5 border-navy text-ink font-medium"
                      : "border-line text-mute hover:text-ink",
                  )}
                >
                  <Checkbox checked={checked} onCheckedChange={() => toggleService(srv)} />
                  <span>{EXECUTION_SERVICE_LABEL[srv]}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-line pt-3">
          <NumberField
            id="teamSize"
            label="Field Staff / Team Size"
            min={1}
            value={teamSize}
            error={errors.of("teamSize")}
            onValue={setTeamSize}
            required
          />
          <NumberField
            id="dailyCapacity"
            label="Daily Mounting Capacity (Sites/Day)"
            min={1}
            value={dailyCapacity}
            error={errors.of("dailyCapacity")}
            onValue={setDailyCapacity}
            required
          />
          <NumberField
            id="emergencyResponseH"
            label="Emergency Response (Hours)"
            min={1}
            max={720}
            value={emergencyResponseH}
            error={errors.of("emergencyResponseH")}
            onValue={setEmergencyResponseH}
            required
          />
        </div>

        <div className="border-t border-line pt-3">
          <Label htmlFor="execEquipment" className="text-[13px] text-ink mb-1 block">
            Plant & Machinery / Equipment Notes
          </Label>
          <textarea
            id="execEquipment"
            rows={2}
            className="w-full rounded-md border border-input bg-card p-2 text-sm text-ink placeholder:text-mute focus:outline-none focus:ring-1 focus:ring-ring"
            value={equipment}
            onChange={(e) => setEquipment(e.target.value)}
          />
        </div>

        <div className="border-t border-line pt-3">
          <h4 className="font-semibold text-[13px] text-ink mb-2">
            Primary Field Operations Contact
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field
              id="execContactName"
              label="Contact Person Name"
              value={execContact.name}
              error={errors.of("executionContact.name")}
              onChange={(e) => setExecContact({ ...execContact, name: e.target.value })}
              required
            />
            <Field
              id="execContactMobile"
              label="Mobile Number"
              type="tel"
              value={execContact.mobile}
              error={errors.of("executionContact.mobile")}
              onChange={(e) => setExecContact({ ...execContact, mobile: e.target.value })}
              required
            />
          </div>
        </div>

        <div className="flex justify-between items-center pt-3 border-t border-line">
          <Btn type="button" variant="secondary" onClick={onBack}>
            <ArrowLeft size={15} /> Back
          </Btn>
          <Btn type="submit" variant="primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving..." : "Save & Next"} <ArrowRight size={15} />
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

/* ========================================================================= */
/* 5. Step: SLA Form                                                         */
/* ========================================================================= */
function SlaStepForm({
  defaultValues,
  onSaved,
  onBack,
}: {
  defaultValues?: OnboardingSlaInput | undefined;
  onSaved: () => void;
  onBack: () => void;
}) {
  const saveMutation = useSaveStep("sla");
  const [updateFrequency, setUpdateFrequency] = useState<
    OnboardingSlaInput["updateFrequency"] | ""
  >(defaultValues?.updateFrequency ?? "");
  // What the vendor commits to starts un-ticked, like every other checklist (D18).
  const [canHold, setCanHold] = useState(defaultValues?.canHold ?? false);
  const [maxHoldH, setMaxHoldH] = useState(defaultValues?.maxHoldH);
  const [proofWithinSla, setProofWithinSla] = useState(defaultValues?.proofWithinSla ?? false);
  const [proofTimeH, setProofTimeH] = useState(defaultValues?.proofTimeH);
  const errors = useStepErrors();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    errors.clear();

    const payload = {
      updateFrequency,
      blackoutDates: [],
      canHold,
      maxHoldH: canHold ? maxHoldH : undefined,
      proofWithinSla,
      proofTimeH,
    } as OnboardingSlaInput;

    saveMutation.mutate(payload, {
      onSuccess: () => {
        toast.success("SLA parameters saved");
        onSaved();
      },
      onError: errors.show,
    });
  }

  return (
    <KCard title="Step 5 — Availability & Proof SLA">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormError message={errors.message} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SelectField
            id="updateFreq"
            label="Inventory Availability Frequency"
            required
            value={updateFrequency}
            onChange={(v) => setUpdateFrequency(v as OnboardingSlaInput["updateFrequency"] | "")}
            empty="Select how often"
            options={AVAILABILITY_UPDATE_FREQUENCIES.map((f) => ({
              value: f,
              label:
                f === "daily"
                  ? "Daily sync"
                  : f === "weekly"
                    ? "Weekly sync"
                    : "On request / Inquiry",
            }))}
            error={errors.of("updateFrequency")}
          />

          <NumberField
            id="proofTimeH"
            label="Proof Upload SLA After Execution (Hours)"
            min={1}
            max={720}
            value={proofTimeH}
            error={errors.of("proofTimeH")}
            onValue={setProofTimeH}
            required
          />
        </div>

        <div className="border-t border-line pt-3 space-y-3">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <Checkbox checked={canHold} onCheckedChange={(c) => setCanHold(!!c)} />
            <span className="text-[13px] text-ink font-medium">
              Accept holding requests on prospective client inquiries
            </span>
          </label>

          {canHold && (
            <div className="pl-6 w-full max-w-xs">
              <NumberField
                id="maxHoldH"
                label="Maximum Hold Duration (Hours)"
                min={1}
                max={720}
                value={maxHoldH}
                error={errors.of("maxHoldH")}
                onValue={setMaxHoldH}
                required
              />
            </div>
          )}

          <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
            <Checkbox checked={proofWithinSla} onCheckedChange={(c) => setProofWithinSla(!!c)} />
            <span className="text-[13px] text-ink">
              Commit to GPS-stamped photo proof within agreed turnaround hours
            </span>
          </label>
        </div>

        <div className="flex justify-between items-center pt-3 border-t border-line">
          <Btn type="button" variant="secondary" onClick={onBack}>
            <ArrowLeft size={15} /> Back
          </Btn>
          <Btn type="submit" variant="primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving..." : "Save & Next"} <ArrowRight size={15} />
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

/* ========================================================================= */
/* 8. Step: Declaration Form & Final Submit                                  */
/* ========================================================================= */
function DeclarationStepForm({
  city,
  designation: jobTitle,
  missingPrereqs,
  onBack,
  onSubmitted,
}: {
  city: string;
  designation: string;
  missingPrereqs: WizardStep[];
  onBack: () => void;
  onSubmitted?: ((result: OnboardingSubmitResult) => void) | undefined;
}) {
  const submitMutation = useSubmitOnboarding();
  // A legal declaration must be ticked by the signatory, so nothing starts accepted.
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const [signatoryName, setSignatoryName] = useState("");
  const [designation, setDesignation] = useState(jobTitle);
  const [place, setPlace] = useState(city);
  const [error, setError] = useState<string>();
  const [tried, setTried] = useState(false);

  const allAccepted = DECLARATION_ITEMS.every((item) => accepted[item.key]);
  const hasPrereqsMissing = missingPrereqs.length > 0;
  const empty = (v: string) => (tried && !v.trim() ? "This field is required" : undefined);

  function toggleAccept(key: string) {
    setAccepted((a) => ({ ...a, [key]: !a[key] }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    setTried(true);
    if (hasPrereqsMissing) {
      return setError(
        `Complete first: ${missingPrereqs.map((s) => WIZARD_STEP_LABEL[s]).join(", ")}`,
      );
    }
    if (!allAccepted || !signatoryName.trim() || !designation.trim() || !place.trim()) {
      return setError("Check the highlighted fields");
    }

    const payload: OnboardingDeclarationInput = {
      accepted: Object.fromEntries(
        DECLARATION_ITEMS.map((item) => [item.key, accepted[item.key] === true]),
      ) as OnboardingDeclarationInput["accepted"],
      signatoryName: signatoryName.trim(),
      designation: designation.trim(),
      place: place.trim(),
    };

    submitMutation.mutate(payload, {
      onSuccess: (res) => {
        toast.success("Onboarding submitted successfully for Admin review!");
        onSubmitted?.(res);
      },
      onError: (err) => setError(err.message),
    });
  }

  return (
    <KCard title="Step 8 — Legal Declaration & Submission">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormError message={error} />

        {hasPrereqsMissing && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2 text-destructive font-semibold text-[13px]">
              <AlertCircle size={16} /> Prerequisite Steps Incomplete
            </div>
            <div className="text-[12px] text-mute">
              The following steps must be completed and saved before submitting:
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {missingPrereqs.map((s) => (
                <Pill key={s} tone="danger">
                  Missing: {WIZARD_STEP_LABEL[s]}
                </Pill>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <p className="text-[13px] text-mute">
            Review and accept all legal terms and compliance conditions (Form Section §K):
          </p>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {DECLARATION_ITEMS.map((item) => {
              const checked = !!accepted[item.key];
              return (
                <label
                  key={item.key}
                  className={cn(
                    "flex items-start gap-3 p-3 rounded-lg border cursor-pointer select-none text-[13px] transition leading-relaxed",
                    tried && !checked
                      ? "bg-destructive/5 border-destructive/30 text-destructive"
                      : "bg-card border-line text-ink",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleAccept(item.key)}
                    className="mt-0.5"
                  />
                  <span>{item.text}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-line pt-3">
          <Field
            id="signatoryName"
            label="Signatory Full Name"
            value={signatoryName}
            error={empty(signatoryName)}
            onChange={(e) => setSignatoryName(e.target.value)}
            required
          />
          <Field
            id="signatoryDesignation"
            label="Designation"
            value={designation}
            error={empty(designation)}
            onChange={(e) => setDesignation(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <Label className="text-[13px] text-ink">
              Place of Signing{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <MasterCitySelect
              value={place}
              onChange={setPlace}
              placeholder="Select city"
              ariaLabel="Place of Signing"
            />
            {empty(place) && <p className="text-[12px] text-destructive">{empty(place)}</p>}
          </div>
        </div>

        <div className="flex justify-between items-center pt-3 border-t border-line">
          <Btn type="button" variant="secondary" onClick={onBack}>
            <ArrowLeft size={15} /> Back
          </Btn>
          <Btn type="submit" variant="primary" disabled={submitMutation.isPending} className="px-6">
            <ShieldCheck size={16} />
            {submitMutation.isPending ? "Submitting..." : "Submit Onboarding Application"}
          </Btn>
        </div>
      </form>
    </KCard>
  );
}
