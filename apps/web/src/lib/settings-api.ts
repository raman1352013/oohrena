import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SystemSettingItem } from "@oohrena/shared";
import { api } from "./api";

export function useSystemSettings() {
  return useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api<SystemSettingItem[]>("/admin/settings"),
  });
}

export function useUpdateSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value, reason }: { key: string; value: unknown; reason: string }) =>
      api<SystemSettingItem>(`/admin/settings/${encodeURIComponent(key)}`, {
        method: "PUT",
        body: { value, reason },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "settings"] }),
  });
}

export function useApproveSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, reason }: { key: string; reason?: string | undefined }) =>
      api<SystemSettingItem>(`/admin/settings/${encodeURIComponent(key)}/approve`, {
        method: "POST",
        body: { reason },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "settings"] }),
  });
}

export type SettingsDrift = {
  unknown: { key: string; value: unknown }[];
  differs: { key: string; value: unknown; codeDefault: unknown; pendingValue: unknown }[];
};

/** F8: stored settings the code no longer knows, and stored values that differ from the code default. */
export function useSettingsDrift() {
  return useQuery({
    queryKey: ["admin", "settings", "drift"],
    queryFn: () => api<SettingsDrift>("/admin/settings/drift"),
  });
}

export function useRemoveUnknownSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, reason }: { key: string; reason: string }) =>
      api(`/admin/settings/${encodeURIComponent(key)}`, { method: "DELETE", body: { reason } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "settings"] }),
  });
}
