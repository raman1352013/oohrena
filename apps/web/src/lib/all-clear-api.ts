import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AllClearCheck, AllClearStatus, AllClearView } from "@oohrena/shared";
import { api, newIdempotencyKey } from "./api";

export type { AllClearView };

/** P-9 Layer 2. Vendors get only tasks they are responsible for; staff get all. */
export const useAllClears = (status?: AllClearStatus) =>
  useQuery({
    queryKey: ["all-clears", status ?? "all"],
    queryFn: () => api<AllClearView[]>(`/all-clears${status ? `?status=${status}` : ""}`),
  });

export type AllClearSubmit = {
  id: string;
  photos: File[];
  checks: Record<AllClearCheck, boolean>;
  remarks?: string | undefined;
  declarantName: string;
  onBehalfReason?: string | undefined;
  lat?: number | undefined;
  lng?: number | undefined;
  accuracyM?: number | undefined;
};

export function useAllClearActions() {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["all-clears"] });
    void qc.invalidateQueries({ queryKey: ["admin"] });
  };
  return {
    submit: useMutation({
      mutationFn: ({ id, photos, checks, ...m }: AllClearSubmit) => {
        const form = new FormData();
        for (const p of photos) form.append("photos", p);
        for (const [k, v] of Object.entries(checks)) form.append(k, String(v));
        form.append("declaration", "true");
        form.append("capturedAt", new Date().toISOString());
        for (const [k, v] of Object.entries(m))
          if (v !== undefined && v !== "") form.append(k, String(v));
        return api<AllClearView>(`/all-clears/${id}/submit`, {
          form,
          idempotencyKey: newIdempotencyKey("alc"),
        });
      },
      onSuccess: done,
    }),
    /** D-07: move the deadline later with a reason (Admin/Ops; beyond the limit Admin only). */
    deadline: useMutation({
      mutationFn: ({ id, dueDate, reason }: { id: string; dueDate: string; reason: string }) =>
        api<AllClearView>(`/all-clears/${id}/deadline`, { body: { dueDate, reason } }),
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
        api<AllClearView>(`/all-clears/${id}/decision`, {
          body: reason ? { decision, reason } : { decision },
        }),
      onSuccess: done,
    }),
  };
}
