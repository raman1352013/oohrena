import { useState } from "react";
import { toast } from "sonner";
import {
  OWNER_TYPE_LABEL,
  PERMIT_STATE_LABEL,
  PHOTO_KIND_LABEL,
  REVERIFY_STATE_LABEL,
  ROUND_KIND_LABEL,
  RISK_FLAG_LABEL,
  ROUND_STATUS_LABEL,
  SITE_GPS_STATE_LABEL,
  VERIFY_ITEM_LABEL,
  VERIFY_METHOD_LABEL,
  allItemsPass,
  categoryDef,
  type AttrDef,
  type CategoryId,
  type OwnerType,
  reasonLabel,
  type ReverifyItem,
  type VerificationRoundView,
  type VerifyCaseView,
  type VerifyItem,
  type VerifyMethod,
} from "@oohrena/shared";
import { addressLine, count, fmtDate, fmtDay, inr, latlng, selectCls } from "@/lib/format";
import { useSession } from "@/lib/auth";
import {
  useAdminAskReverify,
  useDecideRound,
  useMarkItem,
  useReverifyQueue,
  useStartReverifyCycle,
  useStartRound,
  useVerifyCase,
  useVerifyQueue,
} from "@/lib/verifier-api";
import { ask } from "@/components/app/ask";
import { FormError } from "@/components/app/AuthShell";
import { FixableError } from "@/components/app/admin/FixLink";
import { Btn, ChipGroup, Empty, KCard, Loading, Photo, Pill, Row } from "@/components/app/kit";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * V1.13: pending listings by SLA, then one listing's declared data beside its evidence, with a Pass/Fail round.
 * V1.17: a second queue of live listings due for re-verification.
 */
export function VerifierConsole() {
  const [open, setOpen] = useState<string>();
  const [view, setView] = useState<"new" | "reverify">("new");
  if (open) return <VerifyCase inventoryId={open} onBack={() => setOpen(undefined)} />;
  return (
    <div className="space-y-4">
      <ChipGroup
        label="Queue"
        value={view}
        onChange={setView}
        options={[
          { id: "new", label: "New listings" },
          { id: "reverify", label: "Re-verification" },
        ]}
      />
      {view === "new" ? <NewQueue onOpen={setOpen} /> : <ReverifyQueue onOpen={setOpen} />}
    </div>
  );
}

