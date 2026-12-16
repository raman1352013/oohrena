import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  CITY_STATUS_LABEL,
  CITY_STATUSES,
  CITY_TRANSITIONS,
  INDIAN_STATES,
  PILOT_CITIES,
  cityRolloutCreateInput,
  type CityRolloutItem,
  type CityStatus,
  type StateCode,
  can,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Notice, Pill } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { Label } from "@/components/ui/label";
import { fmtDate, selectCls } from "@/lib/format";
import { useAddCity, useChangeCityStatus, useCityRollout } from "@/lib/geo-api";
import { useSystemSettings } from "@/lib/settings-api";
import { useSession } from "@/lib/auth";

const TONE: Record<CityStatus, "neutral" | "hold" | "saffron" | "verified"> = {
  inactive: "neutral",
  internal: "hold",
  pilot: "saffron",
  public: "verified",
};

/** Master MVP Blueprint A09: city rollout status. One row per city; history kept, nothing deleted. */
export function CityRollout() {
  const list = useCityRollout();
  const settings = useSystemSettings();
  const add = useAddCity();
  const change = useChangeCityStatus();
  const role = useSession().data?.role;
  const manage = !!role && can(role, "cities.manage");

  const [stateCode, setStateCode] = useState<StateCode>("UP");
  const [city, setCity] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string>();

  const gating = settings.data?.find((s) => s.key === "marketplace.city_gating");
  const rows = list.data ?? [];
  const missingPilot = PILOT_CITIES.filter(
    (p) =>
      !rows.some(
        (r) => r.stateCode === p.stateCode && r.city.toLowerCase() === p.city.toLowerCase(),
      ),
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    const parsed = cityRolloutCreateInput.safeParse({
      stateCode,
      city,
      status: "inactive",
      reason,
    });
    if (!parsed.success) return setErr(parsed.error.issues[0]?.message ?? "Check the form");
    add.mutate(parsed.data, {
      onSuccess: (c) => {
        toast.success(`${c.city} added as Inactive`);
        setCity("");
        setReason("");
      },
      onError: (e2) => setErr(e2.message),
    });
  }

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
    <div className="space-y-5">
      {gating && gating.value !== true && (
        <Notice tone="hold">
          City gating is off: approved listings in every city are visible.
          {gating.status === "pending_approval" ? " A change is waiting for a second admin." : ""}
        </Notice>
      )}

      {manage && (
        <KCard title="Add city">
          <form onSubmit={submit} className="space-y-3">
            <FormError message={err} />
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="city-state" className="text-[13px] text-ink">
                  State
                </Label>
                <select
                  id="city-state"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value as StateCode)}
                  className={selectCls}
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                id="city-name"
                label="City"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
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
                      setStateCode(p.stateCode);
                      setCity(p.city);
                    }}
                  >
                    {p.city}
                  </Btn>
                ))}
              </div>
              <Btn type="submit" disabled={add.isPending}>
                <Plus size={15} />
                Add
              </Btn>
            </div>
          </form>
        </KCard>
      )}

      <KCard title={`Cities (${rows.length})`}>
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <div className="text-destructive text-[13px]">{list.error.message}</div>
        ) : rows.length === 0 ? (
          <Empty title="No cities" />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((c) => (
              <li key={c.cityId} className="py-3 flex flex-wrap items-center gap-3 justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[14px]">{c.city}</span>
                    <span className="text-[12px] text-mute">
                      {c.stateCode} · {c.cityId}
                    </span>
                    <Pill tone={TONE[c.status]}>{CITY_STATUS_LABEL[c.status]}</Pill>
                  </div>
                  {c.history.length > 0 && (
                    <div className="text-[12px] text-mute mt-0.5 truncate">
                      {fmtDate(c.history[c.history.length - 1]!.at)} ·{" "}
                      {c.history[c.history.length - 1]!.reason}
                    </div>
                  )}
                </div>
                {manage && (
                  <div className="flex flex-wrap gap-1.5">
                    {CITY_STATUSES.filter((s) => CITY_TRANSITIONS[c.status].includes(s)).map(
                      (s) => (
                        <Btn
                          key={s}
                          size="sm"
                          variant="secondary"
                          disabled={change.isPending}
                          onClick={() => void move(c, s)}
                        >
                          {CITY_STATUS_LABEL[s]}
                        </Btn>
                      ),
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </KCard>
    </div>
  );
}
