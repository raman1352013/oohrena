import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import {
  proofReportPdfUrl,
  useCampaignVerification,
  useProofReports,
  useVerificationActions,
  useVerificationCampaigns,
} from "@/lib/verification-api";
import { assetUrl } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { useAdminVendors } from "@/lib/inventory-api";
import { dayRange, fmtDate } from "@/lib/format";
import { ask } from "@/components/app/ask";
import { FormError } from "@/components/app/AuthShell";
import { Btn, Empty, KCard, Loading, Notice, Pill, Stats } from "@/components/app/kit";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const STATUS_TONE: Record<string, "neutral" | "hold" | "saffron" | "verified" | "danger"> = {
  pending: "neutral",
  submitted: "saffron",
  uploaded: "saffron",
  verified: "verified",
  verified_with_override: "hold",
  rejected: "danger",
  overdue: "danger",
  open: "danger",
  in_progress: "hold",
  resolved: "verified",
};

/**
 * Admin Control Tower — Phase 3 Three-Layer Verification (L1/L2/L3),
 * Exceptions & Corrective Work Orders, Final Verification Gate, and Versioned Digital Proof Reports.
 */
export function VerificationPanel() {
  const { data: user } = useSession();
  const campaigns = useVerificationCampaigns();
  const vendors = useAdminVendors("approved");
  const rows = campaigns.data ?? [];
  const [selectedId, setSelectedId] = useState<string>();
  const activeId = selectedId ?? rows[0]?.campaignId;

  const summary = useCampaignVerification(activeId);
  const reports = useProofReports(activeId);
  const actions = useVerificationActions();

  const [exceptionOpen, setExceptionOpen] = useState(false);
  const [correctiveIssueId, setCorrectiveIssueId] = useState<string | null>(null);

  const readyCount = rows.filter((r) => r.readyForFinalVerification).length;
  const overdueTotal = rows.reduce((acc, r) => acc + r.overdueAllClears, 0);
  const mandatoryExceptionsTotal = rows.reduce((acc, r) => acc + r.openMandatoryExceptions, 0);

  const onCheckOverdue = async () => {
    try {
      const res = await actions.checkOverdueAllClears.mutateAsync();
      toast.success(
        `Checked overdue All Clears: ${res.escalated} escalated, ${res.exceptionsOpened} exception(s) opened`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onToggleL3 = async (campaignId: string, next: boolean) => {
    try {
      await actions.updateConfig.mutateAsync({
        campaignId,
        body: { layer3Required: next, reason: next ? "Enabled L3 monitoring" : "Disabled L3 monitoring" },
      });
      toast.success(`Layer 3 Independent Monitoring ${next ? "required" : "optional"}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onDecideL1 = async (proofId: string, decision: "verify" | "reject") => {
    let reason: string | undefined;
    if (decision === "reject") {
      const r = await ask({
        title: `Reject Layer 1 proof ${proofId}`,
        action: "Reject proof",
        danger: true,
      });
      if (!r) return;
      reason = r.reason;
    }
    try {
      await actions.decideL1Proof.mutateAsync({ proofId, decision, reason });
      toast.success(`Proof ${proofId} ${decision === "verify" ? "verified" : "rejected"}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onInitL2 = async (campaignId: string, inventoryId: string) => {
    try {
      await actions.initAllClear.mutateAsync({ campaignId, inventoryId, windowDays: 10 });
      toast.success(`Layer 2 All Clear initialized for ${inventoryId}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onDecideL2 = async (allClearId: string, decision: "verify" | "reject") => {
    let reason: string | undefined;
    if (decision === "reject") {
      const r = await ask({
        title: `Reject Layer 2 All Clear ${allClearId}`,
        action: "Reject All Clear",
        danger: true,
      });
      if (!r) return;
      reason = r.reason;
    }
    try {
      await actions.decideAllClear.mutateAsync({
        allClearId,
        body: { decision, ...(reason ? { reason } : {}) },
      });
      toast.success(`All Clear ${decision === "verify" ? "verified" : "rejected"}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onDecideL3 = async (monitoringId: string, decision: "verify" | "reject") => {
    let reason: string | undefined;
    if (decision === "reject") {
      const r = await ask({
        title: `Reject Layer 3 Monitoring ${monitoringId}`,
        action: "Reject inspection",
        danger: true,
      });
      if (!r) return;
      reason = r.reason;
    }
    try {
      await actions.decideMonitoring.mutateAsync({
        monitoringId,
        body: { decision, ...(reason ? { reason } : {}) },
      });
      toast.success(`Monitoring inspection ${decision === "verify" ? "verified" : "rejected"}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onFinalVerify = async (campaignId: string, overrideIncomplete: boolean) => {
    let overrideReason: string | undefined;
    if (overrideIncomplete) {
      const r = await ask({
        title: `Super Admin Override — ${campaignId}`,
        body: "Mandatory layers or exceptions are still open. Enter a permanent audit reason (min 5 characters):",
        action: "Record override",
        danger: true,
      });
      if (!r) return;
      overrideReason = r.reason;
    }
    try {
      await actions.finalVerify.mutateAsync({
        campaignId,
        body: {
          overrideIncomplete,
          ...(overrideReason ? { overrideReason } : {}),
        },
      });
      toast.success(
        overrideIncomplete ? "Final verification approved with override" : "Campaign final verification approved",
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onGenerateReport = async (campaignId: string, allowIncomplete: boolean) => {
    const res = await ask({
      title: allowIncomplete
        ? `Issue INCOMPLETE Proof Report Draft (${campaignId})`
        : `Generate COMPLETE Digital Proof Report (${campaignId})`,
      body: "Optional summary note included in the immutable report snapshot:",
      action: allowIncomplete ? "Issue INCOMPLETE report" : "Generate COMPLETE report",
      required: false,
    });
    if (!res) return;
    try {
      const created = await actions.generateReport.mutateAsync({
        campaignId,
        body: {
          allowIncomplete,
          ...(res.reason ? { summaryNote: res.reason } : {}),
        },
      });
      toast.success(`Issued ${created.reportId} v${created.version} (${created.completeness})`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onResolveIssue = async (issueId: string) => {
    const res = await ask({
      title: `Resolve exception ${issueId}`,
      body: "Summarize the verified corrective action:",
      action: "Resolve exception",
    });
    if (!res) return;
    try {
      await actions.resolveException.mutateAsync({ issueId, resolutionNote: res.reason });
      toast.success(`Exception ${issueId} resolved`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <Stats
        items={[
          {
            label: "Campaigns tracked",
            value: campaigns.isPending ? "—" : rows.length,
            icon: ShieldCheck,
            iconTone: "bg-navy text-white",
          },
          {
            label: "Ready for final sign-off",
            value: campaigns.isPending ? "—" : readyCount,
            icon: CheckCircle2,
            iconTone: "bg-verified-soft text-verified",
          },
          {
            label: "Overdue L2 All Clears",
            value: campaigns.isPending ? "—" : overdueTotal,
            tone: overdueTotal > 0 ? "danger" : undefined,
            alert: overdueTotal > 0 ? "Silence never auto-clears" : undefined,
            icon: Clock,
            iconTone: "bg-hold-soft text-hold",
          },
          {
            label: "Blocking exceptions",
            value: campaigns.isPending ? "—" : mandatoryExceptionsTotal,
            tone: mandatoryExceptionsTotal > 0 ? "danger" : undefined,
            icon: AlertTriangle,
            iconTone: "bg-destructive/15 text-destructive",
          },
        ]}
      />

      <KCard
        title="Campaign verification queue"
        right={
          <Btn
            size="sm"
            variant="secondary"
            disabled={actions.checkOverdueAllClears.isPending}
            onClick={() => void onCheckOverdue()}
          >
            <RefreshCw size={13} />
            Run overdue L2 SLA check
          </Btn>
        }
        bodyClass="divide-y divide-line"
      >
        {campaigns.isPending ? (
          <Loading rows={3} />
        ) : campaigns.isError ? (
          <div className="p-5 text-[13px] text-destructive">{campaigns.error.message}</div>
        ) : !rows.length ? (
          <Empty title="No campaigns to verify" />
        ) : (
          rows.map((c) => {
            const active = c.campaignId === activeId;
            return (
              <button
                key={c.campaignId}
                type="button"
                onClick={() => setSelectedId(c.campaignId)}
                className={`w-full text-left px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  active ? "bg-muted/60" : "hover:bg-muted/30"
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-navy">
                      {c.campaignId}
                    </span>
                    <span className="text-[12px] text-mute">· {c.bookingId}</span>
                    <span className="text-[12px] text-mute">· {dayRange(c.start, c.end)}</span>
                  </div>
                  <div className="text-[12px] text-mute tabular-nums">
                    L1 {c.l1VerifiedSites}/{c.siteCount} · L2 {c.l2VerifiedSites}/{c.siteCount}
                    {c.layer3Required ? ` · L3 ${c.l3VerifiedSites}/${c.siteCount}` : " · L3 optional"}
                    {c.openMandatoryExceptions > 0
                      ? ` · ${c.openMandatoryExceptions} blocking exception(s)`
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {c.overdueAllClears > 0 && (
                    <Pill tone="danger">{c.overdueAllClears} L2 overdue</Pill>
                  )}
                  <Pill tone={STATUS_TONE[c.finalVerificationStatus] ?? "neutral"}>
                    {c.finalVerificationStatus.replaceAll("_", " ")}
                  </Pill>
                  {c.latestReport && (
                    <Pill tone={c.latestReport.completeness === "COMPLETE" ? "verified" : "hold"}>
                      DPR v{c.latestReport.version} · {c.latestReport.completeness}
                    </Pill>
                  )}
                </div>
              </button>
            );
          })
        )}
      </KCard>

      {activeId && summary.isPending && <Loading rows={4} />}
      {activeId && summary.isError && <FormError message={summary.error.message} />}

      {summary.data && (
        <div className="space-y-5">
          {/* Final Verification Gate & Config Bar */}
          <KCard
            title={`Three-Layer Verification · ${summary.data.campaignId}`}
            right={
              <div className="flex flex-wrap items-center gap-2">
                <Btn
                  size="sm"
                  variant="secondary"
                  disabled={actions.updateConfig.isPending}
                  onClick={() => void onToggleL3(summary.data!.campaignId, !summary.data!.layer3Required)}
                >
                  {summary.data.layer3Required ? "L3 Required: ON" : "L3 Required: OFF"}
                </Btn>
                <Btn
                  size="sm"
                  variant="primary"
                  disabled={!summary.data.readyForFinalVerification || actions.finalVerify.isPending}
                  onClick={() => void onFinalVerify(summary.data!.campaignId, false)}
                >
                  <ShieldCheck size={13} />
                  Approve final verification
                </Btn>
                {user?.role === "admin" && !summary.data.readyForFinalVerification && (
                  <Btn
                    size="sm"
                    variant="danger"
                    disabled={actions.finalVerify.isPending}
                    onClick={() => void onFinalVerify(summary.data!.campaignId, true)}
                  >
                    <ShieldAlert size={13} />
                    Super Admin override
                  </Btn>
                )}
              </div>
            }
          >
            <div className="space-y-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-3">
                <Pill tone={STATUS_TONE[summary.data.finalVerificationStatus] ?? "neutral"}>
                  Final status: {summary.data.finalVerificationStatus.replaceAll("_", " ")}
                </Pill>
                <span className="text-mute tabular-nums">
                  Booking {summary.data.bookingId} · {dayRange(summary.data.start, summary.data.end)}
                </span>
                {summary.data.finalOverrideReason && (
                  <span className="text-[12px] text-hold">
                    Override reason: {summary.data.finalOverrideReason}
                  </span>
                )}
              </div>
              {summary.data.allBlockers.length > 0 && (
                <Notice tone="hold">
                  <div className="font-semibold mb-1">
                    Verification blockers ({summary.data.allBlockers.length})
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[12px]">
                    {summary.data.allBlockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </Notice>
              )}
            </div>
          </KCard>

          {/* Per-Site Three-Layer Matrix */}
          <KCard title="Site-by-site verification matrix" bodyClass="divide-y divide-line">
            {summary.data.sites.map((site) => (
              <div key={site.inventoryId} className="p-5 space-y-4 text-[13px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-ink">{site.title}</div>
                    <div className="text-[12px] text-mute font-mono">
                      {site.inventoryId} · {site.city} · {site.from} to {site.to}
                    </div>
                  </div>
                  <Pill tone={site.evaluation.readyForFinalVerification ? "verified" : "hold"}>
                    {site.evaluation.readyForFinalVerification ? "All layers verified" : "Pending"}
                  </Pill>
                </div>

                <div className="grid lg:grid-cols-3 gap-4">
                  {/* Layer 1 */}
                  <div className="rounded-lg border border-line p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-navy">Layer 1 · Installation</span>
                      <Pill tone={site.evaluation.l1Verified ? "verified" : "saffron"}>
                        {site.evaluation.l1Verified ? "Verified" : "Pending"}
                      </Pill>
                    </div>
                    <div className="text-[12px] text-mute tabular-nums">
                      Before: {site.layer1.beforeVerified}/{site.layer1.requiredBefore} verified (
                      {site.layer1.beforeUploaded} uploaded) · After: {site.layer1.afterVerified}/
                      {site.layer1.requiredAfter} verified ({site.layer1.afterUploaded} uploaded)
                    </div>
                    <div className="text-[12px]">
                      Checklist:{" "}
                      <span className="font-medium">
                        {site.layer1.checklist ? "Saved" : "Missing"}
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {site.layer1.proofs.length === 0 ? (
                        <div className="text-[12px] text-mute">No L1 proofs uploaded yet.</div>
                      ) : (
                        site.layer1.proofs.map((p) => (
                          <div
                            key={p.proofId}
                            className="flex items-center justify-between gap-2 text-[12px] border-t border-line pt-1.5"
                          >
                            <div className="min-w-0">
                              <a
                                href={assetUrl(p.url)}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-navy hover:underline inline-flex items-center gap-1"
                              >
                                {p.type} · {p.proofId}
                                <ExternalLink size={10} />
                              </a>
                              <div className="text-[11px] text-mute truncate">
                                {p.gpsLabel}
                                {p.gpsWithinTolerance === false ? " · Outside 100m" : ""}
                                {!p.freshnessOk ? " · Stale/skewed" : ""}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {p.status === "uploaded" ? (
                                <>
                                  <Btn
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => void onDecideL1(p.proofId, "verify")}
                                  >
                                    Verify
                                  </Btn>
                                  <Btn
                                    size="sm"
                                    variant="danger"
                                    onClick={() => void onDecideL1(p.proofId, "reject")}
                                  >
                                    Reject
                                  </Btn>
                                </>
                              ) : (
                                <Pill tone={STATUS_TONE[p.status] ?? "neutral"}>{p.status}</Pill>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Layer 2 */}
                  <div className="rounded-lg border border-line p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-navy">Layer 2 · Owner All Clear</span>
                      <Pill tone={STATUS_TONE[site.layer2?.status ?? "pending"] ?? "neutral"}>
                        {site.layer2?.status ?? "pending"}
                      </Pill>
                    </div>
                    {!site.layer2 ? (
                      <div className="space-y-2">
                        <div className="text-[12px] text-mute">
                          Not initialized. Silence never auto-clears.
                        </div>
                        <Btn
                          size="sm"
                          variant="secondary"
                          disabled={actions.initAllClear.isPending}
                          onClick={() => void onInitL2(summary.data!.campaignId, site.inventoryId)}
                        >
                          Initialize 10-day SLA
                        </Btn>
                      </div>
                    ) : (
                      <div className="space-y-2 text-[12px]">
                        <div className="text-mute tabular-nums">
                          {site.layer2.allClearId} · Due {site.layer2.dueDate ?? "—"} · Attempts{" "}
                          {site.layer2.attemptsCount}
                        </div>
                        {site.layer2.authorityBasis && (
                          <div>
                            Basis:{" "}
                            <span className="font-medium">
                              {site.layer2.authorityBasis.replaceAll("_", " ")}
                            </span>
                            {site.layer2.ownerAuthorizationId
                              ? ` (${site.layer2.ownerAuthorizationId})`
                              : ""}
                          </div>
                        )}
                        {site.layer2.confirmationNote && (
                          <div className="text-ink bg-muted/50 rounded p-2">
                            {site.layer2.confirmationNote}
                          </div>
                        )}
                        {site.layer2.url && (
                          <a
                            href={assetUrl(site.layer2.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-saffron-deep hover:underline font-medium"
                          >
                            Inspect All Clear photo ({site.layer2.gpsLabel})
                            <ExternalLink size={11} />
                          </a>
                        )}
                        {site.layer2.overdueExceptionId && (
                          <div className="text-destructive">
                            Overdue exception: {site.layer2.overdueExceptionId}
                          </div>
                        )}
                        {site.layer2.status === "submitted" && (
                          <div className="flex items-center gap-2 pt-1">
                            <Btn
                              size="sm"
                              variant="primary"
                              onClick={() => void onDecideL2(site.layer2!.allClearId, "verify")}
                            >
                              Verify All Clear
                            </Btn>
                            <Btn
                              size="sm"
                              variant="danger"
                              onClick={() => void onDecideL2(site.layer2!.allClearId, "reject")}
                            >
                              Reject
                            </Btn>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Layer 3 */}
                  <div className="rounded-lg border border-line p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-navy">Layer 3 · Monitoring</span>
                      <Pill
                        tone={
                          !summary.data.layer3Required
                            ? "neutral"
                            : (STATUS_TONE[site.layer3?.status ?? "pending"] ?? "neutral")
                        }
                      >
                        {summary.data.layer3Required
                          ? (site.layer3?.status ?? "pending")
                          : "Optional"}
                      </Pill>
                    </div>
                    {!site.layer3 ? (
                      <div className="text-[12px] text-mute">
                        {summary.data.layer3Required
                          ? "Awaiting independent monitoring partner inspection (installer org blocked)."
                          : "Layer 3 monitoring is optional for this campaign."}
                      </div>
                    ) : (
                      <div className="space-y-2 text-[12px]">
                        <div className="text-mute tabular-nums">
                          {site.layer3.monitoringId} · Visibility {site.layer3.visibilityRating}/5 ·
                          Illumination {site.layer3.illuminationWorking ? "OK" : "Fault"}
                        </div>
                        {(site.layer3.damageObserved || site.layer3.obstructionObserved) && (
                          <div className="text-destructive">
                            {site.layer3.damageObserved ? "Damage observed. " : ""}
                            {site.layer3.obstructionObserved ? "Obstruction observed." : ""}
                          </div>
                        )}
                        {site.layer3.findings && (
                          <div className="text-ink bg-muted/50 rounded p-2">
                            {site.layer3.findings}
                          </div>
                        )}
                        {site.layer3.url && (
                          <a
                            href={assetUrl(site.layer3.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-saffron-deep hover:underline font-medium"
                          >
                            Inspect monitoring photo ({site.layer3.gpsLabel})
                            <ExternalLink size={11} />
                          </a>
                        )}
                        {site.layer3.status === "submitted" && (
                          <div className="flex items-center gap-2 pt-1">
                            <Btn
                              size="sm"
                              variant="primary"
                              onClick={() => void onDecideL3(site.layer3!.monitoringId, "verify")}
                            >
                              Verify L3
                            </Btn>
                            <Btn
                              size="sm"
                              variant="danger"
                              onClick={() => void onDecideL3(site.layer3!.monitoringId, "reject")}
                            >
                              Reject
                            </Btn>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </KCard>

          {/* Exceptions & Corrective Work Orders + Digital Proof Reports */}
          <div className="grid lg:grid-cols-2 gap-5 items-start">
            <KCard
              title="Exceptions & Corrective Work Orders"
              right={
                <Btn size="sm" variant="secondary" onClick={() => setExceptionOpen(true)}>
                  <Plus size={13} />
                  Raise exception
                </Btn>
              }
              bodyClass="divide-y divide-line"
            >
              {summary.data.exceptions.length === 0 ? (
                <Empty title="No verification exceptions" />
              ) : (
                summary.data.exceptions.map((ex) => (
                  <div key={ex.issueId} className="p-4 space-y-2 text-[13px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-navy">
                          {ex.issueId}
                        </span>
                        <Pill tone={ex.blocksVerification ? "danger" : "neutral"}>
                          {ex.severity}
                        </Pill>
                        <Pill tone={STATUS_TONE[ex.status] ?? "neutral"}>
                          {ex.status.replaceAll("_", " ")}
                        </Pill>
                      </div>
                      <span className="text-[11px] text-mute font-mono">
                        {ex.layer} {ex.inventoryId ? `· ${ex.inventoryId}` : ""}
                      </span>
                    </div>
                    <div className="text-ink">{ex.description}</div>
                    {ex.correctiveWorkOrderId && (
                      <div className="text-[12px] text-navy font-mono">
                        Corrective WO: {ex.correctiveWorkOrderId} (original proof history preserved)
                      </div>
                    )}
                    {ex.status !== "resolved" && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {!ex.correctiveWorkOrderId && (
                          <Btn
                            size="sm"
                            variant="secondary"
                            onClick={() => setCorrectiveIssueId(ex.issueId)}
                          >
                            <Wrench size={12} />
                            Spawn corrective WO
                          </Btn>
                        )}
                        <Btn
                          size="sm"
                          variant="primary"
                          onClick={() => void onResolveIssue(ex.issueId)}
                        >
                          <CheckCircle2 size={12} />
                          Resolve
                        </Btn>
                      </div>
                    )}
                  </div>
                ))
              )}
            </KCard>

            <KCard
              title="Versioned Digital Proof Reports"
              right={
                <div className="flex items-center gap-2">
                  <Btn
                    size="sm"
                    variant="secondary"
                    disabled={actions.generateReport.isPending}
                    onClick={() => void onGenerateReport(summary.data!.campaignId, true)}
                  >
                    Issue INCOMPLETE draft
                  </Btn>
                  <Btn
                    size="sm"
                    variant="primary"
                    disabled={
                      !summary.data.readyForFinalVerification || actions.generateReport.isPending
                    }
                    onClick={() => void onGenerateReport(summary.data!.campaignId, false)}
                  >
                    <FileCheck2 size={13} />
                    Generate COMPLETE
                  </Btn>
                </div>
              }
              bodyClass="divide-y divide-line"
            >
              {reports.isPending ? (
                <Loading rows={2} />
              ) : !(reports.data ?? []).length ? (
                <Empty title="No proof report versions" />
              ) : (
                (reports.data ?? []).map((r) => (
                  <div key={r.reportId} className="p-4 space-y-2 text-[13px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-navy">
                          {r.reportId} · v{r.version}
                        </span>
                        <Pill tone={r.completeness === "COMPLETE" ? "verified" : "hold"}>
                          {r.completeness}
                        </Pill>
                      </div>
                      <a
                        href={proofReportPdfUrl(r.reportId)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-line text-[12px] font-medium hover:bg-muted"
                      >
                        <Download size={12} />
                        PDF
                      </a>
                    </div>
                    <div className="text-[12px] text-mute">
                      Generated {fmtDate(r.generatedAt)} · Client acceptance:{" "}
                      <span className="font-medium text-ink">
                        {r.clientAcceptance.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    {r.clientAcceptance.note && (
                      <div className="text-[12px] text-ink bg-muted/50 rounded px-2.5 py-1.5">
                        Client note: {r.clientAcceptance.note}
                      </div>
                    )}
                  </div>
                ))
              )}
            </KCard>
          </div>
        </div>
      )}

      {/* Raise Exception Dialog */}
      {summary.data && (
        <RaiseExceptionDialog
          open={exceptionOpen}
          campaignId={summary.data.campaignId}
          sites={summary.data.sites.map((s) => ({ id: s.inventoryId, title: s.title }))}
          onClose={() => setExceptionOpen(false)}
        />
      )}

      {/* Spawn Corrective WO Dialog */}
      {correctiveIssueId && (
        <SpawnCorrectiveWoDialog
          issueId={correctiveIssueId}
          vendors={(vendors.data?.items ?? []).map((v) => ({
            vendorId: v.vendorId,
            legalName: v.legalName,
          }))}
          onClose={() => setCorrectiveIssueId(null)}
        />
      )}
    </div>
  );
}

function RaiseExceptionDialog({
  open,
  campaignId,
  sites,
  onClose,
}: {
  open: boolean;
  campaignId: string;
  sites: { id: string; title: string }[];
  onClose: () => void;
}) {
  const { createException } = useVerificationActions();
  const [inventoryId, setInventoryId] = useState(sites[0]?.id ?? "");
  const [layer, setLayer] = useState<"l1_installation" | "l2_all_clear" | "l3_monitoring" | "general">(
    "l1_installation",
  );
  const [severity, setSeverity] = useState<"mandatory" | "advisory">("mandatory");
  const [category, setCategory] = useState<
    "installation" | "damage" | "visibility" | "creative" | "gps_mismatch" | "monitoring_discrepancy" | "other"
  >("installation");
  const [description, setDescription] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (description.trim().length < 10) {
      setErr("Describe the exception in at least 10 characters");
      return;
    }
    try {
      await createException.mutateAsync({
        campaignId,
        body: {
          ...(inventoryId ? { inventoryId } : {}),
          layer,
          severity,
          category,
          description: description.trim(),
          linkedProofIds: [],
        },
      });
      toast.success("Verification exception raised");
      setDescription("");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Raise verification exception</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="space-y-1">
            <Label>Site</Label>
            <select
              value={inventoryId}
              onChange={(e) => setInventoryId(e.target.value)}
              className="w-full h-9 rounded-md border border-line bg-background px-3 text-[13px]"
            >
              <option value="">Campaign-wide</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} · {s.title}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Layer</Label>
              <select
                value={layer}
                onChange={(e) => setLayer(e.target.value as typeof layer)}
                className="w-full h-9 rounded-md border border-line bg-background px-3 text-[13px]"
              >
                <option value="l1_installation">Layer 1 — Installation</option>
                <option value="l2_all_clear">Layer 2 — Owner All Clear</option>
                <option value="l3_monitoring">Layer 3 — Monitoring</option>
                <option value="general">General</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Severity</Label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as typeof severity)}
                className="w-full h-9 rounded-md border border-line bg-background px-3 text-[13px]"
              >
                <option value="mandatory">Mandatory (blocks sign-off)</option>
                <option value="advisory">Advisory</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
              className="w-full h-9 rounded-md border border-line bg-background px-3 text-[13px]"
            >
              <option value="installation">Installation</option>
              <option value="damage">Damage</option>
              <option value="visibility">Visibility</option>
              <option value="creative">Creative mismatch</option>
              <option value="gps_mismatch">GPS mismatch</option>
              <option value="monitoring_discrepancy">Monitoring discrepancy</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <FormError message={err ?? undefined} />
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="danger" disabled={createException.isPending} onClick={() => void submit()}>
            Raise exception
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SpawnCorrectiveWoDialog({
  issueId,
  vendors,
  onClose,
}: {
  issueId: string;
  vendors: { vendorId: string; legalName: string }[];
  onClose: () => void;
}) {
  const { spawnCorrectiveWo } = useVerificationActions();
  const [vendorId, setVendorId] = useState(vendors[0]?.vendorId ?? "");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!vendorId) {
      setErr("Choose a partner");
      return;
    }
    if (instructions.trim().length < 5) {
      setErr("Provide corrective instructions (at least 5 characters)");
      return;
    }
    try {
      await spawnCorrectiveWo.mutateAsync({
        issueId,
        body: {
          vendorId,
          instructions: instructions.trim(),
          ...(dueDate ? { dueDate } : {}),
        },
      });
      toast.success("Corrective work order issued (original proof history preserved)");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Spawn Corrective Work Order · {issueId}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="space-y-1">
            <Label>Assigned Partner</Label>
            <select
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className="w-full h-9 rounded-md border border-line bg-background px-3 text-[13px]"
            >
              <option value="">Select partner</option>
              {vendors.map((v) => (
                <option key={v.vendorId} value={v.vendorId}>
                  {v.legalName} ({v.vendorId})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label>Due date</Label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Corrective instructions</Label>
            <Textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>
          <FormError message={err ?? undefined} />
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" disabled={spawnCorrectiveWo.isPending} onClick={() => void submit()}>
            Issue corrective WO
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
