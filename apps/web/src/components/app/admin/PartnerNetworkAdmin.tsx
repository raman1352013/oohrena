import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  ALL_CLEAR_PARTY_LABEL,
  OWNER_TYPE_LABEL,
  PARTNER_CATEGORIES,
  type AssetOwnershipItem,
  PARTNER_CATEGORY_LABEL,
  RATE_UNITS,
  RATE_UNIT_LABEL,
  RATE_VERSION_STATUS_LABEL,
  can,
  rateLevelIssues,
  rateMargin,
  serviceItemCreateInput,
  type PartnerCategory,
  type RateCardItem,
  type RateUnit,
  type RateVersionStatus,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Notice, Loading, Pill, Row, Tabs } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { Label } from "@/components/ui/label";
import { useSession } from "@/lib/auth";
import { assetUrl } from "@/lib/api";
import { fmtDate, fmtDay, selectCls } from "@/lib/format";
import {
  useAddServiceItem,
  useAddStarterItems,
  useOwnershipOf,
  useOwnershipQueue,
  useUndeclaredOwnership,
  useRateCards,
  useRateComparison,
  useRateDecision,
  useRateOffer,
  useServiceCatalogue,
  useSetRateLevels,
  useUpdateServiceItem,
  useVerifyOwnership,
  RATE_TONE,
  rs,
} from "@/lib/partner-network-api";

const useRole = () => useSession().data?.role;

/* =====================================================================
 * Service catalogue (P-3)
 * ===================================================================== */
