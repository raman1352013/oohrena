import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  AGREEMENT_STATE_LABEL,
  AGREEMENT_TEMPLATE_STATUS_LABEL,
  VENDOR_ACTIVATION_CHECK_LABEL,
  VENDOR_STAGE_LABEL,
  fromDay,
  toDay,
  todayIST,
  type AgreementItem,
  type AgreementState,
  type AgreementTemplate,
  type AgreementTemplateStatus,
  type VendorActivationView,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import {
  AreaField,
  FormDialog,
  SelectField,
  problemsOf,
  type Errors,
} from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Notice, Pill, Tabs, btnClass } from "@/components/app/kit";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  agreementPdfUrl,
  useAcceptAgreement,
  useAddTemplate,
  useAgreement,
  useAgreements,
  useAgreementTemplates,
  useDecideTemplate,
  useEndAgreement,
  useIssueAgreement,
  useSetActivation,
  useVendorActivation,
} from "@/lib/agreements-api";
import { useSession } from "@/lib/auth";
import { fmtDate, fmtDay, inr } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "saffron" | "hold" | "verified" | "danger";
const STATE_TONE: Record<AgreementState, Tone> = {
  issued: "saffron",
  accepted: "hold",
  active: "verified",
  expired: "danger",
  replaced: "neutral",
  terminated: "danger",
};
const TEMPLATE_TONE: Record<AgreementTemplateStatus, Tone> = {
  draft: "saffron",
  approved: "verified",
  rejected: "danger",
  replaced: "neutral",
};
const StatePill = ({ a }: { a: Pick<AgreementItem, "state"> }) => (
  <Pill tone={STATE_TONE[a.state]}>{AGREEMENT_STATE_LABEL[a.state]}</Pill>
);
const period = (a: Pick<AgreementItem, "effectiveFrom" | "expiresOn">) =>
  `${fmtDay(a.effectiveFrom)} to ${fmtDay(a.expiresOn)}`;

/* ---------- Admin → Agreements ---------- */
export function AgreementsAdmin() {
  const texts = useAgreementTemplates();
  if (texts.isPending) return <Loading />;
  const waiting = texts.data?.some((t) => t.status === "draft");
  return <AgreementSections start={waiting ? "text" : "agreements"} />;
}

function AgreementSections({ start }: { start: "agreements" | "text" }) {
  const [section, setSection] = useState(start);
  return (
    <div className="space-y-5">
      <Tabs
        value={section}
        onChange={setSection}
        tabs={[
          { id: "agreements", label: "With vendors" },
          { id: "text", label: "Agreement text" },
        ]}
      />
      {section === "agreements" ? <AgreementList /> : <Templates />}
    </div>
  );
}

function AgreementList() {
  const q = useAgreements();
  const [open, setOpen] = useState<string>();
  const columns: ColumnDef<AgreementItem>[] = [
    {
      id: "vendor",
      header: "Vendor",
      accessorFn: (a) => `${a.vendorName} ${a.vendorId}`,
      sortValue: (a) => a.vendorName,
      sortable: true,
      cell: (a) => (
        <div>
          <Link
            to="/admin/vendors/$vendorId"
            params={{ vendorId: a.vendorId }}
            className="font-semibold hover:underline"
          >
            {a.vendorName}
          </Link>
          <div className="font-mono text-[11px] text-mute">{a.vendorId}</div>
        </div>
      ),
    },
    {
      id: "agreement",
      header: "Agreement",
      accessorFn: (a) => `${a.agreementId} ${a.templateName}`,
      sortValue: (a) => a.agreementId,
      sortable: true,
      cell: (a) => (
        <button
          type="button"
          className="text-left hover:underline"
          onClick={() => setOpen(a.agreementId)}
        >
          <span className="font-mono text-[12px] font-medium">{a.agreementId}</span>
          <span className="block text-[12px] text-mute">
            {a.templateName}, version {a.templateVersion}
          </span>
        </button>
      ),
    },
    {
      id: "state",
      header: "Status",
      accessorFn: (a) => AGREEMENT_STATE_LABEL[a.state],
      sortable: true,
      filterable: true,
      cell: (a) => <StatePill a={a} />,
    },
    {
      id: "period",
      header: "Dates",
      accessorFn: period,
      sortValue: (a) => a.expiresOn,
      sortable: true,
      className: "whitespace-nowrap",
    },
    {
      id: "accepted",
      header: "Accepted by",
      accessorFn: (a) => a.acceptedName ?? "—",
      sortable: true,
    },
  ];
  return (
    <KCard title="Agreements" bodyClass="p-4">
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={q.data ?? []}
          columns={columns}
          keyExtractor={(a) => a.agreementId}
          loading={q.isPending}
          emptyTitle="No agreements"
          searchPlaceholder="Search vendor or agreement..."
          exportable
          exportFilename="vendor-agreements.csv"
        />
      )}
      {open && <AgreementDialog id={open} onClose={() => setOpen(undefined)} />}
    </KCard>
  );
}

