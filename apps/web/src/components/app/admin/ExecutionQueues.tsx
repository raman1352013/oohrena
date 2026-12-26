import { useState } from "react";
import { toast } from "sonner";
import { ISSUE_STATUSES, PROOF_TYPE_LABEL, type IssueStatus } from "@oohrena/shared";
import { fmtDate, fmtDay, selectCls } from "@/lib/format";
import {
  useAdminExecution,
  useInstallationQueue,
  useIssues,
  useOverdue,
  useProofQueue,
  type InstallationSet,
  type IssueView,
} from "@/lib/execution-api";
import { Btn, Empty, KCard, Loading, Pill } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { ProofTile } from "@/components/app/ProofMedia";
import { useCan } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { IssueActions } from "@/components/app/Verification";

/** "in_progress" → "In progress" (live test 17 Dec, A19). */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

/** Whole days a proof set has waited for review (test report 14 Dec: a 9-day wait showed nowhere). */
const waitDays = (at: string | Date) =>
  Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000);

/** On a cancelled booking nothing can be uploaded again: its photos are accepted or refused. */
const Cancelled = () => <Pill tone="danger">Booking cancelled</Pill>;

/** Admin verifies or rejects (with reason) every uploaded proof before clients can see it. */
export function ProofQueue() {
  const q = useProofQueue("uploaded");
  const overdue = useOverdue();
  const act = useAdminExecution();
  const decide = async (
    p: { proofId: string; bookingCancelled: boolean },
    decision: "verify" | "reject",
  ) => {
    let reason: string | undefined;
    if (decision === "reject") {
      const r = await ask({
        title: "Reject proof",
        action: "Reject",
        danger: true,
        body: p.bookingCancelled
          ? "The vendor sees this reason."
          : "The vendor sees this reason and uploads again.",
      });
      if (!r) return;
      reason = r.reason;
    }
    act.decide.mutate(
      { id: p.proofId, decision, ...(reason ? { reason } : {}) },
      {
        onSuccess: () =>
          toast.success(
            decision === "verify"
              ? "Proof verified — visible to the client"
              : p.bookingCancelled
                ? "Proof rejected"
                : "Proof rejected — sent back to vendor",
          ),
        onError: (e) => toast.error(e.message),
      },
    );
    return undefined;
  };
  return (
    <>
      <InstallationQueue />
      <KCard
        title="To verify"
        bodyClass="divide-y divide-line"
        right={q.data?.length ? <Pill tone="saffron">{q.data.length} waiting</Pill> : undefined}
      >
        {q.isPending ? (
          <Loading />
        ) : !q.data?.length ? (
          <Empty title="Nothing to verify" />
        ) : (
          q.data.map((p) => (
            <div key={p.proofId} className="p-5 flex flex-wrap gap-5 text-[13px]">
              <ProofTile p={p} />
              <div className="flex-1 min-w-60 space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold">
                    {PROOF_TYPE_LABEL[p.type]} · {p.title ?? p.inventoryId}
                  </span>
                  {p.bookingCancelled && <Cancelled />}
                </div>
                <div className="font-mono text-[12px] text-mute">
                  {p.inventoryId} · {p.workOrderId} · {p.bookingId} · {p.campaignId} · vendor{" "}
                  {p.vendorId}
                </div>
                <div>
                  Server upload time: <b>{fmtDate(p.uploadedAt)}</b>
                </div>
                <div className="text-mute">
                  Device-reported time: {p.capturedAt ? fmtDate(p.capturedAt) : "not provided"}
                </div>
                <div>
                  {p.gpsLabel}
                  {p.lat != null ? (
                    <span className="text-mute font-mono text-[12px]">
                      {" "}
                      ({p.lat.toFixed(5)}, {p.lng?.toFixed(5)})
                    </span>
                  ) : null}
                </div>
                {p.distanceM != null && p.distanceM > 100 && (
                  <Pill tone="danger">More than 100 m from the listed site — check carefully</Pill>
                )}
                {p.note && <div className="text-mute">Vendor note: {p.note}</div>}
                <div className="flex gap-2 pt-2">
                  <Btn
                    needs="proofs.decide"
                    variant="secondary"
                    className="h-8 px-3 text-[12px]"
                    disabled={act.decide.isPending}
                    onClick={() => decide(p, "reject")}
                  >
                    Reject…
                  </Btn>
                  <Btn
                    needs="proofs.decide"
                    variant="dark"
                    className="h-8 px-3 text-[12px]"
                    disabled={act.decide.isPending}
                    onClick={() => decide(p, "verify")}
                  >
                    Verify
                  </Btn>
                </div>
              </div>
            </div>
          ))
        )}
      </KCard>
      <KCard
        title="Uploads overdue"
        bodyClass="divide-y divide-line"
        right={overdue.data?.length ? <Pill tone="danger">{overdue.data.length}</Pill> : undefined}
      >
        {!overdue.data?.length ? (
          <Empty title="No overdue proofs" />
        ) : (
          overdue.data.map((s) => (
            <div key={s.scheduleId} className="px-5 py-2.5 flex flex-wrap gap-3 text-[13px]">
              <span className="font-medium">{s.title ?? s.inventoryId}</span>
              <span className="font-mono text-[12px] text-mute">
                {s.inventoryId} · {s.workOrderId}
              </span>
              <span>{PROOF_TYPE_LABEL[s.type]}</span>
              <span className="text-destructive">due {fmtDay(s.dueDate)}</span>
              <Pill>
                {s.status === "rejected" ? "rejected, awaiting re-upload" : "not uploaded"}
              </Pill>
            </div>
          ))
        )}
      </KCard>
    </>
  );
}