export function ServiceCatalogueAdmin() {
  const role = useRole();
  const manage = !!role && can(role, "catalogue.manage");
  const list = useServiceCatalogue({ all: true });
  const add = useAddServiceItem();
  const starter = useAddStarterItems();
  const update = useUpdateServiceItem();
  const [f, setF] = useState<{
    category: PartnerCategory;
    name: string;
    unit: RateUnit;
    spec: string;
  }>({
    category: "printing",
    name: "",
    unit: "per_sqft",
    spec: "",
  });
  const [err, setErr] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    const p = serviceItemCreateInput.safeParse(f);
    if (!p.success) return setErr(p.error.issues[0]?.message);
    add.mutate(p.data, {
      onSuccess: (s) => {
        toast.success(`${s.itemId} added`);
        setF((x) => ({ ...x, name: "", spec: "" }));
      },
      onError: (e2) => setErr(e2.message),
    });
  }

  async function toggle(itemId: string, name: string, active: boolean) {
    const r = await ask({
      title: `${active ? "Deactivate" : "Reactivate"} ${name}`,
      action: active ? "Deactivate" : "Reactivate",
      danger: active,
    });
    if (!r) return;
    update.mutate(
      { itemId, active: !active, reason: r.reason },
      { onError: (e) => toast.error(e.message) },
    );
  }

  const rows = list.data ?? [];
  return (
    <div className="space-y-5">
      {manage && (
        <KCard
          title="Add service"
          right={
            <Btn
              size="sm"
              variant="secondary"
              loading={starter.isPending}
              onClick={() =>
                starter.mutate(undefined, {
                  onSuccess: (a) => toast.success(`${a.length} added`),
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              Add starter list
            </Btn>
          }
        >
          <form onSubmit={submit} className="space-y-3">
            <FormError message={err} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="svc-cat" className="text-[13px] text-ink">
                  Category
                </Label>
                <select
                  id="svc-cat"
                  className={selectCls}
                  value={f.category}
                  onChange={(e) => setF({ ...f, category: e.target.value as PartnerCategory })}
                >
                  {PARTNER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {PARTNER_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                id="svc-name"
                label="Service"
                value={f.name}
                onChange={(e) => setF({ ...f, name: e.target.value })}
              />
              <div className="space-y-1.5">
                <Label htmlFor="svc-unit" className="text-[13px] text-ink">
                  Unit
                </Label>
                <select
                  id="svc-unit"
                  className={selectCls}
                  value={f.unit}
                  onChange={(e) => setF({ ...f, unit: e.target.value as RateUnit })}
                >
                  {RATE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {RATE_UNIT_LABEL[u]}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                id="svc-spec"
                label="Specification"
                value={f.spec}
                onChange={(e) => setF({ ...f, spec: e.target.value })}
              />
            </div>
            <div className="flex justify-end">
              <Btn type="submit" loading={add.isPending}>
                <Plus size={15} />
                Add
              </Btn>
            </div>
          </form>
        </KCard>
      )}

      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <div className="text-destructive text-[13px]">{list.error.message}</div>
      ) : rows.length === 0 ? (
        <Empty title="No services" />
      ) : (
        PARTNER_CATEGORIES.map((c) => {
          const items = rows.filter((r) => r.category === c);
          if (!items.length) return null;
          return (
            <KCard key={c} title={`${PARTNER_CATEGORY_LABEL[c]} (${items.length})`}>
              <ul className="divide-y divide-line">
                {items.map((s) => (
                  <li
                    key={s.itemId}
                    className="py-2.5 flex flex-wrap items-center gap-3 justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{s.name}</span>
                        <span className="text-mute">{RATE_UNIT_LABEL[s.unit]}</span>
                        {!s.active && <Pill>Inactive</Pill>}
                      </div>
                      <div className="text-[12px] text-mute">
                        {s.itemId} · {s.spec}
                      </div>
                    </div>
                    {manage && (
                      <Btn
                        size="sm"
                        variant={s.active ? "ghost" : "secondary"}
                        disabled={update.isPending}
                        onClick={() => void toggle(s.itemId, s.name, s.active)}
                      >
                        {s.active ? "Deactivate" : "Reactivate"}
                      </Btn>
                    )}
                  </li>
                ))}
              </ul>
            </KCard>
          );
        })
      )}
    </div>
  );
}

/* =====================================================================
 * Rate cards (P-4)
 * ===================================================================== */
const RATE_QUEUE: { id: RateVersionStatus | "compare"; label: string }[] = [
  { id: "negotiating", label: "Negotiating" },
  { id: "pending_approval", label: "Pending approval" },
  { id: "approved", label: "Approved" },
  { id: "compare", label: "Compare" },
];

export function RateCardsAdmin() {
  const [tab, setTab] = useState<RateVersionStatus | "compare">("negotiating");
  return (
    <div className="space-y-4">
      <Tabs tabs={RATE_QUEUE} value={tab} onChange={setTab} />
      {tab === "compare" ? <RateCompare /> : <RateQueue status={tab} />}
    </div>
  );
}

function RateQueue({ status }: { status: RateVersionStatus }) {
  const q = useRateCards(status);
  if (q.isPending) return <Loading />;
  if (q.isError) return <div className="text-destructive text-[13px]">{q.error.message}</div>;
  if (!q.data.length) return <Empty title="No rate cards" />;
  return (
    <div className="space-y-4">
      {q.data.map((c) => (
        <RateCardAdmin key={c.rateCardId} c={c} />
      ))}
    </div>
  );
}

function RateCardAdmin({ c }: { c: RateCardItem }) {
  const role = useRole();
  const negotiate = !!role && can(role, "rates.negotiate");
  const approve = !!role && can(role, "rates.approve");
  const me = useSession().data?.userId;
  const v = c.versions[c.versions.length - 1]!;
  const offer = useRateOffer();
  const levels = useSetRateLevels();
  const decide = useRateDecision();
  const [amount, setAmount] = useState("");
  const [lv, setLv] = useState({ negotiated: "", procurement: "", clientSelling: "" });
  const [err, setErr] = useState<string>();

  const nums = {
    negotiated: Number(lv.negotiated),
    procurement: Number(lv.procurement),
    clientSelling: Number(lv.clientSelling),
  };
  const filled = lv.negotiated !== "" && lv.procurement !== "" && lv.clientSelling !== "";
  const issues = filled ? rateLevelIssues(nums) : [];

  function sendLevels() {
    setErr(undefined);
    if (!filled) return setErr("Enter all three rates");
    if (issues.length) return setErr(issues[0]!.message);
    levels.mutate(
      { id: c.rateCardId, ...nums },
      { onSuccess: () => toast.success("Sent for approval"), onError: (e) => setErr(e.message) },
    );
  }

  async function reject() {
    const r = await ask({
      title: `Reject ${c.itemName} v${v.version}`,
      action: "Reject",
      danger: true,
    });
    if (!r) return;
    decide.mutate(
      { id: c.rateCardId, decision: "reject", reason: r.reason },
      { onError: (e) => toast.error(e.message) },
    );
  }

  return (
    <KCard
      title={`${c.vendorName} · ${c.itemName}`}
      right={
        <Pill
          tone={RATE_TONE[v.status]}
        >{`v${v.version} ${RATE_VERSION_STATUS_LABEL[v.status]}`}</Pill>
      }
    >
      <div className="text-[12px] text-mute mb-3">
        {c.rateCardId} · {RATE_UNIT_LABEL[c.unit]} · {c.spec} · GST {v.gstPct}%
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        <div>
          <Row k="Partner base" v={rs(v.partnerBase)} />
          <Row k="Negotiated" v={rs(v.negotiated)} />
          <Row k="Procurement" v={rs(v.procurement)} />
          <Row k="Client selling" v={rs(v.clientSelling)} />
          {v.procurement !== null && v.clientSelling != null && (
            <Row
              k="Margin"
              v={`${rs(rateMargin({ procurement: v.procurement, clientSelling: v.clientSelling }).amount)} (${rateMargin({ procurement: v.procurement, clientSelling: v.clientSelling }).pct}%)`}
            />
          )}
        </div>
        <div className="space-y-1 mt-3 sm:mt-0">
          <div className="text-[12px] font-semibold text-ink">Negotiation</div>
          {v.offers.map((o, i) => (
            <div key={i} className="text-[12px] text-mute">
              {fmtDate(o.at)} · {o.side === "partner" ? "Partner" : "OOHRENA"} {rs(o.amount)}
              {o.note ? ` · ${o.note}` : ""}
            </div>
          ))}
          {v.reason && <div className="text-[12px] text-destructive">{v.reason}</div>}
        </div>
      </div>

      {v.status === "negotiating" && negotiate && (
        <div className="mt-4 border-t border-line pt-4 space-y-3">
          <FormError message={err} />
          <div className="flex flex-wrap items-end gap-2">
            <Field
              id={`${c.rateCardId}-offer`}
              label="Counter-offer (₹)"
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Btn
              size="sm"
              variant="secondary"
              disabled={!amount || offer.isPending}
              onClick={() =>
                offer.mutate(
                  { id: c.rateCardId, amount: Number(amount) },
                  { onSuccess: () => setAmount(""), onError: (e) => toast.error(e.message) },
                )
              }
            >
              Send offer
            </Btn>
          </div>
          <div className="grid grid-cols-3 gap-2 items-end">
            <Field
              id={`${c.rateCardId}-neg`}
              label="Negotiated (₹)"
              type="number"
              inputMode="decimal"
              value={lv.negotiated}
              onChange={(e) => setLv({ ...lv, negotiated: e.target.value })}
            />
            <Field
              id={`${c.rateCardId}-proc`}
              label="Procurement (₹)"
              type="number"
              inputMode="decimal"
              value={lv.procurement}
              onChange={(e) => setLv({ ...lv, procurement: e.target.value })}
            />
            <Field
              id={`${c.rateCardId}-sell`}
              label="Client selling (₹)"
              type="number"
              inputMode="decimal"
              value={lv.clientSelling}
              onChange={(e) => setLv({ ...lv, clientSelling: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {filled && !issues.length && (
              <span className="text-[12px] text-mute">
                Margin {rs(rateMargin(nums).amount)} ({rateMargin(nums).pct}%)
              </span>
            )}
            <Btn size="sm" loading={levels.isPending} onClick={sendLevels}>
              Send for approval
            </Btn>
          </div>
        </div>
      )}

      {v.status === "pending_approval" && approve && (
        <div className="mt-4 border-t border-line pt-4 flex flex-wrap justify-end items-center gap-2">
          {v.pricedBy === me && (
            <span className="text-[12px] text-mute mr-auto">
              You priced this; another Admin approves it.
            </span>
          )}
          <Btn size="sm" variant="danger" disabled={decide.isPending} onClick={() => void reject()}>
            Reject
          </Btn>
          <Btn
            size="sm"
            disabled={decide.isPending || v.pricedBy === me}
            onClick={() =>
              decide.mutate(
                { id: c.rateCardId, decision: "approve" },
                {
                  onSuccess: () => toast.success("Rate approved"),
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          >
            Approve
          </Btn>
        </div>
      )}
    </KCard>
  );
}

function RateCompare() {
  const items = useServiceCatalogue({ all: true });
  const [itemId, setItemId] = useState<string>();
  const cmp = useRateComparison(itemId);
  return (
    <KCard title="Compare approved rates">
      <div className="space-y-1.5 max-w-md">
        <Label htmlFor="cmp-item" className="text-[13px] text-ink">
          Service
        </Label>
        <select
          id="cmp-item"
          className={selectCls}
          value={itemId ?? ""}
          onChange={(e) => setItemId(e.target.value || undefined)}
        >
          <option value="">Choose a service</option>
          {(items.data ?? []).map((s) => (
            <option key={s.itemId} value={s.itemId}>
              {s.name} · {RATE_UNIT_LABEL[s.unit]} · {s.spec}
            </option>
          ))}
        </select>
      </div>
      {itemId && (
        <div className="mt-4">
          {cmp.isPending ? (
            <Loading />
          ) : cmp.isError ? (
            <div className="text-destructive">{cmp.error.message}</div>
          ) : cmp.data.rates.length === 0 ? (
            <Empty title="No approved rates" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="text-left text-mute">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Partner</th>
                    <th className="py-2 pr-3 font-medium">Version</th>
                    <th className="py-2 pr-3 font-medium text-right">Base</th>
                    <th className="py-2 pr-3 font-medium text-right">Procurement</th>
                    <th className="py-2 pr-3 font-medium text-right">Client selling</th>
                    <th className="py-2 font-medium text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {cmp.data.rates.map((r) => (
                    <tr key={r.rateCardId}>
                      <td className="py-2 pr-3">{r.vendorName}</td>
                      <td className="py-2 pr-3">v{r.current.version}</td>
                      <td className="py-2 pr-3 text-right">{rs(r.current.partnerBase)}</td>
                      <td className="py-2 pr-3 text-right font-semibold">
                        {rs(r.current.procurement)}
                      </td>
                      <td className="py-2 pr-3 text-right">{rs(r.current.clientSelling)}</td>
                      <td className="py-2 text-right">
                        {r.current.procurement !== null && r.current.clientSelling != null
                          ? `${rateMargin({ procurement: r.current.procurement, clientSelling: r.current.clientSelling }).pct}%`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </KCard>
  );
}

/* =====================================================================
 * Site ownership (P-2)
 * ===================================================================== */
const OWN_QUEUE: { id: "declared" | "verified" | "rejected"; label: string }[] = [
  { id: "declared", label: "To verify" },
  { id: "verified", label: "Verified" },
  { id: "rejected", label: "Rejected" },
];

/** F7: sites that went live before the ownership gate. Whether to suspend them waits on the Founder; the vendor declares under Site ownership. */
function UndeclaredLive() {
  const q = useUndeclaredOwnership();
  if (q.isPending) return <Loading rows={1} />;
  if (q.isError) return <Empty title="Couldn't load undeclared sites" />;
  if (!q.data.length) return null;
  return (
    <KCard
      title={`Live without ownership declaration (${q.data.length})`}
      bodyClass="px-5 divide-y divide-line"
    >
      {q.data.map((i) => (
        <Row
          key={i.inventoryId}
          k={
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px]">{i.inventoryId}</span>
              <span>{i.title}</span>
              <span className="text-mute">{i.city}</span>
            </span>
          }
          v={<span className="font-mono text-[12px]">{i.vendorId}</span>}
        />
      ))}
    </KCard>
  );
}

/** G-08: ownership / authorisation documents as links (private files; every staff view is logged). */
export function OwnershipDocs({ docs }: { docs: AssetOwnershipItem["documents"] }) {
  if (!docs.length) return <Row k="Documents" v="None attached" />;
  return (
    <Row
      k="Documents"
      v={
        <span className="flex flex-wrap gap-3">
          {docs.map((d, i) => (
            <a
              key={d.fileId}
              href={assetUrl(`/api/v1/files/${d.fileId}`)}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {`Document ${i + 1} · ${fmtDay(d.uploadedAt)}`}
            </a>
          ))}
        </span>
      }
    />
  );
}

/** `show`: one listing, opened from its review row or from an approval that needs it. */
export function OwnershipAdmin({ show }: { show?: string | undefined } = {}) {
  const role = useRole();
  const verifyRight = !!role && can(role, "ownership.verify");
  const [status, setStatus] = useState<"declared" | "verified" | "rejected">("declared");
  const queue = useOwnershipQueue(status, !show);
  const one = useOwnershipOf(show);
  const q = show ? one : queue;
  const verify = useVerifyOwnership();

  async function reject(inventoryId: string, title: string) {
    const r = await ask({ title: `Reject ownership: ${title}`, action: "Reject", danger: true });
    if (!r) return;
    verify.mutate(
      { inventoryId, result: "rejected", note: r.reason },
      {
        onSuccess: () => toast.success("Ownership rejected"),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  return (
    <div className="space-y-4">
      {show ? (
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span className="font-mono">{show}</span>
          <Link to="/admin" search={{ tab: "ownership" }} className="underline">
            All sites
          </Link>
          <Link to="/admin" search={{ tab: "listings", show: "pending" }} className="underline">
            Pending listings
          </Link>
        </div>
      ) : (
        <>
          <UndeclaredLive />
          <Tabs tabs={OWN_QUEUE} value={status} onChange={setStatus} />
        </>
      )}
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <div className="text-destructive text-[13px]">{q.error.message}</div>
      ) : q.data.length === 0 ? (
        <Empty title={show ? "The vendor hasn't declared who owns this site" : "No declarations"} />
      ) : (
        q.data.map((o) => (
          <KCard
            key={o.inventoryId}
            title={`${o.title} · ${o.city}`}
            right={
              <Pill
                tone={
                  o.status === "verified" ? "verified" : o.status === "rejected" ? "danger" : "hold"
                }
              >
                {o.status}
              </Pill>
            }
          >
            <Row k="Listing" v={`${o.inventoryId} · ${o.listingVendorId}`} />
            <Row k="Ownership" v={OWNER_TYPE_LABEL[o.ownerType]} />
            {o.ownerType === "third_party" && (
              <>
                <Row
                  k="Owner"
                  v={`${o.ownerName ?? ""}${o.ownerVendorId ? ` · ${o.ownerVendorId}` : " · not on OOHRENA"}`}
                />
                {o.ownerContact && <Row k="Owner contact" v={o.ownerContact} />}
                <Row
                  k="Authorisation"
                  v={`${o.authorisationRef ?? ""} · until ${fmtDay(o.authorisedUntil)}`}
                />
              </>
            )}
            <Row
              k="All Clear by"
              v={`${ALL_CLEAR_PARTY_LABEL[o.allClearBy]}${o.allClearVendorId ? ` · ${o.allClearVendorId}` : " · Admin to assign"}`}
            />
            <OwnershipDocs docs={o.documents} />
            {o.note && <Row k="Note" v={o.note} />}
            {o.status === "declared" && !o.documents.length && (
              <Notice tone="hold">
                The vendor must upload a document before it can be verified
              </Notice>
            )}
            {verifyRight && o.status === "declared" && (
              <div className="flex justify-end gap-2 mt-3">
                <Btn
                  size="sm"
                  variant="danger"
                  disabled={verify.isPending}
                  onClick={() => void reject(o.inventoryId, o.title)}
                >
                  Reject
                </Btn>
                <Btn
                  size="sm"
                  disabled={verify.isPending || o.documents.length === 0}
                  onClick={() =>
                    verify.mutate(
                      { inventoryId: o.inventoryId, result: "verified" },
                      {
                        onSuccess: () => toast.success("Ownership verified"),
                        onError: (e) => toast.error(e.message),
                      },
                    )
                  }
                >
                  Verify
                </Btn>
              </div>
            )}
          </KCard>
        ))
      )}
    </div>
  );
}
