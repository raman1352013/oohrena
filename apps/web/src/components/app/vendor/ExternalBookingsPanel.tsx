import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Download, Plus } from "lucide-react";
import {
  EXTERNAL_BOOKING_STAGE_LABEL,
  daysInclusive,
  type ExternalBookingItem,
  type ExternalBookingStage,
  todayIST,
} from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { useMyInventory } from "@/lib/inventory-api";
import {
  externalBookingsCsvUrl,
  useCancelExternalBooking,
  useCreateExternalBooking,
  useExternalBookings,
  useUpdateExternalBooking,
} from "@/lib/external-bookings-api";
import { count, dayRange, fmtDate, fmtDay, inr, selectCls } from "@/lib/format";
import { Btn, Empty, KCard, Loading, Notice, Pill, Stats, btnClass } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { problemsOf, type Errors } from "@/components/app/fields";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

const STAGE_TONE: Record<ExternalBookingStage, "navy" | "verified" | "neutral" | "danger"> = {
  upcoming: "navy",
  running: "verified",
  completed: "neutral",
  cancelled: "danger",
};

const iso = (t: number) => todayIST(t);

/** Conflict errors name the taken days so the vendor can pick others. */
const errText = (e: Error) => {
  const days =
    e instanceof ApiError
      ? (e.details as { unavailableDays?: { date: string }[] } | undefined)?.unavailableDays
      : undefined;
  return days?.length
    ? `${e.message}: ${days
        .slice(0, 5)
        .map((d) => fmtDay(d.date))
        .join(", ")}${days.length > 5 ? "…" : ""}`
    : e.message;
};

/**
 * VBCC Basic — the vendor's own bookings made outside OOHRENA. Each one takes the same days
 * off the marketplace (T27); edit and cancel keep a history.
 */
