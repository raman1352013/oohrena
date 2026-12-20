import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  DailyReportInput,
  DailyReportItem,
  MyDailyReport,
  TaskAction,
  TaskAssignInput,
  TaskCreateInput,
  TaskDetail,
  TaskList,
  TaskView,
} from "@oohrena/shared";
import { api } from "./api";
import type { Fix } from "./location";

/** Priority 2: tasks and daily reports. */
const KEY = ["tasks"] as const;
export type TaskState = "open" | "overdue" | "blocked" | "done" | "any";

export const useTasks = (view: TaskView, state: TaskState = "open", enabled = true) =>
  useQuery({
    queryKey: [...KEY, "list", view, state],
    queryFn: () => api<TaskList>(`/tasks?view=${view}&state=${state}`),
    enabled,
    refetchInterval: 2 * 60_000,
  });
export const useTask = (id: string) =>
  useQuery({ queryKey: [...KEY, id], queryFn: () => api<TaskDetail>(`/tasks/${id}`) });

/** Puts a captured position into a form that goes with photos. */
export function addFix(form: FormData, fix: Fix | null) {
  if (!fix) return;
  form.set("lat", String(fix.lat));
  form.set("lng", String(fix.lng));
  form.set("accuracyM", String(Math.round(fix.accuracyM)));
}

export function useTaskActions() {
  const qc = useQueryClient();
  const onSuccess = (t: TaskDetail | null) => {
    if (t) qc.setQueryData([...KEY, t.taskId], t);
    void qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    void qc.invalidateQueries({ queryKey: ["management"] });
  };
  return {
    create: useMutation({
      mutationFn: (body: TaskCreateInput) => api<TaskDetail>("/tasks", { body }),
      onSuccess,
    }),
    act: useMutation({
      mutationFn: ({
        id,
        ...body
      }: {
        id: string;
        action: TaskAction;
        note?: string | undefined;
        complete?: boolean;
      }) => api<TaskDetail | null>(`/tasks/${id}/action`, { body }),
      onSuccess,
    }),
    assign: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & TaskAssignInput) =>
        api<TaskDetail>(`/tasks/${id}/assign`, { body }),
      onSuccess,
    }),
    due: useMutation({
      mutationFn: ({ id, ...body }: { id: string; dueAt: string; reason: string }) =>
        api<TaskDetail>(`/tasks/${id}/due`, { body }),
      onSuccess,
    }),
    comment: useMutation({
      mutationFn: ({ id, text }: { id: string; text: string }) =>
        api<TaskDetail>(`/tasks/${id}/comments`, { body: { text } }),
      onSuccess,
    }),
    escalate: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api<TaskDetail>(`/tasks/${id}/escalate`, { body: { reason } }),
      onSuccess,
    }),
    evidence: useMutation({
      mutationFn: ({
        id,
        files,
        note,
        fix,
      }: {
        id: string;
        files: File[];
        note: string;
        fix: Fix | null;
      }) => {
        const form = new FormData();
        for (const f of files) form.append("files", f);
        if (note) form.set("note", note);
        addFix(form, fix);
        return api<TaskDetail>(`/tasks/${id}/evidence`, { form });
      },
      onSuccess,
    }),
  };
}

const REPORTS = ["daily-reports"] as const;
export const useMyDailyReport = () =>
  useQuery({
    queryKey: [...REPORTS, "mine"],
    queryFn: () => api<MyDailyReport>("/daily-reports/mine"),
  });
export const useDailyReports = (day: string) =>
  useQuery({
    queryKey: [...REPORTS, day],
    queryFn: () => api<{ day: string; items: DailyReportItem[] }>(`/daily-reports?day=${day}`),
    // 403 = this person has no team; asking again changes nothing.
    retry: false,
  });
export function useSendDailyReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DailyReportInput) =>
      api<{ reportId: string }>("/daily-reports/mine", { method: "PUT", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: REPORTS }),
  });
}
