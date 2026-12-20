import { useCallback, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { SESSION_KEY, useSession } from "@/lib/auth";
import { setCityFilter, useCityFilter } from "@/lib/city-filter";
import { useMyCities } from "@/lib/management-api";

/** Loaded whatever the city is, so a new choice doesn't reload them. */
const SAME_FOR_ALL: readonly unknown[] = [SESSION_KEY[0], "cities", "geo"];

/** One city or all of them, for every list on the admin screens. Someone who works in one city just sees its name. */
export function CityFilter() {
  const qc = useQueryClient();
  const cityId = useCityFilter();
  const user = useSession().data;
  const cities = useMyCities(!!user).data;

  const choose = useCallback(
    (next: string | null) => {
      setCityFilter(next);
      // Loaded lists belong to the old city: drop them and load again.
      void qc.resetQueries({ predicate: (q) => !SAME_FOR_ALL.includes(q.queryKey[0]) });
    },
    [qc],
  );

  // A city that was taken away from this person can't stay selected.
  const gone = !!cityId && !!cities && !cities.some((c) => c.cityId === cityId);
  useEffect(() => {
    if (gone) choose(null);
  }, [gone, choose]);

  if (!cities) return null;
  if (cities.length < 2)
    return user?.cityIds ? (
      <span className="inline-flex items-center gap-1.5 text-[13px] text-mute">
        <MapPin size={14} aria-hidden />
        {cities[0]?.city ?? "No city assigned"}
      </span>
    ) : null;
  return (
    <label className="inline-flex items-center gap-2 text-[13px] text-mute">
      <MapPin size={14} aria-hidden />
      <select
        aria-label="City"
        value={cityId ?? ""}
        onChange={(e) => choose(e.target.value || null)}
        className="h-9 rounded-lg border border-line bg-card px-2.5 text-[13px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-saffron/50"
      >
        <option value="">{user?.cityIds ? "All my cities" : "All cities"}</option>
        {cities.map((c) => (
          <option key={c.cityId} value={c.cityId}>
            {c.city}, {c.stateCode}
          </option>
        ))}
      </select>
    </label>
  );
}
