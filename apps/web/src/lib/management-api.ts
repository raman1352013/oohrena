import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ApprovalCall,
  ApprovalQueue,
  CityComparisonRow,
  CityOption,
  ManagementOverview,
} from "@oohrena/shared";
import { api, download } from "./api";

/** Priority 1: command centre, city comparison, the approval queue and backups. */
export const useManagementOverview = (enabled = true) =>
  useQuery({
    queryKey: ["management", "overview"],
    queryFn: () => api<ManagementOverview>("/management/overview"),
    enabled,
    refetchInterval: 5 * 60_000,
  });

export const useCityComparison = (enabled = true) =>
  useQuery({
    queryKey: ["management", "cities"],
    queryFn: () => api<CityComparisonRow[]>("/management/cities"),
    enabled,
  });

export type MetricSource = {
  key: string;
  group: string;
  label: string;
  source: string;
  tab: string | null;
};
export const useMetricSources = (enabled: boolean) =>
  useQuery({
    queryKey: ["management", "metrics"],
    queryFn: () => api<MetricSource[]>("/management/metrics"),
    enabled,
    staleTime: Infinity,
  });

/** Cities the signed-in staff member may work in (all of them for HQ roles). */
export const useMyCities = (enabled = true) =>
  useQuery({
    queryKey: ["cities", "mine"],
    queryFn: () => api<CityOption[]>("/cities/mine"),
    enabled,
    staleTime: 5 * 60_000,
  });

export const useApprovals = (mine = true, enabled = true) =>
  useQuery({
    queryKey: ["management", "approvals", mine],
    queryFn: () => api<ApprovalQueue>(`/management/approvals?mine=${mine}`),
    enabled,
    refetchInterval: 2 * 60_000,
  });

/** Runs the decision on the endpoint that owns it, with the reason the person gave. */
export function useDecide() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ call, reason }: { call: ApprovalCall; reason?: string | undefined }) =>
      api(call.path, {
        method: call.method,
        body: { ...call.body, ...(reason ? { reason } : {}) },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["management"] });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export type BackupStatus = {
  configured: boolean;
  lastGood: { at: string; bytes: number; documents: number; where: string } | null;
  lastRestoreTest: { at: string; ok: boolean; documents: number; durationMs: number } | null;
  stale: boolean;
  events: { type: string; at: string; detail: Record<string, unknown> }[];
};
const BACKUPS = ["admin", "system", "backups"] as const;
export const useBackups = () =>
  useQuery({ queryKey: BACKUPS, queryFn: () => api<BackupStatus>("/admin/system/backups") });

export function useBackupActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: BACKUPS });
  return {
    run: useMutation({
      mutationFn: () => api<BackupStatus>("/admin/system/backups/run", { body: {} }),
      onSettled: done,
    }),
    save: useMutation({
      mutationFn: () => download("/admin/system/backups/download", "oohrena-backup.oohbkp"),
      onSettled: done,
    }),
  };
}
