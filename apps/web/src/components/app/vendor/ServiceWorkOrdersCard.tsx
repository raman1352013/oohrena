import { useState } from "react";
import { toast } from "sonner";
import { SWO_STATUS_LABEL, SWO_TYPE_LABEL, type SwoItem } from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Pill, Row } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { MonitoringSites } from "@/components/app/Monitoring";
import { assetUrl } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import {
  SWO_TONE,
  useMyServiceWorkOrder,
  useMyServiceWorkOrders,
  useServiceWorkOrderPartner,
} from "@/lib/service-orders-api";

/** P-6: service work orders issued to this vendor as an Official Partner. */
export function ServiceWorkOrdersCard() {
  const q = useMyServiceWorkOrders();
  return (
    <KCard title="Partner work orders">
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <div className="text-destructive text-[13px]">{q.error.message}</div>
      ) : q.data.length === 0 ? (
        <Empty title="No partner work orders" />
      ) : (
        <div className="divide-y divide-line">
          {q.data.map((w) => (
            <Item key={w.serviceWorkOrderId} w={w} />
          ))}
        </div>
      )}
    </KCard>
  );
}

function Item({ w }: { w: SwoItem }) {
  const [open, setOpen] = useState(false);
  const detail = useMyServiceWorkOrder(open ? w.serviceWorkOrderId : undefined);
  const p = useServiceWorkOrderPartner();
  const id = w.serviceWorkOrderId;
  const err = (e: Error) => toast.error(e.message);
  const busy =
    p.accept.isPending || p.reject.isPending || p.start.isPending || p.complete.isPending;

  async function reject() {
    const r = await ask({ title: `Reject ${id}`, action: "Reject", danger: true });
    if (r) p.reject.mutate({ id, reason: r.reason }, { onError: err });
  }

  return (
    <div className="py-3 space-y-2">
      <button
        type="button"
        className="w-full text-left flex flex-wrap items-center gap-2"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="font-semibold text-ink">{SWO_TYPE_LABEL[w.type]}</span>
        <span className="font-mono text-[12px] text-mute">{id}</span>
        <span className="ml-auto">
          <Pill tone={SWO_TONE[w.status]}>{SWO_STATUS_LABEL[w.status]}</Pill>
        </span>
      </button>
      <div className="flex flex-wrap gap-x-4 text-[12px] text-mute">
        <span>{w.bookingId}</span>
        <span>
          {w.inventoryIds.length} site{w.inventoryIds.length === 1 ? "" : "s"}
        </span>
        {w.dueDate && <span>Due {fmtDate(w.dueDate)}</span>}
      </div>
      {open && (
        <div className="space-y-1">
          {w.instructions && <Row k="Instructions" v={w.instructions} />}
          <Row
            k="Sites"
            v={<span className="font-mono text-[12px]">{w.inventoryIds.join(", ")}</span>}
          />
          {w.creativeException && <Row k="Artwork exception" v={w.creativeException.reason} />}
          {w.type === "printing" && w.qc.result !== "pending" && <Row k="QC" v={w.qc.result} />}
          {w.type === "monitoring" && (w.status === "in_progress" || w.status === "completed") && (
            <MonitoringSites w={w} />
          )}
          {detail.isPending ? (
            <Loading rows={1} />
          ) : (
            detail.data?.creatives.map((c) => (
              <Row
                key={c.creativeId}
                k={`Artwork v${c.version}`}
                v={
                  <a
                    className="text-navy underline"
                    href={assetUrl(c.url)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {c.name}
                  </a>
                }
              />
            ))
          )}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {w.status === "issued" && (
          <>
            <Btn size="sm" variant="danger" disabled={busy} onClick={() => void reject()}>
              Reject
            </Btn>
            <Btn
              size="sm"
              disabled={busy}
              onClick={() => p.accept.mutate({ id }, { onError: err })}
            >
              Accept
            </Btn>
          </>
        )}
        {w.status === "accepted" && (
          <Btn size="sm" disabled={busy} onClick={() => p.start.mutate({ id }, { onError: err })}>
            Start
          </Btn>
        )}
        {w.status === "in_progress" && (
          <Btn
            size="sm"
            disabled={busy}
            onClick={() => p.complete.mutate({ id }, { onError: err })}
          >
            Mark completed
          </Btn>
        )}
      </div>
    </div>
  );
}
