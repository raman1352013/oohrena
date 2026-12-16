import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PermitView } from "@oohrena/shared";
import { api } from "./api";

export type { PermitView };

/** Permit for one of the vendor's own listings (Blueprint §5.4). */
export const useMyPermit = (inventoryId: string | undefined) =>
  useQuery({
    queryKey: ["permit", inventoryId ?? ""],
    enabled: !!inventoryId,
    queryFn: () => api<PermitView>(`/vendors/me/inventory/${inventoryId}/permit`),
  });

export type PermitSave = {
  inventoryId: string;
  required: boolean;
  permitNumber?: string | undefined;
  authority?: string | undefined;
  validFrom?: string | undefined;
  validTo?: string | undefined;
  file?: File | undefined;
};

export function useSavePermit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ inventoryId, file, ...fields }: PermitSave) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields))
        if (v !== undefined && v !== "") form.append(k, String(v));
      if (file) form.append("file", file);
      return api<PermitView>(`/vendors/me/inventory/${inventoryId}/permit`, {
        method: "PUT",
        form,
      });
    },
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: ["permit", p.inventoryId] });
      void qc.invalidateQueries({ queryKey: ["admin-permits"] });
    },
  });
}

/** Admin: permits expiring within the reminder window, or expired. */
export const useAdminPermits = (state?: "expiring" | "expired") =>
  useQuery({
    queryKey: ["admin-permits", state ?? "all"],
    queryFn: () => api<PermitView[]>(`/admin/permits${state ? `?state=${state}` : ""}`),
  });
