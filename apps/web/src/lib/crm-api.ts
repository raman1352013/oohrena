import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AppointmentInput,
  AppointmentItem,
  InquiryFromLeadInput,
  RegisterVendorFromLeadInput,
  SalesConsentInput,
  SalesLeadCreateInput,
  SalesLeadDetail,
  SalesLeadItem,
  SalesLeadKind,
  SalesLeadUpdateInput,
  SalesReport,
  SalesStages,
  VisitOutcome,
} from "@oohrena/shared";
import { api } from "./api";
import type { Fix } from "./location";
import { addFix } from "./tasks-api";

/** Priority 2: sales leads, appointments, visits and the conversion report. */
const KEY = ["crm"] as const;

export const useSalesStages = () =>
  useQuery({
    queryKey: [...KEY, "stages"],
    queryFn: () => api<SalesStages>("/crm/stages"),
    staleTime: 5 * 60_000,
  });
export const useSalesLeads = (
  q: { view: "mine" | "all"; due?: "late" | "today" | undefined },
  enabled = true,
) =>
  useQuery({
    queryKey: [...KEY, "leads", q.view, q.due ?? ""],
    queryFn: () => api<SalesLeadItem[]>(`/crm/leads?view=${q.view}${q.due ? `&due=${q.due}` : ""}`),
    enabled,
  });
export const useSalesLead = (id: string) =>
  useQuery({
    queryKey: [...KEY, "lead", id],
    queryFn: () => api<SalesLeadDetail>(`/crm/leads/${id}`),
  });
export const useAppointments = (
  view: "mine" | "all",
  when: "upcoming" | "past" | "all" = "upcoming",
  enabled = true,
) =>
  useQuery({
    queryKey: [...KEY, "appointments", view, when],
    queryFn: () => api<AppointmentItem[]>(`/crm/appointments?view=${view}&when=${when}`),
    enabled,
  });
export const useSalesReport = (q: { from: string; to: string; kind?: SalesLeadKind | undefined }) =>
  useQuery({
    queryKey: [...KEY, "report", q],
    queryFn: () =>
      api<SalesReport>(`/crm/report?from=${q.from}&to=${q.to}${q.kind ? `&kind=${q.kind}` : ""}`),
    enabled: q.from <= q.to,
  });

export type VisitForm = {
  outcome: VisitOutcome;
  metWith: string;
  notes: string;
  photos: File[];
  fix: Fix | null;
};
export type Invite = { inviteSent: boolean; devInviteLink?: string };

export function useSalesActions(id: string) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ queryKey: ["management"] });
  };
  const onSuccess = (l: SalesLeadDetail) => {
    qc.setQueryData([...KEY, "lead", l.salesLeadId], l);
    void qc.invalidateQueries({ queryKey: [...KEY, "leads"] });
    void qc.invalidateQueries({ queryKey: [...KEY, "appointments"] });
  };
  const base = `/crm/leads/${id}`;
  const post =
    <T extends object>(path: string) =>
    (body: T) =>
      api<SalesLeadDetail>(`${base}${path}`, { body });
  return {
    edit: useMutation({
      mutationFn: (body: SalesLeadUpdateInput) =>
        api<SalesLeadDetail>(base, { method: "PATCH", body }),
      onSuccess,
    }),
    stage: useMutation({ mutationFn: post<{ stage: string; note?: string }>("/stage"), onSuccess }),
    assign: useMutation({
      mutationFn: post<{ ownerId: string; reason: string }>("/assign"),
      onSuccess: refresh,
    }),
    lost: useMutation({ mutationFn: post<{ reason: string }>("/lost"), onSuccess }),
    reopen: useMutation({ mutationFn: post<{ reason: string }>("/reopen"), onSuccess }),
    note: useMutation({ mutationFn: post<{ text: string }>("/notes"), onSuccess }),
    followUp: useMutation({
      mutationFn: post<{ dueAt: string; note: string }>("/follow-ups"),
      onSuccess,
    }),
    followUpDone: useMutation({
      mutationFn: ({
        followUpId,
        ...body
      }: {
        followUpId: string;
        outcome: string;
        next: { dueAt: string; note: string } | null;
      }) => api<SalesLeadDetail>(`${base}/follow-ups/${followUpId}/done`, { body }),
      onSuccess,
    }),
    consent: useMutation({ mutationFn: post<SalesConsentInput>("/consent"), onSuccess }),
    appointment: useMutation({ mutationFn: post<AppointmentInput>("/appointments"), onSuccess }),
    register: useMutation({
      mutationFn: (body: RegisterVendorFromLeadInput) =>
        api<{ vendorId: string; lead: SalesLeadDetail } & Invite>(`${base}/register-vendor`, {
          body,
        }),
      onSuccess: refresh,
    }),
    invite: useMutation({ mutationFn: () => api<Invite>(`${base}/invite`, { body: {} }) }),
    kycDocument: useMutation({
      mutationFn: ({ type, file }: { type: string; file: File }) => {
        const form = new FormData();
        form.set("type", type);
        form.set("file", file);
        return api<{ type: string; uploaded: string[] }>(`${base}/kyc-documents`, { form });
      },
      onSuccess: refresh,
    }),
    inquiry: useMutation({
      mutationFn: (body: InquiryFromLeadInput) =>
        api<{ leadId: string; lead: SalesLeadDetail }>(`${base}/inquiry`, { body }),
      onSuccess: refresh,
    }),
    /** With an appointment: its result. Without one: a walk-in visit. */
    visit: useMutation({
      mutationFn: ({ appointmentId, ...v }: VisitForm & { appointmentId: string | null }) => {
        const form = new FormData();
        form.set("outcome", v.outcome);
        form.set("metWith", v.metWith);
        form.set("notes", v.notes);
        for (const p of v.photos) form.append("photos", p);
        addFix(form, v.fix);
        return api<unknown>(
          appointmentId ? `/crm/appointments/${appointmentId}/visit` : `${base}/visits`,
          { form },
        );
      },
      onSuccess: refresh,
    }),
  };
}

export function useAddSalesLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SalesLeadCreateInput) => api<SalesLeadDetail>("/crm/leads", { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useAppointmentActions() {
  const qc = useQueryClient();
  const onSuccess = () => void qc.invalidateQueries({ queryKey: KEY });
  return {
    move: useMutation({
      mutationFn: ({ id, ...body }: { id: string; at: string; reason: string }) =>
        api<AppointmentItem>(`/crm/appointments/${id}/reschedule`, { body }),
      onSuccess,
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api(`/crm/appointments/${id}/cancel`, { body: { reason } }),
      onSuccess,
    }),
  };
}
