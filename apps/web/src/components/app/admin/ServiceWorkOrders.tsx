import { useState } from "react";
import { toast } from "sonner";
import {
  SWO_STATUS_LABEL,
  SWO_TYPE_LABEL,
  SWO_TYPES,
  type SwoItem,
  type SwoStatus,
  type SwoType,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Pill, Row, Tabs } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { ArtworkVersions } from "@/components/app/ArtworkVersions";
import { Field, FormError } from "@/components/app/AuthShell";
import { assetUrl } from "@/lib/api";
import { useAdminBookings } from "@/lib/deals-api";
import { fmtDate, selectCls } from "@/lib/format";
import {
  SWO_TONE,
  useActivePartnersFor,
  useServiceWorkOrderAdmin,
  useServiceWorkOrders,
} from "@/lib/service-orders-api";

const QUEUE: { id: SwoStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "issued", label: "Issued" },
  { id: "accepted", label: "Accepted" },
  { id: "in_progress", label: "In progress" },
  { id: "completed", label: "Completed" },
  { id: "rejected", label: "Rejected" },
];

/** P-6/P-7: issue typed work orders to Active Official Partners; artwork, QC and dispatch. */
export function ServiceWorkOrders() {
  const [status, setStatus] = useState<SwoStatus | "all">("all");
  const q = useServiceWorkOrders(status === "all" ? undefined : status);
  const [issuing, setIssuing] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Btn size="sm" onClick={() => setIssuing((v) => !v)}>
          {issuing ? "Close" : "Issue work order"}
        </Btn>
      </div>
      {issuing && <IssueForm onDone={() => setIssuing(false)} />}
      <Tabs tabs={QUEUE} value={status} onChange={setStatus} />
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <div className="text-destructive text-[13px]">{q.error.message}</div>
      ) : q.data.length === 0 ? (
        <Empty title="No work orders" />
      ) : (
        q.data.map((w) => <WorkOrderCard key={w.serviceWorkOrderId} w={w} />)
      )}
    </div>
  );
}

