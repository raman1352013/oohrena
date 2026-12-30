import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MediaRateFilter,
  MediaRateItem,
  MediaRateList,
  MediaRatePriceInput,
  RateDecisionInput,
  RateOfferInput,
} from "@oohrena/shared";
import { api } from "./api";

/** Module 08: versioned rates per media listing. Vendors get their own listings, staff those in their cities. */
const KEY = ["media-rates"] as const;
export const MEDIA_RATE_PAGE = 100;

export const useMediaRates = (f: {
  state?: MediaRateFilter | undefined;
  q?: string | undefined;
  page: number;
}) =>
  useQuery({
    queryKey: [...KEY, "list", f.state ?? "all", f.q ?? "", f.page],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(f.page), pageSize: String(MEDIA_RATE_PAGE) });
      if (f.state) p.set("state", f.state);
      if (f.q) p.set("q", f.q);
      return api<MediaRateList>(`/media-rates?${p}`);
    },
    placeholderData: (prev) => prev,
  });

export const useMediaRate = (inventoryId: string) =>
  useQuery({
    queryKey: [...KEY, "one", inventoryId],
    queryFn: () => api<MediaRateItem>(`/media-rates/${inventoryId}`),
  });

function useRateAction<T extends object>(path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: T }) =>
      api<MediaRateItem>(`/media-rates/${id}${path}`, { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ["management"] });
      // Open inquiries show the approved rate of each site.
      void qc.invalidateQueries({ queryKey: ["admin", "lead"] });
    },
  });
}
/** `vendorRate` is sent by the vendor only; OOHRENA starts from the rate on the listing. */
export type NewRate = {
  vendorRate?: number;
  validFrom: string;
  validUntil: string;
  note?: string;
};
export const useNewMediaRate = () => useRateAction<NewRate>("");
export const useMediaRateOffer = () => useRateAction<RateOfferInput>("/offers");
export const usePriceMediaRate = () => useRateAction<MediaRatePriceInput>("/price");
export const useDecideMediaRate = () => useRateAction<RateDecisionInput>("/decision");
