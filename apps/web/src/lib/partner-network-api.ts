import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AssetOwnershipInput,
  AssetOwnershipItem,
  OwnershipVerifyInput,
  PartnerCategory,
  RateCardItem,
  RateDecisionInput,
  RateOfferInput,
  RateProposalInput,
  RateSetLevelsInput,
  RateVersion,
  RateVersionStatus,
  ServiceItem,
  ServiceItemCreateInput,
  ServiceItemUpdateInput,
} from "@oohrena/shared";
import { api } from "./api";

/** ₹ with paise when needed (rates are often ₹8.50 / sq ft). */
export const rs = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const RATE_TONE: Record<
  RateVersionStatus,
  "neutral" | "saffron" | "hold" | "verified" | "danger"
> = {
  negotiating: "saffron",
  pending_approval: "hold",
  approved: "verified",
  rejected: "danger",
  superseded: "neutral",
};

/* ---------- service catalogue ---------- */
const CAT = ["service-catalogue"] as const;

export const useServiceCatalogue = (
  o: { category?: PartnerCategory | undefined; all?: boolean | undefined } = {},
) =>
  useQuery({
    queryKey: [...CAT, o.category ?? "any", o.all ? "all" : "active"],
    queryFn: () => {
      const p = new URLSearchParams();
      if (o.category) p.set("category", o.category);
      if (o.all) p.set("all", "1");
      const qs = p.toString();
      return api<ServiceItem[]>(`/service-catalogue${qs ? `?${qs}` : ""}`);
    },
  });

export function useAddServiceItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ServiceItemCreateInput) => api<ServiceItem>("/service-catalogue", { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: CAT }),
  });
}

export function useAddStarterItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<ServiceItem[]>("/service-catalogue/starter", { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: CAT }),
  });
}

export function useUpdateServiceItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, ...body }: ServiceItemUpdateInput & { itemId: string }) =>
      api<ServiceItem>(`/service-catalogue/${itemId}`, { method: "PATCH", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: CAT }),
  });
}

/* ---------- rate cards ---------- */
const RATES = ["rate-cards"] as const;

export const useRateCards = (status?: RateVersionStatus | undefined) =>
  useQuery({
    queryKey: [...RATES, status ?? "all"],
    queryFn: () => api<RateCardItem[]>(`/rate-cards${status ? `?status=${status}` : ""}`),
  });

export type RateComparison = {
  item: ServiceItem;
  rates: (Omit<RateCardItem, "versions"> & { current: RateVersion })[];
};
export const useRateComparison = (itemId: string | undefined) =>
  useQuery({
    queryKey: [...RATES, "compare", itemId],
    enabled: !!itemId,
    queryFn: () => api<RateComparison>(`/rate-cards/compare?itemId=${itemId}`),
  });

function useRateMutation<T>(fn: (v: T) => Promise<RateCardItem>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => void qc.invalidateQueries({ queryKey: RATES }),
  });
}

export const useProposeRate = () =>
  useRateMutation((body: RateProposalInput) => api<RateCardItem>("/rate-cards", { body }));
export const useRateOffer = () =>
  useRateMutation(({ id, ...body }: RateOfferInput & { id: string }) =>
    api<RateCardItem>(`/rate-cards/${id}/offers`, { body }),
  );
export const useSetRateLevels = () =>
  useRateMutation(({ id, ...body }: RateSetLevelsInput & { id: string }) =>
    api<RateCardItem>(`/rate-cards/${id}/levels`, { body }),
  );
export const useRateDecision = () =>
  useRateMutation(({ id, ...body }: RateDecisionInput & { id: string }) =>
    api<RateCardItem>(`/rate-cards/${id}/decision`, { body }),
  );

/* ---------- asset ownership ---------- */
const OWN = ["asset-ownership"] as const;

export type MyAssetRow = {
  inventoryId: string;
  title: string;
  city: string;
  ownership: AssetOwnershipItem | null;
};
export const useMyAssetOwnership = () =>
  useQuery({ queryKey: [...OWN, "me"], queryFn: () => api<MyAssetRow[]>("/asset-ownership/me") });

export function useDeclareOwnership() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ inventoryId, body }: { inventoryId: string; body: AssetOwnershipInput }) =>
      api<AssetOwnershipItem>(`/asset-ownership/me/${inventoryId}`, { method: "PUT", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: OWN }),
  });
}

/** G-08: vendor attaches an ownership / authorisation document (PDF, JPG, PNG). */
export function useAttachOwnershipDoc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ inventoryId, file }: { inventoryId: string; file: File }) => {
      const f = new FormData();
      f.append("file", file);
      return api<AssetOwnershipItem>(`/asset-ownership/me/${inventoryId}/documents`, { form: f });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: OWN }),
  });
}

export const useOwnershipQueue = (
  status?: "declared" | "verified" | "rejected" | undefined,
  enabled = true,
) =>
  useQuery({
    queryKey: [...OWN, "queue", status ?? "all"],
    enabled,
    queryFn: () =>
      api<AssetOwnershipItem[]>(`/asset-ownership${status ? `?status=${status}` : ""}`),
  });

/** One listing's declaration, whatever its status; an empty list = not declared. */
export const useOwnershipOf = (inventoryId: string | undefined) =>
  useQuery({
    queryKey: [...OWN, "one", inventoryId ?? ""],
    enabled: !!inventoryId,
    queryFn: () =>
      api<AssetOwnershipItem[]>(
        `/asset-ownership?inventoryId=${encodeURIComponent(inventoryId ?? "")}`,
      ),
  });

/** F7: live listings with no ownership declaration (approved before the gate). */
export const useUndeclaredOwnership = () =>
  useQuery({
    queryKey: [...OWN, "undeclared"],
    queryFn: () =>
      api<{ inventoryId: string; title: string; city: string; vendorId: string }[]>(
        "/asset-ownership/undeclared",
      ),
  });

export function useVerifyOwnership() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ inventoryId, ...body }: OwnershipVerifyInput & { inventoryId: string }) =>
      api<AssetOwnershipItem>(`/asset-ownership/${inventoryId}/verify`, { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: OWN });
      // The listing review shows the ownership status.
      void qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
      void qc.invalidateQueries({ queryKey: ["verify-case"] });
    },
  });
}