function Templates() {
  const q = useAgreementTemplates();
  const decide = useDecideTemplate();
  const me = useSession().data?.userId;
  const [form, setForm] = useState<{ from?: AgreementTemplate }>();
  const [read, setRead] = useState<AgreementTemplate>();
  const run = (t: AgreementTemplate, decision: "approve" | "reject", reason?: string) =>
    decide.mutate(
      { id: t.templateId, decision, ...(reason ? { reason } : {}) },
      {
        onSuccess: () => toast.success(decision === "approve" ? "Text approved" : "Text rejected"),
        onError: (e) => toast.error(e.message),
      },
    );
  if (q.isPending) return <Loading />;
  if (q.isError) return <Empty title={q.error.message} />;
  return (
    <KCard
      title="Agreement text"
      bodyClass="divide-y divide-line"
      right={
        <Btn needs="agreements.manage" size="sm" onClick={() => setForm({})}>
          <Plus size={15} aria-hidden />
          New text
        </Btn>
      }
    >
      {q.data.length === 0 && <Empty title="No agreement text" />}
      {q.data.map((t) => (
        <div key={t.templateId} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
          <div className="mr-auto min-w-48">
            <button
              type="button"
              className="font-semibold hover:underline"
              onClick={() => setRead(t)}
            >
              {t.name}
            </button>
            <div className="text-[12px] text-mute">
              Version {t.version} · {[t.createdByName, fmtDate(t.createdAt)].join(" · ")}
              {t.decidedByName ? ` · decided by ${t.decidedByName}` : ""}
            </div>
            {t.reason && <div className="text-[12px] text-destructive">{t.reason}</div>}
          </div>
          <Pill tone={TEMPLATE_TONE[t.status]}>{AGREEMENT_TEMPLATE_STATUS_LABEL[t.status]}</Pill>
          {t.status === "draft" &&
            (t.createdBy === me ? (
              <span className="text-[12px] text-mute">Another admin approves this</span>
            ) : (
              <>
                <Btn needs="agreements.manage" size="sm" onClick={() => run(t, "approve")}>
                  Approve
                </Btn>
                <Btn
                  needs="agreements.manage"
                  size="sm"
                  variant="danger"
                  onClick={() =>
                    void ask({
                      title: `Reject version ${t.version}`,
                      action: "Reject",
                      danger: true,
                    }).then((r) => r && run(t, "reject", r.reason))
                  }
                >
                  Reject
                </Btn>
              </>
            ))}
          {t.status === "approved" && (
            <Btn
              needs="agreements.manage"
              size="sm"
              variant="secondary"
              onClick={() => setForm({ from: t })}
            >
              New version
            </Btn>
          )}
        </div>
      ))}
      {form && <TemplateForm from={form.from} onClose={() => setForm(undefined)} />}
      {read && (
        <TextDialog
          title={`${read.name}, version ${read.version}`}
          body={read.body}
          onClose={() => setRead(undefined)}
        />
      )}
    </KCard>
  );
}

