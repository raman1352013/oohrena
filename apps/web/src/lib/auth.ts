import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ROLE_LABELS,
  can,
  type LoginInput,
  type Permission,
  type RegisterClientInput,
  type RegisterVendorInput,
  type Role,
  type SessionUser,
} from "@oohrena/shared";
import { api, ApiError } from "./api";
import { setCityFilter } from "./city-filter";

export const SESSION_KEY = ["session"] as const;

/** Where each role lands after signing in. */
export const ROLE_HOME: Record<Role, "/admin" | "/client" | "/vendor" | "/finance" | "/partner"> = {
  admin: "/admin",
  client: "/client",
  vendor: "/vendor",
  finance: "/finance",
  growth_partner: "/partner",
  verifier: "/admin",
  ops: "/admin",
  auditor: "/admin",
  founder: "/admin",
  director: "/admin",
  city_manager: "/admin",
  field_executive: "/admin",
};

/** Everyone who works in the admin workspace. The menu shows only the sections their role may open. */
export const ADMIN_SIDE_ROLES = [
  "founder",
  "director",
  "admin",
  "city_manager",
  "field_executive",
  "verifier",
  "ops",
  "auditor",
] as const satisfies readonly Role[];
export const isAdminSide = (role: Role) => (ADMIN_SIDE_ROLES as readonly Role[]).includes(role);

/**
 * Which signed-in roles may open each workspace. The API enforces access on every endpoint;
 * this only decides what the browser shows.
 */
export const ROUTE_ROLES: { prefix: string; roles: readonly Role[] }[] = [
  { prefix: "/admin", roles: ADMIN_SIDE_ROLES },
  { prefix: "/client", roles: ["client"] },
  { prefix: "/vendor", roles: ["vendor"] },
  { prefix: "/finance", roles: ["finance"] },
  { prefix: "/partner", roles: ["growth_partner"] },
  {
    prefix: "/reports",
    roles: [...ADMIN_SIDE_ROLES, "finance", "client", "vendor", "growth_partner"],
  },
  { prefix: "/print", roles: ["admin", "founder", "director", "finance", "client"] },
  {
    prefix: "/account",
    roles: [...ADMIN_SIDE_ROLES, "finance", "client", "vendor", "growth_partner"],
  },
];
/** Only same-app paths are accepted as a post-login destination, and none of the pages for people who aren't signed in. */
export const safeRedirect = (v: unknown) =>
  typeof v === "string" &&
  /^\/(?!\/)/.test(v) &&
  !/^\/(login|register|forgot-password|reset-password)\b/.test(v)
    ? v
    : undefined;

export const PUBLIC_PATHS = [
  "/",
  "/marketplace",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/terms",
  "/confidentiality",
];

/** Pages anyone may open. Every other page needs a signed-in user (deny by default). */
export const isPublicPath = (path: string) => {
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return PUBLIC_PATHS.includes(p) || p.startsWith("/v/");
};

export function rolesFor(path: string) {
  return (
    ROUTE_ROLES.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`))?.roles ?? null
  );
}

export const ROLE_LABEL = ROLE_LABELS;

export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: async () => {
      try {
        return (await api<{ user: SessionUser }>("/auth/me")).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
  });
}

export const useCurrentUser = useSession;

/** May the signed-in person do this? Only decides what to show; the API checks every call. */
export function useCan(permission: Permission) {
  const role = useSession().data?.role;
  return !!role && can(role, permission);
}

type AuthResult = {
  user?: SessionUser;
  status?: "2FA_REQUIRED" | "2FA_SETUP_REQUIRED";
  challengeToken?: string;
  email?: string;
};

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api<AuthResult>("/auth/login", { body: input }),
    onSuccess: (r) => {
      if (r.user) qc.setQueryData(SESSION_KEY, r.user);
    },
  });
}

export function useLogin2FA() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { challengeToken: string; code: string }) =>
      api<{ user: SessionUser }>("/auth/2fa/login", { body: input }),
    onSuccess: (r) => {
      if (r.user) qc.setQueryData(SESSION_KEY, r.user);
    },
  });
}

export function useRegisterClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterClientInput) =>
      api<{ user: SessionUser }>("/auth/register", { body: input }),
    onSuccess: (r) => qc.setQueryData(SESSION_KEY, r.user),
  });
}

export function useRegisterVendor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterVendorInput) =>
      api<{ user: SessionUser; vendorId: string }>("/vendors/register", { body: input }),
    onSuccess: (r) => qc.setQueryData(SESSION_KEY, r.user),
  });
}

function clearSession(qc: ReturnType<typeof useQueryClient>) {
  setCityFilter(null);
  qc.setQueryData(SESSION_KEY, null);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
}

/** Ends this session, or every session of the account on every device. */
export function useLogout({ everywhere = false }: { everywhere?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ ok: true }>(everywhere ? "/auth/logout-all" : "/auth/logout", {
        method: "POST",
        body: {},
      }),
    // Clear local state once the server has ended the session (or it had already expired). If the server
    // refused (e.g. a blocked origin), keep it: pretending to be signed out while the cookie lives on
    // made the login page sign the user straight back in.
    onSuccess: () => clearSession(qc),
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) clearSession(qc);
    },
  });
}

/* ---------- Two-factor authentication (Module 10) ---------- */

export type TwoFactorSetupData = { uri: string; qrDataUrl: string; recoveryCodes: string[] };

/** First sign-in of a role that must use 2FA: enrol with the login challenge, then a session starts. */
export function useEnroll2FA() {
  const qc = useQueryClient();
  return {
    start: useMutation({
      mutationFn: (challengeToken: string) =>
        api<TwoFactorSetupData>("/auth/2fa/enroll/start", { body: { challengeToken } }),
    }),
    verify: useMutation({
      mutationFn: (input: { challengeToken: string; code: string }) =>
        api<{ user: SessionUser }>("/auth/2fa/enroll/verify", { body: input }),
      onSuccess: (r) => qc.setQueryData(SESSION_KEY, r.user),
    }),
  };
}

/** Signed-in user turns 2FA on or off from the Account page. */
export function useTwoFactor() {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: SESSION_KEY });
  return {
    setup: useMutation({
      mutationFn: () => api<TwoFactorSetupData>("/auth/2fa/setup", { body: {} }),
    }),
    verify: useMutation({
      mutationFn: (token: string) => api<{ ok: boolean }>("/auth/2fa/verify", { body: { token } }),
      onSuccess: refresh,
    }),
    disable: useMutation({
      mutationFn: (input: { password: string; code: string }) =>
        api<{ ok: boolean }>("/auth/2fa/disable", { body: input }),
      onSuccess: refresh,
    }),
  };
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      api<{ message: string }>("/auth/change-password", { body: input }),
  });
}
