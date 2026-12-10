import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Download, ExternalLink, FileCheck2, RotateCcw } from "lucide-react";
import {
  proofReportPdfUrl,
  useCampaignVerification,
  useProofReports,
  useVerificationActions,
  useVerificationCampaigns,
} from "@/lib/verification-api";
import { assetUrl } from "@/lib/api";
import { dayRange, fmtDate } from "@/lib/format";
import { ask } from "@/components/app/ask";
import { FormError } from "@/components/app/AuthShell";
import { Btn, Empty, KCard, Loading, Notice, Pill } from "@/components/app/kit";

/**
 * Client Portal — Three-Layer Verification Status, Versioned Digital Proof Reports,
 * and Client Digital Acceptance.
 */
export function ClientProofReportsCard() {
  const campaigns = useVerificationCampaigns();
  const [selectedId, setSelectedId] = useState<string>();
  const rows = campaigns.data ?? [];
  const activeId = selectedId ?? rows[0]?.campaignId;

  const summary = useCampaignVerification(activeId);
  const reports = useProofReports(activeId);
  const { clientAcceptReport } = useVerificationActions();

  const onAccept = async (reportId: string, version: number) => {
    const res = await ask({
      title: `Accept Digital Proof Report v${version}`,
      body: "Confirm that you have reviewed the verified campaign proofs. Optional note:",
      action: "Accept report",
      required: false,
    });
    if (!res) return;
    try {
      await clientAcceptReport.mutateAsync({
        reportId,
        body: { decision: "accept", ...(res.reason ? { note: res.reason } : {}) },
      });
      toast.success(`Proof report v${version} accepted`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onRequestRevision = async (reportId: string, version: number) => {
    const res = await ask({
      title: `Request revision on Proof Report v${version}`,
      body: "Describe what needs correction. This opens a tracked revision ticket for OOHRENA Operations.",
      action: "Request revision",
      danger: true,
    });
    if (!res) return;
    try {
      await clientAcceptReport.mutateAsync({
        reportId,
        body: { decision: "request_revision", note: res.reason },
      });
      toast.success("Revision request logged");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (campaigns.isPending) return <Loading rows={3} />;
  if (campaigns.isError) {
    return <FormError message={campaigns.error.message} />;
  }
  if (!rows.length) {
    return (
      <KCard title="Digital Proof Reports">
        <Empty title="No campaign proof reports" />
      </KCard>
    );
  }

  return (
    <div className="space-y-5">
      <KCard title="Your campaigns" bodyClass="divide-y divide-line">
        {rows.map((c) => {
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
                </div>
                <div className="text-[12px] text-mute tabular-nums">
                  {dayRange(c.start, c.end)} · {c.siteCount} site(s) · L1 {c.l1VerifiedSites}/
                  {c.siteCount} · L2 {c.l2VerifiedSites}/{c.siteCount}
                  {c.layer3Required ? ` · L3 ${c.l3VerifiedSites}/${c.siteCount}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {c.latestReport ? (
                  <Pill tone={c.latestReport.completeness === "COMPLETE" ? "verified" : "hold"}>
                    v{c.latestReport.version} · {c.latestReport.completeness}
                  </Pill>
                ) : (
                  <Pill tone="neutral">No report issued</Pill>
                )}
                {c.latestReport?.clientAcceptanceStatus === "accepted" && (
                  <Pill tone="verified">Accepted</Pill>
                )}
                {c.latestReport?.clientAcceptanceStatus === "revision_requested" && (
                  <Pill tone="danger">Revision requested</Pill>
                )}
              </div>
            </button>
          );
        })}
      </KCard>

      {activeId && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-5">
            <KCard title={`Issued Proof Report Versions · ${activeId}`} bodyClass="divide-y divide-line">
              {reports.isPending ? (
                <Loading rows={2} />
              ) : reports.isError ? (
                <div className="p-5 text-[13px] text-destructive">{reports.error.message}</div>
              ) : !(reports.data ?? []).length ? (
                <Empty title="No digital proof reports issued" />
              ) : (
                (reports.data ?? []).map((r) => (
                  <div key={r.reportId} className="p-5 space-y-3 text-[13px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <FileCheck2 size={15} className="text-navy" />
                          <span className="font-mono font-semibold text-navy">
                            {r.reportId} · v{r.version}
                          </span>
                          <Pill tone={r.completeness === "COMPLETE" ? "verified" : "hold"}>
                            {r.completeness}
                          </Pill>
                        </div>
                        <div className="text-[12px] text-mute">
                          Issued {fmtDate(r.generatedAt)}
                        </div>
                      </div>
                      <a
                        href={proofReportPdfUrl(r.reportId)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-line bg-card text-[12px] font-medium text-ink hover:bg-muted whitespace-nowrap"
                      >
                        <Download size={13} />
                        Download PDF
                      </a>
                    </div>

                    {r.summaryNote && (
                      <div className="text-[12px] text-ink bg-muted/50 rounded-md px-3 py-2">
                        {r.summaryNote}
                      </div>
                    )}

                    {r.completeness === "INCOMPLETE" && r.blockingReasons.length > 0 && (
                      <Notice tone="hold">
                        Pending verification items ({r.blockingReasons.length}):{" "}
                        {r.blockingReasons.slice(0, 3).join("; ")}
                      </Notice>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
                      <div className="text-[12px] text-mute">
                        Acceptance:{" "}
                        <span className="font-semibold text-ink">
                          {r.clientAcceptance.status.replace("_", " ")}
                        </span>
                        {r.clientAcceptance.decidedAt &&
                          ` · ${fmtDate(r.clientAcceptance.decidedAt)}`}
                        {r.clientAcceptance.note && ` · "${r.clientAcceptance.note}"`}
                      </div>
                      {r.clientAcceptance.status !== "accepted" && (
                        <div className="flex items-center gap-2">
                          <Btn
                            size="sm"
                            variant="secondary"
                            disabled={clientAcceptReport.isPending}
                            onClick={() => void onRequestRevision(r.reportId, r.version)}
                          >
                            <RotateCcw size={13} />
                            Request revision
                          </Btn>
                          <Btn
                            size="sm"
                            variant="primary"
                            disabled={clientAcceptReport.isPending}
                            onClick={() => void onAccept(r.reportId, r.version)}
                          >
                            <CheckCircle2 size={13} />
                            Accept report
                          </Btn>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </KCard>
          </div>

          <div className="lg:col-span-5">
            <KCard title="Verified site evidence" bodyClass="divide-y divide-line">
              {summary.isPending ? (
                <Loading rows={2} />
              ) : summary.isError ? (
                <div className="p-5 text-[13px] text-destructive">{summary.error.message}</div>
              ) : !summary.data?.sites.length ? (
                <Empty title="No campaign sites" />
              ) : (
                summary.data.sites.map((s) => (
                  <div key={s.inventoryId} className="p-4 space-y-2.5 text-[13px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">{s.title}</div>
                        <div className="text-[12px] text-mute font-mono">
                          {s.inventoryId} · {s.city}
                        </div>
                      </div>
                      <Pill tone={s.evaluation.readyForFinalVerification ? "verified" : "hold"}>
                        {s.evaluation.readyForFinalVerification ? "Verified" : "In progress"}
                      </Pill>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[12px] tabular-nums bg-muted/40 rounded-md p-2.5">
                      <div>
                        <div className="text-mute">Layer 1</div>
                        <div className="font-semibold">
                          {s.layer1.beforeVerified}/{s.layer1.requiredBefore}B ·{" "}
                          {s.layer1.afterVerified}/{s.layer1.requiredAfter}A
                        </div>
                      </div>
                      <div>
                        <div className="text-mute">Layer 2</div>
                        <div className="font-semibold capitalize">
                          {s.layer2?.status ?? "pending"}
                        </div>
                      </div>
                      <div>
                        <div className="text-mute">Layer 3</div>
                        <div className="font-semibold capitalize">
                          {summary.data.layer3Required
                            ? (s.layer3?.status ?? "pending")
                            : "Not required"}
                        </div>
                      </div>
                    </div>
                    {s.layer1.proofs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {s.layer1.proofs.map((p) => (
                          <a
                            key={p.proofId}
                            href={assetUrl(p.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line text-[11px] font-mono text-navy hover:bg-muted"
                          >
                            {p.type} · {p.proofId}
                            <ExternalLink size={10} />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </KCard>
          </div>
        </div>
      )}
    </div>
  );
}