/** Layer 1: each before/after set is approved or sent back for correction as a whole. */
function InstallationQueue() {
  const q = useInstallationQueue();
  const act = useAdminExecution();
  const decide = async (set: InstallationSet, decision: "approve" | "correction") => {
    let reason: string | undefined;
    if (decision === "correction" || set.flagged) {
      const [title, action] =
        decision === "approve"
          ? ["Approve flagged proof", "Approve"]
          : set.bookingCancelled
            ? ["Reject proof", "Reject"]
            : ["Ask for correction", "Send back"];
      const r = await ask({
        title,
        action,
        danger: decision === "correction",
      });
      if (!r) return;
      reason = r.reason;
    }
    act.decideInstallation.mutate(
      { id: set.submissionId, decision, ...(reason ? { reason } : {}) },
      {
        onSuccess: () =>
          toast.success(
            decision === "approve"
              ? `${set.submissionId} approved`
              : set.bookingCancelled
                ? `${set.submissionId} rejected`
                : `${set.submissionId} sent back to vendor`,
          ),
        onError: (e) => toast.error(e.message),
      },
    );
    return undefined;
  };
  return (
    <KCard
      title="Installation proof"
      bodyClass="divide-y divide-line"
      right={
        q.data?.length ? (
          <Pill tone={q.data.some((x) => waitDays(x.uploadedAt) >= 2) ? "danger" : "saffron"}>
            {q.data.length} waiting
          </Pill>
        ) : undefined
      }
    >
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Empty title="Couldn't load installation proof" />
      ) : !q.data?.length ? (
        <Empty title="No installation proof to review" />
      ) : (
        q.data.map((set) => (
          <div key={set.submissionId} className="p-5 space-y-3 text-[13px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">{set.title ?? set.inventoryId}</span>
              <span className="font-mono text-[12px] text-mute">
                {set.submissionId} · {set.inventoryId} · {set.workOrderId} · {set.bookingId} ·
                vendor {set.vendorId}
              </span>
              {set.bookingCancelled && <Cancelled />}
              {set.flagged && <Pill tone="danger">Flagged</Pill>}
              {waitDays(set.uploadedAt) >= 2 && (
                <Pill tone="danger">Waiting {waitDays(set.uploadedAt)} days</Pill>
              )}
            </div>
            <div>
              Installer <b>{set.installerName ?? "—"}</b>
              {set.installerMobile ? ` · ${set.installerMobile}` : ""}
              {set.quantityInstalled != null ? ` · qty ${set.quantityInstalled}` : ""} · uploaded{" "}
              {fmtDate(set.uploadedAt)}
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {[...set.proofs]
                .sort((a, b) => (a.phase ?? "").localeCompare(b.phase ?? "") * -1)
                .map((p) => (
                  <ProofTile key={p.proofId} p={p} />
                ))}
            </div>
            <div className="flex gap-2">
              <Btn
                needs="proofs.decide"
                variant="secondary"
                size="sm"
                disabled={act.decideInstallation.isPending}
                onClick={() => void decide(set, "correction")}
              >
                {set.bookingCancelled ? "Reject…" : "Ask for correction…"}
              </Btn>
              <Btn
                needs="proofs.decide"
                variant="dark"
                size="sm"
                disabled={act.decideInstallation.isPending}
                onClick={() => void decide(set, "approve")}
              >
                Approve
              </Btn>
            </div>
          </div>
        ))
      )}
    </KCard>
  );
}

