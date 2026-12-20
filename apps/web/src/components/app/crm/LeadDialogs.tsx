import { useState } from "react";
import { toast } from "sonner";
import {
  CONSENT_METHODS,
  CONSENT_METHOD_LABEL,
  DOC_MIME,
  KYC_DOC_LABEL,
  KYC_DOC_TYPES,
  MAX_VISIT_PHOTOS,
  PHOTO_MIME,
  VENDOR_CONSENT,
  VISIT_OUTCOMES,
  VISIT_OUTCOME_LABEL,
  todayIST,
  type AppointmentItem,
  type ConsentMethod,
  type KycDocType,
  type SalesLeadDetail,
  type SelectableVendorCategory,
  type VisitOutcome,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import {
  AreaField,
  EvidenceInput,
  FormDialog,
  SelectField,
  WhenField,
  problemsOf,
} from "@/components/app/fields";
import { useCan } from "@/lib/auth";
import { useAppointmentActions, useSalesActions, type Invite } from "@/lib/crm-api";
import { istIso, istLocal, type Fix } from "@/lib/location";
import { useAssignable } from "@/lib/staff-api";
import { CategoryBoxes } from "./LeadForm";

type P = { l: SalesLeadDetail; onClose: () => void };
const problems = (e: unknown) => (e ? problemsOf(e) : undefined);
const now = () => istLocal(Date.now());

export function AssignLeadDialog({ l, onClose }: P) {
  const { assign } = useSalesActions(l.salesLeadId);
  const people = useAssignable({ for: "crm", cityId: l.cityId }).data ?? [];
  const [ownerId, setOwner] = useState("");
  const [reason, setReason] = useState("");
  const p = problems(assign.error);
  return (
    <FormDialog
      title="Give this lead to someone"
      action="Save"
      busy={assign.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => assign.mutate({ ownerId, reason }, { onSuccess: onClose })}
    >
      <SelectField
        id="give-to"
        label="Person"
        required
        value={ownerId}
        onChange={setOwner}
        empty="Select person"
        options={people
          .filter((x) => x.userId !== l.ownerId)
          .map((x) => ({ value: x.userId, label: x.fullName }))}
        error={p?.fields["ownerId"]}
      />
      <AreaField
        id="give-why"
        label="Reason"
        required
        value={reason}
        onChange={setReason}
        error={p?.fields["reason"]}
      />
    </FormDialog>
  );
}

export function FollowUpDialog({ l, onClose }: P) {
  const { followUp } = useSalesActions(l.salesLeadId);
  const [dueAt, setDue] = useState("");
  const [note, setNote] = useState("");
  const p = problems(followUp.error);
  return (
    <FormDialog
      title="Plan a follow-up"
      action="Save"
      busy={followUp.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => followUp.mutate({ dueAt: istIso(dueAt), note }, { onSuccess: onClose })}
    >
      <WhenField
        id="follow-when"
        label="When"
        required
        min={now()}
        value={dueAt}
        onChange={setDue}
        error={p?.fields["dueAt"]}
      />
      <AreaField id="follow-note" label="Note" value={note} onChange={setNote} rows={2} />
    </FormDialog>
  );
}

export function FollowUpDoneDialog({ l, followUpId, onClose }: P & { followUpId: string }) {
  const { followUpDone } = useSalesActions(l.salesLeadId);
  const [outcome, setOutcome] = useState("");
  const [next, setNext] = useState("");
  const p = problems(followUpDone.error);
  return (
    <FormDialog
      title="Follow-up done"
      action="Save"
      busy={followUpDone.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        followUpDone.mutate(
          { followUpId, outcome, next: next ? { dueAt: istIso(next), note: "" } : null },
          { onSuccess: onClose },
        )
      }
    >
      <AreaField
        id="done-outcome"
        label="What happened"
        required
        value={outcome}
        onChange={setOutcome}
        error={p?.fields["outcome"]}
      />
      <WhenField
        id="done-next"
        label="Next follow-up"
        min={now()}
        value={next}
        onChange={setNext}
        error={p?.fields["dueAt"] ?? p?.fields["next"]}
      />
    </FormDialog>
  );
}

export function AppointmentDialog({ l, onClose }: P) {
  const { appointment } = useSalesActions(l.salesLeadId);
  const manager = useCan("crm.assign");
  const people = useAssignable({ for: "crm", cityId: l.cityId }).data ?? [];
  const [f, setF] = useState({ at: "", place: l.area, purpose: "", assigneeId: "" });
  const p = problems(appointment.error);
  return (
    <FormDialog
      title="Book an appointment"
      action="Book"
      busy={appointment.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        appointment.mutate(
          { ...f, at: istIso(f.at), assigneeId: f.assigneeId || null },
          { onSuccess: onClose },
        )
      }
    >
      <WhenField
        id="appointment-at"
        label="When"
        required
        min={now()}
        value={f.at}
        onChange={(at) => setF({ ...f, at })}
        error={p?.fields["at"]}
      />
      <Field
        id="appointment-purpose"
        label="Purpose"
        required
        value={f.purpose}
        error={p?.fields["purpose"]}
        onChange={(e) => setF({ ...f, purpose: e.target.value })}
      />
      <Field
        id="appointment-place"
        label="Place"
        value={f.place}
        error={p?.fields["place"]}
        onChange={(e) => setF({ ...f, place: e.target.value })}
      />
      {manager && (
        <SelectField
          id="appointment-who"
          label="Who goes"
          value={f.assigneeId}
          onChange={(assigneeId) => setF({ ...f, assigneeId })}
          empty={l.ownerName ?? "The lead's owner"}
          options={people
            .filter((x) => x.userId !== l.ownerId)
            .map((x) => ({ value: x.userId, label: x.fullName }))}
          error={p?.fields["assigneeId"]}
        />
      )}
    </FormDialog>
  );
}

export function MoveDialog({ a, onClose }: { a: AppointmentItem; onClose: () => void }) {
  const { move } = useAppointmentActions();
  const [at, setAt] = useState(istLocal(a.at));
  const [reason, setReason] = useState("");
  const p = problems(move.error);
  return (
    <FormDialog
      title="Move the appointment"
      action="Move"
      busy={move.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        move.mutate({ id: a.appointmentId, at: istIso(at), reason }, { onSuccess: onClose })
      }
    >
      <WhenField
        id="move-at"
        label="New time"
        required
        min={now()}
        value={at}
        onChange={setAt}
        error={p?.fields["at"]}
      />
      <AreaField
        id="move-why"
        label="Reason"
        required
        value={reason}
        onChange={setReason}
        error={p?.fields["reason"]}
      />
    </FormDialog>
  );
}

export function VisitDialog({
  l,
  appointment,
  onClose,
}: P & { appointment: AppointmentItem | null }) {
  const { visit } = useSalesActions(l.salesLeadId);
  const [outcome, setOutcome] = useState<VisitOutcome>("interested");
  const [metWith, setMetWith] = useState(l.contactName);
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [fix, setFix] = useState<Fix | null>(null);
  const p = problems(visit.error);
  return (
    <FormDialog
      title={appointment ? `Visit: ${appointment.purpose}` : "Record a visit"}
      action="Save"
      busy={visit.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        visit.mutate(
          {
            appointmentId: appointment?.appointmentId ?? null,
            outcome,
            metWith,
            notes,
            photos,
            fix,
          },
          { onSuccess: onClose },
        )
      }
    >
      <SelectField
        id="visit-outcome"
        label="Outcome"
        required
        value={outcome}
        onChange={(v) => setOutcome(v as VisitOutcome)}
        options={VISIT_OUTCOMES.map((o) => ({ value: o, label: VISIT_OUTCOME_LABEL[o] }))}
        error={p?.fields["outcome"]}
      />
      <Field
        id="visit-met"
        label="Met with"
        value={metWith}
        error={p?.fields["metWith"]}
        onChange={(e) => setMetWith(e.target.value)}
      />
      <AreaField
        id="visit-notes"
        label="What was discussed"
        required
        value={notes}
        onChange={setNotes}
        error={p?.fields["notes"]}
      />
      <EvidenceInput
        id="visit-photos"
        label={`Photos (up to ${MAX_VISIT_PHOTOS})`}
        accept={PHOTO_MIME.join(",")}
        files={photos}
        onFiles={setPhotos}
        fix={fix}
        onFix={setFix}
        max={MAX_VISIT_PHOTOS}
        error={p?.fields["photos"] ?? p?.fields["lat"]}
      />
    </FormDialog>
  );
}

/** Records the consent, or takes it back when one is on file. */
export function ConsentDialog({ l, onClose }: P) {
  const { consent } = useSalesActions(l.salesLeadId);
  const withdraw = l.consentGiven;
  const [name, setName] = useState(l.contactName);
  const [method, setMethod] = useState<ConsentMethod>("in_person");
  const [note, setNote] = useState("");
  const p = problems(consent.error);
  return (
    <FormDialog
      title={withdraw ? "Withdraw consent" : "Record consent"}
      action={withdraw ? "Withdraw" : "Consent given"}
      danger={withdraw}
      busy={consent.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        consent.mutate(
          { status: withdraw ? "withdrawn" : "given", name, method, note },
          { onSuccess: onClose },
        )
      }
    >
      {!withdraw && (
        <blockquote className="rounded-lg bg-muted px-3 py-2.5 text-[13px]">
          {VENDOR_CONSENT.text}
        </blockquote>
      )}
      <Field
        id="consent-name"
        label={withdraw ? "Withdrawn by" : "Given by"}
        required
        value={name}
        error={p?.fields["name"]}
        onChange={(e) => setName(e.target.value)}
      />
      <SelectField
        id="consent-method"
        label="How"
        value={method}
        onChange={(v) => setMethod(v as ConsentMethod)}
        options={CONSENT_METHODS.map((m) => ({ value: m, label: CONSENT_METHOD_LABEL[m] }))}
      />
      <AreaField id="consent-note" label="Note" value={note} onChange={setNote} rows={2} />
    </FormDialog>
  );
}

export function RegisterVendorDialog({ l, onClose, onDone }: P & { onDone: (i: Invite) => void }) {
  const { register } = useSalesActions(l.salesLeadId);
  const [f, setF] = useState({
    fullName: l.contactName,
    legalName: l.businessName,
    email: l.email ?? "",
    mobile: l.mobile,
    categories: l.categories as SelectableVendorCategory[],
  });
  const p = problems(register.error);
  const text = (
    k: "fullName" | "legalName" | "email" | "mobile",
    label: string,
    type: string = "text",
  ) => (
    <Field
      id={`register-${k}`}
      label={label}
      type={type}
      required
      value={f[k]}
      error={p?.fields[k]}
      onChange={(e) => setF({ ...f, [k]: e.target.value })}
    />
  );
  return (
    <FormDialog
      title="Register vendor"
      action="Register"
      busy={register.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        register.mutate(
          { ...f, mobile: f.mobile.replace(/\s/g, "") },
          {
            onSuccess: (r) => {
              toast.success(`${r.vendorId} registered`);
              onDone(r);
              onClose();
            },
          },
        )
      }
    >
      {text("legalName", "Business name")}
      {text("fullName", "Owner's name")}
      {text("email", "Email (the invitation goes here)", "email")}
      {text("mobile", "Mobile", "tel")}
      <CategoryBoxes
        value={f.categories}
        onChange={(categories) => setF({ ...f, categories })}
        error={p?.fields["categories"]}
      />
    </FormDialog>
  );
}

export function KycDocumentDialog({ l, onClose }: P) {
  const { kycDocument } = useSalesActions(l.salesLeadId);
  const [type, setType] = useState<KycDocType>("pan");
  const [file, setFile] = useState<File>();
  const [missing, setMissing] = useState(false);
  const p = problems(kycDocument.error);
  return (
    <FormDialog
      title="Add KYC document"
      action="Upload"
      busy={kycDocument.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => {
        if (!file) return setMissing(true);
        kycDocument.mutate(
          { type, file },
          {
            onSuccess: () => {
              toast.success(`${KYC_DOC_LABEL[type]} uploaded`);
              onClose();
            },
          },
        );
      }}
    >
      <SelectField
        id="kyc-type"
        label="Document"
        value={type}
        onChange={(v) => setType(v as KycDocType)}
        options={KYC_DOC_TYPES.map((t) => ({ value: t, label: KYC_DOC_LABEL[t] }))}
        error={p?.fields["type"]}
      />
      <Field
        id="kyc-file"
        label="File (PDF, JPG or PNG, up to 5 MB)"
        type="file"
        required
        accept={DOC_MIME.join(",")}
        error={p?.fields["file"] ?? (missing && !file ? "Attach a file" : undefined)}
        onChange={(e) => setFile(e.target.files?.[0])}
      />
    </FormDialog>
  );
}

export function InquiryDialog({ l, onClose }: P) {
  const { inquiry } = useSalesActions(l.salesLeadId);
  const [f, setF] = useState({ requirement: "", from: "", to: "", budget: "", sites: "" });
  const p = problems(inquiry.error);
  return (
    <FormDialog
      title="Create client inquiry"
      action="Create"
      busy={inquiry.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        inquiry.mutate(
          {
            requirement: f.requirement,
            from: f.from,
            to: f.to,
            budget: f.budget.trim() ? Number(f.budget) : null,
            inventoryIds: f.sites
              .split(/[\s,]+/)
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean),
          },
          {
            onSuccess: (r) => {
              toast.success(`${r.leadId} created`);
              onClose();
            },
          },
        )
      }
    >
      <AreaField
        id="inquiry-requirement"
        label="Requirement"
        required
        value={f.requirement}
        onChange={(requirement) => setF({ ...f, requirement })}
        error={p?.fields["requirement"]}
      />
      <div className="grid grid-cols-2 gap-4">
        <Field
          id="inquiry-from"
          label="From"
          type="date"
          required
          min={todayIST()}
          value={f.from}
          error={p?.fields["from"]}
          onChange={(e) => setF({ ...f, from: e.target.value })}
        />
        <Field
          id="inquiry-to"
          label="To"
          type="date"
          required
          min={f.from || todayIST()}
          value={f.to}
          error={p?.fields["to"]}
          onChange={(e) => setF({ ...f, to: e.target.value })}
        />
      </div>
      <Field
        id="inquiry-budget"
        label="Budget (₹)"
        type="number"
        min={0}
        value={f.budget}
        error={p?.fields["budget"]}
        onChange={(e) => setF({ ...f, budget: e.target.value })}
      />
      <Field
        id="inquiry-sites"
        label="Site IDs"
        value={f.sites}
        error={p?.fields["inventoryIds"]}
        onChange={(e) => setF({ ...f, sites: e.target.value })}
      />
    </FormDialog>
  );
}
