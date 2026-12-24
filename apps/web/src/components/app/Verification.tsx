import { useState } from "react";
import { toast } from "sonner";
import {
  ALL_CLEAR_STATUS_LABEL,
  CLOSURE_D10_CHECKS,
  COST_PARTIES,
  CORRECTIVE_TYPES,
  FINAL_VERIFICATION_LABEL,
  LAYER1_STATUS_LABEL,
  MONITORING_STATUS_LABEL,
  SWO_TYPE_LABEL,
  type CostParty,
  type SiteVerification,
  type SwoType,
} from "@oohrena/shared";
import { fmtDate, selectCls } from "@/lib/format";
import { useActivePartnersFor } from "@/lib/service-orders-api";
import {
  useAllProofReports,
  useCampaignClosure,
  useCampaignVerification,
  useCloseCampaign,
  useProofReportActions,
  useProofReports,
  useVerificationActions,
} from "@/lib/verification-api";
import { assetUrl } from "@/lib/api";
import { Field, FormError } from "@/components/app/AuthShell";
import { Btn, Empty, Loading, Pill } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Tone = "verified" | "hold" | "danger" | "neutral";
const l1Tone = (s: SiteVerification["layer1"]): Tone =>
  s === "approved"
    ? "verified"
    : s === "under_review"
      ? "hold"
      : s === "missing" || s === "scheduled"
        ? "neutral"
        : "danger";
const l2Tone = (s: SiteVerification["layer2"]): Tone =>
  s === "verified"
    ? "verified"
    : s === "submitted"
      ? "hold"
      : s === "due" || s === "not_started"
        ? "neutral"
        : "danger";
const l3Tone = (s: SiteVerification["layer3"]): Tone =>
  s === "verified"
    ? "verified"
    : s === "submitted"
      ? "hold"
      : s === "rejected"
        ? "danger"
        : "neutral";
const l1Label = (s: SiteVerification["layer1"]) =>
  s === "missing" ? "Not started" : LAYER1_STATUS_LABEL[s];
const l2Label = (s: SiteVerification["layer2"]) =>
  s === "not_started" ? "Not started" : ALL_CLEAR_STATUS_LABEL[s];
const l3Label = (s: SiteVerification["layer3"]) =>
  s === "not_required"
    ? "Not required"
    : s === "not_started"
      ? "Not started"
      : MONITORING_STATUS_LABEL[s];

