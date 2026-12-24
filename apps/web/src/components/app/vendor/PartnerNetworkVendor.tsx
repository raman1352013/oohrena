import { useState } from "react";
import { toast } from "sonner";
import {
  ALL_CLEAR_PARTY_LABEL,
  MAX_OWNERSHIP_DOCS,
  OWNER_TYPE_LABEL,
  RATE_UNIT_LABEL,
  RATE_VERSION_STATUS_LABEL,
  assetOwnershipInput,
  type AllClearParty,
  type OwnerType,
  type PartnerApplicationItem,
  type RateCardItem,
  type ServiceItem,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Pill, Row } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { Label } from "@/components/ui/label";
import { fmtDay, selectCls } from "@/lib/format";
import {
  useAttachOwnershipDoc,
  useDeclareOwnership,
  useMyAssetOwnership,
  useProposeRate,
  useRateCards,
  useRateOffer,
  useServiceCatalogue,
  type MyAssetRow,
} from "@/lib/partner-network-api";
import { OwnershipDocs } from "@/components/app/admin/PartnerNetworkAdmin";
import { RATE_TONE, rs } from "@/lib/partner-network-api";

/* =====================================================================
 * Partner rates (P-4): shown inside an approved / active Official Partner application.
 * ===================================================================== */
export function PartnerRates({ a }: { a: PartnerApplicationItem }) {
  const items = useServiceCatalogue({ category: a.category });
  const cards = useRateCards();

  if (items.isPending || cards.isPending) return <Loading />;
  if (items.isError)
    return <div className="text-destructive text-[13px]">{items.error.message}</div>;
  if (cards.isError)
    return <div className="text-destructive text-[13px]">{cards.error.message}</div>;

  const mine = cards.data.filter((c) => c.applicationId === a.applicationId);
  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-[14px] text-ink">Service rates (₹, before GST)</h3>
      {items.data.length === 0 ? (
        <Empty title="No services" />
      ) : (
        <ul className="divide-y divide-line">
          {items.data.map((s) => (
            <RateRow key={s.itemId} a={a} s={s} card={mine.find((c) => c.itemId === s.itemId)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RateRow({
  a,
  s,
  card,
}: {
  a: PartnerApplicationItem;
  s: ServiceItem;
  card: RateCardItem | undefined;
}) {
  const propose = useProposeRate();
  const offer = useRateOffer();
  const [amount, setAmount] = useState("");
  const [gst, setGst] = useState("18");
  const v = card?.versions[card.versions.length - 1];
  const current = card?.versions.find((x) => x.version === card.approvedVersion);
  const open = v && (v.status === "negotiating" || v.status === "pending_approval");

  function send() {
    const n = Number(amount);
    if (!amount || !(n > 0)) {
      toast.error("Enter a rate");
      return;
    }
    if (v?.status === "negotiating") {
      offer.mutate(
        { id: card!.rateCardId, amount: n },
        { onSuccess: () => setAmount(""), onError: (e) => toast.error(e.message) },
      );
    } else {
      propose.mutate(
        {
          applicationId: a.applicationId,
          itemId: s.itemId,
          partnerBase: n,
          gstPct: Number(gst) as 0 | 5 | 12 | 18 | 28,
        },
        {
          onSuccess: () => {
            setAmount("");
            toast.success("Rate sent");
          },
          onError: (e) => toast.error(e.message),
        },
      );
    }
  }

  return (
    <li className="py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{s.name}</span>
        <span className="text-mute">{RATE_UNIT_LABEL[s.unit]}</span>
        {v && (
          <Pill
            tone={RATE_TONE[v.status]}
          >{`v${v.version} ${RATE_VERSION_STATUS_LABEL[v.status]}`}</Pill>
        )}
      </div>
      <div className="text-[12px] text-mute">{s.spec}</div>
      {current && (
        <div className="text-[13px]">
          Approved: {rs(current.procurement)} · GST {current.gstPct}%
        </div>
      )}
      {v && v.offers.length > 0 && v.status !== "approved" && (
        <div className="text-[12px] text-mute">
          {v.offers
            .map((o) => `${o.side === "partner" ? "You" : "OOHRENA"} ${rs(o.amount)}`)
            .join(" → ")}
          {v.reason ? ` · ${v.reason}` : ""}
        </div>
      )}
      {v?.status !== "pending_approval" && (
        <div className="flex flex-wrap items-end gap-2">
          <Field
            id={`${a.applicationId}-${s.itemId}-amt`}
            label={
              v?.status === "negotiating"
                ? "Counter-offer (₹)"
                : open
                  ? "Rate (₹)"
                  : current
                    ? "New rate (₹)"
                    : "Your rate (₹)"
            }
            type="number"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          {v?.status !== "negotiating" && (
            <div className="space-y-1.5">
              <Label
                htmlFor={`${a.applicationId}-${s.itemId}-gst`}
                className="text-[13px] text-ink"
              >
                GST %
              </Label>
              <select
                id={`${a.applicationId}-${s.itemId}-gst`}
                className={selectCls}
                value={gst}
                onChange={(e) => setGst(e.target.value)}
              >
                {["0", "5", "12", "18", "28"].map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Btn
            size="sm"
            variant="secondary"
            loading={propose.isPending || offer.isPending}
            onClick={send}
          >
            {v?.status === "negotiating" ? "Send offer" : "Send rate"}
          </Btn>
        </div>
      )}
    </li>
  );
}

/* =====================================================================
 * Site ownership (P-2): vendor declares who owns each listed site.
 * ===================================================================== */
export function SiteOwnership() {
  const q = useMyAssetOwnership();
  if (q.isPending) return <Loading />;
  if (q.isError) return <div className="text-destructive text-[13px]">{q.error.message}</div>;
  if (q.data.length === 0) return <Empty title="No listings" />;
  return (
    <div className="space-y-4">
      {q.data.map((r) => (
        <OwnershipCard key={r.inventoryId} r={r} />
      ))}
    </div>
  );
}

/** Site owner inside the listing editor: a listing can't be submitted until this is declared. */
export function ListingOwnership({ inventoryId }: { inventoryId: string }) {
  const q = useMyAssetOwnership();
  if (q.isPending) return <Loading />;
  const r = q.data?.find((x) => x.inventoryId === inventoryId);
  return r ? <OwnershipCard r={r} /> : null;
}

/** G-08: the declaration is verified only with a document (title deed, lease, NOC or owner's letter). */
function AttachOwnershipDoc({ inventoryId, count }: { inventoryId: string; count: number }) {
  const attach = useAttachOwnershipDoc();
  const [err, setErr] = useState<string>();
  if (count >= MAX_OWNERSHIP_DOCS) return null;
  return (
    <div className="mt-3 space-y-1.5">
      <Label htmlFor={`${inventoryId}-doc`} className="text-[13px] text-ink">
        {count ? "Add ownership document (PDF, JPG, PNG)" : "Ownership document * (PDF, JPG, PNG)"}
      </Label>
      <input
        id={`${inventoryId}-doc`}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        disabled={attach.isPending}
        className="block text-[13px]"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setErr(undefined);
          attach.mutate(
            { inventoryId, file },
            {
              onSuccess: () => toast.success("Document attached"),
              onError: (e2) => setErr(e2.message),
            },
          );
        }}
      />
      {err && <p className="text-[12px] text-destructive">{err}</p>}
    </div>
  );
}

function OwnershipCard({ r }: { r: MyAssetRow }) {
  const o = r.ownership;
  const declare = useDeclareOwnership();
  const [editing, setEditing] = useState(!o);
  const [f, setF] = useState({
    // Starts on "Select" so an undeclared site never looks done (test report 14 Dec).
    ownerType: (o?.ownerType ?? "") as OwnerType | "",
    ownerName: o?.ownerName ?? "",
    ownerVendorId: o?.ownerVendorId ?? "",
    ownerContact: o?.ownerContact ?? "",
    authorisationRef: o?.authorisationRef ?? "",
    authorisedUntil: o?.authorisedUntil ?? "",
    allClearBy: (o?.allClearBy ?? "listing_vendor") as AllClearParty,
  });
  const [err, setErr] = useState<string>();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    if (!f.ownerType) return setErr("Choose who owns the site");
    const body =
      f.ownerType === "self"
        ? { ownerType: "self" as const }
        : {
            ownerType: "third_party" as const,
            ownerName: f.ownerName,
            ...(f.ownerVendorId.trim()
              ? { ownerVendorId: f.ownerVendorId.trim().toUpperCase() }
              : {}),
            ...(f.ownerContact.trim() ? { ownerContact: f.ownerContact.trim() } : {}),
            authorisationRef: f.authorisationRef,
            authorisedUntil: f.authorisedUntil,
            allClearBy: f.allClearBy,
          };
    const p = assetOwnershipInput.safeParse(body);
    if (!p.success) return setErr(p.error.issues[0]?.message);
    declare.mutate(
      { inventoryId: r.inventoryId, body: p.data },
      {
        onSuccess: () => {
          toast.success("Ownership saved");
          setEditing(false);
        },
        onError: (e2) => setErr(e2.message),
      },
    );
  }

  return (
    <KCard
      title={`${r.title} · ${r.city}`}
      right={
        o ? (
          <Pill
            tone={
              o.status === "verified" ? "verified" : o.status === "rejected" ? "danger" : "hold"
            }
          >
            {o.status}
          </Pill>
        ) : (
          <Pill>Not declared</Pill>
        )
      }
    >
      <div className="text-[12px] text-mute mb-2">{r.inventoryId}</div>
      {!editing && o ? (
        <>
          <Row k="Ownership" v={OWNER_TYPE_LABEL[o.ownerType]} />
          {o.ownerType === "third_party" && (
            <>
              <Row
                k="Owner"
                v={`${o.ownerName ?? ""}${o.ownerVendorId ? ` · ${o.ownerVendorId}` : ""}`}
              />
              <Row
                k="Authorisation"
                v={`${o.authorisationRef ?? ""} · until ${fmtDay(o.authorisedUntil)}`}
              />
            </>
          )}
          <Row k="All Clear by" v={ALL_CLEAR_PARTY_LABEL[o.allClearBy]} />
          <OwnershipDocs docs={o.documents} />
          {o.note && <Row k="Note" v={o.note} />}
          <AttachOwnershipDoc inventoryId={r.inventoryId} count={o.documents.length} />
          <div className="flex justify-end mt-3">
            <Btn size="sm" variant="secondary" onClick={() => setEditing(true)}>
              Change
            </Btn>
          </div>
        </>
      ) : (
        <form onSubmit={save} className="space-y-3">
          <FormError message={err} />
          <div className="space-y-1.5">
            <Label htmlFor={`${r.inventoryId}-type`} className="text-[13px] text-ink">
              Ownership
            </Label>
            <select
              id={`${r.inventoryId}-type`}
              className={selectCls}
              value={f.ownerType}
              onChange={(e) => setF({ ...f, ownerType: e.target.value as OwnerType })}
            >
              <option value="">Select</option>
              {(Object.keys(OWNER_TYPE_LABEL) as OwnerType[]).map((t) => (
                <option key={t} value={t}>
                  {OWNER_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          {f.ownerType === "third_party" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field
                id={`${r.inventoryId}-on`}
                label="Owner name"
                value={f.ownerName}
                onChange={(e) => setF({ ...f, ownerName: e.target.value })}
              />
              <Field
                id={`${r.inventoryId}-ov`}
                label="Owner's Vendor ID (if on OOHRENA)"
                value={f.ownerVendorId}
                onChange={(e) => setF({ ...f, ownerVendorId: e.target.value })}
              />
              <Field
                id={`${r.inventoryId}-oc`}
                label="Owner contact"
                value={f.ownerContact}
                onChange={(e) => setF({ ...f, ownerContact: e.target.value })}
              />
              <Field
                id={`${r.inventoryId}-ar`}
                label="Agreement / letter no."
                value={f.authorisationRef}
                onChange={(e) => setF({ ...f, authorisationRef: e.target.value })}
              />
              <Field
                id={`${r.inventoryId}-au`}
                label="Authorised until"
                type="date"
                value={f.authorisedUntil}
                onChange={(e) => setF({ ...f, authorisedUntil: e.target.value })}
              />
              <div className="space-y-1.5">
                <Label htmlFor={`${r.inventoryId}-ac`} className="text-[13px] text-ink">
                  All Clear by
                </Label>
                <select
                  id={`${r.inventoryId}-ac`}
                  className={selectCls}
                  value={f.allClearBy}
                  onChange={(e) => setF({ ...f, allClearBy: e.target.value as AllClearParty })}
                >
                  {(Object.keys(ALL_CLEAR_PARTY_LABEL) as AllClearParty[]).map((t) => (
                    <option key={t} value={t}>
                      {ALL_CLEAR_PARTY_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            {o && (
              <Btn type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Btn>
            )}
            <Btn type="submit" size="sm" loading={declare.isPending}>
              Save
            </Btn>
          </div>
        </form>
      )}
    </KCard>
  );
}