function NewQueue({ onOpen: setOpen }: { onOpen: (id: string) => void }) {
  const q = useVerifyQueue();
  return (
    <KCard
      title="Listings waiting for verification"
      right={q.data && <Pill tone="neutral">{q.data.length}</Pill>}
      bodyClass="p-0"
    >
      {q.isLoading ? (
        <div className="p-5">
          <Loading />
        </div>
      ) : q.isError ? (
        <div className="p-5">
          <FormError message={q.error.message} />
        </div>
      ) : !q.data?.length ? (
        <Empty title="No listings waiting" />
      ) : (
        <ul className="divide-y divide-line">
          {q.data.map((r) => (
            <li key={r.inventoryId}>
              <button
                type="button"
                onClick={() => setOpen(r.inventoryId)}
                className="w-full text-left px-5 py-3 hover:bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-1"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-ink truncate">{r.title}</div>
                  <div className="text-[12px] text-mute">
                    {r.inventoryId} · {r.city} · {r.vendorName ?? r.vendorId} · {inr(r.rate)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {r.risk.map((f) => (
                    <Pill key={f} tone="hold">
                      {RISK_FLAG_LABEL[f]}
                    </Pill>
                  ))}
                  {r.openRound && (
                    <Pill tone="saffron">
                      In progress {r.openRound.passed + r.openRound.failed}/5
                    </Pill>
                  )}
                </div>
                <div
                  className={cn(
                    "text-[12px] w-36 text-right",
                    r.overdue ? "text-destructive font-medium" : "text-mute",
                  )}
                >
                  {r.overdue ? "Overdue since " : "Due "}
                  {fmtDate(r.slaDue)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </KCard>
  );
}

function reverifyDue(i: ReverifyItem) {
  if (i.daysLeft === null) return "No date";
  if (i.daysLeft < 0) return `Was due ${fmtDay(i.dueOn)}`;
  if (i.daysLeft === 0) return "Due today";
  return `Due ${fmtDay(i.dueOn)} · ${count(i.daysLeft, "day")}`;
}

function ReverifyQueue({ onOpen }: { onOpen: (id: string) => void }) {
  const q = useReverifyQueue();
  const role = useSession().data?.role;
  const cycle = useStartReverifyCycle();

  async function startCycle(n: number) {
    const r = await ask({
      title: `Start re-verification for ${n} older listing${n === 1 ? "" : "s"}`,
      action: "Start",
      body: `Each gets a due date ${q.data?.cycleDays ?? 90} days from today. Nothing leaves the marketplace now.`,
    });
    if (!r) return;
    cycle.mutate(r.reason, {
      onSuccess: (d) => toast.success(`${count(d.started, "listing")} due ${fmtDay(d.dueOn)}`),
      onError: (x) => toast.error(x.message),
    });
  }

  return (
    <KCard
      title="Live listings to re-verify"
      right={
        <>
          {q.data && <Pill tone="neutral">{q.data.items.length}</Pill>}
          {role === "admin" && !!q.data?.withoutDate && (
            <Btn
              size="sm"
              variant="secondary"
              loading={cycle.isPending}
              onClick={() => void startCycle(q.data.withoutDate)}
            >
              {q.data.withoutDate} without a date
            </Btn>
          )}
        </>
      }
      bodyClass="p-0"
    >
      {q.isLoading ? (
        <div className="p-5">
          <Loading />
        </div>
      ) : q.isError ? (
        <div className="p-5">
          <FormError message={q.error.message} />
        </div>
      ) : !q.data?.items.length ? (
        <Empty title={`Nothing due in the next ${q.data?.windowDays ?? 30} days`} />
      ) : (
        <ul className="divide-y divide-line">
          {q.data.items.map((r) => (
            <li key={r.inventoryId}>
              <button
                type="button"
                onClick={() => onOpen(r.inventoryId)}
                className="w-full text-left px-5 py-3 hover:bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-1"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-ink truncate">{r.title}</div>
                  <div className="text-[12px] text-mute">
                    {r.inventoryId} · {r.city} · {r.vendorName ?? r.vendorId}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {r.state === "expired" && <Pill tone="danger">Expired</Pill>}
                  {r.requestedAt && (
                    <Pill tone="saffron">
                      Asked by {r.requestSource === "admin" ? "Admin" : "vendor"}
                    </Pill>
                  )}
                  {r.openRound && <Pill tone="saffron">In progress</Pill>}
                </div>
                <div
                  className={cn(
                    "text-[12px] w-40 text-right",
                    r.daysLeft !== null && r.daysLeft <= 7
                      ? "text-destructive font-medium"
                      : "text-mute",
                  )}
                >
                  {reverifyDue(r)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </KCard>
  );
}

function ReverifyPanel({ c }: { c: VerifyCaseView }) {
  const r = c.reverify;
  const askFor = useAdminAskReverify();
  if (!r) return null;
  const live = c.listing.status === "approved";

  async function request() {
    const a = await ask({
      title: `Ask for re-verification of ${c.listing.inventoryId}`,
      action: "Ask",
      body: "The vendor is told. The listing stays live while it is checked.",
    });
    if (!a) return;
    askFor.mutate(
      { inventoryId: c.listing.inventoryId, reason: a.reason },
      { onError: (x) => toast.error(x.message) },
    );
  }

  return (
    <KCard
      title="Re-verification"
      right={
        <Pill tone={r.state === "expired" ? "danger" : r.state === "due_soon" ? "hold" : "neutral"}>
          {REVERIFY_STATE_LABEL[r.state]}
        </Pill>
      }
    >
      <Row k="Due" v={r.dueOn ? reverifyDue(r) : "No date yet"} />
      {r.requestedAt && (
        <Row
          k="Asked"
          v={`${r.requestSource === "admin" ? "Admin" : "Vendor"} · ${fmtDate(r.requestedAt)}${r.requestReason ? ` · ${r.requestReason}` : ""}`}
        />
      )}
      {live && !r.requestedAt && !r.openRound && (
        <Btn
          size="sm"
          variant="secondary"
          loading={askFor.isPending}
          onClick={() => void request()}
        >
          Ask for re-verification
        </Btn>
      )}
    </KCard>
  );
}

function VerifyCase({ inventoryId, onBack }: { inventoryId: string; onBack: () => void }) {
  const q = useVerifyCase(inventoryId);
  const me = useSession().data;
  const start = useStartRound();
  const [method, setMethod] = useState<VerifyMethod>("desk");

  if (q.isLoading)
    return (
      <KCard>
        <Loading />
      </KCard>
    );
  if (q.isError)
    return (
      <KCard>
        <FormError message={q.error.message} />
        <Btn variant="secondary" size="sm" onClick={onBack}>
          Back
        </Btn>
      </KCard>
    );
  const c = q.data!;
  const open = c.rounds.find((r) => r.status === "open");
  const mine = !!open && open.verifierId === me?.userId;
  const pending = c.listing.status === "pending";
  const live = c.listing.status === "approved";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Btn variant="secondary" size="sm" onClick={onBack}>
          Back to queue
        </Btn>
        <h2 className="font-semibold text-[16px] text-ink mr-auto">{c.listing.title}</h2>
        {c.risk.map((f) => (
          <Pill key={f} tone="hold">
            {RISK_FLAG_LABEL[f]}
          </Pill>
        ))}
        <Pill tone={pending ? "saffron" : "neutral"}>{c.listing.status}</Pill>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Declared c={c} />
        <Evidence c={c} />
      </div>

      <ReverifyPanel c={c} />

      {open ? (
        mine ? (
          <RoundPanel
            round={open}
            reasons={c.rejectReasons}
            gpsNeeded={!c.gps || ["not_declared", "field_check_pending"].includes(c.gps.state)}
          />
        ) : (
          <KCard>
            <p className="text-mute">Another verifier has a round open on this listing.</p>
          </KCard>
        )
      ) : pending || live ? (
        <KCard title={live ? "Start re-verification" : "Start verification"}>
          <div className="space-y-3">
            <ChipGroup
              label="Method"
              value={method}
              onChange={setMethod}
              options={(["desk", "field"] as const).map((m) => ({
                id: m,
                label: VERIFY_METHOD_LABEL[m],
              }))}
            />
            {c.risk.length > 0 && method === "desk" && (
              <p className="text-[12px] text-hold">
                Risk flags present: a field visit is suggested.
              </p>
            )}
            <Btn
              size="sm"
              loading={start.isPending}
              onClick={() =>
                start.mutate({ inventoryId, method }, { onError: (x) => toast.error(x.message) })
              }
            >
              Start round
            </Btn>
          </div>
        </KCard>
      ) : null}

      {c.rounds.filter((r) => r.status !== "open").length > 0 && (
        <KCard title="Earlier rounds" bodyClass="p-0">
          <ul className="divide-y divide-line">
            {c.rounds
              .filter((r) => r.status !== "open")
              .map((r) => (
                <li
                  key={r.roundId}
                  className="px-5 py-3 text-[13px] flex flex-wrap gap-x-3 gap-y-1"
                >
                  <span className="font-medium">
                    {ROUND_KIND_LABEL[r.kind]} {r.roundNo}
                  </span>
                  <Pill
                    tone={
                      r.status === "approved"
                        ? "verified"
                        : r.status === "cancelled"
                          ? "neutral"
                          : "danger"
                    }
                  >
                    {ROUND_STATUS_LABEL[r.status]}
                  </Pill>
                  <span className="text-mute">
                    {VERIFY_METHOD_LABEL[r.method]} · {fmtDate(r.decidedAt)}
                  </span>
                  {r.reasonCode && <span>{reasonLabel(r.reasonCode)}</span>}
                  {r.remarks && <span className="text-mute basis-full">{r.remarks}</span>}
                  {r.nextDue && (
                    <span className="text-mute basis-full">Re-verify by {fmtDay(r.nextDue)}</span>
                  )}
                </li>
              ))}
          </ul>
        </KCard>
      )}
    </div>
  );
}

function Declared({ c }: { c: VerifyCaseView }) {
  const l = c.listing;
  const attrs: readonly AttrDef[] = categoryDef(l.category as CategoryId)?.attributes ?? [];
  const show = (v: unknown, unit?: string) =>
    v === true
      ? "Yes"
      : v === false
        ? "No"
        : v === undefined || v === null || v === ""
          ? "—"
          : `${String(v)}${unit ? ` ${unit}` : ""}`;
  return (
    <KCard title="Declared by the vendor">
      <Row k="Listing" v={`${l.inventoryId} · ${l.categoryName}`} />
      <Row
        k="Vendor"
        v={`${c.vendor.legalName ?? c.vendor.vendorId} · KYC ${c.vendor.kycStatus ?? "—"}`}
      />
      <Row k="Address" v={addressLine(l.address, l.locality, l.city)} />
      {l.landmark && <Row k="Landmark" v={l.landmark} />}
      <Row k="Pin" v={latlng(l.lat, l.lng)} />
      {attrs.map((a) => (
        <Row key={a.key} k={a.label} v={show(l.attributes[a.key], a.unit)} />
      ))}
      {l.faces !== null && <Row k="Faces" v={String(l.faces)} />}
      <Row k="Rate" v={`${inr(l.rate)} ${l.pricingUnit.replace(/_/g, " ")}`} />
      <Row k="Submitted" v={fmtDate(l.submittedAt)} />
    </KCard>
  );
}

function Evidence({ c }: { c: VerifyCaseView }) {
  const g = c.gps;
  const p = c.permit;
  return (
    <KCard title="Evidence">
      {c.listing.photos.length ? (
        <div className="flex flex-wrap gap-2 mb-3">
          {c.listing.photos.map((ph) => (
            <a key={ph.fileId} href={ph.url} target="_blank" rel="noreferrer" className="block">
              <Photo
                src={ph.url}
                alt={ph.kind ? `Site, ${PHOTO_KIND_LABEL[ph.kind]}` : "Site"}
                width={320}
                className="h-20 w-28 rounded-md border border-line"
              />
              <div className="text-[11px] text-mute mt-0.5">
                {ph.kind ? PHOTO_KIND_LABEL[ph.kind] : "No type"} ·{" "}
                {fmtDate(ph.capturedAt ?? ph.uploadedAt)}
              </div>
            </a>
          ))}
        </div>
      ) : (
        <p className="text-mute mb-3">No photos</p>
      )}
      <Row
        k="GPS"
        v={`${SITE_GPS_STATE_LABEL[g.state]}${g.accuracyM !== null ? ` · ±${g.accuracyM} m` : ""}${g.distanceM !== null ? ` · ${g.distanceM} m from pin` : ""}`}
      />
      {g.fieldCheck && (
        <Row k="Field check" v={`${fmtDate(g.fieldCheck.at)} · ${g.fieldCheck.note}`} />
      )}
      <Row
        k="Permit"
        v={
          p.required
            ? `${PERMIT_STATE_LABEL[p.state]}${p.permitNumber ? ` · ${p.permitNumber}` : ""}${p.validTo ? ` · to ${fmtDay(p.validTo)}` : ""}`
            : PERMIT_STATE_LABEL[p.state]
        }
      />
      <Row
        k="Site owner"
        v={
          c.owner
            ? `${OWNER_TYPE_LABEL[c.owner.ownerType as OwnerType] ?? c.owner.ownerType.replace(/_/g, " ")}${c.owner.ownerName ? ` · ${c.owner.ownerName}` : ""} · ${c.owner.status.charAt(0).toUpperCase()}${c.owner.status.slice(1)}`
            : "Not declared"
        }
      />
    </KCard>
  );
}

function RoundPanel({
  round,
  reasons,
  gpsNeeded,
}: {
  round: VerificationRoundView;
  reasons: string[];
  /** D43: the site GPS isn't verified — approving needs a GPS note. */
  gpsNeeded: boolean;
}) {
  const mark = useMarkItem();
  const decide = useDecideRound();
  const [notes, setNotes] = useState<Partial<Record<VerifyItem, string>>>({});
  const [result, setResult] = useState<"approved" | "rejected" | "correction_requested">(
    "approved",
  );
  const [reasonCode, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [gpsNote, setGpsNote] = useState("");
  const [err, setErr] = useState<Error | string>();
  const ready = allItemsPass(round.checklist);
  const reverify = round.kind === "reverify";

  function set(item: VerifyItem, r: "pass" | "fail") {
    const note = notes[item]?.trim();
    mark.mutate(
      { roundId: round.roundId, item, result: r, ...(note ? { note } : {}) },
      { onError: (x) => toast.error(x.message) },
    );
  }
  function submit() {
    setErr(undefined);
    const askGps = result === "approved" && gpsNeeded;
    if (askGps && gpsNote.trim().length < 5)
      return setErr(
        "The site GPS isn't verified: say how you checked the pin (at least 5 characters)",
      );
    decide.mutate(
      {
        roundId: round.roundId,
        result,
        ...(result !== "approved" ? { reasonCode, remarks } : remarks ? { remarks } : {}),
        ...(askGps ? { gpsNote: gpsNote.trim() } : {}),
      },
      {
        onSuccess: () =>
          toast.success(result === "approved" ? "Listing approved" : "Decision sent to the vendor"),
        onError: (x) => setErr(x),
      },
    );
  }

  return (
    <KCard
      title={`${ROUND_KIND_LABEL[round.kind]} round ${round.roundNo} · ${VERIFY_METHOD_LABEL[round.method]}`}
      right={<span className="text-[12px] text-mute">Started {fmtDate(round.startedAt)}</span>}
    >
      <ul className="divide-y divide-line">
        {round.checklist.map((row) => (
          <li key={row.item} className="py-2.5 flex flex-wrap items-center gap-2">
            <span className="font-medium w-32">{VERIFY_ITEM_LABEL[row.item]}</span>
            <input
              aria-label={`${VERIFY_ITEM_LABEL[row.item]} note`}
              placeholder={row.note ?? "Note (needed for Fail)"}
              value={notes[row.item] ?? ""}
              onChange={(e) => setNotes((n) => ({ ...n, [row.item]: e.target.value }))}
              className="h-9 flex-1 min-w-40 rounded-md border border-input bg-card px-3 text-[13px]"
            />
            <Btn
              size="sm"
              variant={row.result === "pass" ? "primary" : "secondary"}
              disabled={mark.isPending}
              onClick={() => set(row.item, "pass")}
              aria-pressed={row.result === "pass"}
            >
              Pass
            </Btn>
            <Btn
              size="sm"
              variant={row.result === "fail" ? "danger" : "secondary"}
              disabled={mark.isPending}
              onClick={() => set(row.item, "fail")}
              aria-pressed={row.result === "fail"}
            >
              Fail
            </Btn>
          </li>
        ))}
      </ul>

      <div className="border-t border-line mt-3 pt-3 space-y-3">
        <ChipGroup
          label="Decision"
          value={result}
          onChange={setResult}
          options={[
            { id: "approved", label: "Approve", disabled: !ready },
            { id: "correction_requested", label: "Ask for correction" },
            ...(reverify ? [] : [{ id: "rejected" as const, label: "Reject" }]),
          ]}
        />
        {!ready && result === "approved" && (
          <p className="text-[12px] text-hold">Every item must pass before approving.</p>
        )}
        {result !== "approved" && (
          <select
            aria-label="Reason"
            className={selectCls}
            value={reasonCode}
            onChange={(e) => setReason(e.target.value)}
          >
            <option value="">Select a reason</option>
            {reasons.map((r) => (
              <option key={r} value={r}>
                {reasonLabel(r)}
              </option>
            ))}
          </select>
        )}
        {result === "approved" && gpsNeeded && (
          <Textarea
            aria-label="GPS note"
            placeholder="GPS note — site GPS not verified: how you checked the pin (e.g. on the map)"
            value={gpsNote}
            onChange={(e) => setGpsNote(e.target.value)}
            rows={2}
          />
        )}
        <Textarea
          aria-label="Comment for the vendor"
          placeholder={result === "approved" ? "Comment (optional)" : "Comment for the vendor"}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          rows={3}
        />
        <FixableError error={err} />
        <Btn
          size="sm"
          variant={result === "rejected" ? "danger" : "primary"}
          loading={decide.isPending}
          disabled={result === "approved" && !ready}
          onClick={submit}
        >
          {result === "approved"
            ? reverify
              ? "Confirm re-verification"
              : "Approve listing"
            : result === "rejected"
              ? "Reject listing"
              : "Send for correction"}
        </Btn>
      </div>
    </KCard>
  );
}
