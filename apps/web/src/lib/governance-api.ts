import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  OwnerAuthStatus,
  PartnerCategory,
  RateCardCreateInput,
  RateCardStatus,
  RateCardTargetType,
  RateCardUnit,
} from "@oohrena/shared";
import { api } from "./api";

export type OwnerAuthorizationRow = {
  authorizationId: string;
  ownerVendorId: string | null;
  ownerName: string;
  ownerMobile: string | null;
  authorizedVendorId: string;
  scope: "selected_assets" | "all_owner_assets";
  inventoryIds: string[];
  canListInventory: boolean;
  canSubmitAllClear: boolean;
  validFrom: string;
  validTo: string;
  documentFileId: string;
  note: string | null;
  status: OwnerAuthStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  createdBy: string;
  createdAt: string;
};

export type AdminRateCardRow = {
  rateVersionId: string;
  targetType: RateCardTargetType;
  inventoryId: string | null;
  vendorId: string;
  partnerCategory: PartnerCategory | null;
  serviceName: string | null;
  version: number;
  pricingUnit: RateCardUnit;
  partnerBaseRate: number;
  negotiatedRate: number | null;
  approvedProcurementRate: number | null;
  clientSellingRate: number | null;
  procurementCost: number;
  marginAmount: number | null;
  marginPct: number | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: RateCardStatus;
  reason: string;
  createdBy: string;
  approvedBy: string | null;
  createdAt: string;
};

export type ExpiringPermitRow = {
  inventoryId: string;
  vendorId: string;
  vendorName: string;
  title: string;
  city: string;
  zone: string | null;
  area: string | null;
  status: string;
  availabilityStatus: string;
  permit: {
    authorityName: string | null;
    permitNumber: string | null;
    validFrom: string | null;
    validTo: string | null;
    status: string;
    daysRemaining: number | null;
  } | null;
};

export function useAdminAuthorizations(status?: OwnerAuthStatus) {
  const q = status ? `?status=${status}` : "";
  return useQuery({
    queryKey: ["admin", "authorizations", status ?? "all"],
    queryFn: () =>
      api<{ items: OwnerAuthorizationRow[]; total: number }>(`/admin/authorizations${q}`),
  });
}

export function useDecideAuthorization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      decision,
      reason,
    }: {
      id: string;
      decision: "approve" | "reject" | "revoke";
      reason?: string | undefined;
    }) =>
      api<OwnerAuthorizationRow>(`/admin/authorizations/${id}/decision`, {
        method: "POST",
        body: { decision, ...(reason ? { reason } : {}) },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "authorizations"] });
    },
  });
}

export function useAdminRateCards(status?: RateCardStatus) {
  const q = status ? `?status=${status}` : "";
  return useQuery({
    queryKey: ["admin", "rate-cards", status ?? "all"],
    queryFn: () => api<{ items: AdminRateCardRow[]; total: number }>(`/admin/rate-cards${q}`),
  });
}

export function useCreateRateCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RateCardCreateInput) =>
      api<AdminRateCardRow>("/admin/rate-cards", { method: "POST", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "rate-cards"] });
    },
  });
}

export function useExpiringPermits(withinDays = 30) {
  return useQuery({
    queryKey: ["admin", "expiring-permits", withinDays],
    queryFn: () => api<ExpiringPermitRow[]>(`/admin/inventory/expiring-permits?withinDays=${withinDays}`),
  });
}

export function useDecidePartnerCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      vendorId,
      category,
      decision,
      reason,
    }: {
      vendorId: string;
      category: PartnerCategory;
      decision: "approve" | "reject" | "suspend" | "reinstate";
      reason?: string | undefined;
    }) =>
      api<{ vendorId: string; category: PartnerCategory; status: string }>(
        `/admin/vendors/${vendorId}/categories/${category}/decision`,
        { method: "POST", body: { decision, ...(reason ? { reason } : {}) } },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "vendors"] });
    },
  });
}
