import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  buildLocationEntries,
  INDIAN_STATES,
  type LocationMasterCreateInput,
  type LocationMasterEntry,
  type CityRolloutCreateInput,
  type CityRolloutItem,
  type CityStatusChangeInput,
  type CityLinkInput,
  type CityLinkSummary,
  type CityManagerInput,
  type CityReadinessInput,
  type CityReadinessView,
  type CustomLocationRow,
} from "@oohrena/shared";
import { api } from "./api";

export type LocationMasterResponse = {
  states: typeof INDIAN_STATES;
  entries: LocationMasterEntry[];
};

const masterWith = (added: CustomLocationRow[]): LocationMasterResponse => ({
  states: INDIAN_STATES,
  entries: buildLocationEntries(added).filter((e) => e.active),
});
const BUILT_IN = masterWith([]);

/**
 * Active State -> District -> City catalogue. The India list is part of the website already; only what an Admin
 * added or switched off comes over the network (the whole list is 230 KB, on every first page).
 */
export function useLocationMaster() {
  return useQuery({
    queryKey: ["geo", "locations"],
    queryFn: async () => {
      const added = await api<CustomLocationRow[]>("/geo/locations/added");
      return added.length ? masterWith(added) : BUILT_IN;
    },
    staleTime: 5 * 60_000,
    placeholderData: BUILT_IN,
  });
}

/** Areas an Admin listed for a city; none for most cities. */
export function useAreas(city: string): string[] {
  const entries = useLocationMaster().data?.entries;
  return useMemo(() => {
    const key = city.trim().toLowerCase();
    if (!key) return [];
    const areas = (entries ?? []).filter((e) => e.area && e.active && e.city.toLowerCase() === key);
    return [...new Set(areas.map((e) => e.area!))].sort((a, b) => a.localeCompare(b));
  }, [entries, city]);
}

/** Admin view of all location master rows including deactivated custom entries. */
export function useAdminLocations() {
  return useQuery({
    queryKey: ["admin", "locations"],
    queryFn: () => api<LocationMasterEntry[]>("/admin/locations"),
  });
}

export function useCreateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LocationMasterCreateInput) =>
      api<LocationMasterEntry>("/admin/locations", { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["geo", "locations"] });
      void qc.invalidateQueries({ queryKey: ["admin", "locations"] });
    },
  });
}

export function useToggleLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, active }: { locationId: string; active: boolean }) =>
      api<LocationMasterEntry>(`/admin/locations/${locationId}`, {
        method: "PATCH",
        body: { active },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["geo", "locations"] });
      void qc.invalidateQueries({ queryKey: ["admin", "locations"] });
    },
  });
}

/** Master MVP Blueprint A09: city rollout status (Inactive, Internal, Pilot, Public). */
export function useCityRollout() {
  return useQuery({
    queryKey: ["admin", "cities"],
    queryFn: () => api<CityRolloutItem[]>("/admin/cities"),
  });
}

export function useAddCity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CityRolloutCreateInput) => api<CityRolloutItem>("/admin/cities", { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "cities"] }),
  });
}

export function useChangeCityStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ cityId, ...body }: CityStatusChangeInput & { cityId: string }) =>
      api<CityRolloutItem>(`/admin/cities/${cityId}/status`, { method: "PATCH", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "cities"] });
      void qc.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}

/** After a city changes: its row, the city pickers and the figures that use it. */
function useCityChange<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin"] });
      void qc.invalidateQueries({ queryKey: ["cities"] });
      void qc.invalidateQueries({ queryKey: ["management"] });
    },
  });
}

export const useCityReadiness = (cityId: string) =>
  useQuery({
    queryKey: ["admin", "cities", cityId, "readiness"],
    queryFn: () => api<CityReadinessView>(`/admin/cities/${cityId}/readiness`),
  });
export const useReviewCity = () =>
  useCityChange(({ cityId, ...body }: CityReadinessInput & { cityId: string }) =>
    api<CityReadinessView>(`/admin/cities/${cityId}/readiness`, { body }),
  );
export const useAssignCityManager = () =>
  useCityChange(({ cityId, ...body }: CityManagerInput & { cityId: string }) =>
    api<CityRolloutItem>(`/admin/cities/${cityId}/manager`, { method: "PUT", body }),
  );

/** Records whose typed city isn't linked to the city master yet. */
export const useCityLinks = (enabled: boolean) =>
  useQuery({
    queryKey: ["admin", "cities", "links"],
    queryFn: () => api<CityLinkSummary>("/admin/cities/links"),
    enabled,
  });
export const useRunCityLinks = () =>
  useCityChange((_: void) =>
    api<{ newlyLinked: number; summary: CityLinkSummary }>("/admin/cities/links/run", { body: {} }),
  );
export const useLinkCity = () =>
  useCityChange((body: CityLinkInput) => api<{ cityId: string }>("/admin/cities/links", { body }));