function TemplateForm({
  from,
  onClose,
}: {
  from: AgreementTemplate | undefined;
  onClose: () => void;
}) {
  const add = useAddTemplate();
  const [name, setName] = useState(from?.name ?? "");
  const [body, setBody] = useState(from?.body ?? "");
  const [err, setErr] = useState<{ message?: string; fields: Errors }>({ fields: {} });
  return (
    <FormDialog
      wide
      title={from ? `New version of ${from.name}` : "New agreement text"}
      action="Send for approval"
      busy={add.isPending}
      error={err.message}
      onClose={onClose}
      onSubmit={() =>
        add.mutate(
          { name, body },
          {
            onSuccess: () => {
              toast.success("Sent for approval");
              onClose();
            },
            onError: (e) => setErr(problemsOf(e)),
          },
        )
      }
    >
      <Field
        id="agt-name"
        label="Name"
        required
        readOnly={!!from}
        value={name}
        error={err.fields["name"]}
        onChange={(e) => setName(e.target.value)}
      />
      <AreaField
        id="agt-body"
        label="Text"
        required
        rows={14}
        value={body}
        onChange={setBody}
        error={err.fields["body"]}
      />
    </FormDialog>
  );
}

const TextDialog = ({
  title,
  body,
  onClose,
}: {
  title: string;
  body: string;
  onClose: () => void;
}) => (
  <Dialog open onOpenChange={(o) => !o && onClose()}>
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="whitespace-pre-wrap text-[13px] leading-6">{body}</div>
    </DialogContent>
  </Dialog>
);

