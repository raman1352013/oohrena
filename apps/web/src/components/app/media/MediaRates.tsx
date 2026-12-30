import { useDeferredValue, useState } from "react";
import { toast } from "sonner";
import {
  MEDIA_RATE_STATE_LABEL,
  CLIENT_RATE_RULE,
  PRICING_UNIT_LABEL,
  fromDay,
  toDay,
  todayIST,
  type MediaRateFilter,
  type MediaRateItem,
  type MediaRateState,
  type MediaRateVersion,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { FormDialog, problemsOf, type Errors } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Notice, Pill, Row, Tabs } from "@/components/app/kit";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCan, useSession } from "@/lib/auth";
import { fmtDay, inrRate } from "@/lib/format";
import {
  MEDIA_RATE_PAGE,
  useDecideMediaRate,
  useMediaRate,
  useMediaRateOffer,
  useMediaRates,
  useNewMediaRate,
  usePriceMediaRate,
} from "@/lib/media-rates-api";

const TONE: Record<MediaRateState, "neutral" | "saffron" | "hold" | "verified" | "danger"> = {
  negotiating: "saffron",
  pending_approval: "hold",
  scheduled: "hold",
  current: "verified",
  expired: "danger",
  superseded: "neutral",
  rejected: "danger",
};
const FILTER_LABEL: Record<MediaRateFilter, string> = {
  // D45 (owner, 24 Dec 2026): live on the marketplace as "Price on request" until a rate is in use.
  needs_rate: "Needs a rate",
  none: "No rate",
  negotiating: "Negotiating",
  pending_approval: "Pending approval",
  current: "In use",
  expiring: "Ending soon",
  expired: "Expired",
};
const FILTERS = Object.keys(FILTER_LABEL) as MediaRateFilter[];
const money = (n: number | null | undefined) => (n == null ? "—" : inrRate(n));
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

const StatePill = ({ v }: { v: MediaRateVersion | undefined }) =>
  v ? <Pill tone={TONE[v.state]}>{MEDIA_RATE_STATE_LABEL[v.state]}</Pill> : <Pill>No rate</Pill>;
const latest = (i: MediaRateItem) => i.versions[i.versions.length - 1];
const inUse = (i: MediaRateItem) => i.versions.find((v) => v.version === i.currentVersion);

