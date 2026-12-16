import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreativeItem,
  DispatchInput,
  SwoCreateInput,
  SwoItem,
  SwoStatus,
  SwoType,
} from "@oohrena/shared";
import { api } from "./api";

/* ---------- admin / ops ---------- */
const ADMIN = ["admin", "service-work-orders"] as const;

export const useServiceWorkOrders = (status?: SwoStatus) =>
  useQuery({
    queryKey: [...ADMIN, status ?? "all"],
    queryFn: () => api<SwoItem[]>(`/admin/service-work-orders${status ? `?status=${status}` : ""}`),
  });

export const useActivePartnersFor = (type: SwoType | undefined) =>
  useQuery({
    queryKey: [...ADMIN, "partners", type],
    enabled: !!type,
    queryFn: () =>
      api<{ vendorId: string; vendorName: string; applicationId: string }[]>(
        `/admin/service-work-orders/partners?type=${type}`,
      ),
  });

export function useServiceWorkOrderAdmin() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: ADMIN });
  return {
    issue: useMutation({
      mutationFn: (b: SwoCreateInput) => api<SwoItem>("/admin/service-work-orders", { body: b }),
      onSuccess: done,
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api<SwoItem>(`/admin/service-work-orders/${id}/cancel`, { body: { reason } }),
      onSuccess: done,
    }),
    exception: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api<SwoItem>(`/admin/service-work-orders/${id}/creative-exception`, { body: { reason } }),
      onSuccess: done,
    }),
    qc: useMutation({
      mutationFn: ({
        id,
        result,
        note,
        photos,
        acceptedQty,
        rejectedQty,
      }: {
        id: string;
        result: "pass" | "fail" | "partial";
        note?: string | undefined;
        photos: File[];
        acceptedQty?: number | undefined;
        rejectedQty?: number | undefined;
      }) => {
        const f = new FormData();
        f.append("result", result);
        if (note) f.append("note", note);
        if (acceptedQty !== undefined) f.append("acceptedQty", String(acceptedQty));
        if (rejectedQty !== undefined) f.append("rejectedQty", String(rejectedQty));
        for (const p of photos) f.append("photos", p);
        return api<SwoItem>(`/admin/service-work-orders/${id}/qc`, { form: f });
      },
      onSuccess: done,
    }),
    dispatch: useMutation({
      mutationFn: ({ id, ...b }: DispatchInput & { id: string }) =>
        api<SwoItem>(`/admin/service-work-orders/${id}/dispatch`, { body: b }),
      onSuccess: done,
    }),
    delivery: useMutation({
      mutationFn: ({
        id,
        receivedBy,
        damage,
        photos,
      }: {
        id: string;
        receivedBy: string;
        damage?: string | undefined;
        photos: File[];
      }) => {
        const f = new FormData();
        f.append("receivedBy", receivedBy);
        if (damage) f.append("damage", damage);
        for (const p of photos) f.append("photos", p);
        return api<SwoItem>(`/admin/service-work-orders/${id}/delivery`, { form: f });
      },
      onSuccess: done,
    }),
  };
}

/* ---------- partner ---------- */
const MINE = ["vendor", "service-work-orders"] as const;

export const useMyServiceWorkOrders = () =>
  useQuery({ queryKey: MINE, queryFn: () => api<SwoItem[]>("/vendors/me/service-work-orders") });

export const useMyServiceWorkOrder = (id: string | undefined) =>
  useQuery({
    queryKey: [...MINE, id],
    enabled: !!id,
    queryFn: () =>
      api<SwoItem & { creatives: CreativeItem[] }>(`/vendors/me/service-work-orders/${id}`),
  });

function usePartnerStep(path: "accept" | "start" | "complete" | "reject") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason, note }: { id: string; reason?: string; note?: string }) =>
      api<SwoItem>(`/vendors/me/service-work-orders/${id}/${path}`, {
        body: path === "reject" ? { reason } : path === "complete" ? (note ? { note } : {}) : {},
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: MINE }),
  });
}

export function useServiceWorkOrderPartner() {
  return {
    accept: usePartnerStep("accept"),
    reject: usePartnerStep("reject"),
    start: usePartnerStep("start"),
    complete: usePartnerStep("complete"),
  };
}

/* ---------- artwork (P-7) ---------- */
export const useCreatives = (bookingId: string | undefined) =>
  useQuery({
    queryKey: ["creatives", bookingId],
    enabled: !!bookingId,
    queryFn: () => api<CreativeItem[]>(`/creatives?bookingId=${encodeURIComponent(bookingId!)}`),
  });

export function useCreativeActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: ["creatives"] });
  return {
    upload: useMutation({
      mutationFn: ({ bookingId, file }: { bookingId: string; file: File }) => {
        const f = new FormData();
        f.append("bookingId", bookingId);
        f.append("file", file);
        return api<CreativeItem>("/creatives", { form: f });
      },
      onSuccess: done,
    }),
    decide: useMutation({
      mutationFn: ({
        id,
        decision,
        reason,
      }: {
        id: string;
        decision: "approve" | "reject";
        reason?: string | undefined;
      }) =>
        api<CreativeItem>(`/creatives/${id}/decision`, {
          body: { decision, ...(reason ? { reason } : {}) },
        }),
      onSuccess: done,
    }),
  };
}

export const SWO_TONE: Record<SwoStatus, "saffron" | "hold" | "verified" | "danger" | "neutral"> = {
  issued: "saffron",
  accepted: "hold",
  in_progress: "hold",
  completed: "verified",
  rejected: "danger",
  cancelled: "neutral",
};
