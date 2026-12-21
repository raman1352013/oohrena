import { useSyncExternalStore } from "react";

/**
 * The city chosen at the top of the admin screens. Every list request carries it as `?cityId=`, and the
 * server applies it (services/city-scope.ts). What a person may see is decided on the server, never here.
 */
const KEY = "oohrena.city";
const stored = () => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};
let city: string | null = stored();
const listeners = new Set<() => void>();

export function setCityFilter(next: string | null) {
  if (next === city) return;
  city = next;
  try {
    if (next) window.sessionStorage.setItem(KEY, next);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Private mode without storage: the choice lasts until the page is reloaded.
  }
  listeners.forEach((l) => l());
}

export const useCityFilter = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => city,
    () => null,
  );

/** The lists the server can narrow to one city. */
const FILTERED =
  /^\/(admin\/(leads|dashboard|quotes|bookings|vendors|inventory|permits|verifications|proofs|installation-proofs|issues|campaigns|employees|service-work-orders|duplicates|official-partners|monitoring-inspections)|management|tasks|daily-reports|crm|all-clears|asset-ownership|rate-cards|media-rates|campaign-stages|agreements|reports)(\/|\?|$)/;

export function withCityFilter(path: string) {
  if (!city || !FILTERED.test(path) || /[?&]cityId=/.test(path)) return path;
  return `${path}${path.includes("?") ? "&" : "?"}cityId=${encodeURIComponent(city)}`;
}
