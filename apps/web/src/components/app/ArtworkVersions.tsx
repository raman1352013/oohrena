import { useRef } from "react";
import { toast } from "sonner";
import { CREATIVE_MIME, type CreativeStatus } from "@oohrena/shared";
import { Btn, Empty, Loading, Pill } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { assetUrl } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useCreativeActions, useCreatives } from "@/lib/service-orders-api";

const TONE: Record<CreativeStatus, "hold" | "verified" | "danger"> = {
  pending: "hold",
  approved: "verified",
  rejected: "danger",
};

/** Artwork versions of one booking (P-7). Admin uploads; the client or Admin approves the latest version. */
export function ArtworkVersions({
  bookingId,
  canUpload,
  canDecide,
}: {
  bookingId: string;
  canUpload: boolean;
  canDecide: boolean;
}) {
  const q = useCreatives(bookingId);
  const { upload, decide } = useCreativeActions();
  const input = useRef<HTMLInputElement>(null);

  async function reject(id: string, version: number) {
    const r = await ask({ title: `Reject artwork v${version}`, action: "Reject", danger: true });
    if (!r) return;
    decide.mutate(
      { id, decision: "reject", reason: r.reason },
      { onError: (e) => toast.error(e.message) },
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold text-[14px] text-ink mr-auto">Artwork</h3>
        {canUpload && (
          <>
            <Btn
              size="sm"
              variant="secondary"
              loading={upload.isPending}
              onClick={() => input.current?.click()}
            >
              Upload version
            </Btn>
            <input
              ref={input}
              type="file"
              hidden
              accept={CREATIVE_MIME.join(",")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  upload.mutate(
                    { bookingId, file },
                    {
                      onSuccess: (c) => toast.success(`Artwork v${c.version} uploaded`),
                      onError: (err) => toast.error(err.message),
                    },
                  );
              }}
            />
          </>
        )}
      </div>
      {q.isPending ? (
        <Loading rows={1} />
      ) : q.isError ? (
        <div className="text-destructive text-[13px]">{q.error.message}</div>
      ) : q.data.length === 0 ? (
        <Empty title="No artwork" />
      ) : (
        q.data.map((c, i) => (
          <div
            key={c.creativeId}
            className="flex flex-wrap items-center gap-2 py-1.5 border-b border-line last:border-0"
          >
            <a
              className="text-navy underline font-medium"
              href={assetUrl(c.url)}
              target="_blank"
              rel="noreferrer"
            >
              v{c.version} · {c.name}
            </a>
            <Pill tone={TONE[c.status]}>{c.status}</Pill>
            <span className="text-[12px] text-mute">{fmtDate(c.uploadedAt)}</span>
            {c.reason && <span className="text-[12px] text-mute">{c.reason}</span>}
            {canDecide && i === 0 && c.status === "pending" && (
              <span className="ml-auto flex gap-1.5">
                <Btn
                  size="sm"
                  disabled={decide.isPending}
                  onClick={() =>
                    decide.mutate(
                      { id: c.creativeId, decision: "approve" },
                      {
                        onSuccess: () => toast.success(`Artwork v${c.version} approved`),
                        onError: (e) => toast.error(e.message),
                      },
                    )
                  }
                >
                  Approve
                </Btn>
                <Btn
                  size="sm"
                  variant="danger"
                  disabled={decide.isPending}
                  onClick={() => void reject(c.creativeId, c.version)}
                >
                  Reject
                </Btn>
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}
