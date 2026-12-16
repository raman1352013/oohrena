import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CampaignClosureView,
  CampaignVerification,
  CorrectiveInput,
  IssueTriageInput,
  ProofReportAcceptanceInput,
  ProofReportView,
} from "@oohrena/shared";
import { api } from "./api";

export type { CampaignVerification };

/** F-1: per-site Layer 1/2/3 status and blockers (a client gets only their own campaign, client-safe text). */
export const useCampaignVerification = (campaignId: string | undefined) =>
  useQuery({
    queryKey: ["verification", campaignId],
    enabled: !!campaignId,
    queryFn: () => api<CampaignVerification>(`/campaigns/${campaignId}/verification`),
  });

export function useVerificationActions() {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["verification"] });
    void qc.invalidateQueries({ queryKey: ["admin"] });
  };
  return {
    config: useMutation({
      mutationFn: ({ id, ...b }: { id: string; layer3Required: boolean; reason: string }) =>
        api<CampaignVerification>(`/admin/campaigns/${id}/verification-config`, { body: b }),
      onSuccess: done,
    }),
    finalize: useMutation({
      mutationFn: ({
        id,
        ...b
      }: {
        id: string;
        note?: string | undefined;
        override?: boolean;
        overrideReason?: string | undefined;
      }) => api<CampaignVerification>(`/admin/campaigns/${id}/final-verification`, { body: b }),
      onSuccess: done,
    }),
    triage: useMutation({
      mutationFn: ({ id, ...b }: IssueTriageInput & { id: string }) =>
        api(`/admin/issues/${id}/triage`, { body: b }),
      onSuccess: done,
    }),
    corrective: useMutation({
      mutationFn: ({ id, ...b }: CorrectiveInput & { id: string }) =>
        api<{ issueId: string; serviceWorkOrderId: string }>(`/admin/issues/${id}/corrective`, {
          body: b,
        }),
      onSuccess: () => {
        done();
        void qc.invalidateQueries({ queryKey: ["admin", "service-work-orders"] });
      },
    }),
  };
}

/** F-2 Digital Proof Report versions for a campaign (newest first). */
export const useProofReports = (campaignId: string | undefined) =>
  useQuery({
    queryKey: ["proof-reports", campaignId],
    enabled: !!campaignId,
    queryFn: () => api<ProofReportView[]>(`/campaigns/${campaignId}/proof-reports`),
  });

/** Latest proof report of every campaign the caller can see (staff: all; client: own). */
export const useAllProofReports = () =>
  useQuery({
    queryKey: ["proof-reports", "all"],
    queryFn: () => api<ProofReportView[]>("/proof-reports"),
  });

export function useProofReportActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: ["proof-reports"] });
  return {
    generate: useMutation({
      mutationFn: (campaignId: string) =>
        api<ProofReportView>(`/admin/campaigns/${campaignId}/proof-reports`, { body: {} }),
      onSuccess: done,
    }),
    respond: useMutation({
      mutationFn: ({ id, ...b }: ProofReportAcceptanceInput & { id: string }) =>
        api<ProofReportView>(`/proof-reports/${id}/acceptance`, { body: b }),
      onSuccess: done,
    }),
  };
}

/** D-10 closure checks (staff) and close. */
export const useCampaignClosure = (campaignId: string | undefined) =>
  useQuery({
    queryKey: ["closure", campaignId],
    enabled: !!campaignId,
    queryFn: () => api<CampaignClosureView>(`/admin/campaigns/${campaignId}/closure`),
  });

export function useCloseCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      campaignId,
      ...b
    }: {
      campaignId: string;
      note?: string | undefined;
      override?: boolean;
      overrideReason?: string | undefined;
    }) => api<CampaignClosureView>(`/admin/campaigns/${campaignId}/close`, { body: b }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["closure"] });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}
