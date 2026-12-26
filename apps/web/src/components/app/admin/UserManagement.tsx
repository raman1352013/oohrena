import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import {
  CREATABLE_STAFF_ROLES,
  ROLE_LABELS,
  isCentralRole,
  isCityBoundRole,
  STAFF_ROLES,
  isStaffRole,
  mayResetPasswordOf,
  staffCityProblem,
  tidyName,
  type CreatableStaffRole,
  type Role,
} from "@oohrena/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Btn, Empty, KCard, Loading, Notice, Pill, btnClass } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ask } from "@/components/app/ask";
import { Field, FormError } from "@/components/app/AuthShell";
import { fmtDate, fmtDay, selectCls } from "@/lib/format";
import { useCan, useSession } from "@/lib/auth";
import { useMyCities } from "@/lib/management-api";
import {
  useAdminUsers,
  useAssignUserCities,
  useAssignUserRole,
  useCreateStaffUser,
  useApproveStaffAction,
  useRejectStaffAction,
  useReactivateUser,
  useResetUserPassword,
  useRevokeSession,
  useSuspendUser,
  useUserSessions,
  type AdminUserItem,
} from "@/lib/admin-users-api";

const ROLES = Object.keys(ROLE_LABELS) as Role[];

const ROLE_TONE: Partial<Record<Role, "danger" | "verified" | "hold" | "navy" | "saffron">> = {
  founder: "danger",
  director: "danger",
  admin: "danger",
  finance: "verified",
  growth_partner: "hold",
  city_manager: "navy",
  verifier: "navy",
  ops: "saffron",
  field_executive: "saffron",
};
const roleTone = (r: Role) => ROLE_TONE[r] ?? "neutral";
const statusTone = (s: AdminUserItem["status"]) =>
  s === "active" ? "verified" : s === "suspended" ? "danger" : "hold";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function UserManagement({ show }: { show?: string | undefined } = {}) {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useAdminUsers({ q: search || undefined });
  const suspend = useSuspendUser();
  const reactivate = useReactivateUser();
  const approveAction = useApproveStaffAction();
  const rejectAction = useRejectStaffAction();
  const [creating, setCreating] = useState(false);
  const [sessionsFor, setSessionsFor] = useState<AdminUserItem | null>(null);
  const [roleFor, setRoleFor] = useState<AdminUserItem | null>(null);
  const [citiesFor, setCitiesFor] = useState<AdminUserItem | null>(null);
  const [tempPassword, setTempPassword] = useState<{
    user: AdminUserItem;
    password: string;
    issuedAt: Date;
  } | null>(null);
  const resetPassword = useResetUserPassword();
  const me = useSession().data?.userId;
  const cityName = useCityNames();
  const manage = useCan("users.manage");
  const assignCities = useCan("users.cities.assign");
  const canResetPassword = useCan("users.password.reset");

  async function resetPasswordOf(u: AdminUserItem) {
    const r = await ask({
      title: `Reset password · ${tidyName(u.fullName)}`,
      action: "Reset password",
      danger: true,
      required: false,
      label: "Reason (optional)",
      body: "They are signed out everywhere and must choose a new password at their next sign-in.",
    });
    if (!r) return;
    resetPassword.mutate(
      { userId: u.userId, reason: r.reason || undefined },
      {
        onSuccess: (out) =>
          setTempPassword({ user: u, password: out.temporaryPassword, issuedAt: new Date() }),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  async function suspendUser(u: AdminUserItem) {
    const r = await ask({
      title: `Suspend ${u.fullName}`,
      action: "Suspend",
      danger: true,
      body: "They are signed out everywhere.",
    });
    if (r)
      suspend.mutate(
        { userId: u.userId, reason: r.reason },
        { onError: (e) => toast.error(e.message) },
      );
  }

  const rows = data?.items ?? [];
  const columns: ColumnDef<AdminUserItem>[] = [
    {
      id: "user",
      header: "User",
      accessorFn: (u) => `${u.fullName} ${u.userId} ${u.email} ${u.orgId ?? ""}`,
      sortValue: (u) => u.fullName,
      sortable: true,
      cell: (u) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{tidyName(u.fullName)}</span>
            {u.twoFactorEnabled && <Pill tone="verified">2FA</Pill>}
          </div>
          <div className="text-[12px] text-mute mt-0.5 truncate">
            <span className="font-mono">{u.userId}</span> · {u.email}
            {u.orgId && ` · ${u.orgId}`}
          </div>
          {u.pendingAction && (
            <div className="flex flex-wrap items-center gap-2 mt-2 pt-1.5 border-t border-line/50">
              <Pill tone="hold">
                Pending{" "}
                {u.pendingAction.type === "role_change"
                  ? `role → ${ROLE_LABELS[u.pendingAction.targetRole!]}`
                  : u.pendingAction.type === "exit"
                    ? `exit on ${fmtDay(u.pendingAction.exit?.lastDay)}`
                    : u.pendingAction.type}
              </Pill>
              {u.pendingAction.targetCityIds && (
                <span className="text-[11px] text-mute">
                  {u.pendingAction.targetCityIds.map(cityName).join(", ")}
                </span>
              )}
              <span className="text-[11px] text-mute">Reason: {u.pendingAction.reason}</span>
              <Btn
                needs="users.approve"
                size="sm"
                variant="primary"
                className="h-7 px-2 text-[11px]"
                disabled={approveAction.isPending || u.pendingAction.proposedBy === me}
                onClick={async () => {
                  const conf = await ask({
                    title: `Approve ${u.pendingAction!.type} for ${u.fullName}`,
                    action: "Approve",
                    body: `Proposed reason: ${u.pendingAction!.reason}`,
                  });
                  if (conf)
                    approveAction.mutate(
                      { userId: u.userId, reason: conf.reason || undefined },
                      { onError: (e) => toast.error(e.message) },
                    );
                }}
              >
                Approve
              </Btn>
              <Btn
                needs="users.approve"
                size="sm"
                variant="danger"
                className="h-7 px-2 text-[11px]"
                disabled={rejectAction.isPending}
                onClick={async () => {
                  const rej = await ask({
                    title: `Reject ${u.pendingAction!.type} for ${u.fullName}`,
                    action: "Reject",
                    danger: true,
                    body: "Give a reason for rejection.",
                  });
                  if (rej)
                    rejectAction.mutate(
                      { userId: u.userId, reason: rej.reason },
                      { onError: (e) => toast.error(e.message) },
                    );
                }}
              >
                Reject
              </Btn>
            </div>
          )}
        </div>
      ),
    },
    {
      id: "role",
      header: "Role",
      accessorKey: "role",
      sortable: true,
      filterable: true,
      filterOptions: ROLES.map((r) => ({ label: ROLE_LABELS[r], value: r })),
      cell: (u) => <Pill tone={roleTone(u.role)}>{ROLE_LABELS[u.role]}</Pill>,
    },
    {
      id: "cities",
      header: "Cities",
      accessorFn: (u) => (u.cityIds ?? []).map(cityName).join(", "),
      sortable: true,
      className: "text-[12px] max-w-48",
      cell: (u) =>
        !isStaffRole(u.role) ? (
          <span className="text-mute">—</span>
        ) : u.cityIds ? (
          u.cityIds.length ? (
            u.cityIds.map(cityName).join(", ")
          ) : (
            <Pill tone="danger">No city</Pill>
          )
        ) : (
          "All"
        ),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Active", value: "active" },
        { label: "Suspended", value: "suspended" },
        { label: "Pending", value: "pending" },
      ],
      cell: (u) => <Pill tone={statusTone(u.status)}>{u.status}</Pill>,
    },
    {
      id: "lastLoginAt",
      header: "Last sign-in",
      accessorKey: "lastLoginAt",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (u) => (u.lastLoginAt ? fmtDate(u.lastLoginAt) : "Never"),
    },
    {
      id: "actions",
      header: "",
      cell: (u) => {
        const staff = isStaffRole(u.role);
        const items = [
          { label: "Role", show: manage, run: () => setRoleFor(u) },
          {
            label: "Cities",
            show: assignCities && staff && !isCentralRole(u.role) && u.userId !== me,
            run: () => setCitiesFor(u),
          },
          { label: "Sessions", show: manage, run: () => setSessionsFor(u) },
          {
            label: "Reset password",
            show:
              canResetPassword &&
              u.userId !== me &&
              u.status !== "suspended" &&
              mayResetPasswordOf(u.role),
            run: () => void resetPasswordOf(u),
          },
          {
            label: "Suspend",
            show: manage && u.status === "active",
            run: () => void suspendUser(u),
          },
          {
            label: "Reactivate",
            show: manage && u.status !== "active",
            run: () =>
              reactivate.mutate(u.userId, { onError: (e: Error) => toast.error(e.message) }),
          },
        ].filter((i) => i.show);
        if (!items.length) return null;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Manage ${u.fullName}`}
              className={btnClass({ variant: "secondary", size: "sm" })}
            >
              Manage
              <ChevronDown size={14} aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {items.map((i) => (
                <DropdownMenuItem
                  key={i.label}
                  onClick={i.run}
                  className={i.label === "Suspend" ? "text-destructive" : undefined}
                >
                  {i.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <KCard
        title={`Users · ${data?.total ?? 0}${data && data.total > rows.length ? ` (showing ${rows.length})` : ""}`}
        bodyClass="p-4"
      >
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(u) => u.userId}
          loading={isLoading}
          startFilters={
            show === "staff"
              ? {
                  role: { label: "Staff", values: STAFF_ROLES },
                  status: { label: "Active", values: ["active"] },
                }
              : undefined
          }
          emptyTitle="No users"
          searchPlaceholder="Search name, email, mobile..."
          onSearchChange={setSearch}
          actions={
            <Btn needs="users.manage" onClick={() => setCreating(true)}>
              Add staff
            </Btn>
          }
          exportable
          exportFilename="users.csv"
        />
      </KCard>

      <CreateStaffDialog open={creating} onClose={() => setCreating(false)} />
      {sessionsFor && <SessionsDialog user={sessionsFor} onClose={() => setSessionsFor(null)} />}
      {roleFor && <RoleDialog user={roleFor} onClose={() => setRoleFor(null)} />}
      {citiesFor && <CitiesDialog user={citiesFor} onClose={() => setCitiesFor(null)} />}
      {tempPassword && (
        <TemporaryPasswordDialog
          user={tempPassword.user}
          password={tempPassword.password}
          issuedAt={tempPassword.issuedAt}
          onClose={() => setTempPassword(null)}
        />
      )}
    </div>
  );
}

/** The temporary password exists only in this dialog: closing it forgets it, and the server keeps only a hash. */
function TemporaryPasswordDialog({
  user,
  password,
  issuedAt,
  onClose,
}: {
  user: AdminUserItem;
  password: string;
  issuedAt: Date;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy. Select the password and copy it.");
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Temporary password · {tidyName(user.fullName)}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <Notice tone="hold">
            Shown only once. {user.email} must choose a new password at the next sign-in.
          </Notice>
          <p className="text-[13px] text-mute">
            Issued{" "}
            {issuedAt.toLocaleTimeString("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" })}
            . Another reset replaces this password, so share only the latest one. Spaces before or
            after it are ignored at sign-in.
          </p>
          <div className="flex items-center gap-2">
            <input
              id="temp-password"
              aria-label="Temporary password"
              readOnly
              value={password}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-lg border border-line bg-muted px-3 py-2 font-mono text-[15px] tracking-wide text-ink"
            />
            <Btn variant="secondary" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy"}
            </Btn>
          </div>
          <div className="flex justify-end">
            <Btn onClick={onClose}>Done</Btn>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "CTY-000002" → "Jhansi". */
function useCityNames() {
  const cities = useMyCities().data;
  return (id: string) => cities?.find((c) => c.cityId === id)?.city ?? id;
}

/** null = every city. City Managers and Field Executives always need at least one; HQ roles always have all. */
export function CityPicker({
  role,
  value,
  onChange,
}: {
  role: Role;
  value: string[] | null;
  onChange: (v: string[] | null) => void;
}) {
  const cities = useMyCities();
  if (!isStaffRole(role) || isCentralRole(role)) return null;
  const bound = isCityBoundRole(role);
  const limited = bound || value !== null;
  return (
    <fieldset className="space-y-2 text-[13px] text-ink">
      <legend className="mb-1.5">
        Cities{" "}
        {bound && (
          <span aria-hidden className="text-destructive">
            *
          </span>
        )}
      </legend>
      {!bound && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4"
            checked={value === null}
            onChange={(e) => onChange(e.target.checked ? null : [])}
          />
          All cities
        </label>
      )}
      {limited &&
        (cities.isPending ? (
          <Loading rows={1} />
        ) : cities.isError ? (
          <Empty title={cities.error.message} />
        ) : !cities.data.length ? (
          <Notice tone="hold">No cities yet. Add one in Cities first.</Notice>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto rounded-lg border border-line p-3">
            {cities.data.map((c) => (
              <label key={c.cityId} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={value?.includes(c.cityId) ?? false}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [...(value ?? []), c.cityId]
                        : (value ?? []).filter((x) => x !== c.cityId),
                    )
                  }
                />
                {c.city}, {c.stateCode}
              </label>
            ))}
          </div>
        ))}
    </fieldset>
  );
}

function CitiesDialog({ user, onClose }: { user: AdminUserItem; onClose: () => void }) {
  const assign = useAssignUserCities();
  const [cityIds, setCityIds] = useState<string[] | null>(user.cityIds ?? null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = staffCityProblem(user.role, cityIds);
    if (problem) return setError(problem);
    setError(undefined);
    assign.mutate(
      { userId: user.userId, cityIds, reason },
      {
        onSuccess: ({ leftBehind: l }) => {
          const open = [l.tasks && `${l.tasks} tasks`, l.leads && `${l.leads} sales leads`].filter(
            Boolean,
          );
          if (open.length)
            toast.warning(`Still with ${user.fullName} in other cities: ${open.join(", ")}`);
          onClose();
        },
        onError: (err) => setError(errMsg(err)),
      },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cities · {user.fullName}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <FormError message={error} />
          <CityPicker role={user.role} value={cityIds} onChange={setCityIds} />
          <Field
            id="cities-reason"
            label="Reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" loading={assign.isPending} disabled={reason.trim().length < 3}>
              Save
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CreateStaffDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateStaffUser();
  const blank = {
    fullName: "",
    email: "",
    mobile: "",
    role: "" as CreatableStaffRole | "",
    cityIds: null as string[] | null,
  };
  const [f, setF] = useState(blank);
  const [done, setDone] = useState<{ inviteSent: boolean; link?: string | undefined } | null>(null);
  const [error, setError] = useState<string>();
  const close = () => {
    setF(blank);
    setDone(null);
    setError(undefined);
    onClose();
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!f.role) return setError("Choose a role");
    const problem = staffCityProblem(f.role, f.cityIds);
    if (problem) return setError(problem);
    create.mutate(
      { ...f, role: f.role },
      {
        onSuccess: (r) => setDone({ inviteSent: r.inviteSent, link: r.devInviteLink }),
        onError: (err) => setError(errMsg(err)),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add staff</DialogTitle>
        </DialogHeader>
        {done ? (
          <div className="space-y-4">
            {done.inviteSent ? (
              <Notice>Invitation sent to {f.email}. It expires in 7 days.</Notice>
            ) : (
              <Notice tone="hold">
                Account created, but the invitation email was not sent. Use Manage → Reset password
                to give {f.email} a temporary password.
              </Notice>
            )}
            {done.link && (
              <Field
                id="invite-link"
                label="Set-password link (development)"
                readOnly
                value={done.link}
              />
            )}
            <div className="flex justify-end">
              <Btn onClick={close}>Done</Btn>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <FormError message={error} />
            <Field
              id="staff-name"
              label="Name"
              required
              value={f.fullName}
              onChange={(e) => setF({ ...f, fullName: e.target.value })}
            />
            <Field
              id="staff-email"
              label="Email"
              type="email"
              required
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
            <Field
              id="staff-mobile"
              label="Mobile"
              type="tel"
              required
              value={f.mobile}
              onChange={(e) => setF({ ...f, mobile: e.target.value })}
            />
            <label className="block space-y-1.5 text-[13px] text-ink">
              Role{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
              <select
                value={f.role}
                onChange={(e) =>
                  setF({ ...f, role: e.target.value as CreatableStaffRole, cityIds: null })
                }
                className={selectCls}
              >
                <option value="">Select role</option>
                {CREATABLE_STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
            {f.role && (
              <CityPicker
                role={f.role}
                value={f.cityIds}
                onChange={(cityIds) => setF({ ...f, cityIds })}
              />
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Btn type="button" variant="secondary" onClick={close}>
                Cancel
              </Btn>
              <Btn type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add"}
              </Btn>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SessionsDialog({ user, onClose }: { user: AdminUserItem; onClose: () => void }) {
  const { data, isLoading } = useUserSessions(user.userId);
  const revoke = useRevokeSession();

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Sessions · {user.fullName}</DialogTitle>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto divide-y divide-line border border-line rounded-lg">
          {isLoading ? (
            <Loading />
          ) : !data?.length ? (
            <Empty title="No active sessions" />
          ) : (
            data.map((s) => (
              <div
                key={s.sessionId}
                className="p-3 flex items-center justify-between gap-3 text-[12px]"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{s.device || "Unknown device"}</div>
                  <div className="text-mute">
                    {s.ip || "Unknown IP"} · {fmtDate(s.lastSeenAt)}
                  </div>
                </div>
                <Btn
                  size="sm"
                  variant="danger"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate({ userId: user.userId, sessionId: s.sessionId })}
                >
                  Revoke
                </Btn>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RoleDialog({ user, onClose }: { user: AdminUserItem; onClose: () => void }) {
  const assign = useAssignUserRole();
  const [role, setRole] = useState<Role>(user.role);
  const [cityIds, setCityIds] = useState<string[] | null>(user.cityIds ?? null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    const staff = isStaffRole(role) && !isCentralRole(role);
    const problem = staff ? staffCityProblem(role, cityIds) : null;
    if (problem) return setError(problem);
    assign.mutate(
      { userId: user.userId, role, reason, ...(staff ? { cityIds } : {}) },
      {
        onSuccess: (r) => {
          if (r.pendingAction) toast.success("Sent for approval by a second person");
          onClose();
        },
        onError: (err) => setError(errMsg(err)),
      },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Role · {user.fullName}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <FormError message={error} />
          <label className="block space-y-1.5 text-[13px] text-ink">
            Role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className={selectCls}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          <CityPicker role={role} value={cityIds} onChange={setCityIds} />
          <label className="block space-y-1.5 text-[13px] text-ink">
            Reason
            <Textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={assign.isPending || !reason.trim() || role === user.role}>
              {assign.isPending ? "Saving…" : "Save"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
