import { INDIA_GEO_MASTER, PIN_RE, STATE_CODES, type CustomLocationRow, type StateCode } from "./geo.js";

/**
 * Priority 1, City Master linking: a typed city name is turned into the one city of the location master it means.
 * Pure functions, shared by the API (linking) and the web forms (warnings).
 */

/** States that use a PIN code's first digits (India Post circles). Only used to tell apart cities with the same name. */
export function statesForPin(pin: string | null | undefined): StateCode[] {
  if (!pin || !PIN_RE.test(pin)) return [];
  const two = Number(pin.slice(0, 2));
  const three = Number(pin.slice(0, 3));
  if (three === 396) return ["GJ", "DH"];
  if (three === 403) return ["GA"];
  if (three === 605) return ["TN", "PY"];
  if (three === 682) return ["KL", "LD"];
  if (three === 737) return ["SK"];
  if (three === 744) return ["AN"];
  if (two === 11) return ["DL"];
  if (two >= 12 && two <= 13) return ["HR"];
  if (two >= 14 && two <= 15) return ["PB"];
  if (two === 16) return ["CH", "PB", "HR"];
  if (two === 17) return ["HP"];
  if (two >= 18 && two <= 19) return ["JK", "LA"];
  if ([248, 249, 263].includes(three)) return ["UK"];
  if ([244, 246, 247, 262].includes(three)) return ["UP", "UK"];
  if (two >= 20 && two <= 28) return ["UP"];
  if (two >= 30 && two <= 34) return ["RJ"];
  if (two >= 36 && two <= 39) return ["GJ", "DH"];
  if (two >= 40 && two <= 44) return ["MH"];
  if (two >= 45 && two <= 48) return ["MP"];
  if (two === 49) return ["CG"];
  if (two === 50) return ["TS"];
  if (two >= 51 && two <= 53) return ["AP"];
  if (two >= 56 && two <= 59) return ["KA"];
  if (two >= 60 && two <= 64) return ["TN"];
  if (two >= 67 && two <= 69) return ["KL"];
  if (two >= 70 && two <= 74) return ["WB"];
  if (two >= 75 && two <= 77) return ["OD"];
  if (two === 78) return ["AS"];
  if (two === 79) return ["AR", "ML", "MN", "MZ", "NL", "TR"];
  if (two >= 80 && two <= 85) return ["BR", "JH"];
  return [];
}

export type MasterCity = { stateCode: StateCode; district: string; city: string };
export type CityMatch =
  | { status: "linked"; match: MasterCity }
  | { status: "ambiguous"; options: MasterCity[] }
  | { status: "unknown" };

export const cityKeyOf = (city: string) => city.trim().replace(/\s+/g, " ").toLowerCase();

let builtinCities: Map<string, MasterCity[]> | undefined;
/** One entry per state for each city name (a city listed under two districts of one state is one city). */
function builtinByKey() {
  if (builtinCities) return builtinCities;
  const map = new Map<string, MasterCity[]>();
  for (const code of STATE_CODES) {
    for (const d of INDIA_GEO_MASTER[code] ?? []) {
      for (const city of d.cities) {
        const list = map.get(cityKeyOf(city)) ?? [];
        if (!list.some((x) => x.stateCode === code)) list.push({ stateCode: code, district: d.district, city });
        map.set(cityKeyOf(city), list);
      }
    }
  }
  builtinCities = map;
  return map;
}

/**
 * Finds the one master city a typed name means. Two states can share a city name, so a state code or the PIN decides;
 * without either the answer is "ambiguous", never a guess.
 */
export function matchMasterCity(
  city: string | null | undefined,
  hint: { stateCode?: string | null | undefined; pin?: string | null | undefined } = {},
  customRows: readonly CustomLocationRow[] = [],
): CityMatch {
  const key = cityKeyOf(city ?? "");
  if (!key) return { status: "unknown" };
  // A city row switched off in the location master is not offered for new records.
  const off = new Set(customRows.filter((r) => !r.active && !r.area && cityKeyOf(r.city) === key).map((r) => r.stateCode));
  const options = (builtinByKey().get(key) ?? []).filter((o) => !off.has(o.stateCode));
  for (const r of customRows) {
    if (r.active && cityKeyOf(r.city) === key && !options.some((o) => o.stateCode === r.stateCode)) {
      options.push({ stateCode: r.stateCode, district: r.district.trim(), city: r.city.trim() });
    }
  }
  if (!options.length) return { status: "unknown" };
  if (hint.stateCode) {
    const hit = options.find((o) => o.stateCode === hint.stateCode);
    return hit ? { status: "linked", match: hit } : { status: "unknown" };
  }
  if (options.length === 1) return { status: "linked", match: options[0]! };
  const byPin = statesForPin(hint.pin);
  const narrowed = byPin.length ? options.filter((o) => byPin.includes(o.stateCode)) : [];
  if (narrowed.length === 1) return { status: "linked", match: narrowed[0]! };
  return { status: "ambiguous", options: narrowed.length ? narrowed : options };
}
