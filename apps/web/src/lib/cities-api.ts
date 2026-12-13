import { useQuery } from "@tanstack/react-query";
import type { CityStatus } from "@oohrena/shared";
import { api } from "./api";

export type RolloutCity = { city: string; stateCode: string; status: CityStatus };

/** F7: Pilot and Public cities from Admin → Cities (never typed into the UI). */
export const useRolloutCities = () =>
  useQuery({
    queryKey: ["cities", "rollout"],
    queryFn: () => api<RolloutCity[]>("/cities/rollout"),
    staleTime: 5 * 60_000,
  });

/** Names of Pilot cities; empty until Admin marks one as Pilot. */
export function usePilotCityNames(): string[] {
  const q = useRolloutCities();
  return (q.data ?? []).filter((c) => c.status === "pilot").map((c) => c.city);
}
