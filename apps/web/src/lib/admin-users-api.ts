import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateStaffUserInput, Role } from "@oohrena/shared";
import { api } from "./api";

export type PendingStaffAction = {
  type: "role_change" | "suspend" | "reactivate" | "exit";
  exit?: { lastDay: string; reason: string; handoverTo: string | null } | null;
  targetRole?: Role | null;
  targetCityIds?: string[] | null;
  reason: string;
  proposedBy: string;
  proposedAt: string;
};

export type AdminUserItem = {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  status: "active" | "pending" | "suspended";
  orgId: string | null;
  twoFactorEnabled?: boolean;
  emailVerified?: boolean;
  mobileVerified?: boolean;
  isStaff?: boolean;
  /** Cities a staff member is limited to; null = every city. */
  cityIds?: string[] | null;
  pendingAction?: PendingStaffAction | null;
  lastLoginAt: string | null;
  createdAt: string;
};

export type UserSessionItem = {
  sessionId: string;
  issuedAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string | null;
  device: string | null;
  current: boolean;
};

export type SystemOverviewData = {
  running: {
    commit: string | null;
    startedAt: string;
    storage: "s3" | "mongo" | "disk";
    environment: string;
  };
  email: {
    configured: boolean;
    smtpHost: string | null;
    from: string;
    linksOpen: string;
    lastSent: { event: string; at: string } | null;
    lastFailed: { event: string; at: string; error: string | null } | null;
  };
  deployments: Array<{ _id: string; type: "deploy"; detail: Record<string, unknown>; at: string }>;
  backups: Array<{
    _id: string;
    type: "backup" | "restore";
    detail: Record<string, unknown>;
    at: string;
  }>;
  errorCount: number;
  recentErrors: Array<{ _id: string; type: "error"; detail: Record<string, unknown>; at: string }>;
};

export function useAdminUsers(
  params: { role?: Role | undefined; q?: string | undefined; page?: number | undefined } = {},
  enabled = true,
) {
  const sp = new URLSearchParams();
  if (params.role) sp.set("role", params.role);
  if (params.q) sp.set("q", params.q);
  if (params.page) sp.set("page", String(params.page));
  // #14: load the whole list the table pages through (the API caps a page at 100).
  sp.set("pageSize", "100");
  const query = `?${sp.toString()}`;

  return useQuery({
    queryKey: ["admin", "users", params],
    enabled,
    queryFn: () =>
      api<{ items: AdminUserItem[]; total: number; page: number; pageSize: number }>(
        `/admin/users${query}`,
      ),
  });
}

export function useCreateStaffUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateStaffUserInput) =>
      api<{ user: AdminUserItem; inviteSent: boolean; devInviteLink?: string }>("/admin/users", {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export function useApproveStaffAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason?: string | undefined }) =>
      api<{ ok: boolean; role?: Role; status?: string }>(`/admin/users/${userId}/approve-action`, {
        method: "POST",
        body: { reason },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export function useRejectStaffAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason: string }) =>
      api<{ ok: boolean; rejected: boolean }>(`/admin/users/${userId}/reject-action`, {
        method: "POST",
        body: { reason },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export function useSuspendUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason: string }) =>
      api<{ ok: boolean; status: string }>(`/admin/users/${userId}/suspend`, { body: { reason } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export function useReactivateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      api<{ ok: boolean; status: string }>(`/admin/users/${userId}/reactivate`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export function useUserSessions(userId: string | null) {
  return useQuery({
    queryKey: ["admin", "users", userId, "sessions"],
    queryFn: () => (userId ? api<UserSessionItem[]>(`/admin/users/${userId}/sessions`) : null),
    enabled: !!userId,
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, sessionId }: { userId: string; sessionId: string }) =>
      api<{ ok: boolean }>(`/admin/users/${userId}/sessions/${sessionId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

/** Limits a staff member to some cities, or opens every city (null). Works on their next request. */
export function useAssignUserCities() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      ...body
    }: {
      userId: string;
      cityIds: string[] | null;
      reason: string;
    }) =>
      api<AdminUserItem & { leftBehind: { tasks: number; leads: number } }>(
        `/admin/users/${userId}/cities`,
        { method: "PUT", body },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
      void qc.invalidateQueries({ queryKey: ["admin", "cities"] });
    },
  });
}

type RoleAssign = { role: Role; reason: string; cityIds?: string[] | null | undefined };
export function useAssignUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, ...body }: { userId: string } & RoleAssign) =>
      api<AdminUserItem & { pending?: boolean }>(`/admin/users/${userId}/role`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export type MissingFile = {
  fileId: string;
  kind: string;
  storage: string;
  vendorId: string | null;
  ownerUserId: string;
  uploadedAt: string;
};

/** Runs only when asked: checks every stored file's bytes on the server. */
export function useMissingFiles(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "system", "missing-files"],
    enabled,
    queryFn: () => api<{ checked: number; missing: MissingFile[] }>("/admin/system/missing-files"),
  });
}

export function useSystemOverview() {
  return useQuery({
    queryKey: ["admin", "system", "overview"],
    queryFn: () => api<SystemOverviewData>("/admin/system/overview"),
  });
}

/** Sends a test email to the signed-in admin's own address; the answer is the mail provider's. */
export function useSendTestEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ to: string; sent: boolean; error: string | null }>("/admin/system/test-email", {
        body: {},
      }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["admin", "system", "overview"] }),
  });
}

/** A user's name for admin screens; falls back to the ID while loading or if not found. */
export const useUserName = (id: string | null | undefined) =>
  useQuery({
    queryKey: ["admin", "user-name", id],
    enabled: !!id && /^USR-\d+$/.test(id),
    staleTime: 10 * 60_000,
    queryFn: () =>
      api<Record<string, { name: string; role: string }>>(
        `/admin/users/names?ids=${encodeURIComponent(id!)}`,
      ).then((m) => m[id!]?.name ?? null),
  });

/** Central Admin gives a staff member a one-time temporary password; the answer is the only place it is shown. */
export function useResetUserPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason?: string | undefined }) =>
      api<{
        userId: string;
        temporaryPassword: string;
        mustChangePassword: true;
        sessionsEnded: number;
      }>(`/admin/users/${userId}/reset-password`, { body: reason ? { reason } : {} }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}
