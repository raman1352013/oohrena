import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AgreementAcceptInput,
  AgreementIssueInput,
  AgreementItem,
  AgreementTemplate,
  AgreementTemplateDecisionInput,
  AgreementTemplateInput,
  VendorActivationInput,
  VendorActivationView,
} from "@oohrena/shared";
import { api, assetUrl } from "./api";

/** Module 06: agreement text, agreements with vendors, and vendor activation. */
const KEY = ["agreements"] as const;

export const useAgreements = (vendorId?: string) =>
  useQuery({
    queryKey: [...KEY, "list", vendorId ?? "all"],
    queryFn: () => api<AgreementItem[]>(`/agreements${vendorId ? `?vendorId=${vendorId}` : ""}`),
  });
export const useAgreement = (id: string) =>
  useQuery({
    queryKey: [...KEY, "one", id],
    queryFn: () => api<AgreementItem>(`/agreements/${id}`),
  });
export const agreementPdfUrl = (id: string) => assetUrl(`/api/v1/agreements/${id}?format=pdf`);
export const useAgreementTemplates = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, "templates"],
    queryFn: () => api<AgreementTemplate[]>("/agreements/templates"),
    enabled,
  });
/** "me" = the signed-in vendor. */
export const useVendorActivation = (vendorId: string) =>
  useQuery({
    queryKey: [...KEY, "activation", vendorId],
    queryFn: () => api<VendorActivationView>(`/vendor-activation/${vendorId}`),
  });

function useAgreementAction<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ["management"] });
    },
  });
}
export const useAddTemplate = () =>
  useAgreementAction((body: AgreementTemplateInput) =>
    api<AgreementTemplate[]>("/agreements/templates", { body }),
  );
export const useDecideTemplate = () =>
  useAgreementAction(({ id, ...body }: AgreementTemplateDecisionInput & { id: string }) =>
    api<AgreementTemplate[]>(`/agreements/templates/${id}/decision`, { body }),
  );
export const useIssueAgreement = () =>
  useAgreementAction((body: AgreementIssueInput) => api<AgreementItem>("/agreements", { body }));
export const useAcceptAgreement = () =>
  useAgreementAction(({ id, ...body }: AgreementAcceptInput & { id: string }) =>
    api<AgreementItem>(`/agreements/${id}/accept`, { body }),
  );
export const useEndAgreement = () =>
  useAgreementAction(({ id, reason }: { id: string; reason: string }) =>
    api<AgreementItem>(`/agreements/${id}/terminate`, { body: { reason } }),
  );
export const useSetActivation = () =>
  useAgreementAction(({ vendorId, ...body }: VendorActivationInput & { vendorId: string }) =>
    api<VendorActivationView>(`/vendor-activation/${vendorId}`, { body }),
  );
