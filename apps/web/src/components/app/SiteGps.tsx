import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ROAD_SIDES,
  ROAD_SIDE_LABEL,
  ROAD_TYPES,
  ROAD_TYPE_LABEL,
  SITE_GPS_STATE_LABEL,
  type RoadSide,
  type RoadType,
  type SiteGpsState,
} from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { selectCls } from "@/lib/format";
import { useMySiteGps, useSaveSiteGps, type SiteGpsView } from "@/lib/site-gps-api";
import { Field, FormError } from "@/components/app/AuthShell";
import { Btn, Loading, Pill } from "@/components/app/kit";

const TONE: Record<SiteGpsState, "verified" | "hold" | "neutral"> = {
  not_declared: "neutral",
  captured: "verified",
  field_check_pending: "hold",
  field_checked: "verified",
};

export function SiteGpsPill({ g }: { g: Pick<SiteGpsView, "state"> }) {
  return <Pill tone={TONE[g.state]}>{SITE_GPS_STATE_LABEL[g.state]}</Pill>;
}

/** What the record says, exactly as captured — never "GPS verified" (AGENTS §4.8). */
export function gpsDetail(g: SiteGpsView): string {
  if (g.source === "manual") return "Pin entered by hand";
  if (g.source !== "device") return "";
  const acc = g.accuracyM !== null ? ` (±${Math.round(g.accuracyM)} m)` : "";
  return g.distanceM !== null
    ? `Captured by device${acc} · ${g.distanceM} m from the pin`
    : `Captured by device${acc}`;
}

type Errs = Partial<Record<"roadName" | "visibilityDistanceM" | "accuracyM", string>>;

/** Vendor: site GPS section inside the listing editor (V1.9). */
export function SiteGpsSection({ inventoryId }: { inventoryId: string }) {
  const q = useMySiteGps(inventoryId);
  const save = useSaveSiteGps();
  const [roadName, setRoadName] = useState("");
  const [roadType, setRoadType] = useState<RoadType | "">("");
  const [sideOfRoad, setSide] = useState<RoadSide | "">("");
  const [visibility, setVisibility] = useState("");
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<string>();
  const [fieldErr, setFieldErr] = useState<Errs>({});

  useEffect(() => {
    const g = q.data;
    if (!g) return;
    setRoadName(g.roadName ?? "");
    setRoadType(g.roadType ?? "");
    setSide(g.sideOfRoad ?? "");
    setVisibility(g.visibilityDistanceM ? String(g.visibilityDistanceM) : "");
  }, [q.data]);

  function send(
    fix: { source: "device"; lat: number; lng: number; accuracyM: number } | { source: "manual" },
  ) {
    setErr(undefined);
    setFieldErr({});
    save.mutate(
      {
        inventoryId,
        ...fix,
        ...(roadName ? { roadName } : {}),
        ...(roadType ? { roadType } : {}),
        ...(sideOfRoad ? { sideOfRoad } : {}),
        ...(visibility ? { visibilityDistanceM: Number(visibility) } : {}),
      },
      {
        onSuccess: (g) => toast.success(SITE_GPS_STATE_LABEL[g.state]),
        onError: (x) => {
          setErr(x.message);
          if (x instanceof ApiError) {
            const fe =
              (x.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors ??
              {};
            setFieldErr(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v[0] ?? ""])));
          }
        },
      },
    );
  }

  function captureHere() {
    if (!navigator.geolocation) return setErr("This device can't share its location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        send({
          source: "device",
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracyM: p.coords.accuracy,
        });
      },
      () => {
        setLocating(false);
        setErr("Location permission denied.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
    return undefined;
  }

  const g = q.data;
  const busy = save.isPending || locating;
  return (
    <section className="border-t border-line pt-4 mt-2 space-y-3">
      <div className="flex items-center gap-3">
        <div className="font-semibold text-[14px] mr-auto">Site GPS</div>
        {g && <SiteGpsPill g={g} />}
      </div>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <FormError message={q.error.message} />
      ) : (
        <div className="space-y-3">
          <FormError message={err} />
          {g && g.state !== "not_declared" && (
            <div className="text-[12px] text-mute">{gpsDetail(g)}</div>
          )}
          {g?.state === "field_check_pending" && g.source === "device" && (
            <div className="text-[12px]">
              Device was {g.distanceM} m from the pin: field check needed before approval
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <Field
              id="gps-road"
              label="Road name"
              value={roadName}
              onChange={(e) => setRoadName(e.target.value)}
              error={fieldErr.roadName}
            />
            <div className="space-y-1">
              <label htmlFor="gps-road-type" className="text-[13px]">
                Road type
              </label>
              <select
                id="gps-road-type"
                className={selectCls}
                value={roadType}
                onChange={(e) => setRoadType(e.target.value as RoadType | "")}
              >
                <option value="">Select</option>
                {ROAD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ROAD_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="gps-side" className="text-[13px]">
                Side of road
              </label>
              <select
                id="gps-side"
                className={selectCls}
                value={sideOfRoad}
                onChange={(e) => setSide(e.target.value as RoadSide | "")}
              >
                <option value="">Select</option>
                {ROAD_SIDES.map((s) => (
                  <option key={s} value={s}>
                    {ROAD_SIDE_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="gps-visibility"
              label="Visible from (m)"
              inputMode="numeric"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              error={fieldErr.visibilityDistanceM}
            />
          </div>
          {fieldErr.accuracyM && (
            <p className="text-[12px] text-destructive">{fieldErr.accuracyM}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Btn type="button" size="sm" disabled={busy} onClick={captureHere}>
              {locating ? "Getting location…" : save.isPending ? "Saving…" : "Capture at site"}
            </Btn>
            <Btn
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => send({ source: "manual" })}
            >
              Pin entered by hand (needs field check)
            </Btn>
          </div>
        </div>
      )}
    </section>
  );
}