/** Complaint and issue tracker: owner, due date, status and resolution notes. */
export function IssueTracker() {
  const [status, setStatus] = useState<IssueStatus | undefined>(undefined);
  const list = useIssues(status);
  return (
    <KCard
      title="Issues"
      bodyClass="divide-y divide-line"
      right={
        <div className="flex gap-1 text-[12px]">
          {[
            { id: undefined, label: "Unresolved" },
            ...ISSUE_STATUSES.map((s) => ({ id: s, label: cap(s) })),
          ].map((f) => (
            <button
              key={f.label}
              onClick={() => setStatus(f.id)}
              className={cn(
                "px-2.5 h-7 rounded-md capitalize",
                status === f.id
                  ? "bg-navy text-navy-foreground font-semibold"
                  : "text-mute hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
    >
      {list.isPending ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty title="No issues" />
      ) : (
        list.data.map((i) => <IssueRow key={i.issueId} i={i} />)
      )}
    </KCard>
  );
}

function IssueRow({ i }: { i: IssueView }) {
  const { updateIssue } = useAdminExecution();
  const manage = useCan("issues.manage");
  const [f, setF] = useState({
    owner: i.owner ?? "",
    dueDate: i.dueDate ?? "",
    status: i.status,
    resolutionNote: i.resolutionNote ?? "",
  });
  const save = () =>
    updateIssue.mutate(
      {
        id: i.issueId,
        ...(f.owner ? { owner: f.owner } : {}),
        ...(f.dueDate ? { dueDate: f.dueDate } : {}),
        status: f.status,
        ...(f.resolutionNote ? { resolutionNote: f.resolutionNote } : {}),
      },
      {
        onSuccess: () => toast.success(`${i.issueId} updated`),
        onError: (e) => toast.error(e.message),
      },
    );
  const overdue = i.dueDate && i.status !== "resolved" && new Date(i.dueDate) < new Date();
  const cell = "h-9 rounded-md border border-line bg-card px-2 text-[12px]";
  return (
    <div className="p-5 space-y-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-[12px]">{i.issueId}</span>
        <Pill>{i.category.replace("_", " ")}</Pill>
        {i.mandatory && <Pill tone="danger">Mandatory</Pill>}
        {i.inventoryId && <span className="font-mono text-[12px]">{i.inventoryId}</span>}
        {(i.correctiveWorkOrderIds ?? []).map((w) => (
          <span key={w} className="font-mono text-[12px] text-mute">
            {w}
          </span>
        ))}
        <span className="text-[12px] text-mute">
          raised by {i.raisedByName ?? (i.raisedBy === "SYSTEM" ? "System" : i.raisedBy)} ·{" "}
          {fmtDate(i.createdAt)}
        </span>
        <span className="font-mono text-[12px] text-mute">{i.workOrderId ?? i.bookingId}</span>
        <Pill
          tone={i.status === "resolved" ? "verified" : overdue ? "danger" : "hold"}
          className="ml-auto"
        >
          {overdue ? "overdue" : i.status.replace("_", " ")}
        </Pill>
      </div>
      <p>{i.description}</p>
      {i.status !== "resolved" && manage && (
        <IssueActions
          issueId={i.issueId}
          inventoryId={i.inventoryId ?? null}
          mandatory={!!i.mandatory}
        />
      )}
      {i.status === "resolved" ? (
        <p className="text-verified text-[12px]">Resolved: {i.resolutionNote}</p>
      ) : !manage ? null : (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px_150px_auto] gap-2 items-start">
          <input
            className={cell}
            placeholder="Owner"
            aria-label="Owner"
            value={f.owner}
            onChange={(e) => setF({ ...f, owner: e.target.value })}
          />
          <input
            className={cell}
            type="date"
            aria-label="Due date"
            value={f.dueDate}
            onChange={(e) => setF({ ...f, dueDate: e.target.value })}
          />
          <select
            className={selectCls.replace("h-11", "h-9")}
            aria-label="Status"
            value={f.status}
            onChange={(e) => setF({ ...f, status: e.target.value as IssueStatus })}
          >
            {ISSUE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {cap(s)}
              </option>
            ))}
          </select>
          <Btn
            variant="dark"
            className="h-9 px-3 text-[12px]"
            disabled={updateIssue.isPending}
            onClick={save}
          >
            Save
          </Btn>
          {f.status === "resolved" && (
            <input
              className={cn(cell, "sm:col-span-4")}
              placeholder="Resolution note"
              aria-label="Resolution note"
              required
              value={f.resolutionNote}
              onChange={(e) => setF({ ...f, resolutionNote: e.target.value })}
            />
          )}
        </div>
      )}
    </div>
  );
}
