import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { MapPin } from "lucide-react";
import {
  CONSENT_METHOD_LABEL,
  SALES_LEAD_KIND_LABEL,
  SALES_SOURCE_LABEL,
  VENDOR_CATEGORY_LABEL,
  type AppointmentItem,
  type SalesLeadDetail,
  type VendorCategory,
} from "@oohrena/shared";
import { ask } from "@/components/app/ask";
import { Btn, Empty, KCard, Loading, Notice, Pill, Row } from "@/components/app/kit";
import { NewTaskDialog } from "@/components/app/work/TaskBoard";
import { canOpen } from "@/lib/admin-access";
import { assetUrl, photoSrc } from "@/lib/api";
import { useCan, useSession } from "@/lib/auth";
import {
  useAppointmentActions,
  useSalesActions,
  useSalesLead,
  useSalesStages,
  type Invite,
} from "@/lib/crm-api";
import { fmtDate, inr, selectCls } from "@/lib/format";
import { mapLink } from "@/lib/location";
import { cn } from "@/lib/utils";
import { EditLeadDialog } from "./LeadForm";
import {
  AppointmentDialog,
  AssignLeadDialog,
  ConsentDialog,
  FollowUpDialog,
  FollowUpDoneDialog,
  InquiryDialog,
  KycDocumentDialog,
  MoveDialog,
  RegisterVendorDialog,
  VisitDialog,
} from "./LeadDialogs";
import { AppointmentPill, SalesStatePill } from "./SalesCrm";

type Open =
  | { what: "edit" | "assign" | "followUp" | "appointment" | "consent" | "register" | "inquiry" }
  | { what: "kyc" | "task" }
  | { what: "done"; followUpId: string }
  | { what: "visit"; appointment: AppointmentItem | null }
  | { what: "move"; appointment: AppointmentItem };

/** One sales lead: who they are, what was agreed, the visits, and how it ended. */
export function SalesLeadPage({ id }: { id: string }) {
  const q = useSalesLead(id);
  if (q.isPending) return <Loading rows={5} />;
  if (q.isError)
    return (
      <KCard>
        <Empty title={q.error.message} />
      </KCard>
    );
  return <LeadView l={q.data} />;
}