export function ExternalBookingsPanel({ canWrite }: { canWrite: boolean }) {
  const list = useExternalBookings();
  const cancel = useCancelExternalBooking();
  const [editing, setEditing] = useState<ExternalBookingItem | "new" | null>(null);

  const stats = useMemo(() => {
    const items = list.data ?? [];
    const active = items.filter((i) => i.status === "active");
    return {
      running: active.filter((i) => i.stage === "running").length,
      upcoming: active.filter((i) => i.stage === "upcoming").length,
      value: active.reduce((s, i) => s + (i.amount ?? 0), 0),
    };
  }, [list.data]);

  const doCancel = async (b: ExternalBookingItem) => {
    const r = await ask({
      title: `Cancel ${b.externalBookingId}`,
      action: "Cancel booking",
      danger: true,
      body: "The dates become free on OOHRENA again.",
    });
    if (!r) return;
    cancel.mutate(
      { id: b.externalBookingId, reason: r.reason },
      {
        onSuccess: () => toast.success("Booking cancelled"),
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <div className="space-y-5">
      <Stats
        items={[
          { label: "Running", value: stats.running },
          { label: "Upcoming", value: stats.upcoming },
          { label: "Booking value", value: inr(stats.value) },
        ]}
      />
      <KCard
        title="My bookings"
        right={
          <div className="flex gap-2">
            <a
              href={externalBookingsCsvUrl()}
              download
              className={btnClass({ variant: "secondary", size: "sm" })}
            >
              <Download size={15} />
              Export CSV
            </a>
            {canWrite && (
              <Btn size="sm" onClick={() => setEditing("new")}>
                <Plus size={15} />
                Add booking
              </Btn>
            )}
          </div>
        }
      >
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <div className="text-destructive text-[13px]">{list.error.message}</div>
        ) : list.data.length === 0 ? (
          <Empty title="No bookings" />
        ) : (
          <div className="divide-y divide-line">
            {list.data.map((b) => (
              <div
                key={b.externalBookingId}
                className="py-3 flex flex-wrap items-start gap-x-4 gap-y-2"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink text-[14px]">{b.clientName}</span>
                    <Pill tone={STAGE_TONE[b.stage]}>{EXTERNAL_BOOKING_STAGE_LABEL[b.stage]}</Pill>
                  </div>
                  <div className="text-[12px] text-mute mt-0.5">
                    {b.listingTitle}
                    {b.city ? ` · ${b.city}` : ""}
                    {b.campaignName ? ` · ${b.campaignName}` : ""}
                  </div>
                  <div className="font-mono text-[11px] text-mute mt-0.5">
                    {b.externalBookingId} · {b.inventoryId}
                  </div>
                  {b.cancelReason && (
                    <div className="text-[12px] text-destructive mt-0.5">{b.cancelReason}</div>
                  )}
                  {b.history.length > 1 && (
                    <details className="text-[12px] text-mute mt-1">
                      <summary className="cursor-pointer">History ({b.history.length})</summary>
                      <ul className="mt-1 space-y-0.5">
                        {b.history.map((h, i) => (
                          <li key={i}>
                            {fmtDate(h.at)} · {h.action}
                            {h.from && h.to ? ` · ${fmtDay(h.from)} → ${fmtDay(h.to)}` : ""}
                            {h.reason ? ` · ${h.reason}` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
                <div className="text-[13px] tabular-nums">
                  <div>{dayRange(b.from, b.to)}</div>
                  <div className="text-[12px] text-mute">
                    {count(daysInclusive(b.from, b.to), "day")}
                    {b.qty > 1 ? ` · ${b.qty} units` : ""}
                  </div>
                </div>
                <div className="text-[13px] font-semibold tabular-nums w-24 text-right">
                  {b.amount !== null ? inr(b.amount) : "—"}
                </div>
                {canWrite && b.status === "active" && (
                  <div className="flex gap-3 text-[12px] font-semibold">
                    <button
                      className="text-saffron-deep hover:underline"
                      onClick={() => setEditing(b)}
                    >
                      Edit
                    </button>
                    <button
                      className="text-destructive hover:underline"
                      onClick={() => void doCancel(b)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </KCard>
      {editing && (
        <BookingDialog
          booking={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function BookingDialog({
  booking,
  onClose,
}: {
  booking: ExternalBookingItem | null;
  onClose: () => void;
}) {
  const inv = useMyInventory();
  const create = useCreateExternalBooking();
  const update = useUpdateExternalBooking();
  const [err, setErr] = useState<string>();
  const [errs, setErrs] = useState<Errors>({});
  const [f, setF] = useState({
    inventoryId: booking?.inventoryId ?? "",
    clientName: booking?.clientName ?? "",
    campaignName: booking?.campaignName ?? "",
    from: booking?.from ?? iso(Date.now()),
    to: booking?.to ?? iso(Date.now() + 29 * 86_400_000),
    qty: booking ? String(booking.qty) : "",
    amount: booking?.amount !== null && booking?.amount !== undefined ? String(booking.amount) : "",
    notes: booking?.notes ?? "",
    reason: "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const sites = (inv.data?.items ?? []).filter((l) => l.status !== "rejected");
  const busy = create.isPending || update.isPending;

  const save = () => {
    setErr(undefined);
    setErrs({});
    if (!booking && !f.inventoryId) return setErrs({ inventoryId: "Choose a site" });
    const common = {
      clientName: f.clientName.trim(),
      campaignName: f.campaignName.trim() || undefined,
      from: f.from,
      to: f.to,
      qty: f.qty ? Number(f.qty) : undefined,
      amount: f.amount ? Number(f.amount) : undefined,
      notes: f.notes.trim() || undefined,
    };
    const done = {
      onSuccess: () => {
        toast.success(booking ? "Booking updated" : "Booking added — dates blocked on OOHRENA");
        onClose();
      },
      onError: (e: Error) => {
        const { fields } = problemsOf(e);
        setErrs(fields);
        if (!Object.keys(fields).length) setErr(errText(e));
      },
    };
    if (booking)
      update.mutate({ id: booking.externalBookingId, ...common, reason: f.reason.trim() }, done);
    else create.mutate({ inventoryId: f.inventoryId, ...common }, done);
    return undefined;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{booking ? `Edit ${booking.externalBookingId}` : "Add booking"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          {!booking && inv.isSuccess && sites.length === 0 && (
            <div className="sm:col-span-2">
              <Notice tone="hold">
                No sites yet.{" "}
                <Link
                  to="/vendor"
                  search={{ tab: "inventory" }}
                  className="font-semibold underline"
                >
                  Add a site
                </Link>
              </Notice>
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="xb-site">
              Site{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <select
              id="xb-site"
              className={selectCls}
              value={f.inventoryId}
              disabled={!!booking}
              onChange={set("inventoryId")}
            >
              <option value="">{inv.isPending ? "…" : "Choose a site"}</option>
              {sites.map((l) => (
                <option key={l.inventoryId} value={l.inventoryId}>
                  {l.title} · {l.city} ({l.inventoryId})
                </option>
              ))}
            </select>
            {errs["inventoryId"] && (
              <p className="text-[12px] text-destructive">{errs["inventoryId"]}</p>
            )}
          </div>
          <Field
            id="xb-client"
            label="Client"
            required
            value={f.clientName}
            error={errs["clientName"]}
            onChange={set("clientName")}
          />
          <Field
            id="xb-campaign"
            label="Campaign"
            value={f.campaignName}
            error={errs["campaignName"]}
            onChange={set("campaignName")}
          />
          <Field
            id="xb-from"
            label="From"
            type="date"
            required
            value={f.from}
            error={errs["from"]}
            onChange={set("from")}
          />
          <Field
            id="xb-to"
            label="To"
            type="date"
            required
            min={f.from}
            value={f.to}
            error={errs["to"]}
            onChange={set("to")}
          />
          <Field
            id="xb-amount"
            label="Amount (₹, private)"
            inputMode="numeric"
            value={f.amount}
            error={errs["amount"]}
            onChange={set("amount")}
          />
          <Field
            id="xb-qty"
            label="Units (blank = whole site)"
            inputMode="numeric"
            value={f.qty}
            error={errs["qty"]}
            onChange={set("qty")}
          />
          <Field
            id="xb-notes"
            className="sm:col-span-2"
            label="Notes"
            value={f.notes}
            error={errs["notes"]}
            onChange={set("notes")}
          />
          {booking && (
            <Field
              id="xb-reason"
              className="sm:col-span-2"
              label="Reason for change"
              required
              value={f.reason}
              error={errs["reason"]}
              onChange={set("reason")}
            />
          )}
          <div className="sm:col-span-2">
            <FormError message={err} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Btn variant="secondary" onClick={onClose}>
              Close
            </Btn>
            <Btn loading={busy} onClick={save}>
              {booking ? "Save" : "Add booking"}
            </Btn>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
