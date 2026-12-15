import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RoadSide, RoadType, SiteGpsView } from "@oohrena/shared";
import { api } from "./api";

export type { SiteGpsView };

/** How the pin of one of the vendor's own listings was captured (V1.9). */
export const useMySiteGps = (inventoryId: string | undefined) =>
  useQuery({
    queryKey: ["site-gps", inventoryId ?? ""],
    enabled: !!inventoryId,
    queryFn: () => api<SiteGpsView>(`/vendors/me/inventory/${inventoryId}/gps`),
  });

export type SiteGpsSave = {
  inventoryId: string;
  source: "device" | "manual";
  lat?: number | undefined;
  lng?: number | undefined;
  accuracyM?: number | undefined;
  roadName?: string | undefined;
  roadType?: RoadType | undefined;
  sideOfRoad?: RoadSide | undefined;
  visibilityDistanceM?: number | undefined;
};

export function useSaveSiteGps() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ inventoryId, ...body }: SiteGpsSave) =>
      api<SiteGpsView>(`/vendors/me/inventory/${inventoryId}/gps`, { method: "PUT", body }),
    onSuccess: (g) => {
      void qc.invalidateQueries({ queryKey: ["site-gps", g.inventoryId] });
      void qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
    },
  });
}

/** Admin confirms a typed or far pin after checking the site. */
export function useGpsFieldCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ inventoryId, note }: { inventoryId: string; note: string }) =>
      api<SiteGpsView>(`/admin/inventory/${inventoryId}/gps/field-check`, { body: { note } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "inventory"] }),
  });
}
