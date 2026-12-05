import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ExternalBookingItem, ExternalBookingStatus } from "@oohrena/shared";
import { api, assetUrl } from "@/lib/api";

const KEY = ["vendor", "external-bookings"] as const;

export type ExternalBookingForm = {
  inventoryId: string;
  clientName: string;
  campaignName?: string | undefined;
  from: string;
  to: string;
  qty?: number | undefined;
  amount?: number | undefined;
  notes?: string | undefined;
};

export const useExternalBookings = (status?: ExternalBookingStatus | undefined) =>
  useQuery({
    queryKey: [...KEY, status ?? "all"],
    queryFn: () =>
      api<ExternalBookingItem[]>(
        `/vendors/me/external-bookings${status ? `?status=${status}` : ""}`,
      ),
  });

/** CSV of the vendor's own records (the API logs the export). */
export const externalBookingsCsvUrl = () =>
  assetUrl("/api/v1/vendors/me/external-bookings?format=csv");

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: KEY });
    // The booking blocks marketplace dates, so every calendar view must refresh too.
    void qc.invalidateQueries({ queryKey: ["owner-calendar"] });
    void qc.invalidateQueries({ queryKey: ["calendar"] });
  };
}

export function useCreateExternalBooking() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: (b: ExternalBookingForm) =>
      api<ExternalBookingItem>("/vendors/me/external-bookings", { body: b }),
    onSuccess: done,
  });
}

export function useUpdateExternalBooking() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      ...b
    }: Omit<ExternalBookingForm, "inventoryId"> & { id: string; reason: string }) =>
      api<ExternalBookingItem>(`/vendors/me/external-bookings/${id}`, { method: "PATCH", body: b }),
    onSuccess: done,
  });
}

export function useCancelExternalBooking() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api<ExternalBookingItem>(`/vendors/me/external-bookings/${id}/cancel`, { body: { reason } }),
    onSuccess: done,
  });
}
