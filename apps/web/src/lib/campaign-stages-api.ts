import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CampaignOutcome,
  CampaignStage,
  CampaignStageList,
  CampaignStagesView,
} from "@oohrena/shared";
import { api } from "./api";

/** Module 10: one Campaign ID and its stages, from the inquiry to completion. Under "admin" like the lead it follows. */
const KEY = ["admin", "campaign-stages"] as const;
export const CAMPAIGN_PAGE = 100;

export const useCampaignStageList = (f: {
  stage?: CampaignStage | undefined;
  outcome: CampaignOutcome;
  page: number;
}) =>
  useQuery({
    queryKey: [...KEY, "list", f.stage ?? "all", f.outcome, f.page],
    queryFn: () =>
      api<CampaignStageList>(
        `/campaign-stages?outcome=${f.outcome}&page=${f.page}&pageSize=${CAMPAIGN_PAGE}${f.stage ? `&stage=${f.stage}` : ""}`,
      ),
    placeholderData: (prev) => prev,
  });

/** By Campaign ID or Lead ID. */
export const useCampaignStages = (id: string) =>
  useQuery({
    queryKey: [...KEY, "one", id],
    queryFn: () => api<CampaignStagesView>(`/campaign-stages/${id}`),
  });

function useStageAction(call: (v: { id: string; text: string }) => Promise<CampaignStagesView>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }),
  });
}
export const useSavePlan = () =>
  useStageAction(({ id, text }) =>
    api<CampaignStagesView>(`/campaign-stages/${id}/plan`, { method: "PUT", body: { text } }),
  );
export const useRecordPrinting = () =>
  useStageAction(({ id, text }) =>
    api<CampaignStagesView>(`/campaign-stages/${id}/printing`, { body: { note: text } }),
  );