/** Module 08: rates per media listing. The same list for a vendor (own listings) and for OOHRENA. */
export function MediaRates({ show }: { show?: string | undefined } = {}) {
  const vendor = useSession().data?.role === "vendor";
  const [state, setState] = useState<MediaRateFilter | "all">("all");
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  // An approval or a quotation links to one listing's rate.
  const [open, setOpen] = useState<string | undefined>(show);
  const search = useDeferredValue(text.trim());
  const q = useMediaRates({
    state: state === "all" ? undefined : state,
    q: search || undefined,
    page,
  });

  const columns: ColumnDef<MediaRateItem>[] = [
    {
      id: "listing",
      header: "Listing",
      minWidth: 220,
      accessorFn: (i) => `${i.title} ${i.inventoryId}`,
      sortValue: (i) => i.title,
      sortable: true,
      cell: (i) => <ListingName i={i} onOpen={() => setOpen(i.inventoryId)} />,
    },
    ...(vendor
      ? []
      : [
          {
            id: "vendor",
            header: "Vendor",
            accessorFn: (i: MediaRateItem) => i.vendorName ?? i.vendorId,
            sortable: true,
          },
        ]),
    {
      id: "state",
      header: "Latest",
      accessorFn: (i) => (latest(i) ? MEDIA_RATE_STATE_LABEL[latest(i)!.state] : "No rate"),
      sortable: true,
      cell: (i) => <StatePill v={latest(i)} />,
    },
    {
      id: "agreed",
      header: vendor ? "Your rate in use" : "Vendor rate in use",
      align: "right",
      accessorFn: (i) => inUse(i)?.negotiated ?? "",
      sortValue: (i) => inUse(i)?.negotiated,
      sortable: true,
      cell: (i) => money(inUse(i)?.negotiated),
    },
    ...(vendor
      ? []
      : [
          {
            id: "client",
            header: "Client rate in use",
            align: "right" as const,
            accessorFn: (i: MediaRateItem) => inUse(i)?.clientRate ?? "",
            sortValue: (i: MediaRateItem) => inUse(i)?.clientRate,
            sortable: true,
            cell: (i: MediaRateItem) => money(inUse(i)?.clientRate),
          },
        ]),
    {
      id: "unit",
      header: "Unit",
      accessorFn: (i) => PRICING_UNIT_LABEL[i.unit],
      className: "whitespace-nowrap",
    },
    {
      id: "until",
      header: "Valid until",
      accessorFn: (i) => inUse(i)?.validUntil ?? "",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (i) => <Until i={i} />,
    },
  ];

  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / MEDIA_RATE_PAGE));
  return (
    <div className="space-y-4">
      <Tabs
        value={state}
        onChange={(s) => {
          setState(s);
          setPage(1);
        }}
        tabs={[
          { id: "all" as const, label: "All" },
          ...FILTERS.map((f) => ({ id: f, label: FILTER_LABEL[f], n: q.data?.counts[f] })),
        ]}
      />
      <KCard title="Media rates" bodyClass="p-4 space-y-3">
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data?.items ?? []}
            columns={columns}
            keyExtractor={(i) => i.inventoryId}
            loading={q.isPending}
            emptyTitle="No listings"
            searchPlaceholder="Search listing or ID..."
            onSearchChange={(s) => {
              setText(s);
              setPage(1);
            }}
            exportable={!vendor}
            exportFilename="media-rates.csv"
            mobileCard={(i) => (
              <div className="space-y-2 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  <ListingName i={i} onOpen={() => setOpen(i.inventoryId)} />
                  <StatePill v={latest(i)} />
                </div>
                {inUse(i) && (
                  <div className="text-mute">
                    {money(vendor ? inUse(i)!.negotiated : inUse(i)!.clientRate)}{" "}
                    {PRICING_UNIT_LABEL[i.unit]} · <Until i={i} />
                  </div>
                )}
              </div>
            )}
          />
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-[13px]">
            <Btn
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Btn>
            <span className="text-mute">
              {page} / {pages}
            </span>
            <Btn
              size="sm"
              variant="secondary"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Btn>
          </div>
        )}
      </KCard>
      {open && <RateDialog id={open} vendor={vendor} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

const ListingName = ({ i, onOpen }: { i: MediaRateItem; onOpen: () => void }) => (
  <div>
    <button type="button" className="font-semibold text-left hover:underline" onClick={onOpen}>
      {i.title}
    </button>
    <div className="text-[12px] text-mute">{[i.locality, i.city].filter(Boolean).join(", ")}</div>
    <div className="text-[11px] text-mute font-mono">{i.inventoryId}</div>
  </div>
);
function Until({ i }: { i: MediaRateItem }) {
  const v = inUse(i);
  if (!v) return <span className="text-mute">—</span>;
  return i.expiring ? (
    <Pill tone="hold">{fmtDay(v.validUntil)}</Pill>
  ) : (
    <span>{fmtDay(v.validUntil)}</span>
  );
}

/** One listing: the version being agreed with its actions, then every earlier version. */
function RateDialog({ id, vendor, onClose }: { id: string; vendor: boolean; onClose: () => void }) {
  const q = useMediaRate(id);
  const i = q.data;
  const propose = useCan("rates.propose");
  const negotiate = useCan("rates.negotiate");
  const vRole = useSession().data?.vendorRole ?? "owner";
  const mayStart = vendor ? propose && vRole !== "accounts" : negotiate;
  const [adding, setAdding] = useState(false);
  const last = i && latest(i);
  const open = last?.status === "negotiating" || last?.status === "pending_approval";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{i?.title ?? id}</DialogTitle>
        </DialogHeader>
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : !i ? (
          <Loading />
        ) : (
          <div className="space-y-4">
            <div className="text-[12px] text-mute">
              <span className="font-mono">{i.inventoryId}</span> · {i.locality}, {i.city}
              {i.vendorName ? ` · ${i.vendorName}` : ""} · Listing rate {money(i.listingRate)}{" "}
              {PRICING_UNIT_LABEL[i.unit]}
            </div>
            {mayStart && !open && (
              <Btn size="sm" onClick={() => setAdding(true)}>
                {i.versions.length ? "New rate" : vendor ? "Propose a rate" : "Start from listing"}
              </Btn>
            )}
            {i.versions.length === 0 ? (
              <Empty title="No rate" />
            ) : (
              [...i.versions]
                .reverse()
                .map((v) => <VersionCard key={v.version} i={i} v={v} vendor={vendor} />)
            )}
          </div>
        )}
        {adding && i && <NewRateDialog i={i} vendor={vendor} onClose={() => setAdding(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function VersionCard({ i, v, vendor }: { i: MediaRateItem; v: MediaRateVersion; vendor: boolean }) {
  const me = useSession().data;
  const negotiate = useCan("rates.negotiate");
  const approve = useCan("rates.approve");
  const decide = useDecideMediaRate();
  const isLast = v.version === latest(i)?.version;
  const mayOffer = vendor ? (me?.vendorRole ?? "owner") !== "accounts" : negotiate;

  async function reject() {
    const r = await ask({
      title: `Reject rate version ${v.version}`,
      action: "Reject",
      danger: true,
    });
    if (!r) return;
    decide.mutate(
      { id: i.inventoryId, body: { decision: "reject", reason: r.reason } },
      { onSuccess: () => toast.success("Rate rejected"), onError: (e) => toast.error(e.message) },
    );
  }
  return (
    <section className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-[14px]">Version {v.version}</h3>
        <div className="flex gap-1.5">
          {v.bigChange && v.changePct != null && <Pill tone="danger">{signed(v.changePct)}</Pill>}
          <StatePill v={v} />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        <div>
          <Row k="Vendor rate" v={money(v.vendorRate)} />
          <Row k="Negotiated rate" v={money(v.negotiated)} />
          {!vendor && <Row k="Client rate" v={money(v.clientRate)} />}
          {!vendor && v.changePct != null && <Row k="Change" v={signed(v.changePct)} />}
        </div>
        <div>
          <Row k="From" v={fmtDay(v.validFrom)} />
          <Row k="Until" v={fmtDay(v.validUntil)} />
          {v.pricedByName && <Row k="Priced by" v={v.pricedByName} />}
          {v.decidedByName && <Row k="Decided by" v={v.decidedByName} />}
          {v.agreementId && (
            <Row k="Agreement" v={<span className="font-mono">{v.agreementId}</span>} />
          )}
        </div>
      </div>
      <ul className="mt-2 space-y-1 text-[12px] text-mute">
        {v.offers.map((o, n) => (
          <li key={n}>
            {fmtDay(o.at)} · {o.side === "oohrena" ? "OOHRENA" : vendor ? "You" : "Vendor"}{" "}
            {money(o.amount)}
            {o.note ? ` · ${o.note}` : ""}
          </li>
        ))}
      </ul>
      {v.reason && <div className="mt-2 text-[13px] text-destructive">{v.reason}</div>}

      {isLast && v.status === "negotiating" && mayOffer && <OfferForm i={i} vendor={vendor} />}
      {isLast && v.status === "negotiating" && !vendor && negotiate && <PriceForm i={i} v={v} />}
      {isLast && v.status === "pending_approval" && i.approvers && (
        <div className="mt-3">
          {i.approvers.length ? (
            <Row k="Can approve" v={i.approvers.join(", ")} />
          ) : (
            <Notice tone="hold">
              Nobody else can approve this rate yet. Add a second Admin under Users.
            </Notice>
          )}
        </div>
      )}
      {isLast && v.status === "pending_approval" && !vendor && approve && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {v.pricedBy === me?.userId ? (
            <span className="text-[13px] text-mute">
              You set this rate, so you can't approve it
            </span>
          ) : (
            <>
              <Btn
                size="sm"
                loading={decide.isPending}
                onClick={() =>
                  decide.mutate(
                    { id: i.inventoryId, body: { decision: "approve" } },
                    {
                      onSuccess: () => toast.success("Rate approved"),
                      onError: (e) => toast.error(e.message),
                    },
                  )
                }
              >
                Approve
              </Btn>
              <Btn size="sm" variant="danger" onClick={() => void reject()}>
                Reject
              </Btn>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function OfferForm({ i, vendor }: { i: MediaRateItem; vendor: boolean }) {
  const offer = useMediaRateOffer();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<Errors>({});
  return (
    <form
      noValidate
      className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!(Number(amount) > 0)) return setErr({ amount: "Enter an amount" });
        offer.mutate(
          {
            id: i.inventoryId,
            body: { amount: Number(amount), ...(note.trim() ? { note: note.trim() } : {}) },
          },
          {
            onSuccess: () => {
              setAmount("");
              setNote("");
              setErr({});
            },
            onError: (e) => {
              const p = problemsOf(e);
              setErr(p.fields);
              toast.error(p.message);
            },
          },
        );
      }}
    >
      <Field
        id={`${i.inventoryId}-offer`}
        label={vendor ? "Your offer (₹)" : "Counter-offer (₹)"}
        type="number"
        inputMode="decimal"
        value={amount}
        error={err["amount"]}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Field
        id={`${i.inventoryId}-offer-note`}
        label="Note"
        value={note}
        error={err["note"]}
        onChange={(e) => setNote(e.target.value)}
      />
      <Btn type="submit" size="sm" variant="secondary" loading={offer.isPending}>
        Send offer
      </Btn>
    </form>
  );
}

function PriceForm({ i, v }: { i: MediaRateItem; v: MediaRateVersion }) {
  const price = usePriceMediaRate();
  const asked = [...v.offers].reverse().find((o) => o.side === "vendor")?.amount ?? v.vendorRate;
  const [negotiated, setNegotiated] = useState(String(asked));
  const [err, setErr] = useState<Errors>({});
  return (
    <form
      noValidate
      className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(negotiated);
        const bad: Errors = n > 0 ? {} : { negotiated: "Enter an amount" };
        setErr(bad);
        if (Object.keys(bad).length) return;
        price.mutate(
          { id: i.inventoryId, body: { negotiated: n } },
          {
            onSuccess: () => toast.success("Sent for approval"),
            onError: (e) => {
              const p = problemsOf(e);
              setErr(p.fields);
              if (!Object.keys(p.fields).length) toast.error(p.message);
            },
          },
        );
      }}
    >
      <Field
        id={`${i.inventoryId}-negotiated`}
        label="Negotiated rate (₹)"
        type="number"
        inputMode="decimal"
        required
        value={negotiated}
        error={err["negotiated"]}
        onChange={(e) => setNegotiated(e.target.value)}
      />
      <Btn type="submit" size="sm" loading={price.isPending}>
        Send for approval
      </Btn>
      {/* D41 (owner, 24 Dec 2026): no separate client rate any more. */}
      <p className="w-full text-[12px] text-mute">{CLIENT_RATE_RULE}.</p>
    </form>
  );
}

function NewRateDialog({
  i,
  vendor,
  onClose,
}: {
  i: MediaRateItem;
  vendor: boolean;
  onClose: () => void;
}) {
  const add = useNewMediaRate();
  const today = todayIST();
  const [f, setF] = useState({
    vendorRate: String(i.listingRate),
    validFrom: today,
    validUntil: fromDay(toDay(today) + 364 * 86_400_000),
    note: "",
  });
  const [err, setErr] = useState<{ message?: string; fields: Errors }>({ fields: {} });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: e.target.value }));
  return (
    <FormDialog
      title={vendor ? "Propose a rate" : "Start a rate"}
      action="Save"
      busy={add.isPending}
      error={err.message}
      onClose={onClose}
      onSubmit={() =>
        add.mutate(
          {
            id: i.inventoryId,
            body: {
              ...(vendor ? { vendorRate: Number(f.vendorRate) } : {}),
              validFrom: f.validFrom,
              validUntil: f.validUntil,
              ...(f.note.trim() ? { note: f.note.trim() } : {}),
            },
          },
          {
            onSuccess: () => {
              toast.success(vendor ? "Rate sent" : "Rate started");
              onClose();
            },
            onError: (e) => setErr(problemsOf(e)),
          },
        )
      }
    >
      {vendor ? (
        <Field
          id="rate-amount"
          label={`Your rate (₹ ${PRICING_UNIT_LABEL[i.unit]})`}
          type="number"
          inputMode="decimal"
          required
          value={f.vendorRate}
          error={err.fields["vendorRate"]}
          onChange={set("vendorRate")}
        />
      ) : (
        <Row k="Vendor rate" v={`${money(i.listingRate)} ${PRICING_UNIT_LABEL[i.unit]}`} />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field
          id="rate-from"
          label="Valid from"
          type="date"
          required
          min={today}
          value={f.validFrom}
          error={err.fields["validFrom"]}
          onChange={set("validFrom")}
        />
        <Field
          id="rate-until"
          label="Valid until"
          type="date"
          required
          min={f.validFrom || today}
          value={f.validUntil}
          error={err.fields["validUntil"]}
          onChange={set("validUntil")}
        />
      </div>
      <Field
        id="rate-note"
        label="Note"
        value={f.note}
        error={err.fields["note"]}
        onChange={set("note")}
      />
    </FormDialog>
  );
}
