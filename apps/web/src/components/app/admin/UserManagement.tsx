import { useState } from "react";
import { toast } from "sonner";
import type { CreatableStaffRole, Role } from "@oohrena/shared";
import { CREATABLE_STAFF_ROLES, ROLE_LABELS } from "@oohrena/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Btn, Empty, KCard, Loading, Notice, Pill } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ask } from "@/components/app/ask";
import { Field, FormError } from "@/components/app/AuthShell";
import { fmtDate, selectCls } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  useAdminUsers,
  useAssignUserRole,
  useCreateStaffUser,
  useApproveStaffAction,
  useRejectStaffAction,
  useReactivateUser,
  useRevokeSession,
  useSuspendUser,
  useUserSessions,
  type AdminUserItem,
} from "@/lib/admin-users-api";

const ROLES = Object.keys(ROLE_LABELS) as Role[];
const STAFF_ROLES = CREATABLE_STAFF_ROLES;
type StaffRole = CreatableStaffRole;

const roleTone = (r: Role) =>
  r === "admin"
    ? "danger"
    : r === "finance"
      ? "verified"
      : r === "growth_partner" || r === "procurement_manager"
        ? "hold"
        : r === "verifier" || r === "partner_manager" || r === "media_manager"
          ? "navy"
          : r === "ops" || r === "campaign_manager" || r === "printing_manager" || r === "execution_manager" || r === "monitoring_manager"
            ? "saffron"
            : "neutral";
const statusTone = (s: AdminUserItem["status"]) =>
  s === "active" ? "verified" : s === "suspended" ? "danger" : "hold";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function UserManagement() {
  const [role, setRole] = useState<Role | undefined>();
  const [search, setSearch] = useState("");
  const { data, isLoading } = useAdminUsers({ role, q: search || undefined });
  const suspend = useSuspendUser();
  const reactivate = useReactivateUser();
  const approveAction = useApproveStaffAction();
  const rejectAction = useRejectStaffAction();
  const [creating, setCreating] = useState(false);
  const [sessionsFor, setSessionsFor] = useState<AdminUserItem | null>(null);
  const [roleFor, setRoleFor] = useState<AdminUserItem | null>(null);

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
            <span className="font-semibold">{u.fullName}</span>
            {u.twoFactorEnabled && <Pill tone="verified">2FA</Pill>}
          </div>
          <div className="text-[12px] text-mute mt-0.5 truncate">
            <span className="font-mono">{u.userId}</span> · {u.email}
            {u.orgId && ` · ${u.orgId}`}
          </div>
          {u.pendingAction && (
            <div className="flex flex-wrap items-center gap-2 mt-2 pt-1.5 border-t border-line/50">
              <Pill tone="hold">
                Pending {u.pendingAction.type === "role_change" ? `role → ${ROLE_LABELS[u.pendingAction.targetRole!]}` : u.pendingAction.type}
              </Pill>
              <span className="text-[11px] text-mute">Reason: {u.pendingAction.reason}</span>
              <Btn
                size="sm"
                variant="primary"
                className="h-7 px-2 text-[11px]"
                disabled={approveAction.isPending}
                onClick={async () => {
                  const conf = await ask({
                    title: `Approve ${u.pendingAction!.type} for ${u.fullName}`,
                    action: "Approve",
                    body: `Proposed reason: ${u.pendingAction!.reason}`,
                  });
                  if (conf) approveAction.mutate({ userId: u.userId, reason: conf.reason || undefined }, { onError: (e) => toast.error(e.message) });
                }}
              >
                Approve
              </Btn>
              <Btn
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
                  if (rej) rejectAction.mutate({ userId: u.userId, reason: rej.reason }, { onError: (e) => toast.error(e.message) });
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
      className: "text-right whitespace-nowrap",
      cell: (u) => (
        <div className="inline-flex flex-wrap gap-1.5 justify-end">
          <Btn size="sm" variant="secondary" className="h-8 px-2.5 text-[12px]" onClick={() => setSessionsFor(u)}>
            Sessions
          </Btn>
          <Btn size="sm" variant="secondary" className="h-8 px-2.5 text-[12px]" onClick={() => setRoleFor(u)}>
            Role
          </Btn>
          {u.status === "active" ? (
            <Btn
              size="sm"
              variant="danger"
              className="h-8 px-2.5 text-[12px]"
              disabled={suspend.isPending}
              onClick={async () => {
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
              }}
            >
              Suspend
            </Btn>
          ) : (
            <Btn
              size="sm"
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              disabled={reactivate.isPending}
              onClick={() => reactivate.mutate(u.userId)}
            >
              Reactivate
            </Btn>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search users"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search API users"
          className={cn(selectCls, "sm:w-64")}
        />
        <select
          aria-label="Role"
          value={role ?? ""}
          onChange={(e) => setRole(e.target.value ? (e.target.value as Role) : undefined)}
          className={cn(selectCls, "sm:w-48")}
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <Btn className="sm:ml-auto" onClick={() => setCreating(true)}>
          Add staff
        </Btn>
      </div>

      <KCard title={`Users · ${data?.total ?? 0}`} bodyClass="p-4">
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(u) => u.userId}
          loading={isLoading}
          emptyTitle="No users"
          searchPlaceholder="Filter users..."
          exportable
          exportFilename="users.csv"
        />
      </KCard>

      <CreateStaffDialog open={creating} onClose={() => setCreating(false)} />
      {sessionsFor && <SessionsDialog user={sessionsFor} onClose={() => setSessionsFor(null)} />}
      {roleFor && <RoleDialog user={roleFor} onClose={() => setRoleFor(null)} />}
    </div>
  );
}

function CreateStaffDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateStaffUser();
  const blank = { fullName: "", email: "", mobile: "", role: "admin" as StaffRole };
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
    create.mutate(f, {
      onSuccess: (r) => setDone({ inviteSent: r.inviteSent, link: r.devInviteLink }),
      onError: (err) => setError(errMsg(err)),
    });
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
                Account created, but the invitation email failed. Ask {f.email} to use “Forgot
                password”.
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
              Role
              <select
                value={f.role}
                onChange={(e) => setF({ ...f, role: e.target.value as StaffRole })}
                className={selectCls}
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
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
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    assign.mutate(
      { userId: user.userId, role, reason },
      { onSuccess: onClose, onError: (err) => setError(errMsg(err)) },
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
