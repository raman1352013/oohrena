import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  IssueSeverity,
  MonitoringCheck,
  MonitoringStatus,
  MonitoringView,
} from "@oohrena/shared";
import { api, newIdempotencyKey } from "./api";

export type { MonitoringView };

/** Partner: inspections on one of its monitoring work orders. */
export const useMyInspections = (swoId: string | undefined) =>
  useQuery({
    queryKey: ["monitoring", "mine", swoId],
    enabled: !!swoId,
    queryFn: () => api<MonitoringView[]>(`/vendors/me/service-work-orders/${swoId}/inspections`),
  });

/** Admin/Ops review queue. */
export const useInspections = (status?: MonitoringStatus) =>
  useQuery({
    queryKey: ["monitoring", "admin", status ?? "all"],
    queryFn: () =>
      api<MonitoringView[]>(`/admin/monitoring-inspections${status ? `?status=${status}` : ""}`),
  });

export type InspectionSubmit = {
  swoId: string;
  inventoryId: string;
  photos: File[];
  checks: Record<MonitoringCheck, boolean>;
  severity: IssueSeverity;
  findings?: string | undefined;
  reinspectionRequired: boolean;
  reinspectionReason?: string | undefined;
  inspectorName: string;
  lat?: number | undefined;
  lng?: number | undefined;
  accuracyM?: number | undefined;
};

export function useMonitoringActions() {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["monitoring"] });
    void qc.invalidateQueries({ queryKey: ["vendor", "service-work-orders"] });
    void qc.invalidateQueries({ queryKey: ["admin", "service-work-orders"] });
  };
  return {
    submit: useMutation({
      mutationFn: ({ swoId, photos, checks, ...m }: InspectionSubmit) => {
        const f = new FormData();
        for (const p of photos) f.append("photos", p);
        for (const [k, v] of Object.entries(checks)) f.append(k, String(v));
        f.append("capturedAt", new Date().toISOString());
        for (const [k, v] of Object.entries(m))
          if (v !== undefined && v !== "") f.append(k, String(v));
        return api<MonitoringView>(`/vendors/me/service-work-orders/${swoId}/inspections`, {
          form: f,
          idempotencyKey: newIdempotencyKey("mon"),
        });
      },
      onSuccess: done,
    }),
    decide: useMutation({
      mutationFn: ({
        id,
        decision,
        reason,
      }: {
        id: string;
        decision: "verify" | "reject";
        reason?: string | undefined;
      }) =>
        api<MonitoringView>(`/admin/monitoring-inspections/${id}/decision`, {
          body: reason ? { decision, reason } : { decision },
        }),
      onSuccess: done,
    }),
  };
}
