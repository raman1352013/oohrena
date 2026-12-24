import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle, Plus } from "lucide-react";
import {
  CITY_STATUS_LABEL,
  CITY_STATUSES,
  CITY_TRANSITIONS,
  PILOT_CITIES,
  cityReadinessInput,
  cityRolloutCreateInput,
  matchMasterCity,
  type CityRolloutItem,
  type CityStatus,
  type StateCode,
  type UnlinkedCityRecord,
} from "@oohrena/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Btn, Empty, KCard, Loading, Notice, Pill, Tabs } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { StateDistrictCityFields } from "@/components/app/LocationFields";
import { ask } from "@/components/app/ask";
import { fmtDate, selectCls } from "@/lib/format";
import {
  useAddCity,
  useAssignCityManager,
  useChangeCityStatus,
  useCityLinks,
  useCityReadiness,
  useCityRollout,
  useLinkCity,
  useReviewCity,
  useRunCityLinks,
} from "@/lib/geo-api";
import { useAdminUsers } from "@/lib/admin-users-api";
import { useCan, useSession } from "@/lib/auth";
import { useSystemSettings } from "@/lib/settings-api";

const TONE: Record<CityStatus, "neutral" | "hold" | "saffron" | "verified"> = {
  inactive: "neutral",
  internal: "hold",
  pilot: "saffron",
  public: "verified",
};

/** Cities: set up, readiness review, status, manager, and the records not linked to a city yet. */
export function CityRollout() {
  const limited = !!useSession().data?.cityIds;
  const manage = useCan("cities.manage") && !limited;
  const [view, setView] = useState<"cities" | "links">("cities");
  const links = useCityLinks(manage);
  const u = links.data?.unlinked;
  const waiting = u ? u.inventory + u.vendors + u.leads : 0;

  return (
    <div className="space-y-5">
      {manage && (
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { id: "cities", label: "Cities" },
            { id: "links", label: "Not linked to a city", n: waiting || undefined },
          ]}
        />
      )}
      {view === "links" && manage ? <UnlinkedRecords /> : <CityList manage={manage} />}
    </div>
  );
}