/* ---------- One agreement: text, printed copy, accept (vendor) or end (Admin) ---------- */
function AgreementDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useAgreement(id);
  const a = q.data;
  const me = useSession().data;
  const end = useEndAgreement();
  const owner = me?.role === "vendor" && (me.vendorRole ?? "owner") === "owner";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{a ? `${a.templateName}, version ${a.templateVersion}` : id}</DialogTitle>
        </DialogHeader>
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : !a ? (
          <Loading />
        ) : (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <StatePill a={a} />
              <span className="font-mono text-[12px] text-mute">{a.agreementId}</span>
              <span className="text-mute">{period(a)}</span>
              <a
                href={agreementPdfUrl(a.agreementId)}
                target="_blank"
                rel="noreferrer"
                className={btnClass({ variant: "secondary", size: "sm", className: "ml-auto" })}
              >
                PDF
              </a>
            </div>
            {a.acceptedName && (
              <p>
                Accepted by {a.acceptedName}, {fmtDate(a.acceptedAt)}
              </p>
            )}
            {a.endReason && (
              <p className="text-destructive">
                Ended {fmtDate(a.endedAt)}: {a.endReason}
              </p>
            )}
            <div className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap rounded-lg border border-line p-4 leading-6">
              {a.body}
            </div>
            {a.rates && a.rates.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-semibold">Media rates under this agreement</h3>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {a.rates.map((r) => (
                    <li
                      key={`${r.inventoryId}-${r.version}`}
                      className="flex flex-wrap items-start justify-between gap-2 px-3 py-2"
                    >
                      <div>
                        <div className="font-semibold">{r.title}</div>
                        <div className="font-mono text-[12px] text-mute">
                          {r.inventoryId} · version {r.version}
                        </div>
                      </div>
                      <div className="text-right">
                        <div>
                          {inr(r.negotiated ?? r.vendorRate)}
                          {r.clientRate != null && (
                            <span className="text-mute"> · client {inr(r.clientRate)}</span>
                          )}
                        </div>
                        <div className="text-[12px] text-mute">
                          {fmtDay(r.validFrom)} to {fmtDay(r.validUntil)}
                          {r.inUse && " · in use"}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {owner && a.status === "issued" && <AcceptForm a={a} />}
            {me?.role !== "vendor" && a.status !== "terminated" && (
              <Btn
                needs="agreements.manage"
                size="sm"
                variant="danger"
                loading={end.isPending}
                onClick={() =>
                  void ask({
                    title: a.status === "issued" ? "Withdraw agreement" : "Terminate agreement",
                    action: a.status === "issued" ? "Withdraw" : "Terminate",
                    danger: true,
                  }).then(
                    (r) =>
                      r &&
                      end.mutate(
                        { id: a.agreementId, reason: r.reason },
                        {
                          onSuccess: () => toast.success("Agreement ended"),
                          onError: (e) => toast.error(e.message),
                        },
                      ),
                  )
                }
              >
                {a.status === "issued" ? "Withdraw" : "Terminate"}
              </Btn>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AcceptForm({ a }: { a: AgreementItem }) {
  const accept = useAcceptAgreement();
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<Errors>({});
  return (
    <form
      noValidate
      className="space-y-3 border-t border-line pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        accept.mutate(
          { id: a.agreementId, acceptedName: name, agree: agree as true },
          {
            onSuccess: () => toast.success("Agreement accepted"),
            onError: (x) => {
              const p = problemsOf(x);
              setErr(p.fields);
              if (!Object.keys(p.fields).length) toast.error(p.message);
            },
          },
        );
      }}
    >
      <Field
        id="agr-name"
        label="Your full name"
        required
        value={name}
        error={err["acceptedName"]}
        onChange={(e) => setName(e.target.value)}
      />
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={agree}
          aria-invalid={!!err["agree"]}
          onChange={(e) => setAgree(e.target.checked)}
        />
        I have read this agreement and accept it for {a.vendorName}
      </label>
      {err["agree"] && <p className="text-[12px] text-destructive">{err["agree"]}</p>}
      <Btn type="submit" loading={accept.isPending}>
        Accept agreement
      </Btn>
    </form>
  );
}

/* ---------- Registered / Verified / Active, with what is missing ---------- */
const StageView = ({ v }: { v: VendorActivationView }) => (
  <div className="space-y-2 text-[13px]">
    <Pill tone={v.stage === "active" ? "verified" : v.stage === "verified" ? "hold" : "neutral"}>
      {VENDOR_STAGE_LABEL[v.stage]}
    </Pill>
    <ul className="space-y-1">
      {v.checks.map((c) => (
        <li key={c.key} className="flex items-start gap-2">
          {c.ok ? (
            <Check size={15} className="mt-0.5 shrink-0 text-verified" aria-label="Done" />
          ) : (
            <X size={15} className="mt-0.5 shrink-0 text-destructive" aria-label="Missing" />
          )}
          <span>
            {VENDOR_ACTIVATION_CHECK_LABEL[c.key]}
            <span className="block text-[12px] text-mute">{c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  </div>
);

/** On the admin vendor page. */
export function VendorAgreementCard({ vendorId }: { vendorId: string }) {
  const act = useVendorActivation(vendorId);
  const list = useAgreements(vendorId);
  const set = useSetActivation();
  const [open, setOpen] = useState<string>();
  const [issuing, setIssuing] = useState(false);
  const v = act.data;
  const change = (action: "activate" | "deactivate", reason?: string) =>
    set.mutate(
      { vendorId, action, ...(reason ? { reason } : {}) },
      {
        onSuccess: () =>
          toast.success(action === "activate" ? "Vendor activated" : "Vendor deactivated"),
        onError: (e) => toast.error(e.message),
      },
    );
  if (act.isPending || list.isPending) return <Loading rows={2} />;
  if (act.isError || list.isError || !v)
    return <Empty title={(act.error ?? list.error)?.message ?? "Not found"} />;
  const on = v.stage === "active" || v.lapsed;
  return (
    <KCard title="Agreement and activation" bodyClass="p-5 space-y-4">
      <StageView v={v} />
      {v.lapsed && <Notice tone="hold">Activated earlier; a check no longer holds</Notice>}
      <div className="flex flex-wrap gap-2">
        {on ? (
          <Btn
            needs="vendors.activate"
            size="sm"
            variant="danger"
            onClick={() =>
              void ask({ title: "Deactivate vendor", action: "Deactivate", danger: true }).then(
                (r) => r && change("deactivate", r.reason),
              )
            }
          >
            Deactivate
          </Btn>
        ) : (
          <Btn
            needs="vendors.activate"
            size="sm"
            disabled={!v.ready}
            loading={set.isPending}
            onClick={() => change("activate")}
          >
            Activate vendor
          </Btn>
        )}
        <Btn
          needs="agreements.manage"
          size="sm"
          variant="secondary"
          onClick={() => setIssuing(true)}
        >
          Issue agreement
        </Btn>
      </div>
      <AgreementLines items={list.data} onOpen={setOpen} />
      {issuing && <IssueDialog vendorId={vendorId} onClose={() => setIssuing(false)} />}
      {open && <AgreementDialog id={open} onClose={() => setOpen(undefined)} />}
    </KCard>
  );
}

const AgreementLines = ({
  items,
  onOpen,
}: {
  items: AgreementItem[];
  onOpen: (id: string) => void;
}) =>
  items.length === 0 ? (
    <p className="text-[13px] text-mute">No agreements</p>
  ) : (
    <ul className="divide-y divide-line text-[13px]">
      {items.map((a) => (
        <li key={a.agreementId} className="flex flex-wrap items-center gap-2 py-2">
          <button
            type="button"
            className="mr-auto text-left hover:underline"
            onClick={() => onOpen(a.agreementId)}
          >
            <span className="font-medium">
              {a.templateName}, version {a.templateVersion}
            </span>
            <span className="block text-[12px] text-mute">{period(a)}</span>
          </button>
          <StatePill a={a} />
        </li>
      ))}
    </ul>
  );

function IssueDialog({ vendorId, onClose }: { vendorId: string; onClose: () => void }) {
  const templates = useAgreementTemplates();
  const issue = useIssueAgreement();
  const approved = (templates.data ?? []).filter((t) => t.status === "approved");
  const today = todayIST();
  const [f, setF] = useState({
    templateId: "",
    effectiveFrom: today,
    expiresOn: fromDay(toDay(today) + 364 * 86_400_000),
  });
  const [err, setErr] = useState<{ message?: string; fields: Errors }>({ fields: {} });
  return (
    <FormDialog
      title="Issue agreement"
      action="Send to vendor"
      busy={issue.isPending}
      error={err.message}
      onClose={onClose}
      onSubmit={() =>
        issue.mutate(
          { vendorId, ...f },
          {
            onSuccess: () => {
              toast.success("Agreement sent to the vendor");
              onClose();
            },
            onError: (e) => setErr(problemsOf(e)),
          },
        )
      }
    >
      <SelectField
        id="agr-template"
        label="Agreement text"
        required
        empty={approved.length ? "Select" : "No approved text"}
        value={f.templateId}
        onChange={(templateId) => setF({ ...f, templateId })}
        options={approved.map((t) => ({
          value: t.templateId,
          label: `${t.name}, version ${t.version}`,
        }))}
        error={err.fields["templateId"]}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          id="agr-from"
          label="From"
          type="date"
          required
          min={today}
          value={f.effectiveFrom}
          error={err.fields["effectiveFrom"]}
          onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })}
        />
        <Field
          id="agr-until"
          label="Until"
          type="date"
          required
          min={f.effectiveFrom || today}
          value={f.expiresOn}
          error={err.fields["expiresOn"]}
          onChange={(e) => setF({ ...f, expiresOn: e.target.value })}
        />
      </div>
    </FormDialog>
  );
}

/* ---------- Vendor → Agreement ---------- */
export function MyAgreement() {
  const act = useVendorActivation("me");
  const list = useAgreements();
  const [open, setOpen] = useState<string>();
  if (act.isPending || list.isPending) return <Loading />;
  if (act.isError || list.isError)
    return <Empty title={(act.error ?? list.error)?.message ?? "Not found"} />;
  const waiting = list.data.find((a) => a.state === "issued");
  return (
    <div className={cn("grid gap-5", "lg:grid-cols-[minmax(0,1fr)_320px] items-start")}>
      <KCard title="Agreement" bodyClass="p-5 space-y-4">
        {waiting && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-hold-soft px-3 py-2.5 text-[13px]">
            <span className="mr-auto text-hold">
              {waiting.templateName} is waiting for your acceptance
            </span>
            <Btn size="sm" onClick={() => setOpen(waiting.agreementId)}>
              Read and accept
            </Btn>
          </div>
        )}
        <AgreementLines items={list.data} onOpen={setOpen} />
      </KCard>
      <KCard title="Status" bodyClass="p-5">
        <StageView v={act.data} />
      </KCard>
      {open && <AgreementDialog id={open} onClose={() => setOpen(undefined)} />}
    </div>
  );
}
