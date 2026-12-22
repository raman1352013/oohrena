import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  PartnerAppStatus,
  PartnerApplicationItem,
  PartnerApplicationUpdateInput,
  PartnerCategory,
  PartnerCheckInput,
  PartnerDecisionInput,
  PartnerDocType,
} from "@oohrena/shared";
import { api } from "./api";

export const PARTNER_TONE: Record<
  PartnerAppStatus,
  "neutral" | "hold" | "saffron" | "verified" | "danger" | "navy"
> = {
  draft: "neutral",
  submitted: "saffron",
  under_review: "saffron",
  documents_required: "hold",
  approved: "navy",
  rejected: "danger",
  active: "verified",
  suspended: "danger",
  deactivated: "neutral",
};

/* ---------- vendor ---------- */
const MINE = ["official-partners", "me"] as const;

export const useMyPartnerApplications = () =>
  useQuery({
    queryKey: MINE,
    queryFn: () => api<PartnerApplicationItem[]>("/official-partners/me/applications"),
  });

export function useStartPartnerApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (category: PartnerCategory) =>
      api<PartnerApplicationItem>("/official-partners/me/applications", { body: { category } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: MINE }),
  });
}

export function useSavePartnerApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: PartnerApplicationUpdateInput & { id: string }) =>
      api<PartnerApplicationItem>(`/official-partners/me/applications/${id}`, {
        method: "PATCH",
        body,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: MINE }),
  });
}

export function useUploadPartnerDoc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, type, file }: { id: string; type: PartnerDocType; file: File }) => {
      const f = new FormData();
      f.append("type", type);
      f.append("file", file);
      return api<PartnerApplicationItem>(`/official-partners/me/applications/${id}/documents`, {
        form: f,
      });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: MINE }),
  });
}

export function useSubmitPartnerApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<PartnerApplicationItem>(`/official-partners/me/applications/${id}/submit`, {
        method: "POST",
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: MINE }),
  });
}

/* ---------- admin ---------- */
const ADMIN = ["admin", "official-partners"] as const;

export const usePartnerQueue = (status?: PartnerAppStatus | undefined, enabled = true) =>
  useQuery({
    queryKey: [...ADMIN, status ?? "all"],
    enabled,
    queryFn: () =>
      api<PartnerApplicationItem[]>(`/admin/official-partners${status ? `?status=${status}` : ""}`),
  });

export function usePartnerCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: PartnerCheckInput & { id: string }) =>
      api<PartnerApplicationItem>(`/admin/official-partners/${id}/checks`, { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ADMIN }),
  });
}

export function usePartnerDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: PartnerDecisionInput & { id: string }) =>
      api<PartnerApplicationItem>(`/admin/official-partners/${id}/decision`, { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ADMIN }),
  });
}