/** F-1: every site's three layers, open exceptions and the final verification. Staff can act; a client only reads. */
export function VerificationPanel({
  campaignId,
  audience,
}: {
  campaignId: string;
  audience: "staff" | "client";
}) {
  const q = useCampaignVerification(campaignId);
  const act = useVerificationActions();
  if (q.isPending) return <Loading rows={2} />;
  if (q.isError) return <Empty title="Couldn't load verification" />;
  const v = q.data;
  const pending = v.final.status === "pending";

  async function toggleLayer3() {
    const r = await ask({
      title: v.layer3Required ? "Layer 3 not required" : "Require Layer 3 monitoring",
      action: "Save",
    });
    if (r)
      act.config.mutate(
        { id: campaignId, layer3Required: !v.layer3Required, reason: r.reason },
        { onError: (e) => toast.error(e.message) },
      );
  }

  async function finalize() {
    const r = v.ready
      ? await ask({ title: "Final verification", action: "Verify", label: "Note", required: false })
      : await ask({
          title: "Override incomplete verification",
          action: "Override",
          danger: true,
          body: `${v.blockers.length} open item(s) will be recorded as overridden.`,
        });
    if (!r) return;
    act.finalize.mutate(
      v.ready
        ? { id: campaignId, note: r.reason || undefined }
        : { id: campaignId, override: true, overrideReason: r.reason },
      {
        onSuccess: () => toast.success(`${campaignId} verified`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  return (
    <div className="space-y-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <Pill
          tone={
            v.final.status === "verified"
              ? "verified"
              : v.final.status === "pending"
                ? "neutral"
                : "saffron"
          }
        >
          {FINAL_VERIFICATION_LABEL[v.final.status]}
        </Pill>
        {v.final.at && <span className="text-mute">{fmtDate(v.final.at)}</span>}
        <Pill>{v.layer3Required ? "Layer 3 required" : "Layer 3 not required"}</Pill>
        {audience === "staff" && pending && (
          <span className="ml-auto flex gap-2">
            <Btn
              needs="campaigns.verify"
              variant="ghost"
              size="sm"
              disabled={act.config.isPending}
              onClick={() => void toggleLayer3()}
            >
              {v.layer3Required ? "Don't require Layer 3" : "Require Layer 3"}
            </Btn>
            <Btn
              needs="campaigns.verify"
              variant={v.ready ? "dark" : "danger"}
              size="sm"
              disabled={act.finalize.isPending}
              onClick={() => void finalize()}
            >
              {v.ready ? "Final verify" : "Override…"}
            </Btn>
          </span>
        )}
      </div>
      {v.final.overrideReason && (
        <div className="text-mute">Override: {v.final.overrideReason}</div>
      )}
      <div className="divide-y divide-line rounded-lg border border-line">
        {v.sites.map((s) => (
          <div key={s.inventoryId} className="p-3 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{s.title ?? s.inventoryId}</span>
              <span className="font-mono text-[12px] text-mute">{s.inventoryId}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Pill tone={l1Tone(s.layer1)}>L1 {l1Label(s.layer1)}</Pill>
              <Pill tone={l2Tone(s.layer2)}>L2 {l2Label(s.layer2)}</Pill>
              <Pill tone={l3Tone(s.layer3)}>L3 {l3Label(s.layer3)}</Pill>
              {s.openMandatoryIssues.map((i) => (
                <Pill key={i} tone="danger">
                  {i}
                </Pill>
              ))}
            </div>
          </div>
        ))}
      </div>
      <ProofReports campaignId={campaignId} audience={audience} />
      {v.exceptions.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-semibold">Exceptions</div>
          {v.exceptions.map((e) => (
            <div key={e.issueId} className="flex flex-wrap gap-2">
              <span className="font-mono text-[12px]">{e.issueId}</span>
              <Pill tone={e.status === "resolved" ? "verified" : e.mandatory ? "danger" : "hold"}>
                {e.status}
              </Pill>
              <span className="text-mute flex-1 min-w-40">{e.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Admin campaign board: the panel in a dialog. */
export function VerificationDialog({
  campaignId,
  onClose,
}: {
  campaignId: string | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!campaignId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Verification <span className="font-mono">{campaignId}</span>
          </DialogTitle>
        </DialogHeader>
        {campaignId && <VerificationPanel campaignId={campaignId} audience="staff" />}
        {campaignId && <ClosureSection campaignId={campaignId} />}
      </DialogContent>
    </Dialog>
  );
}

/** Issue tracker: triage (mandatory, client text, cost) and corrective work. */
export function IssueActions({
  issueId,
  inventoryId,
  mandatory,
}: {
  issueId: string;
  inventoryId: string | null;
  mandatory: boolean;
}) {
  const [open, setOpen] = useState<"triage" | "corrective" | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Btn variant="ghost" size="sm" onClick={() => setOpen(open === "triage" ? null : "triage")}>
          Triage
        </Btn>
        <Btn
          variant="ghost"
          size="sm"
          onClick={() => setOpen(open === "corrective" ? null : "corrective")}
        >
          Corrective work
        </Btn>
      </div>
      {open === "triage" && (
        <TriageForm
          issueId={issueId}
          inventoryId={inventoryId}
          mandatory={mandatory}
          onDone={() => setOpen(null)}
        />
      )}
      {open === "corrective" && (
        <CorrectiveForm issueId={issueId} inventoryId={inventoryId} onDone={() => setOpen(null)} />
      )}
    </div>
  );
}

function TriageForm({
  issueId,
  inventoryId,
  mandatory,
  onDone,
}: {
  issueId: string;
  inventoryId: string | null;
  mandatory: boolean;
  onDone: () => void;
}) {
  const act = useVerificationActions();
  const [f, setF] = useState({
    inventoryId: inventoryId ?? "",
    mandatory,
    clientVisible: false,
    clientNote: "",
    cost: "undecided" as CostParty,
    reason: "",
  });
  const [err, setErr] = useState<string>();
  const save = () =>
    act.triage.mutate(
      {
        id: issueId,
        mandatory: f.mandatory,
        clientVisible: f.clientVisible,
        costResponsibility: f.cost,
        reason: f.reason,
        ...(f.inventoryId ? { inventoryId: f.inventoryId } : {}),
        ...(f.clientVisible ? { clientNote: f.clientNote } : {}),
      },
      {
        onSuccess: () => {
          toast.success(`${issueId} triaged`);
          onDone();
        },
        onError: (e) => setErr(e.message),
      },
    );
  return (
    <div className="rounded-lg border border-line p-3 space-y-3">
      <FormError message={err} />
      <Field
        id={`${issueId}-site`}
        label="Site (Inventory ID)"
        value={f.inventoryId}
        onChange={(e) => setF({ ...f, inventoryId: e.target.value })}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={f.mandatory}
          onChange={(e) => setF({ ...f, mandatory: e.target.checked })}
        />
        Mandatory (blocks final verification)
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={f.clientVisible}
          onChange={(e) => setF({ ...f, clientVisible: e.target.checked })}
        />
        Show to client
      </label>
      {f.clientVisible && (
        <Field
          id={`${issueId}-cnote`}
          label="What the client sees"
          value={f.clientNote}
          onChange={(e) => setF({ ...f, clientNote: e.target.value })}
        />
      )}
      <div className="space-y-1.5">
        <label htmlFor={`${issueId}-cost`} className="text-[13px] text-ink block">
          Cost responsibility
        </label>
        <select
          id={`${issueId}-cost`}
          className={selectCls}
          value={f.cost}
          onChange={(e) => setF({ ...f, cost: e.target.value as CostParty })}
        >
          {COST_PARTIES.map((c) => (
            <option key={c} value={c}>
              {c === "oohrena" ? "OOHRENA" : c.charAt(0).toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <Field
        id={`${issueId}-reason`}
        label="Reason"
        value={f.reason}
        onChange={(e) => setF({ ...f, reason: e.target.value })}
      />
      <div className="flex justify-end">
        <Btn variant="dark" size="sm" disabled={act.triage.isPending} onClick={save}>
          Save
        </Btn>
      </div>
    </div>
  );
}

function CorrectiveForm({
  issueId,
  inventoryId,
  onDone,
}: {
  issueId: string;
  inventoryId: string | null;
  onDone: () => void;
}) {
  const act = useVerificationActions();
  const [type, setType] = useState<Exclude<SwoType, "monitoring">>("maintenance");
  const partners = useActivePartnersFor(type);
  const [vendorId, setVendorId] = useState("");
  const [sites, setSites] = useState(inventoryId ?? "");
  const [instructions, setInstructions] = useState("");
  const [err, setErr] = useState<string>();
  const save = () =>
    act.corrective.mutate(
      {
        id: issueId,
        type,
        vendorId,
        instructions,
        ...(sites.trim()
          ? {
              inventoryIds: sites
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            }
          : {}),
      },
      {
        onSuccess: (r) => {
          toast.success(`Corrective work ${r.serviceWorkOrderId} issued`);
          onDone();
        },
        onError: (e) => setErr(e.message),
      },
    );
  return (
    <div className="rounded-lg border border-line p-3 space-y-3">
      <FormError message={err} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${issueId}-type`} className="text-[13px] text-ink block">
            Work type
          </label>
          <select
            id={`${issueId}-type`}
            className={selectCls}
            value={type}
            onChange={(e) => {
              setType(e.target.value as Exclude<SwoType, "monitoring">);
              setVendorId("");
            }}
          >
            {CORRECTIVE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SWO_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${issueId}-partner`} className="text-[13px] text-ink block">
            Active partner
          </label>
          <select
            id={`${issueId}-partner`}
            className={selectCls}
            value={vendorId}
            disabled={partners.isPending}
            onChange={(e) => setVendorId(e.target.value)}
          >
            <option value="">{partners.data?.length === 0 ? "No active partner" : "Choose"}</option>
            {partners.data?.map((p) => (
              <option key={p.vendorId} value={p.vendorId}>
                {p.vendorName}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Field
        id={`${issueId}-sites`}
        label="Sites (Inventory IDs, comma-separated)"
        value={sites}
        onChange={(e) => setSites(e.target.value)}
      />
      <Field
        id={`${issueId}-instr`}
        label="What must be corrected"
        value={instructions}
        onChange={(e) => setInstructions(e.target.value)}
      />
      <div className="flex justify-end">
        <Btn
          variant="dark"
          size="sm"
          disabled={act.corrective.isPending || !vendorId}
          onClick={save}
        >
          Issue
        </Btn>
      </div>
    </div>
  );
}

/** Latest proof report per campaign, for Reports. "Open" shows the campaign's verification with every version. */
export function ProofReportList({ audience }: { audience: "staff" | "client" }) {
  const q = useAllProofReports();
  const [open, setOpen] = useState<string | null>(null);
  if (q.isPending) return <Loading rows={2} />;
  if (q.isError) return <Empty title="Couldn't load proof reports" />;
  if (!q.data.length) return <Empty title="No proof reports" />;
  return (
    <>
      <div className="divide-y divide-line text-[13px]">
        {q.data.map((r) => (
          <div key={r.reportId} className="flex flex-wrap items-center gap-2 py-2.5">
            <span className="font-mono text-[12px] font-semibold">{r.campaignId}</span>
            <span className="text-mute">v{r.version}</span>
            <Pill tone={r.completeness === "COMPLETE" ? "verified" : "danger"}>
              {r.completeness === "COMPLETE" ? "Complete" : "Incomplete"}
            </Pill>
            {r.acceptance && (
              <Pill tone={r.acceptance.decision === "accepted" ? "verified" : "saffron"}>
                {r.acceptance.decision === "accepted" ? "Accepted" : "Revision requested"}
              </Pill>
            )}
            <span className="text-mute">{fmtDate(r.generatedAt)}</span>
            <span className="ml-auto flex items-center gap-2">
              <a
                className="text-navy underline text-[12px]"
                href={assetUrl(`/api/v1/proof-reports/${r.reportId}/pdf`)}
              >
                PDF
              </a>
              <Btn variant="ghost" size="sm" onClick={() => setOpen(r.campaignId)}>
                Open
              </Btn>
            </span>
          </div>
        ))}
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{open}</DialogTitle>
          </DialogHeader>
          {open && <VerificationPanel campaignId={open} audience={audience} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** F-2: report versions. Staff generate; the client downloads and accepts or asks for a revision on the latest complete one. */
function ProofReports({
  campaignId,
  audience,
}: {
  campaignId: string;
  audience: "staff" | "client";
}) {
  const q = useProofReports(campaignId);
  const act = useProofReportActions();
  const err = (e: Error) => toast.error(e.message);

  async function respond(id: string, decision: "accepted" | "revision_requested") {
    const r = await ask(
      decision === "accepted"
        ? { title: "Accept report", action: "Accept", label: "Remarks", required: false }
        : { title: "Ask for a revision", action: "Send", label: "What should change" },
    );
    if (r)
      act.respond.mutate(
        { id, decision, ...(r.reason ? { remarks: r.reason } : {}) },
        { onSuccess: () => toast.success("Response recorded"), onError: err },
      );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="font-semibold">Proof reports</span>
        {audience === "staff" && (
          <Btn
            needs="proofreports.generate"
            variant="ghost"
            size="sm"
            className="ml-auto"
            disabled={act.generate.isPending}
            onClick={() =>
              act.generate.mutate(campaignId, {
                onSuccess: (r) => toast.success(`${r.reportId} v${r.version} generated`),
                onError: err,
              })
            }
          >
            Generate
          </Btn>
        )}
      </div>
      {q.isPending ? (
        <Loading rows={1} />
      ) : q.isError ? (
        <Empty title="Couldn't load reports" />
      ) : !q.data.length ? (
        <Empty title="No reports" />
      ) : (
        q.data.map((r) => (
          <div key={r.reportId} className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px]">{r.reportId}</span>
            <span>v{r.version}</span>
            <Pill tone={r.completeness === "COMPLETE" ? "verified" : "danger"}>
              {r.completeness === "COMPLETE" ? "Complete" : "Incomplete"}
            </Pill>
            {r.acceptance && (
              <Pill tone={r.acceptance.decision === "accepted" ? "verified" : "saffron"}>
                {r.acceptance.decision === "accepted" ? "Accepted" : "Revision requested"}
              </Pill>
            )}
            <span className="text-mute">{fmtDate(r.generatedAt)}</span>
            <span className="ml-auto flex gap-2">
              <a
                className="text-navy underline text-[12px]"
                href={assetUrl(`/api/v1/proof-reports/${r.reportId}/pdf`)}
              >
                PDF
              </a>
              {audience === "client" &&
                r.latest &&
                r.completeness === "COMPLETE" &&
                !r.acceptance && (
                  <>
                    <Btn
                      variant="ghost"
                      size="sm"
                      disabled={act.respond.isPending}
                      onClick={() => void respond(r.reportId, "revision_requested")}
                    >
                      Ask for revision
                    </Btn>
                    <Btn
                      variant="dark"
                      size="sm"
                      disabled={act.respond.isPending}
                      onClick={() => void respond(r.reportId, "accepted")}
                    >
                      Accept
                    </Btn>
                  </>
                )}
            </span>
          </div>
        ))
      )}
    </div>
  );
}

/** D-10: closure checks from the records; Admin closes, or overrides with a reason. */
function ClosureSection({ campaignId }: { campaignId: string }) {
  const q = useCampaignClosure(campaignId);
  const close = useCloseCampaign();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <FormError message={q.error.message} />;
  const v = q.data!;
  async function go() {
    if (v.ready) {
      close.mutate(
        { campaignId },
        {
          onSuccess: () => toast.success(`${campaignId} closed`),
          onError: (e) => toast.error(e.message),
        },
      );
      return;
    }
    const r = await ask({ title: "Close with override", action: "Close campaign", danger: true });
    if (!r) return;
    close.mutate(
      { campaignId, override: true, overrideReason: r.reason },
      {
        onSuccess: () => toast.success(`${campaignId} closed with override`),
        onError: (e) => toast.error(e.message),
      },
    );
  }
  return (
    <div className="space-y-2 border-t border-line pt-4 text-[13px]">
      <div className="flex items-center gap-2">
        <div className="font-semibold mr-auto">Closure</div>
        {v.closed ? (
          <Pill tone={v.closed.overrideReason ? "hold" : "verified"}>
            {v.closed.overrideReason ? "Closed with override" : "Closed"}
          </Pill>
        ) : (
          <Btn
            needs="campaigns.verify"
            size="sm"
            variant={v.ready ? "primary" : "danger"}
            loading={close.isPending}
            onClick={() => void go()}
          >
            {v.ready ? "Close campaign" : "Override…"}
          </Btn>
        )}
      </div>
      {v.checks.map((c) => {
        const n = CLOSURE_D10_CHECKS.indexOf(c.key);
        return (
          <div key={c.key} className="flex flex-wrap items-center gap-2">
            <Pill tone={c.ok ? "verified" : "danger"}>{c.ok ? "Done" : "Pending"}</Pill>
            <span className="font-mono text-[11px] text-mute">
              {n >= 0 ? `D-10.${n + 1}` : "Also"}
            </span>
            <span>{c.label}</span>
            <span className="text-mute text-[12px]">{c.detail}</span>
          </div>
        );
      })}
    </div>
  );
}
