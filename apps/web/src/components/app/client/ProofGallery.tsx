import { useState } from "react";
import { Download, Expand, X } from "lucide-react";
import { PROOF_TYPE_LABEL, type ProofType } from "@oohrena/shared";
import { useBookingProofs, type ProofView } from "@/lib/execution-api";
import { assetUrl, photoSrc } from "@/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Btn, Empty, Pill, Tabs } from "@/components/app/kit";
import { ProofTile } from "@/components/app/ProofMedia";
import { VerificationPanel } from "@/components/app/Verification";
import { IssueForm } from "@/components/app/vendor/WorkOrdersCard";

type FilterTab = "all" | ProofType;

/** Client view: only proof that OOHRENA has verified, for this client's own booking. Links expire after a few minutes. */
export function ProofGallery({
  bookingId,
  onClose,
}: {
  bookingId: string | undefined;
  onClose: () => void;
}) {
  const g = useBookingProofs(bookingId);
  const [report, setReport] = useState(false);
  const [tab, setTab] = useState<FilterTab>("all");
  const [lightbox, setLightbox] = useState<ProofView>();

  const proofs = g.data?.proofs ?? [];
  const filtered = tab === "all" ? proofs : proofs.filter((p) => p.type === tab);
  const tabList = [
    { id: "all" as const, label: "All", n: proofs.length },
    ...(["before", "periodic", "after"] as const).map((t) => ({
      id: t,
      label: PROOF_TYPE_LABEL[t],
      n: proofs.filter((p) => p.type === t).length,
    })),
  ];

  return (
    <Dialog
      open={!!bookingId}
      onOpenChange={(o) => {
        if (!o) {
          setReport(false);
          setLightbox(undefined);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Proof of display <span className="font-mono">{bookingId}</span>
            {g.data?.campaignId && (
              <span className="font-mono text-[12px] text-mute">{g.data.campaignId}</span>
            )}
            {g.data?.campaignStatus && (
              <Pill tone={g.data.campaignStatus === "live" ? "verified" : "neutral"}>
                {g.data.campaignStatus}
              </Pill>
            )}
          </DialogTitle>
        </DialogHeader>
        {g.isPending ? (
          <div className="h-40 bg-muted rounded-lg animate-pulse" />
        ) : g.isError ? (
          <p className="text-destructive">{g.error.message}</p>
        ) : (
          <div className="space-y-4 text-[13px]">
            {g.data.campaignId && (
              <VerificationPanel campaignId={g.data.campaignId} audience="client" />
            )}
            {proofs.length > 0 && <Tabs tabs={tabList} value={tab} onChange={setTab} />}
            {filtered.length ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {filtered.map((p) => (
                  <div key={p.proofId} className="relative group">
                    <ProofTile p={p} />
                    {!p.mime.startsWith("video/") && (
                      <button
                        type="button"
                        aria-label={`Expand ${p.proofId}`}
                        onClick={() => setLightbox(p)}
                        className="absolute top-2 right-2 size-7 rounded-md bg-navy/75 text-navy-foreground grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Expand size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="No verified proof" />
            )}
            {g.data.campaignId && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
                <div className="flex items-center gap-2">
                  <a
                    href={assetUrl(
                      `/api/v1/reports/client-campaign/${g.data.campaignId}?format=pdf`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Btn variant="secondary" className="h-8 px-3 text-[12px] gap-1.5">
                      <Download size={13} /> Campaign Report (PDF)
                    </Btn>
                  </a>
                  <a
                    href={assetUrl(
                      `/api/v1/reports/client-campaign/${g.data.campaignId}?format=csv`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Btn variant="ghost" className="h-8 px-3 text-[12px] gap-1.5">
                      <Download size={13} /> CSV
                    </Btn>
                  </a>
                </div>
                {report ? (
                  <IssueForm campaignId={g.data.campaignId} onDone={() => setReport(false)} />
                ) : (
                  <button
                    className="text-[12px] text-destructive font-semibold hover:underline"
                    onClick={() => setReport(true)}
                  >
                    Report a problem with this campaign
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightbox(undefined)}
          className="fixed inset-0 z-50 bg-black/85 grid place-items-center p-4"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setLightbox(undefined)}
            className="absolute top-4 right-4 size-9 rounded-full bg-card text-ink grid place-items-center"
          >
            <X size={18} />
          </button>
          <img
            src={photoSrc(lightbox.url, 1280)}
            alt={`${PROOF_TYPE_LABEL[lightbox.type]} proof`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-lg object-contain"
          />
        </div>
      )}
    </Dialog>
  );
}