function LeadView({ l }: { l: SalesLeadDetail }) {
  const act = useSalesActions(l.salesLeadId);
  const giveTask = useCan("tasks.assign");
  const [open, setOpen] = useState<Open | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const close = () => setOpen(null);
  const fail = (e: Error) => toast.error(e.message);
  const live = l.status === "open";
  const work = l.canWork && live;

  async function lose() {
    const r = await ask({ title: `Close ${l.businessName} as lost`, action: "Lost", danger: true });
    if (r) act.lost.mutate({ reason: r.reason }, { onError: fail });
  }
  async function reopen() {
    const r = await ask({ title: `Open ${l.businessName} again`, action: "Open again" });
    if (r) act.reopen.mutate({ reason: r.reason }, { onError: fail });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold break-words">{l.businessName}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-mute">
            <span className="font-mono">{l.salesLeadId}</span>
            <Pill>{SALES_LEAD_KIND_LABEL[l.kind]}</Pill>
            <SalesStatePill l={l} />
            {l.followUpLate && <Pill tone="danger">Follow-up late</Pill>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {work && l.kind === "vendor" && (
            <Btn
              size="sm"
              onClick={() => setOpen({ what: l.consentGiven ? "register" : "consent" })}
            >
              {l.consentGiven ? "Register vendor" : "Record consent"}
            </Btn>
          )}
          {work && l.kind === "advertiser" && (
            <Btn size="sm" onClick={() => setOpen({ what: "inquiry" })}>
              Create inquiry
            </Btn>
          )}
          {l.canWork && (
            <Btn size="sm" variant="secondary" onClick={() => setOpen({ what: "edit" })}>
              Edit
            </Btn>
          )}
          {l.canAssign && (
            <Btn size="sm" variant="secondary" onClick={() => setOpen({ what: "assign" })}>
              Give to someone
            </Btn>
          )}
          {giveTask && (
            <Btn size="sm" variant="secondary" onClick={() => setOpen({ what: "task" })}>
              New task
            </Btn>
          )}
          {work && (
            <Btn size="sm" variant="danger" onClick={() => void lose()}>
              Lost
            </Btn>
          )}
          {l.canWork && l.status === "lost" && (
            <Btn size="sm" variant="secondary" onClick={() => void reopen()}>
              Open again
            </Btn>
          )}
        </div>
      </div>

      {l.lostReason && <Notice tone="hold">Lost: {l.lostReason}</Notice>}
      {l.possibleDuplicates.length > 0 && (
        <Notice tone="hold">
          Same contact in{" "}
          {l.possibleDuplicates.map((x, i) => (
            <span key={x}>
              {i > 0 && ", "}
              <Link
                to="/admin/sales/$salesLeadId"
                params={{ salesLeadId: x }}
                className="font-mono underline"
              >
                {x}
              </Link>
            </span>
          ))}
        </Notice>
      )}
      {invite && <InviteNotice i={invite} />}
      {l.converted && (
        <Won l={l} onInvite={setInvite} onDocument={() => setOpen({ what: "kyc" })} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <KCard
            title="Follow-ups"
            bodyClass="divide-y divide-line"
            right={
              work ? (
                <Btn size="sm" variant="secondary" onClick={() => setOpen({ what: "followUp" })}>
                  Add
                </Btn>
              ) : undefined
            }
          >
            {l.followUps.length === 0 && <Empty title="No follow-ups" />}
            {l.followUps.map((f) => (
              <div
                key={f.followUpId}
                className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]"
              >
                <div className="flex-1 min-w-40">
                  <div className="font-medium">{fmtDate(f.dueAt)}</div>
                  {f.note && <div className="text-mute break-words">{f.note}</div>}
                  {f.outcome && <div className="break-words">{f.outcome}</div>}
                </div>
                {f.status === "open" ? (
                  <>
                    {f.late && <Pill tone="danger">Late</Pill>}
                    {work && (
                      <Btn
                        size="sm"
                        variant="secondary"
                        onClick={() => setOpen({ what: "done", followUpId: f.followUpId })}
                      >
                        Done
                      </Btn>
                    )}
                  </>
                ) : (
                  <Pill tone={f.status === "done" ? "verified" : "neutral"}>{f.status}</Pill>
                )}
              </div>
            ))}
          </KCard>

          <KCard
            title="Appointments and visits"
            bodyClass="divide-y divide-line"
            right={
              work ? (
                <div className="flex gap-2">
                  <Btn
                    size="sm"
                    variant="secondary"
                    onClick={() => setOpen({ what: "appointment" })}
                  >
                    Book
                  </Btn>
                  <Btn
                    size="sm"
                    variant="secondary"
                    onClick={() => setOpen({ what: "visit", appointment: null })}
                  >
                    Record visit
                  </Btn>
                </div>
              ) : undefined
            }
          >
            {l.appointments.length === 0 && <Empty title="No appointments" />}
            {l.appointments.map((a) => (
              <Appointment
                key={a.appointmentId}
                a={a}
                onVisit={() => setOpen({ what: "visit", appointment: a })}
                onMove={() => setOpen({ what: "move", appointment: a })}
              />
            ))}
          </KCard>

          <History l={l} />
        </div>

        <div className="space-y-5">
          <KCard title="Contact" bodyClass="px-5 py-2 divide-y divide-line">
            {work && <StagePicker l={l} />}
            <Row k="Person" v={l.contactName} />
            <Row
              k="Mobile"
              v={
                <a href={`tel:${l.mobile}`} className="text-saffron-deep hover:underline">
                  {l.mobile}
                </a>
              }
            />
            {l.email && <Row k="Email" v={l.email} />}
            <Row k="City" v={[l.area, l.city].filter(Boolean).join(", ")} />
            {l.categories.length > 0 && (
              <Row
                k="What they do"
                v={l.categories
                  .map((c) => VENDOR_CATEGORY_LABEL[c as VendorCategory] ?? c)
                  .join(", ")}
              />
            )}
            {l.industry && <Row k="Industry" v={l.industry} />}
            <Row k="With" v={l.ownerName ?? "—"} />
            <Row k="Source" v={SALES_SOURCE_LABEL[l.source]} />
            {l.campaign && <Row k="Marketing activity" v={l.campaign} />}
            {l.expectedValue !== null && <Row k="Expected value" v={inr(l.expectedValue)} />}
            <Row k="Added" v={fmtDate(l.createdAt)} />
          </KCard>
          {l.kind === "vendor" && (
            <KCard
              title="Consent"
              bodyClass="divide-y divide-line"
              right={
                l.canWork && l.consentGiven ? (
                  <Btn size="sm" variant="ghost" onClick={() => setOpen({ what: "consent" })}>
                    Withdraw
                  </Btn>
                ) : undefined
              }
            >
              {l.consents.length === 0 && <Empty title="No consent recorded" />}
              {l.consents.map((c) => (
                <div key={c.at} className="px-5 py-3 text-[13px] space-y-1">
                  <Pill tone={c.status === "given" ? "verified" : "danger"}>{c.status}</Pill>
                  <div>
                    {c.name} · {CONSENT_METHOD_LABEL[c.method]}
                  </div>
                  {c.note && <div className="break-words">{c.note}</div>}
                  <div className="text-[12px] text-mute">
                    {fmtDate(c.at)} · {c.byName ?? c.by} · v{c.version}
                  </div>
                </div>
              ))}
            </KCard>
          )}
        </div>
      </div>

      {open?.what === "edit" && <EditLeadDialog l={l} onClose={close} />}
      {open?.what === "assign" && <AssignLeadDialog l={l} onClose={close} />}
      {open?.what === "task" && (
        <NewTaskDialog about={{ relatedId: l.salesLeadId, cityId: l.cityId }} onClose={close} />
      )}
      {open?.what === "followUp" && <FollowUpDialog l={l} onClose={close} />}
      {open?.what === "done" && (
        <FollowUpDoneDialog l={l} followUpId={open.followUpId} onClose={close} />
      )}
      {open?.what === "appointment" && <AppointmentDialog l={l} onClose={close} />}
      {open?.what === "visit" && (
        <VisitDialog l={l} appointment={open.appointment} onClose={close} />
      )}
      {open?.what === "move" && <MoveDialog a={open.appointment} onClose={close} />}
      {open?.what === "consent" && <ConsentDialog l={l} onClose={close} />}
      {open?.what === "register" && (
        <RegisterVendorDialog l={l} onClose={close} onDone={setInvite} />
      )}
      {open?.what === "kyc" && <KycDocumentDialog l={l} onClose={close} />}
      {open?.what === "inquiry" && <InquiryDialog l={l} onClose={close} />}
    </div>
  );
}

function StagePicker({ l }: { l: SalesLeadDetail }) {
  const stages = useSalesStages().data?.[l.kind] ?? [];
  const { stage } = useSalesActions(l.salesLeadId);
  // A stage taken out of the settings stays visible on the leads that have it.
  const list = stages.includes(l.stage) ? stages : [l.stage, ...stages];
  return (
    <div className="py-3">
      <select
        aria-label="Stage"
        value={l.stage}
        disabled={stage.isPending}
        onChange={(e) =>
          stage.mutate({ stage: e.target.value }, { onError: (x) => toast.error(x.message) })
        }
        className={cn(selectCls, "h-9")}
      >
        {list.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </div>
  );
}

const InviteNotice = ({ i }: { i: Invite }) => (
  <Notice tone={i.inviteSent ? "verified" : "hold"}>
    {i.inviteSent ? "Invitation sent. The link works for 7 days." : "The invitation email failed."}
    {i.devInviteLink && (
      <div className="mt-1 break-all text-[12px]">
        Set-password link (development): {i.devInviteLink}
      </div>
    )}
  </Notice>
);

/** Registered, verified and live are different steps; each shows its own state. */
function Won({
  l,
  onInvite,
  onDocument,
}: {
  l: SalesLeadDetail;
  onInvite: (i: Invite) => void;
  onDocument: () => void;
}) {
  const { invite } = useSalesActions(l.salesLeadId);
  const user = useSession().data;
  const c = l.converted!;
  const v = l.vendor;
  if (c.type === "inquiry")
    return (
      <KCard title="Client inquiry" bodyClass="px-5 py-2 divide-y divide-line">
        <Row
          k="Inquiry"
          v={
            user && canOpen(user, "inbox") ? (
              <Link
                to="/admin/leads/$leadId"
                params={{ leadId: c.id }}
                className="font-mono text-saffron-deep hover:underline"
              >
                {c.id}
              </Link>
            ) : (
              <span className="font-mono">{c.id}</span>
            )
          }
        />
        <Row k="Created" v={fmtDate(c.at)} />
      </KCard>
    );
  return (
    <KCard
      title="Vendor"
      bodyClass="px-5 py-2 divide-y divide-line"
      right={
        l.canWork && v ? (
          <div className="flex flex-wrap gap-2">
            {v.kycStatus !== "approved" && (
              <Btn size="sm" variant="secondary" onClick={onDocument}>
                Add KYC document
              </Btn>
            )}
            {!v.signedIn && (
              <Btn
                size="sm"
                variant="secondary"
                loading={invite.isPending}
                onClick={() =>
                  invite.mutate(undefined, {
                    onSuccess: onInvite,
                    onError: (e) => toast.error(e.message),
                  })
                }
              >
                Send invitation again
              </Btn>
            )}
          </div>
        ) : undefined
      }
    >
      <Row
        k="Registered"
        v={
          user && canOpen(user, "vendors") ? (
            <Link
              to="/admin/vendors/$vendorId"
              params={{ vendorId: c.id }}
              className="font-mono text-saffron-deep hover:underline"
            >
              {c.id}
            </Link>
          ) : (
            <span className="font-mono">{c.id}</span>
          )
        }
      />
      {v && (
        <>
          <Row
            k="KYC"
            v={<Pill tone={v.kycStatus === "approved" ? "verified" : "hold"}>{v.kycStatus}</Pill>}
          />
          <Row k="Signed in" v={v.signedIn ? "Yes" : "Not yet"} />
          <Row k="Live sites" v={v.liveSites} />
        </>
      )}
    </KCard>
  );
}

function Appointment({
  a,
  onVisit,
  onMove,
}: {
  a: AppointmentItem;
  onVisit: () => void;
  onMove: () => void;
}) {
  const { cancel } = useAppointmentActions();
  async function stop() {
    const r = await ask({ title: "Cancel this appointment", action: "Cancel it", danger: true });
    if (r)
      cancel.mutate(
        { id: a.appointmentId, reason: r.reason },
        { onError: (e) => toast.error(e.message) },
      );
  }
  const v = a.visit;
  return (
    <div className="px-5 py-3 space-y-2 text-[13px]">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-40">
          <div className="font-medium">{fmtDate(v?.at ?? a.at)}</div>
          <div className="break-words">{a.purpose}</div>
          <div className="text-[12px] text-mute">
            {[a.walkIn ? "Without appointment" : null, a.place, a.assigneeName]
              .filter(Boolean)
              .join(" · ")}
          </div>
          {a.reason && <div className="text-[12px] text-mute">Reason: {a.reason}</div>}
        </div>
        <AppointmentPill a={a} />
      </div>
      {v && (
        <div className="space-y-2">
          {v.metWith && <div>Met {v.metWith}</div>}
          <div className="whitespace-pre-wrap break-words">{v.notes}</div>
          {v.lat !== null && v.lng !== null && (
            <a
              href={mapLink({ lat: v.lat, lng: v.lng })}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[12px] text-saffron-deep hover:underline"
            >
              <MapPin size={12} aria-hidden />
              Captured by device
              {v.accuracyM !== null && ` (±${Math.round(v.accuracyM)} m)`}
            </a>
          )}
          {v.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {v.photos.map((p, i) => {
                const url = `/api/v1/crm/appointments/${a.appointmentId}/photos/${p}`;
                return (
                  <a key={p} href={assetUrl(url)} target="_blank" rel="noreferrer">
                    <img
                      src={photoSrc(url, 320)}
                      alt={`Visit photo ${i + 1}`}
                      loading="lazy"
                      className="h-24 w-32 rounded-lg object-cover bg-muted"
                    />
                  </a>
                );
              })}
            </div>
          )}
        </div>
      )}
      {a.canWork && (
        <div className="flex flex-wrap gap-2">
          <Btn size="sm" variant="secondary" onClick={onVisit}>
            Record visit
          </Btn>
          <Btn size="sm" variant="ghost" onClick={onMove}>
            Move
          </Btn>
          <Btn size="sm" variant="ghost" disabled={cancel.isPending} onClick={() => void stop()}>
            Cancel
          </Btn>
        </div>
      )}
    </div>
  );
}

function History({ l }: { l: SalesLeadDetail }) {
  const { note } = useSalesActions(l.salesLeadId);
  const [text, setText] = useState("");
  return (
    <KCard title="History" bodyClass="divide-y divide-line">
      {l.canWork && (
        <form
          className="flex gap-2 px-5 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            note.mutate(
              { text: text.trim() },
              { onSuccess: () => setText(""), onError: (x) => toast.error(x.message) },
            );
          }}
        >
          <input
            aria-label="Note"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-9 flex-1 min-w-0 rounded-lg border border-line bg-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-saffron/50"
          />
          <Btn size="sm" variant="secondary" loading={note.isPending} disabled={!text.trim()}>
            Add note
          </Btn>
        </form>
      )}
      {l.history.map((h, i) => (
        <div key={i} className="px-5 py-2.5 text-[13px]">
          <div className="flex flex-wrap justify-between gap-x-3">
            <span className="font-medium break-words min-w-0">{h.what}</span>
            <span className="text-[12px] text-mute">{fmtDate(h.at)}</span>
          </div>
          <div className="text-[12px] text-mute">{h.byName ?? "System"}</div>
          {h.note && <div className="mt-0.5 whitespace-pre-wrap break-words">{h.note}</div>}
        </div>
      ))}
    </KCard>
  );
}