function CityList({ manage }: { manage: boolean }) {
  const list = useCityRollout();
  const readSettings = useCan("settings.read");
  const settings = useSystemSettings(readSettings);
  const change = useChangeCityStatus();
  const [review, setReview] = useState<CityRolloutItem | null>(null);
  const [managerFor, setManagerFor] = useState<CityRolloutItem | null>(null);
  const gating = settings.data?.find((s) => s.key === "marketplace.city_gating");
  const rows = list.data ?? [];

  async function move(c: CityRolloutItem, to: CityStatus) {
    const r = await ask({
      title: `${c.city}: ${CITY_STATUS_LABEL[c.status]} → ${CITY_STATUS_LABEL[to]}`,
      action: `Set ${CITY_STATUS_LABEL[to]}`,
      danger: to === "inactive",
    });
    if (!r) return;
    change.mutate(
      { cityId: c.cityId, status: to, reason: r.reason },
      {
        onSuccess: () => toast.success(`${c.city} is now ${CITY_STATUS_LABEL[to]}`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  return (
    <>
      {gating && gating.value !== true && (
        <Notice tone="hold">
          City gating is off: approved listings in every city are visible.
          {gating.status === "pending_approval" ? " A change is waiting for a second person." : ""}
        </Notice>
      )}
      {manage && <AddCity rows={rows} />}
      <KCard title={`Cities (${rows.length})`} bodyClass="px-5">
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <Empty title={list.error.message} />
        ) : rows.length === 0 ? (
          <Empty title="No cities" />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((c) => {
              const last = c.history[c.history.length - 1];
              return (
                <li
                  key={c.cityId}
                  className="py-3.5 flex flex-wrap items-center gap-3 justify-between text-[13px]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[14px]">{c.city}</span>
                      <span className="text-[12px] text-mute">
                        {c.stateCode} · <span className="font-mono">{c.cityId}</span>
                      </span>
                      <Pill tone={TONE[c.status]}>{CITY_STATUS_LABEL[c.status]}</Pill>
                      {c.auto && <Pill>Not set up</Pill>}
                      {c.readiness && (
                        <Pill tone={c.readiness.passed ? "verified" : "danger"}>
                          {c.readiness.passed ? "Ready" : "Not ready"}
                        </Pill>
                      )}
                    </div>
                    <div className="text-[12px] text-mute">
                      {c.managerName ? `City manager: ${c.managerName}` : "No city manager"}
                      {last ? ` · ${fmtDate(last.at)} · ${last.reason}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Btn size="sm" variant="secondary" onClick={() => setReview(c)}>
                      Readiness
                    </Btn>
                    {manage && (
                      <>
                        <Btn size="sm" variant="secondary" onClick={() => setManagerFor(c)}>
                          Manager
                        </Btn>
                        {CITY_STATUSES.filter((s) => CITY_TRANSITIONS[c.status].includes(s)).map(
                          (s) => (
                            <Btn
                              key={s}
                              size="sm"
                              variant="ghost"
                              disabled={change.isPending}
                              onClick={() => void move(c, s)}
                            >
                              {CITY_STATUS_LABEL[s]}
                            </Btn>
                          ),
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </KCard>
      {review && <ReadinessDialog city={review} onClose={() => setReview(null)} />}
      {managerFor && <ManagerDialog city={managerFor} onClose={() => setManagerFor(null)} />}
    </>
  );
}

type Place = { stateCode: StateCode | ""; district: string; city: string };
const NO_PLACE: Place = { stateCode: "", district: "", city: "" };

function AddCity({ rows }: { rows: CityRolloutItem[] }) {
  const add = useAddCity();
  const [place, setPlace] = useState<Place>(NO_PLACE);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string>();
  const missingPilot = PILOT_CITIES.filter(
    (p) =>
      !rows.some(
        (r) =>
          !r.auto && r.stateCode === p.stateCode && r.city.toLowerCase() === p.city.toLowerCase(),
      ),
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    const parsed = cityRolloutCreateInput.safeParse({
      stateCode: place.stateCode || undefined,
      city: place.city,
      status: "internal",
      reason,
    });
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      return setErr(
        i?.path[0] === "stateCode" ? "Choose a state" : (i?.message ?? "Check the form"),
      );
    }
    add.mutate(parsed.data, {
      onSuccess: (c) => {
        toast.success(`${c.city} added as Internal`);
        setPlace(NO_PLACE);
        setReason("");
      },
      onError: (e2) => setErr(e2.message),
    });
  }

  return (
    <KCard title="Add city">
      <form onSubmit={submit} className="space-y-3">
        <FormError message={err} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
          <StateDistrictCityFields
            {...place}
            onChange={setPlace}
            stateId="city-state"
            districtId="city-district"
            cityId="city-name"
            required
            allowCustom={false}
          />
          <Field
            id="city-reason"
            label="Reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {missingPilot.map((p) => (
              <Btn
                key={p.city}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const m = matchMasterCity(p.city, { stateCode: p.stateCode });
                  if (m.status === "linked") setPlace(m.match);
                }}
              >
                {p.city}
              </Btn>
            ))}
          </div>
          <Btn type="submit" loading={add.isPending}>
            <Plus size={15} />
            Add
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

/** What the city has and what is missing. A Founder, Director or Admin records the review. */
function ReadinessDialog({ city, onClose }: { city: CityRolloutItem; onClose: () => void }) {
  const q = useCityReadiness(city.cityId);
  const save = useReviewCity();
  const approve = useCan("cities.approve");
  const [f, setF] = useState({ process: false, support: false, note: "" });
  const [err, setErr] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = cityReadinessInput.safeParse(f);
    if (!p.success) return setErr(p.error.issues[0]?.message ?? "Check the form");
    setErr(undefined);
    save.mutate(
      { cityId: city.cityId, ...p.data },
      {
        onSuccess: (v) => {
          if (v.review?.passed) toast.success(`${city.city} is ready to open`);
          else toast.warning(`${city.city}: review saved, not ready yet`);
          onClose();
        },
        onError: (e2) => setErr(e2.message),
      },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Readiness · {city.city}</DialogTitle>
        </DialogHeader>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <div className="space-y-4 text-[13px]">
            <ul className="divide-y divide-line">
              {q.data.checks.map((c) => {
                const ok = c.manual && approve ? f[c.key as "process" | "support"] : c.ok;
                return (
                  <li key={c.key} className="py-2.5 flex items-start gap-3">
                    {c.manual && approve ? (
                      <input
                        id={`rd-${c.key}`}
                        type="checkbox"
                        className="mt-0.5 size-4 accent-[var(--verified)]"
                        checked={ok}
                        onChange={(e) => setF({ ...f, [c.key]: e.target.checked })}
                      />
                    ) : ok ? (
                      <CheckCircle2
                        size={17}
                        className="text-verified shrink-0"
                        aria-label="Done"
                      />
                    ) : (
                      <Circle size={17} className="text-mute shrink-0" aria-label="Missing" />
                    )}
                    <label htmlFor={c.manual && approve ? `rd-${c.key}` : undefined}>
                      <span className="text-ink">{c.label}</span>
                      <span className="block text-[12px] text-mute">{c.detail}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {q.data.review && (
              <div className="rounded-lg bg-canvas px-3 py-2 text-[12px]">
                <Pill tone={q.data.review.passed ? "verified" : "danger"}>
                  {q.data.review.passed ? "Passed" : "Not passed"}
                </Pill>{" "}
                {fmtDate(q.data.review.at)} · {q.data.review.note}
              </div>
            )}
            {approve && (
              <form onSubmit={submit} className="space-y-3">
                <FormError message={err} />
                <Field
                  id="rd-note"
                  label="What was checked"
                  required
                  value={f.note}
                  onChange={(e) => setF({ ...f, note: e.target.value })}
                />
                <div className="flex justify-end gap-2">
                  <Btn type="button" variant="secondary" onClick={onClose}>
                    Cancel
                  </Btn>
                  <Btn type="submit" loading={save.isPending}>
                    Save review
                  </Btn>
                </div>
              </form>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ManagerDialog({ city, onClose }: { city: CityRolloutItem; onClose: () => void }) {
  const readUsers = useCan("users.read");
  const users = useAdminUsers({ role: "city_manager" }, readUsers);
  const save = useAssignCityManager();
  const [userId, setUserId] = useState(city.managerId ?? "");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string>();
  const people = (users.data?.items ?? []).filter(
    (u) => u.status !== "suspended" && u.cityIds?.includes(city.cityId),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>City manager · {city.city}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setErr(undefined);
            save.mutate(
              { cityId: city.cityId, userId: userId || null, reason },
              {
                onSuccess: () => {
                  toast.success(`${city.city}: city manager saved`);
                  onClose();
                },
                onError: (e2) => setErr(e2.message),
              },
            );
          }}
        >
          <FormError message={err ?? (users.isError ? users.error.message : undefined)} />
          <label className="block space-y-1.5 text-[13px] text-ink">
            City manager
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className={selectCls}
              disabled={users.isLoading}
            >
              <option value="">Nobody</option>
              {people.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.fullName}
                </option>
              ))}
            </select>
          </label>
          {users.data && people.length === 0 && (
            <Notice tone="hold">No City Manager account works in {city.city} yet.</Notice>
          )}
          <Field
            id="cm-reason"
            label="Reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn
              type="submit"
              loading={save.isPending}
              disabled={reason.trim().length < 3 || (userId || null) === city.managerId}
            >
              Save
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const KIND_LABEL = { inventory: "Listing", vendor: "Vendor", lead: "Inquiry" } as const;
const WHY: Record<UnlinkedCityRecord["reason"], string> = {
  unknown: "Not in the city master",
  ambiguous: "Two states have this city",
  missing: "No city",
};

/** Records whose typed city doesn't point at one city of the master. Nothing is guessed; a person links them. */
function UnlinkedRecords() {
  const q = useCityLinks(true);
  const run = useRunCityLinks();
  const [fix, setFix] = useState<UnlinkedCityRecord | null>(null);
  return (
    <KCard
      title="Not linked to a city"
      bodyClass="px-5"
      right={
        <Btn
          size="sm"
          variant="secondary"
          loading={run.isPending}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: (r) =>
                toast.success(
                  r.newlyLinked ? `${r.newlyLinked} records linked` : "Nothing new to link",
                ),
              onError: (e) => toast.error(e.message),
            })
          }
        >
          Check again
        </Btn>
      }
    >
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Empty title={q.error.message} />
      ) : q.data.records.length === 0 ? (
        <Empty title="Every record is linked to a city" />
      ) : (
        <ul className="divide-y divide-line">
          {q.data.records.map((r) => (
            <li
              key={`${r.kind}:${r.id}`}
              className="py-3 flex flex-wrap items-center gap-3 justify-between text-[13px]"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill>{KIND_LABEL[r.kind]}</Pill>
                  <span className="font-semibold">{r.title}</span>
                  <span className="font-mono text-[12px] text-mute">{r.id}</span>
                </div>
                <div className="text-[12px] text-mute mt-0.5">
                  {r.cityText ? `“${r.cityText}” · ` : ""}
                  {WHY[r.reason]}
                </div>
              </div>
              <Btn size="sm" onClick={() => setFix(r)}>
                Link
              </Btn>
            </li>
          ))}
        </ul>
      )}
      {fix && <LinkDialog r={fix} onClose={() => setFix(null)} />}
    </KCard>
  );
}

function LinkDialog({ r, onClose }: { r: UnlinkedCityRecord; onClose: () => void }) {
  const link = useLinkCity();
  const only = r.options.length === 1 ? r.options[0] : undefined;
  const [place, setPlace] = useState<Place>(
    only ? { ...only, stateCode: only.stateCode as StateCode } : NO_PLACE,
  );
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string>();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Link {r.title}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!place.stateCode || !place.city) return setErr("Choose a state and a city");
            setErr(undefined);
            link.mutate(
              { kind: r.kind, id: r.id, stateCode: place.stateCode, city: place.city, reason },
              {
                onSuccess: () => {
                  toast.success(`${r.title} linked to ${place.city}`);
                  onClose();
                },
                onError: (e2) => setErr(e2.message),
              },
            );
          }}
        >
          <FormError message={err} />
          {r.options.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {r.options.map((o) => (
                <Btn
                  key={`${o.stateCode}:${o.district}`}
                  type="button"
                  size="sm"
                  variant={place.stateCode === o.stateCode ? "dark" : "secondary"}
                  onClick={() => setPlace({ ...o, stateCode: o.stateCode as StateCode })}
                >
                  {o.city}, {o.stateCode}
                </Btn>
              ))}
            </div>
          )}
          <StateDistrictCityFields
            {...place}
            onChange={setPlace}
            stateId="ln-state"
            districtId="ln-district"
            cityId="ln-city"
            required
            allowCustom={false}
          />
          <Field
            id="ln-reason"
            label="Reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" loading={link.isPending} disabled={reason.trim().length < 3}>
              Link
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