function IssueForm({ onDone }: { onDone: () => void }) {
  const bookings = useAdminBookings();
  const [bookingId, setBookingId] = useState("");
  const [type, setType] = useState<SwoType>("printing");
  const [sites, setSites] = useState<string[]>([]);
  const [vendorId, setVendorId] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const partners = useActivePartnersFor(type);
  const { issue } = useServiceWorkOrderAdmin();

  const open = (bookings.data ?? []).filter((b) => b.status === "confirmed" || b.status === "live");
  const booking = open.find((b) => b.bookingId === bookingId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    issue.mutate(
      {
        type,
        bookingId,
        inventoryIds: sites,
        vendorId,
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        ...(dueDate ? { dueDate } : {}),
      },
      {
        onSuccess: (w) => {
          toast.success(`${w.serviceWorkOrderId} issued`);
          onDone();
        },
      },
    );
  }

  return (
    <KCard title="Issue work order">
      {bookings.isPending ? (
        <Loading rows={2} />
      ) : open.length === 0 ? (
        <Empty title="No confirmed bookings" />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-[13px] text-ink">
              <span>Booking</span>
              <select
                className={selectCls}
                value={bookingId}
                onChange={(e) => {
                  setBookingId(e.target.value);
                  const b = open.find((x) => x.bookingId === e.target.value);
                  setSites(b ? b.items.map((i) => i.inventoryId) : []);
                }}
                required
              >
                <option value="">Choose</option>
                {open.map((b) => (
                  <option key={b.bookingId} value={b.bookingId}>
                    {b.bookingId} · {b.items.length} site{b.items.length === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-[13px] text-ink">
              <span>Type</span>
              <select
                className={selectCls}
                value={type}
                onChange={(e) => {
                  setType(e.target.value as SwoType);
                  setVendorId("");
                }}
              >
                {SWO_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {SWO_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-[13px] text-ink">
              <span>Active partner</span>
              <select
                className={selectCls}
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                required
              >
                <option value="">
                  {partners.isPending
                    ? "…"
                    : (partners.data?.length ?? 0) === 0
                      ? "No active partner"
                      : "Choose"}
                </option>
                {(partners.data ?? []).map((p) => (
                  <option key={p.vendorId} value={p.vendorId}>
                    {p.vendorName}
                  </option>
                ))}
              </select>
            </label>
            <Field
              id="swo-due"
              label="Due date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
          {booking && (
            <div className="space-y-1">
              <div className="text-[13px] text-ink">Sites</div>
              {booking.items.map((i) => (
                <label key={i.inventoryId} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={sites.includes(i.inventoryId)}
                    onChange={(e) =>
                      setSites((s) =>
                        e.target.checked
                          ? [...s, i.inventoryId]
                          : s.filter((x) => x !== i.inventoryId),
                      )
                    }
                  />
                  <span className="font-mono text-[12px]">{i.inventoryId}</span>
                  <span className="text-mute">{i.title}</span>
                </label>
              ))}
            </div>
          )}
          <Field
            id="swo-instructions"
            label="Instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            maxLength={3000}
          />
          <FormError message={issue.error?.message} />
          <div className="flex justify-end">
            <Btn
              type="submit"
              loading={issue.isPending}
              disabled={!bookingId || !vendorId || sites.length === 0}
            >
              Issue
            </Btn>
          </div>
        </form>
      )}
    </KCard>
  );
}

function WorkOrderCard({ w }: { w: SwoItem }) {
  const [open, setOpen] = useState(false);
  const a = useServiceWorkOrderAdmin();
  const [qcFiles, setQcFiles] = useState<File[]>([]);
  const err = (e: Error) => toast.error(e.message);

  async function cancel() {
    const r = await ask({
      title: `Cancel ${w.serviceWorkOrderId}`,
      action: "Cancel work order",
      danger: true,
    });
    if (r) a.cancel.mutate({ id: w.serviceWorkOrderId, reason: r.reason }, { onError: err });
  }
  async function exception() {
    const r = await ask({
      title: "Print without approved artwork",
      action: "Record exception",
      danger: true,
    });
    if (r) a.exception.mutate({ id: w.serviceWorkOrderId, reason: r.reason }, { onError: err });
  }
  async function qc(result: "pass" | "fail") {
    let note: string | undefined;
    if (result === "fail") {
      const r = await ask({ title: "QC failed", action: "Record fail", danger: true });
      if (!r) return;
      note = r.reason;
    }
    a.qc.mutate(
      { id: w.serviceWorkOrderId, result, note, photos: qcFiles },
      { onSuccess: () => setQcFiles([]), onError: err },
    );
  }
  async function dispatch() {
    const r = await ask({ title: "Dispatch", action: "Dispatch", label: "Carrier / vehicle" });
    if (r) a.dispatch.mutate({ id: w.serviceWorkOrderId, carrier: r.reason }, { onError: err });
  }

  const active = w.status === "issued" || w.status === "accepted" || w.status === "in_progress";
  const isPrinting = w.type === "printing";

  return (
    <KCard
      title={
        <button type="button" className="text-left" onClick={() => setOpen((v) => !v)}>
          {SWO_TYPE_LABEL[w.type]} · {w.vendorName ?? w.vendorId}
        </button>
      }
      right={
        <span className="flex flex-wrap gap-1.5">
          {isPrinting && w.qc.result !== "pending" && (
            <Pill tone={w.qc.result === "passed" ? "verified" : "danger"}>QC {w.qc.result}</Pill>
          )}
          {w.dispatch && <Pill tone="navy">Dispatched</Pill>}
          <Pill tone={SWO_TONE[w.status]}>{SWO_STATUS_LABEL[w.status]}</Pill>
        </span>
      }
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-mute">
        <span className="font-mono">{w.serviceWorkOrderId}</span>
        <span>{w.bookingId}</span>
        <span>
          {w.inventoryIds.length} site{w.inventoryIds.length === 1 ? "" : "s"}
        </span>
        {w.dueDate && <span>Due {fmtDate(w.dueDate)}</span>}
      </div>
      {!open ? (
        <Btn size="sm" variant="ghost" className="mt-2 -ml-3" onClick={() => setOpen(true)}>
          Open
        </Btn>
      ) : (
        <div className="space-y-5 mt-4">
          <div className="space-y-1">
            {w.instructions && <Row k="Instructions" v={w.instructions} />}
            <Row
              k="Sites"
              v={<span className="font-mono text-[12px]">{w.inventoryIds.join(", ")}</span>}
            />
            <Row k="Partner application" v={w.partnerApplicationId} />
            {w.creativeException && <Row k="Artwork exception" v={w.creativeException.reason} />}
            {w.qc.note && <Row k="QC note" v={w.qc.note} />}
            {w.dispatch && (
              <Row
                k="Dispatch"
                v={`${w.dispatch.carrier}${w.dispatch.reference ? ` · ${w.dispatch.reference}` : ""} · ${fmtDate(w.dispatch.at)}`}
              />
            )}
          </div>

          {w.qc.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {w.qc.photos.map((u) => (
                <a key={u} href={assetUrl(u)} target="_blank" rel="noreferrer">
                  <img
                    src={assetUrl(u)}
                    alt="QC"
                    className="h-20 w-20 rounded-md object-cover border border-line"
                  />
                </a>
              ))}
            </div>
          )}

          {(w.type === "printing" || w.type === "design") && (
            <ArtworkVersions bookingId={w.bookingId} canUpload canDecide />
          )}

          {isPrinting && w.status === "completed" && w.qc.result !== "passed" && (
            <div className="space-y-2 border-t border-line pt-4">
              <h3 className="font-semibold text-[14px] text-ink">Quality check</h3>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => setQcFiles([...(e.target.files ?? [])])}
                className="text-[13px]"
              />
              <div className="flex gap-2">
                <Btn
                  size="sm"
                  disabled={!qcFiles.length}
                  loading={a.qc.isPending}
                  onClick={() => void qc("pass")}
                >
                  QC pass
                </Btn>
                <Btn
                  size="sm"
                  variant="danger"
                  disabled={!qcFiles.length || a.qc.isPending}
                  onClick={() => void qc("fail")}
                >
                  QC fail
                </Btn>
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            {isPrinting && w.qc.result === "passed" && !w.dispatch && (
              <Btn size="sm" loading={a.dispatch.isPending} onClick={() => void dispatch()}>
                Dispatch
              </Btn>
            )}
            {isPrinting &&
              (w.status === "issued" || w.status === "accepted") &&
              !w.creativeException && (
                <Btn size="sm" variant="secondary" onClick={() => void exception()}>
                  Artwork exception
                </Btn>
              )}
            {active && (
              <Btn size="sm" variant="danger" onClick={() => void cancel()}>
                Cancel
              </Btn>
            )}
          </div>

          <div className="space-y-1 text-[12px] text-mute">
            {w.history.map((h, i) => (
              <div key={i}>
                {fmtDate(h.at)} · {SWO_STATUS_LABEL[h.to]}
                {h.reason ? ` · ${h.reason}` : ""}
              </div>
            ))}
          </div>
        </div>
      )}
    </KCard>
  );
}
