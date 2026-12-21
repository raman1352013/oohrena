import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  TicketAction,
  TicketAssignInput,
  TicketAssignees,
  TicketCreateInput,
  TicketDetail,
  TicketList,
  TicketSlaReport,
  TicketView,
} from "@oohrena/shared";
import { api, assetUrl } from "./api";

/** P3B-3 support tickets: vendors, advertisers and employees raise them; OOHRENA works them. */
const KEY = ["support"] as const;
export type TicketState = "open" | "past_sla" | "resolved" | "closed" | "any";

export const useTickets = (view: TicketView, state: TicketState = "open", enabled = true) =>
  useQuery({
    queryKey: [...KEY, "list", view, state],
    queryFn: () => api<TicketList>(`/support/tickets?view=${view}&state=${state}`),
    enabled,
    refetchInterval: 2 * 60_000,
  });
export const useTicket = (id: string) =>
  useQuery({
    queryKey: [...KEY, "one", id],
    queryFn: () => api<TicketDetail>(`/support/tickets/${id}`),
  });
export const useTicketAssignees = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, "assignees"],
    queryFn: () => api<TicketAssignees>("/support/assignees"),
    enabled,
  });
export const useTicketSla = (from: string, to: string) =>
  useQuery({
    queryKey: [...KEY, "sla", from, to],
    queryFn: () => api<TicketSlaReport>(`/support/sla?from=${from}&to=${to}`),
  });
export const ticketFileUrl = (ticketId: string, fileId: string) =>
  assetUrl(`/api/v1/support/tickets/${ticketId}/files/${fileId}`);

export function useTicketActions() {
  const qc = useQueryClient();
  const onSuccess = (t: TicketDetail) => {
    qc.setQueryData([...KEY, "one", t.ticketId], t);
    void qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    void qc.invalidateQueries({ queryKey: [...KEY, "sla"] });
    void qc.invalidateQueries({ queryKey: ["management"] });
  };
  /** A message with optional files (multipart). */
  const write = (id: string, text: string, internal: boolean, files: File[]) => {
    const form = new FormData();
    form.set("text", text);
    form.set("internal", String(internal));
    for (const f of files) form.append("files", f);
    return api<TicketDetail>(`/support/tickets/${id}/messages`, { form });
  };
  return {
    create: useMutation({
      mutationFn: async ({ files, ...body }: TicketCreateInput & { files: File[] }) => {
        const t = await api<TicketDetail>("/support/tickets", { body });
        return files.length ? write(t.ticketId, "Files", false, files) : t;
      },
      onSuccess,
    }),
    assign: useMutation({
      mutationFn: ({ id, ...body }: TicketAssignInput & { id: string }) =>
        api<TicketDetail>(`/support/tickets/${id}/assign`, { body }),
      onSuccess,
    }),
    act: useMutation({
      mutationFn: ({
        id,
        ...body
      }: {
        id: string;
        action: TicketAction;
        note?: string | undefined;
      }) => api<TicketDetail>(`/support/tickets/${id}/action`, { body }),
      onSuccess,
    }),
    message: useMutation({
      mutationFn: ({
        id,
        text,
        internal,
        files,
      }: {
        id: string;
        text: string;
        internal: boolean;
        files: File[];
      }) => write(id, text, internal, files),
      onSuccess,
    }),
  };
}
