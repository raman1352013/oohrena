import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  buildLocationEntries,
  INDIAN_STATES,
  type LocationMasterCreateInput,
  type LocationMasterEntry,
} from "@oohrena/shared";
import { api } from "./api";

export type LocationMasterResponse = {
  states: typeof INDIAN_STATES;
  entries: LocationMasterEntry[];
};

const FALLBACK_ENTRIES = buildLocationEntries();

/** Public active State -> District -> City catalog (built-in India dataset + Admin DB additions). */
export function useLocationMaster() {
  return useQuery({
    queryKey: ["geo", "locations"],
    queryFn: () => api<LocationMasterResponse>("/geo/locations"),
    staleTime: 5 * 60_000,
    placeholderData: { states: INDIAN_STATES, entries: FALLBACK_ENTRIES },
  });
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
