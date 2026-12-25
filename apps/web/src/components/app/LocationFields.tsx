import { useMemo, useState } from "react";
import { X } from "lucide-react";
import {
  allMasterCities,
  citiesForDistrict,
  districtsForState,
  findLocationByCity,
  INDIAN_STATES,
  stateCodeOf,
  statesForPin,
  type StateCode,
} from "@oohrena/shared";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/app/AuthShell";
import { SelectField } from "@/components/app/fields";
import { selectCls } from "@/lib/format";
import { useAreas, useLocationMaster } from "@/lib/geo-api";
import { cn } from "@/lib/utils";

/*
 * Every place in the app is chosen here, from the location master (built-in India list plus what an Admin added in
 * Location Masters). There is no "other" box: the API refuses a city that isn't in the master.
 */
const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s.code, label: s.name }));
const optionsOf = (names: readonly string[]) => names.map((n) => ({ value: n, label: n }));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Keeps a value saved before the master showing until somebody changes it. */
const withSaved = (saved: string, names: string[]) =>
  !saved || names.some((n) => same(n, saved)) ? names : [saved, ...names];

export type Place = { stateCode: StateCode | ""; district: string; city: string };

/** State → District → City. */
export function StateDistrictCityFields({
  stateCode,
  district,
  city,
  onChange,
  stateId = "loc-state",
  districtId = "loc-district",
  cityId = "loc-city",
  districtLabel = "District",
  cityLabel = "City",
  required = false,
  disabled = false,
  stateError,
  districtError,
  cityError,
}: Place & {
  onChange: (next: Place) => void;
  stateId?: string | undefined;
  districtId?: string | undefined;
  cityId?: string | undefined;
  districtLabel?: string | undefined;
  cityLabel?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  stateError?: string | undefined;
  districtError?: string | undefined;
  cityError?: string | undefined;
}) {
  const entries = useLocationMaster().data?.entries;
  const districts = useMemo(
    () => withSaved(district, stateCode ? districtsForState(stateCode, entries) : []),
    [stateCode, district, entries],
  );
  const cities = useMemo(
    () => withSaved(city, stateCode ? citiesForDistrict(stateCode, district, entries) : []),
    [stateCode, district, city, entries],
  );
  return (
    <>
      <SelectField
        id={stateId}
        label="State"
        required={required}
        disabled={disabled}
        value={stateCode}
        onChange={(v) => onChange({ stateCode: v as StateCode | "", district: "", city: "" })}
        empty="Select state"
        options={STATE_OPTIONS}
        error={stateError}
      />
      <SelectField
        id={districtId}
        label={districtLabel}
        required={required}
        disabled={disabled || !stateCode}
        value={district}
        onChange={(v) => onChange({ stateCode, district: v, city: "" })}
        empty={stateCode ? "Select district" : "Select state first"}
        options={optionsOf(districts)}
        error={districtError}
      />
      <SelectField
        id={cityId}
        label={cityLabel}
        required={required}
        disabled={disabled || !stateCode}
        value={city}
        onChange={(v) =>
          onChange({
            stateCode,
            // Choosing a city straight from the state's list fills its district.
            district:
              district ||
              (stateCode ? (findLocationByCity(v, entries, [stateCode])?.district ?? "") : ""),
            city: v,
          })
        }
        empty={stateCode ? "Select city" : "Select state first"}
        options={optionsOf(cities)}
        error={cityError}
      />
    </>
  );
}

/**
 * The same three choices for forms that keep only the city. State and district of a saved city are found from the
 * master; `state` (a code or a name) or `pin` decides where two states share the city's name. Send the `stateCode` that
 * comes back with the city, so the record is linked to the right one.
 */
