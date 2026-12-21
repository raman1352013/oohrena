import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  PhotoKind,
  SurveyCreateInput,
  SurveyDecisionInput,
  SurveyDetail,
  SurveyGpsInput,
  SurveyItem,
  SurveyStatus,
  SurveyUpdateInput,
  SurveyVendor,
} from "@oohrena/shared";
import { api, assetUrl } from "./api";

/** P3B-4 site surveys by field staff. */
const KEY = ["surveys"] as const;

export const useSurveys = (status?: SurveyStatus | undefined) =>
  useQuery({
    queryKey: [...KEY, "list", status ?? "all"],
    queryFn: () => api<SurveyItem[]>(`/surveys${status ? `?status=${status}` : ""}`),
  });
export const useSurvey = (id: string) =>
  useQuery({ queryKey: [...KEY, "one", id], queryFn: () => api<SurveyDetail>(`/surveys/${id}`) });
export const useSurveyVendors = (q: string, enabled = true) =>
  useQuery({
    queryKey: [...KEY, "vendors", q],
    queryFn: () => api<SurveyVendor[]>(`/surveys/vendors?q=${encodeURIComponent(q)}`),
    enabled,
  });
export const surveyPhotoUrl = (id: string, fileId: string) =>
  assetUrl(`/api/v1/surveys/${id}/photos/${fileId}`);

const photoForm = (files: File[], kind: PhotoKind | null) => {
  const form = new FormData();
  if (kind) form.set("kind", kind);
  for (const f of files) form.append("photos", f);
  return form;
};

export function useSurveyActions() {
  const qc = useQueryClient();
  const onSuccess = (s: SurveyDetail) => {
    qc.setQueryData([...KEY, "one", s.surveyId], s);
    void qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    void qc.invalidateQueries({ queryKey: ["management"] });
    void qc.invalidateQueries({ queryKey: ["tasks", "my-day"] });
  };
  return {
    /** Creates the draft, then records the device location and the photos taken with it. */
    create: useMutation({
      mutationFn: async ({
        body,
        fix,
        files,
        kind,
      }: {
        body: SurveyCreateInput;
        fix: SurveyGpsInput | null;
        files: File[];
        kind: PhotoKind | null;
      }) => {
        let s = await api<SurveyDetail>("/surveys", { body });
        if (fix)
          s = await api<SurveyDetail>(`/surveys/${s.surveyId}/gps`, { method: "PUT", body: fix });
        if (files.length)
          s = await api<SurveyDetail>(`/surveys/${s.surveyId}/photos`, {
            form: photoForm(files, kind),
          });
        return s;
      },
      onSuccess,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: SurveyUpdateInput & { id: string }) =>
        api<SurveyDetail>(`/surveys/${id}`, { method: "PATCH", body }),
      onSuccess,
    }),
    gps: useMutation({
      mutationFn: ({ id, ...body }: SurveyGpsInput & { id: string }) =>
        api<SurveyDetail>(`/surveys/${id}/gps`, { method: "PUT", body }),
      onSuccess,
    }),
    photos: useMutation({
      mutationFn: ({ id, files, kind }: { id: string; files: File[]; kind: PhotoKind | null }) =>
        api<SurveyDetail>(`/surveys/${id}/photos`, { form: photoForm(files, kind) }),
      onSuccess,
    }),
    removePhoto: useMutation({
      mutationFn: ({ id, fileId }: { id: string; fileId: string }) =>
        api<SurveyDetail>(`/surveys/${id}/photos/${fileId}`, { method: "DELETE" }),
      onSuccess,
    }),
    submit: useMutation({
      mutationFn: (id: string) => api<SurveyDetail>(`/surveys/${id}/submit`, { method: "POST" }),
      onSuccess,
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api<SurveyDetail>(`/surveys/${id}/cancel`, { body: { reason } }),
      onSuccess,
    }),
    decide: useMutation({
      mutationFn: ({ id, ...body }: SurveyDecisionInput & { id: string }) =>
        api<SurveyDetail>(`/surveys/${id}/decision`, { body }),
      onSuccess,
    }),
  };
}
