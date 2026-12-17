import { useEffect, useMemo, useRef, useState } from "react";
import {
  allMasterCities,
  citiesForDistrict,
  districtsForState,
  findLocationByCity,
  INDIAN_STATES,
  STATE_CODES,
  type StateCode,
} from "@oohrena/shared";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/lib/format";
import { useLocationMaster } from "@/lib/geo-api";
import { cn } from "@/lib/utils";

const CUSTOM_SENTINEL = "__custom__";

/**
 * Reusable cascading State -> District -> City selector backed by the India Location Master
 * (+ any Admin-added custom districts and cities).
 */
export function StateDistrictCityFields({
  stateCode,
  district,
  city,
  onChange,
  stateId = "loc-state",
  districtId = "loc-district",
  cityId = "loc-city",
  stateLabel = "State",
  districtLabel = "District",
  cityLabel = "City",
  required = false,
  disabled = false,
  allowCustom = true,
  stateError,
  districtError,
  cityError,
}: {
  stateCode: StateCode | "";
  district: string;
  city: string;
  onChange: (next: { stateCode: StateCode | ""; district: string; city: string }) => void;
  stateId?: string | undefined;
  districtId?: string | undefined;
  cityId?: string | undefined;
  stateLabel?: string | undefined;
  districtLabel?: string | undefined;
  cityLabel?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  allowCustom?: boolean | undefined;
  stateError?: string | undefined;
  districtError?: string | undefined;
  cityError?: string | undefined;
}) {
  const { data } = useLocationMaster();
  const entries = data?.entries;
  const [customDistrictMode, setCustomDistrictMode] = useState(false);
  const [customCityMode, setCustomCityMode] = useState(false);

  const districts = useMemo(
    () => (stateCode ? districtsForState(stateCode, entries) : []),
    [stateCode, entries],
  );

  const districtOptions = useMemo(() => {
    if (!district || districts.some((d) => d.toLowerCase() === district.toLowerCase())) {
      return districts;
    }
    return [district, ...districts];
  }, [district, districts]);

  const cities = useMemo(() => {
    if (!stateCode) return [];
    const base = citiesForDistrict(stateCode, district, entries);
    if (!city || base.some((c) => c.toLowerCase() === city.toLowerCase())) return base;
    return [city, ...base];
  }, [stateCode, district, city, entries]);

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={stateId} className="text-[13px] text-ink">
          {stateLabel}
          {required && (
            <span aria-hidden className="text-destructive">
              {" "}
              *
            </span>
          )}
        </Label>
        <select
          id={stateId}
          required={required}
          disabled={disabled}
          value={stateCode}
          onChange={(e) => {
            const nextState = e.target.value as StateCode | "";
            setCustomDistrictMode(false);
            setCustomCityMode(false);
            onChange({ stateCode: nextState, district: "", city: "" });
          }}
          className={cn(selectCls, stateError && "border-destructive")}
        >
          <option value="">Select state</option>
          {INDIAN_STATES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        {stateError && (
          <p role="alert" className="text-[12px] text-destructive">
            {stateError}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={districtId} className="text-[13px] text-ink">
          {districtLabel}
          {required && (
            <span aria-hidden className="text-destructive">
              {" "}
              *
            </span>
          )}
        </Label>
        {customDistrictMode ? (
          <div className="flex gap-1.5">
            <Input
              id={districtId}
              required={required}
              disabled={disabled}
              value={district}
              placeholder="Enter district"
              onChange={(e) => onChange({ stateCode, district: e.target.value, city })}
              className={districtError ? "border-destructive" : undefined}
            />
            <button
              type="button"
              onClick={() => {
                setCustomDistrictMode(false);
                onChange({ stateCode, district: "", city: "" });
              }}
              className="px-2 text-[11px] text-mute hover:text-ink underline shrink-0"
            >
              List
            </button>
          </div>
        ) : (
          <select
            id={districtId}
            required={required}
            disabled={disabled || !stateCode}
            value={district}
            onChange={(e) => {
              const val = e.target.value;
              if (val === CUSTOM_SENTINEL) {
                setCustomDistrictMode(true);
                setCustomCityMode(false);
                onChange({ stateCode, district: "", city: "" });
                return;
              }
              setCustomCityMode(false);
              onChange({ stateCode, district: val, city: "" });
            }}
            className={cn(selectCls, districtError && "border-destructive")}
          >
            <option value="">{stateCode ? "Select district" : "Select state first"}</option>
            {districtOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
            {allowCustom && stateCode && <option value={CUSTOM_SENTINEL}>+ Other district…</option>}
          </select>
        )}
        {districtError && (
          <p role="alert" className="text-[12px] text-destructive">
            {districtError}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={cityId} className="text-[13px] text-ink">
          {cityLabel}
          {required && (
            <span aria-hidden className="text-destructive">
              {" "}
              *
            </span>
          )}
        </Label>
        {customCityMode ? (
          <div className="flex gap-1.5">
            <Input
              id={cityId}
              required={required}
              disabled={disabled}
              value={city}
              placeholder="Enter city / town"
              onChange={(e) => onChange({ stateCode, district, city: e.target.value })}
              className={cityError ? "border-destructive" : undefined}
            />
            <button
              type="button"
              onClick={() => {
                setCustomCityMode(false);
                onChange({ stateCode, district, city: "" });
              }}
              className="px-2 text-[11px] text-mute hover:text-ink underline shrink-0"
            >
              List
            </button>
          </div>
        ) : (
          <select
            id={cityId}
            required={required}
            disabled={disabled || !stateCode}
            value={city}
            onChange={(e) => {
              const val = e.target.value;
              if (val === CUSTOM_SENTINEL) {
                setCustomCityMode(true);
                onChange({ stateCode, district, city: "" });
                return;
              }
              onChange({ stateCode, district, city: val });
            }}
            className={cn(selectCls, cityError && "border-destructive")}
          >
            <option value="">
              {!stateCode
                ? "Select state first"
                : district
                  ? "Select city"
                  : "Select district or city"}
            </option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            {allowCustom && stateCode && <option value={CUSTOM_SENTINEL}>+ Other city…</option>}
          </select>
        )}
        {cityError && (
          <p role="alert" className="text-[12px] text-destructive">
            {cityError}
          </p>
        )}
      </div>
    </>
  );
}

/**
 * Wrapper for forms that persist `city` (and optionally `state`) while letting users pick
 * State -> District -> City from dropdowns. Pre-fills State & District automatically when an existing city loads.
 */
export function CascadingCityPicker({
  city,
  onCityChange,
  stateValue,
  onStateChange,
  defaultState = "",
  required = false,
  disabled = false,
  cityError,
  idPrefix = "loc",
}: {
  city: string;
  onCityChange: (city: string) => void;
  stateValue?: string | undefined;
  onStateChange?: ((stateNameOrCode: string, stateCode: StateCode | "") => void) | undefined;
  defaultState?: StateCode | "" | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  cityError?: string | undefined;
  idPrefix?: string | undefined;
}) {
  const { data } = useLocationMaster();
  const entries = data?.entries;

  const [stateCode, setStateCode] = useState<StateCode | "">(() => {
    if (stateValue) {
      const byCode = INDIAN_STATES.find(
        (s) =>
          s.code.toLowerCase() === stateValue.trim().toLowerCase() ||
          s.name.toLowerCase() === stateValue.trim().toLowerCase(),
      );
      if (byCode) return byCode.code;
    }
    const found = city ? findLocationByCity(city, entries) : undefined;
    if (found) return found.stateCode;
    return defaultState;
  });

  const [district, setDistrict] = useState<string>(() => {
    const found = city ? findLocationByCity(city, entries) : undefined;
    return found?.district ?? "";
  });

  const lastCity = useRef(city);

  // Sync automatically if an external city prop loads/changes asynchronously (e.g., edit modal opens).
  useEffect(() => {
    if (!city) return;
    if (lastCity.current === city && stateCode && district) return;
    lastCity.current = city;
    const found = findLocationByCity(city, entries);
    if (found) {
      setStateCode(found.stateCode);
      setDistrict(found.district);
    }
  }, [city, entries, stateCode, district]);

  return (
    <StateDistrictCityFields
      stateCode={stateCode}
      district={district}
      city={city}
      stateId={`${idPrefix}-state`}
      districtId={`${idPrefix}-district`}
      cityId={`${idPrefix}-city`}
      required={required}
      disabled={disabled}
      stateError={cityError && !stateCode ? "Choose a state" : undefined}
      districtError={cityError && stateCode && !district ? "Choose a district" : undefined}
      cityError={cityError && stateCode && district ? cityError : undefined}
      onChange={(next) => {
        lastCity.current = next.city;
        setStateCode(next.stateCode);
        setDistrict(next.district);
        onCityChange(next.city);
        if (onStateChange) {
          const stName = next.stateCode
            ? (INDIAN_STATES.find((s) => s.code === next.stateCode)?.name ?? next.stateCode)
            : "";
          onStateChange(stName, next.stateCode);
        }
      }}
    />
  );
}

/** Single-select City filter dropdown backed by Location Masters (used in Marketplace & Search bars). */
export function MasterCitySelect({
  value,
  onChange,
  placeholder = "All cities",
  className,
  ariaLabel = "City",
  only,
}: {
  value: string;
  onChange: (city: string) => void;
  placeholder?: string | undefined;
  className?: string | undefined;
  ariaLabel?: string | undefined;
  /** When given, list just these cities (e.g. the ones that have sites) instead of the whole master. */
  only?: string[] | undefined;
}) {
  const { data } = useLocationMaster();
  const cities = useMemo(() => {
    const base = only ? [...only].sort() : allMasterCities(data?.entries);
    if (value && !base.some((c) => c.toLowerCase() === value.toLowerCase())) {
      return [value, ...base];
    }
    return base;
  }, [data?.entries, value, only]);

  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(selectCls, className)}
    >
      <option value="">{placeholder}</option>
      {cities.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

export function resolveStateCode(value?: string | null): StateCode | "" {
  if (!value) return "";
  const v = value.trim().toLowerCase();
  const hit = INDIAN_STATES.find((s) => s.code.toLowerCase() === v || s.name.toLowerCase() === v);
  if (hit) return hit.code;
  return (STATE_CODES as readonly string[]).includes(value.toUpperCase())
    ? (value.toUpperCase() as StateCode)
    : "";
}