export function CascadingCityPicker({
  city,
  state,
  pin,
  onChange,
  required = false,
  disabled = false,
  cityError,
  idPrefix = "loc",
}: {
  city: string;
  state?: string | undefined;
  pin?: string | undefined;
  onChange: (next: { city: string; stateCode: StateCode | "" }) => void;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  cityError?: string | undefined;
  idPrefix?: string | undefined;
}) {
  const entries = useLocationMaster().data?.entries;
  const [picked, setPicked] = useState<Place | null>(null);
  const place = useMemo((): Place => {
    if (picked && picked.city === city) return picked;
    const known = stateCodeOf(state);
    const at = city
      ? findLocationByCity(city, entries, known ? [known] : statesForPin(pin))
      : undefined;
    if (at && (!known || at.stateCode === known)) return { ...at, city };
    return { stateCode: known ?? "", district: "", city };
  }, [picked, city, state, pin, entries]);

  return (
    <StateDistrictCityFields
      {...place}
      stateId={`${idPrefix}-state`}
      districtId={`${idPrefix}-district`}
      cityId={`${idPrefix}-city`}
      required={required}
      disabled={disabled}
      stateError={cityError && !place.stateCode ? "Choose a state" : undefined}
      cityError={cityError && place.stateCode ? cityError : undefined}
      onChange={(next) => {
        setPicked(next);
        onChange({ city: next.city, stateCode: next.stateCode });
      }}
    />
  );
}

/** Several cities (where a vendor works): choose a state, then add its cities one by one. */
export function MasterCitiesField({
  id,
  label,
  value,
  onChange,
  state = "",
  error,
  className,
}: {
  id: string;
  label: string;
  value: readonly string[];
  onChange: (cities: string[]) => void;
  /** The state to start with. */
  state?: StateCode | "" | undefined;
  error?: string | undefined;
  className?: string | undefined;
}) {
  const entries = useLocationMaster().data?.entries;
  const [chosen, setChosen] = useState<StateCode | "" | null>(null);
  const stateCode = chosen ?? state;
  const cities = useMemo(
    () =>
      (stateCode ? citiesForDistrict(stateCode, "", entries) : []).filter(
        (c) => !value.some((v) => same(v, c)),
      ),
    [stateCode, entries, value],
  );
  return (
    <div className={cn("space-y-1.5", className)} role="group" aria-labelledby={`${id}-label`}>
      <Label id={`${id}-label`} htmlFor={`${id}-city`} className="text-[13px] text-ink">
        {label}
      </Label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((c) => (
            <li
              key={c}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas py-0.5 pl-2.5 pr-1 text-[12px]"
            >
              {c}
              <button
                type="button"
                aria-label={`Remove ${c}`}
                onClick={() => onChange(value.filter((v) => v !== c))}
                className="grid size-5 place-items-center rounded-full text-mute hover:bg-muted hover:text-ink"
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <select
          id={`${id}-state`}
          aria-label="State"
          value={stateCode}
          onChange={(e) => setChosen(e.target.value as StateCode | "")}
          className={selectCls}
        >
          <option value="">Select state</option>
          {STATE_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          id={`${id}-city`}
          disabled={!stateCode}
          value=""
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
          className={cn(selectCls, error && "border-destructive")}
        >
          <option value="">{stateCode ? "Add a city" : "Select state first"}</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p id={`${id}-err`} role="alert" className="text-[12px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Locality: offers the areas an Admin listed for this city. A new one can still be typed; the city can't. */
export function LocalityField({
  id,
  city,
  label = "Locality / area",
  ...field
}: Omit<React.ComponentProps<typeof Field>, "label"> & {
  city: string;
  label?: string | undefined;
}) {
  const areas = useAreas(city);
  return (
    <>
      <Field
        {...field}
        id={id}
        label={label}
        autoComplete="off"
        list={areas.length ? `${id}-areas` : undefined}
      />
      {areas.length > 0 && (
        <datalist id={`${id}-areas`}>
          {areas.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
      )}
    </>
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
  const cities = useMemo(
    () => withSaved(value, only ? [...only].sort() : allMasterCities(data?.entries)),
    [data?.entries, value, only],
  );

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
