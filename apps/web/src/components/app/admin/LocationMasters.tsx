import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Globe2, MapPin, Plus } from "lucide-react";
import {
  districtsForState,
  INDIAN_STATES,
  locationMasterCreateInput,
  zoneForDistrict,
  type LocationMasterEntry,
  type StateCode,
} from "@oohrena/shared";
import { Btn, KCard, Loading, Pill, Stats } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { Field, FormError } from "@/components/app/AuthShell";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/lib/format";
import { useAdminLocations, useCreateLocation, useToggleLocation } from "@/lib/geo-api";
import { ApiError } from "@/lib/api";
import { useCan } from "@/lib/auth";

/** Admin Location Masters screen: browse 5-level State -> Zone -> District -> City -> Area and add custom locations. */
export function LocationMasters() {
  const list = useAdminLocations();
  const create = useCreateLocation();
  const toggle = useToggleLocation();
  // 24 Dec test: the read-only auditor saw the add form (the API already answers 403).
  const canManage = useCan("settings.manage");

  const [stateCode, setStateCode] = useState<StateCode>("UP");
  const [zone, setZone] = useState("");
  const [district, setDistrict] = useState("");
  const [newDistrictMode, setNewDistrictMode] = useState(false);
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [err, setErr] = useState<string>();

  const rows = useMemo(() => list.data ?? [], [list.data]);

  const stats = useMemo(() => {
    const active = rows.filter((r) => r.active);
    const zones = new Set(active.map((r) => `${r.stateCode}::${r.zone}`));
    const districts = new Set(active.map((r) => `${r.stateCode}::${r.district}`));
    const custom = rows.filter((r) => r.source === "custom");
    return {
      states: INDIAN_STATES.length,
      zones: zones.size,
      districts: districts.size,
      cities: active.length,
      custom: custom.length,
    };
  }, [rows]);

  const existingDistricts = useMemo(() => districtsForState(stateCode, rows), [stateCode, rows]);

  function addLocation(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    const parsed = locationMasterCreateInput.safeParse({
      stateCode,
      ...(zone.trim() ? { zone: zone.trim() } : {}),
      district,
      city,
      ...(area.trim() ? { area: area.trim() } : {}),
    });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Check state, district and city");
      return;
    }
    create.mutate(parsed.data, {
      onSuccess: () => {
        const label = parsed.data.area
          ? `${parsed.data.area}, ${parsed.data.city}`
          : `${parsed.data.city}, ${parsed.data.district}`;
        toast.success(`Added ${label} (${parsed.data.stateCode})`);
        setArea("");
        if (!parsed.data.area) setCity("");
      },
      onError: (error) => {
        setErr(error instanceof ApiError ? error.message : String(error));
      },
    });
  }

  const columns: ColumnDef<LocationMasterEntry>[] = [
    {
      id: "stateName",
      header: "State",
      accessorFn: (r) => `${r.stateName} (${r.stateCode})`,
      filterAccessor: (r) => r.stateName,
      sortable: true,
      filterable: true,
      className: "font-medium whitespace-nowrap",
    },
    {
      id: "zone",
      header: "Zone",
      accessorKey: "zone",
      sortable: true,
      filterable: true,
      className: "whitespace-nowrap text-[12px]",
    },
    {
      id: "district",
      header: "District",
      accessorKey: "district",
      sortable: true,
      filterable: true,
    },
    {
      id: "city",
      header: "City / Town",
      accessorKey: "city",
      sortable: true,
      className: "font-semibold",
    },
    {
      id: "area",
      header: "Area",
      accessorFn: (r) => r.area ?? "—",
      sortable: true,
      className: "text-[12px] text-mute",
    },
    {
      id: "source",
      header: "Source",
      accessorKey: "source",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Built-in", value: "builtin" },
        { label: "Admin added", value: "custom" },
      ],
      cell: (r) => (
        <Pill tone={r.source === "custom" ? "saffron" : "neutral"}>
          {r.source === "custom" ? "Custom" : "Built-in"}
        </Pill>
      ),
    },
    {
      id: "active",
      header: "Status",
      accessorFn: (r) => (r.active ? "active" : "inactive"),
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Active", value: "active" },
        { label: "Inactive", value: "inactive" },
      ],
      cell: (r) => (
        <Pill tone={r.active ? "verified" : "danger"}>{r.active ? "Active" : "Inactive"}</Pill>
      ),
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (r) =>
        r.source === "custom" && r.locationId ? (
          <Btn
            needs="settings.manage"
            size="sm"
            variant="secondary"
            disabled={toggle.isPending}
            onClick={() =>
              toggle.mutate(
                { locationId: r.locationId!, active: !r.active },
                {
                  onSuccess: () =>
                    toast.success(
                      `${r.area ? `${r.area}, ` : ""}${r.city} ${r.active ? "deactivated" : "activated"}`,
                    ),
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          >
            {r.active ? "Deactivate" : "Activate"}
          </Btn>
        ) : (
          <span className="text-[11px] text-mute">Core master</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <Stats
        items={[
          {
            label: "States & UTs",
            value: stats.states,
            icon: Globe2,
            iconTone: "bg-navy text-white",
          },
          { label: "Zones", value: stats.zones, icon: MapPin, iconTone: "bg-muted text-navy" },
          {
            label: "Districts",
            value: stats.districts,
            icon: MapPin,
            iconTone: "bg-hold-soft text-hold",
          },
          {
            label: "Cities & Areas",
            value: stats.cities,
            icon: MapPin,
            iconTone: "bg-verified-soft text-verified",
          },
          {
            label: "Custom added",
            value: stats.custom,
            icon: Plus,
            iconTone: "bg-saffron/15 text-saffron-deep",
          },
        ]}
      />

      {canManage && (
        <KCard title="Add location">
          <form onSubmit={addLocation} className="space-y-3">
            <FormError message={err} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="master-state" className="text-[13px] text-ink">
                  State
                </Label>
                <select
                  id="master-state"
                  value={stateCode}
                  onChange={(e) => {
                    setStateCode(e.target.value as StateCode);
                    setDistrict("");
                    setZone("");
                    setNewDistrictMode(false);
                  }}
                  className={selectCls}
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="master-district" className="text-[13px] text-ink">
                  District
                </Label>
                {newDistrictMode ? (
                  <div className="flex gap-1.5">
                    <input
                      id="master-district"
                      required
                      value={district}
                      onChange={(e) => {
                        const d = e.target.value;
                        setDistrict(d);
                        if (!zone) setZone(zoneForDistrict(stateCode, d));
                      }}
                      className="h-11 w-full rounded-lg border border-line bg-card px-3 text-[13px] text-ink focus:border-navy focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setNewDistrictMode(false);
                        setDistrict("");
                      }}
                      className="px-2 text-[11px] text-mute hover:text-ink underline shrink-0"
                    >
                      List
                    </button>
                  </div>
                ) : (
                  <select
                    id="master-district"
                    required
                    value={district}
                    onChange={(e) => {
                      if (e.target.value === "__new__") {
                        setNewDistrictMode(true);
                        setDistrict("");
                      } else {
                        const d = e.target.value;
                        setDistrict(d);
                        setZone(zoneForDistrict(stateCode, d));
                      }
                    }}
                    className={selectCls}
                  >
                    <option value="">Select district</option>
                    {existingDistricts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    <option value="__new__">+ New district…</option>
                  </select>
                )}
              </div>
              <Field
                id="master-zone"
                label="Zone"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
              />
              <Field
                id="master-city"
                label="City / Town"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <Field
                id="master-area"
                label="Area"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
            </div>
            <div className="flex justify-end">
              <Btn type="submit" disabled={create.isPending}>
                <Plus size={15} />
                {create.isPending ? "Adding…" : "Add to Master"}
              </Btn>
            </div>
          </form>
        </KCard>
      )}

      <KCard title={`Location Masters (${rows.length})`} bodyClass="p-4">
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <div className="p-6 text-center text-destructive text-[13px]">{list.error.message}</div>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(r) => `${r.stateCode}-${r.district}-${r.city}-${r.area ?? ""}`}
            defaultPageSize={10}
            emptyTitle="No locations"
            searchPlaceholder="Search state, zone, district, city or area..."
            exportable
            exportFilename="location-masters.csv"
          />
        )}
      </KCard>
    </div>
  );
}
