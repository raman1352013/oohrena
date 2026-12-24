import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  CREATABLE_STAFF_ROLES,
  EMPLOYEE_STATUSES,
  EMPLOYEE_STATUS_LABEL,
  ROLE_LABELS,
  todayIST,
  type CreatableStaffRole,
  type DepartmentItem,
  type EmployeeDetail,
  type EmployeeItem,
  type EmployeeStatus,
} from "@oohrena/shared";
import { ask } from "@/components/app/ask";
import { Field } from "@/components/app/AuthShell";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, FormDialog, SelectField, problemsOf } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Notice, Pill, Row, Tabs } from "@/components/app/kit";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCan, useSession } from "@/lib/auth";
import { fmtDate, fmtDay } from "@/lib/format";
import {
  useAssignable,
  useDepartments,
  useEmployee,
  useEmployeeActions,
  useEmployees,
  useStaffAreas,
  type StaffWithoutRecord,
} from "@/lib/staff-api";
import { CityPicker } from "./UserManagement";

const TONE: Record<EmployeeStatus, "verified" | "hold" | "danger" | "neutral"> = {
  active: "verified",
  onboarding: "hold",
  suspended: "danger",
  exited: "neutral",
};
const StatusPill = ({ s }: { s: EmployeeStatus }) => (
  <Pill tone={TONE[s]}>{EMPLOYEE_STATUS_LABEL[s]}</Pill>
);
/** Roles a person inside the company can have; a Growth Partner is not an employee. */
const EMPLOYEE_ROLES = CREATABLE_STAFF_ROLES.filter((r) => r !== "growth_partner");
const problems = (e: unknown) => (e ? problemsOf(e) : undefined);

/** Employee master: the person's post, manager and areas. Role, cities and the login itself stay in Users. */
export function Employees() {
  const [section, setSection] = useState<"people" | "departments">("people");
  return (
    <div className="space-y-5">
      <Tabs
        value={section}
        onChange={setSection}
        tabs={[
          { id: "people", label: "People" },
          { id: "departments", label: "Departments" },
        ]}
      />
      {section === "people" ? <People /> : <Departments />}
    </div>
  );
}

function People() {
  const q = useEmployees();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<StaffWithoutRecord | "new" | null>(null);
  const without = q.data?.withoutRecord ?? [];
  const name = (e: EmployeeItem) => (
    <div>
      <button
        type="button"
        onClick={() => setOpenId(e.employeeId)}
        className="font-semibold hover:underline text-left"
      >
        {e.fullName}
      </button>
      <div className="text-[12px] text-mute">
        <span className="font-mono">{e.employeeId}</span> · {e.email}
      </div>
    </div>
  );
  const columns: ColumnDef<EmployeeItem>[] = [
    {
      id: "name",
      header: "Person",
      minWidth: 220,
      accessorFn: (e) => `${e.fullName} ${e.employeeId} ${e.email} ${e.mobile}`,
      sortValue: (e) => e.fullName,
      sortable: true,
      cell: name,
    },
    {
      id: "designation",
      header: "Post",
      accessorFn: (e) => `${e.designation} ${e.department}`,
      sortable: true,
      cell: (e) => (
        <div>
          {e.designation}
          <div className="text-[12px] text-mute">{e.department}</div>
        </div>
      ),
    },
    {
      id: "role",
      header: "Role",
      accessorFn: (e) => ROLE_LABELS[e.role],
      sortable: true,
      filterable: true,
    },
    {
      id: "manager",
      header: "Reports to",
      accessorFn: (e) => e.managerName ?? "—",
      sortable: true,
    },
    {
      id: "cities",
      header: "Cities",
      accessorFn: (e) => (e.cityIds ? e.cities.join(", ") || "No city" : "All"),
      sortable: true,
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: EMPLOYEE_STATUSES.map((s) => ({ value: s, label: EMPLOYEE_STATUS_LABEL[s] })),
      cell: (e) => <StatusPill s={e.status} />,
    },
    {
      id: "joined",
      header: "Joined",
      accessorKey: "joinedOn",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (e) => fmtDay(e.joinedOn),
    },
  ];
  return (
    <>
      {without.length > 0 && (
        <KCard
          title="Staff logins without an employee record"
          bodyClass="divide-y divide-line"
          right={<Pill tone="hold">{without.length}</Pill>}
        >
          {without.map((u) => (
            <div key={u.userId} className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]">
              <div className="flex-1 min-w-40">
                <div className="font-semibold">{u.fullName}</div>
                <div className="text-[12px] text-mute">
                  {ROLE_LABELS[u.role]} · {u.email}
                </div>
              </div>
              <Btn size="sm" variant="secondary" onClick={() => setAdding(u)}>
                Complete
              </Btn>
            </div>
          ))}
        </KCard>
      )}
      <KCard
        title="People"
        bodyClass="p-4"
        right={
          <Btn needs="employees.manage" size="sm" onClick={() => setAdding("new")}>
            <Plus size={15} aria-hidden />
            Add employee
          </Btn>
        }
      >
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data?.items ?? []}
            columns={columns}
            keyExtractor={(e) => e.employeeId}
            loading={q.isPending}
            emptyTitle="No employees"
            searchPlaceholder="Search name, ID, post..."
            exportable
            exportFilename="employees.csv"
            mobileCard={(e) => (
              <div className="space-y-1.5 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  {name(e)}
                  <StatusPill s={e.status} />
                </div>
                <div>
                  {e.designation} · {e.department}
                </div>
                {e.managerName && (
                  <div className="text-[12px] text-mute">Reports to {e.managerName}</div>
                )}
              </div>
            )}
          />
        )}
      </KCard>
      {adding && (
        <AddEmployeeDialog
          login={adding === "new" ? null : adding}
          onClose={() => setAdding(null)}
        />
      )}
      {openId && <EmployeeDialog id={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}

type Post = {
  departmentId: string;
  designation: string;
  managerId: string;
  joinedOn: string;
  areaIds: string[];
};

function PostFields({
  f,
  set,
  errors,
  self,
  cityIds,
}: {
  f: Post;
  set: (p: Partial<Post>) => void;
  errors: Record<string, string | undefined>;
  self?: string | undefined;
  /** Cities the person works in; null = every city. */
  cityIds: string[] | null;
}) {
  const departments = useDepartments().data ?? [];
  const people = useAssignable().data ?? [];
  const areas = (useStaffAreas().data ?? []).filter((a) => !cityIds || cityIds.includes(a.cityId));
  const department = departments.find((d) => d.departmentId === f.departmentId);
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SelectField
          id="post-department"
          label="Department"
          required
          value={f.departmentId}
          onChange={(departmentId) => set({ departmentId, designation: "" })}
          empty="Select department"
          options={departments
            .filter((d) => d.active || d.departmentId === f.departmentId)
            .map((d) => ({ value: d.departmentId, label: d.name }))}
          error={errors["departmentId"]}
        />
        <SelectField
          id="post-designation"
          label="Designation"
          required
          disabled={!department}
          value={f.designation}
          onChange={(designation) => set({ designation })}
          empty="Select designation"
          options={(department?.designations ?? []).map((d) => ({ value: d, label: d }))}
          error={errors["designation"]}
        />
        <SelectField
          id="post-manager"
          label="Reports to"
          value={f.managerId}
          onChange={(managerId) => set({ managerId })}
          empty="Nobody"
          options={people
            .filter((p) => p.userId !== self)
            .map((p) => ({
              value: p.userId,
              label: p.designation ? `${p.fullName} · ${p.designation}` : p.fullName,
            }))}
          error={errors["managerId"]}
        />
        <Field
          id="post-joined"
          label="Joined on"
          type="date"
          required
          value={f.joinedOn}
          error={errors["joinedOn"]}
          onChange={(e) => set({ joinedOn: e.target.value })}
        />
      </div>
      {areas.length > 0 && (
        <fieldset className="text-[13px] text-ink">
          <legend className="mb-1.5">Areas</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto rounded-lg border border-line p-3">
            {areas.map((a) => (
              <label key={a.areaId} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={f.areaIds.includes(a.areaId)}
                  onChange={(e) =>
                    set({
                      areaIds: e.target.checked
                        ? [...f.areaIds, a.areaId]
                        : f.areaIds.filter((x) => x !== a.areaId),
                    })
                  }
                />
                {a.area}, {a.city}
              </label>
            ))}
          </div>
          {errors["areaIds"] && (
            <p className="text-[12px] text-destructive mt-1.5">{errors["areaIds"]}</p>
          )}
        </fieldset>
      )}
    </>
  );
}

function AddEmployeeDialog({
  login,
  onClose,
}: {
  login: StaffWithoutRecord | null;
  onClose: () => void;
}) {
  const { create } = useEmployeeActions();
  const people = useAssignable().data;
  const [a, setA] = useState({
    fullName: "",
    email: "",
    mobile: "",
    role: "" as CreatableStaffRole | "",
    cityIds: null as string[] | null,
  });
  const [post, setPost] = useState<Post>({
    departmentId: "",
    designation: "",
    managerId: "",
    joinedOn: todayIST(),
    areaIds: [],
  });
  const [roleMissing, setRoleMissing] = useState(false);
  const p = problems(create.error);
  const done = create.data;
  const cityIds = login
    ? (people?.find((x) => x.userId === login.userId)?.cityIds ?? null)
    : a.cityIds;

  if (done && "inviteSent" in done)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{done.employee.employeeId} added</DialogTitle>
          </DialogHeader>
          {done.inviteSent ? (
            <Notice>Invitation sent to {a.email}. It expires in 7 days.</Notice>
          ) : (
            <Notice tone="hold">
              Employee added, but the invitation email failed. Ask {a.email} to use “Forgot
              password”.
            </Notice>
          )}
          {done.devInviteLink && (
            <Field
              id="employee-invite"
              label="Set-password link (development)"
              readOnly
              value={done.devInviteLink}
            />
          )}
          <div className="flex justify-end">
            <Btn onClick={onClose}>Done</Btn>
          </div>
        </DialogContent>
      </Dialog>
    );

  function submit() {
    if (!login && !a.role) return setRoleMissing(true);
    setRoleMissing(false);
    const who = login
      ? { userId: login.userId }
      : {
          account: {
            fullName: a.fullName,
            email: a.email,
            mobile: a.mobile.replace(/\s/g, ""),
            role: a.role as CreatableStaffRole,
            cityIds: a.cityIds,
          },
        };
    create.mutate(
      { ...post, ...who, managerId: post.managerId || null },
      {
        onSuccess: (r) => {
          if (!login) return;
          toast.success(`${r.employee.employeeId} added`);
          onClose();
        },
      },
    );
  }

  return (
    <FormDialog
      title={login ? `Employee record · ${login.fullName}` : "Add employee"}
      action="Add"
      wide
      busy={create.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={submit}
    >
      {!login && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              id="employee-name"
              label="Name"
              required
              value={a.fullName}
              onChange={(e) => setA({ ...a, fullName: e.target.value })}
            />
            <Field
              id="employee-email"
              label="Email"
              type="email"
              required
              value={a.email}
              onChange={(e) => setA({ ...a, email: e.target.value })}
            />
            <Field
              id="employee-mobile"
              label="Mobile"
              type="tel"
              required
              value={a.mobile}
              onChange={(e) => setA({ ...a, mobile: e.target.value })}
            />
            <SelectField
              id="employee-role"
              label="Role"
              required
              value={a.role}
              onChange={(v) => setA({ ...a, role: v as CreatableStaffRole, cityIds: null })}
              empty="Select role"
              options={EMPLOYEE_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
              error={roleMissing && !a.role ? "Choose a role" : undefined}
            />
          </div>
          {a.role && (
            <CityPicker
              role={a.role}
              value={a.cityIds}
              onChange={(c) => {
                setA({ ...a, cityIds: c });
                setPost((x) => ({ ...x, areaIds: [] }));
              }}
            />
          )}
        </>
      )}
      <PostFields
        f={post}
        set={(x) => setPost((o) => ({ ...o, ...x }))}
        errors={p?.fields ?? {}}
        self={login?.userId}
        cityIds={cityIds}
      />
    </FormDialog>
  );
}

function EmployeeDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useEmployee(id);
  const { activate, rejoin } = useEmployeeActions();
  const manage = useCan("employees.manage");
  const me = useSession().data?.userId;
  const [form, setForm] = useState<"edit" | "exit" | null>(null);
  const e = q.data;
  const fail = (x: Error) => toast.error(x.message);

  if (e && form === "edit") return <EditDialog e={e} onClose={() => setForm(null)} />;
  if (e && form === "exit") return <ExitDialog e={e} onClose={() => setForm(null)} />;

  async function back(x: EmployeeDetail) {
    const r = await ask({
      title: `Take ${x.fullName} back`,
      action: "Take back",
      date: { label: "Joins on", value: todayIST() },
      body: "The login stays closed until it is reactivated in Users.",
    });
    if (r)
      rejoin.mutate(
        { id: x.employeeId, joinedOn: r.date, reason: r.reason },
        { onSuccess: () => toast.success("Taken back"), onError: fail },
      );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{e?.fullName ?? "Employee"}</DialogTitle>
        </DialogHeader>
        {q.isPending ? (
          <Loading />
        ) : q.isError || !e ? (
          <Empty title={q.error?.message ?? "Employee not found"} />
        ) : (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px] text-mute">{e.employeeId}</span>
              <StatusPill s={e.status} />
              {manage && (
                <div className="ml-auto flex flex-wrap gap-2">
                  {e.status === "onboarding" && (
                    <Btn
                      size="sm"
                      loading={activate.isPending}
                      onClick={() => activate.mutate(e.employeeId, { onError: fail })}
                    >
                      Onboarding done
                    </Btn>
                  )}
                  {e.status !== "exited" && (
                    <Btn size="sm" variant="secondary" onClick={() => setForm("edit")}>
                      Edit
                    </Btn>
                  )}
                  {e.status !== "exited" && e.userId !== me && (
                    <Btn size="sm" variant="danger" onClick={() => setForm("exit")}>
                      Exit
                    </Btn>
                  )}
                  {e.status === "exited" && (
                    <Btn size="sm" variant="secondary" onClick={() => void back(e)}>
                      Take back
                    </Btn>
                  )}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
              <div className="divide-y divide-line">
                <Row k="Designation" v={e.designation} />
                <Row k="Department" v={e.department} />
                <Row k="Reports to" v={e.managerName ?? "—"} />
                <Row k="Role" v={ROLE_LABELS[e.role]} />
                <Row k="Cities" v={e.cityIds ? e.cities.join(", ") || "No city" : "All"} />
                <Row k="Areas" v={e.areas.map((a) => a.name).join(", ") || "—"} />
              </div>
              <div className="divide-y divide-line">
                <Row k="Email" v={e.email} />
                <Row k="Mobile" v={e.mobile} />
                <Row k="Joined" v={fmtDay(e.joinedOn)} />
                {e.lastDay && <Row k="Last day" v={fmtDay(e.lastDay)} />}
                <Row k="Last sign-in" v={e.lastLoginAt ? fmtDate(e.lastLoginAt) : "Never"} />
                <Row k="Open work" v={openWork(e) || "None"} />
              </div>
            </div>
            {e.exit && (
              <Notice tone="hold">
                Left: {e.exit.reason}
                {e.exit.handoverName && ` · Work went to ${e.exit.handoverName}`}
              </Notice>
            )}
            {e.team.length > 0 && (
              <KCard title="Team" bodyClass="px-5 py-2 divide-y divide-line">
                {e.team.map((t) => (
                  <Row key={t.userId} k={t.fullName} v={t.designation} />
                ))}
              </KCard>
            )}
            <KCard title="History" bodyClass="divide-y divide-line">
              {e.history.map((h, i) => (
                <div key={i} className="px-5 py-2.5">
                  <div className="font-medium break-words">{h.what}</div>
                  <div className="text-[12px] text-mute">
                    {fmtDate(h.at)} · {h.byName ?? h.by}
                  </div>
                  {h.reason && <div className="break-words">{h.reason}</div>}
                </div>
              ))}
            </KCard>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const openWork = (e: EmployeeDetail) =>
  (
    [
      [e.openWork.tasks, "tasks"],
      [e.openWork.leads, "sales leads"],
      [e.openWork.appointments, "appointments"],
      [e.openWork.citiesManaged, "cities managed"],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, w]) => `${n} ${w}`)
    .join(", ");

function EditDialog({ e, onClose }: { e: EmployeeDetail; onClose: () => void }) {
  const { update } = useEmployeeActions();
  const [f, setF] = useState<Post>({
    departmentId: e.departmentId,
    designation: e.designation,
    managerId: e.managerId ?? "",
    joinedOn: e.joinedOn,
    areaIds: e.areas.map((a) => a.areaId),
  });
  const [reason, setReason] = useState("");
  const p = problems(update.error);
  return (
    <FormDialog
      title={`Edit · ${e.fullName}`}
      action="Save"
      wide
      busy={update.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        update.mutate(
          { id: e.employeeId, ...f, managerId: f.managerId || null, reason },
          { onSuccess: onClose },
        )
      }
    >
      <PostFields
        f={f}
        set={(x) => setF((o) => ({ ...o, ...x }))}
        errors={p?.fields ?? {}}
        self={e.userId}
        cityIds={e.cityIds}
      />
      <AreaField
        id="employee-why"
        label="Reason"
        required
        rows={2}
        value={reason}
        onChange={setReason}
        error={p?.fields["reason"]}
      />
    </FormDialog>
  );
}

function ExitDialog({ e, onClose }: { e: EmployeeDetail; onClose: () => void }) {
  const { exit } = useEmployeeActions();
  const people = useAssignable().data ?? [];
  const [f, setF] = useState({ lastDay: todayIST(), reason: "", handoverTo: "" });
  const p = problems(exit.error);
  const work = openWork(e);
  return (
    <FormDialog
      title={`Exit · ${e.fullName}`}
      action="Record exit"
      danger
      busy={exit.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        exit.mutate(
          { id: e.employeeId, ...f, handoverTo: f.handoverTo || null },
          {
            onSuccess: (r) => {
              toast.success(r.pending ? (r.message ?? "Sent for approval") : "Exit recorded");
              onClose();
            },
          },
        )
      }
    >
      <Notice tone="hold">
        Access ends at once, whatever the last day is.{work && ` Open work: ${work}.`}
      </Notice>
      <Field
        id="exit-day"
        label="Last day"
        type="date"
        required
        value={f.lastDay}
        error={p?.fields["lastDay"]}
        onChange={(x) => setF({ ...f, lastDay: x.target.value })}
      />
      <SelectField
        id="exit-to"
        label="Open work goes to"
        value={f.handoverTo}
        onChange={(handoverTo) => setF({ ...f, handoverTo })}
        empty="Nobody"
        options={people
          .filter((x) => x.userId !== e.userId)
          .map((x) => ({
            value: x.userId,
            label: x.designation ? `${x.fullName} · ${x.designation}` : x.fullName,
          }))}
        error={p?.fields["handoverTo"]}
      />
      <AreaField
        id="exit-why"
        label="Reason"
        required
        value={f.reason}
        onChange={(reason) => setF({ ...f, reason })}
        error={p?.fields["reason"]}
      />
    </FormDialog>
  );
}

/* ---------- Departments ---------- */
function Departments() {
  const q = useDepartments();
  const manage = useCan("employees.manage");
  const [form, setForm] = useState<DepartmentItem | "new" | null>(null);
  const columns: ColumnDef<DepartmentItem>[] = [
    {
      id: "name",
      header: "Department",
      accessorKey: "name",
      sortable: true,
      cell: (d) => (
        <div>
          <span className="font-semibold">{d.name}</span>{" "}
          {!d.active && <Pill tone="neutral">Closed</Pill>}
          <div className="text-[12px] text-mute font-mono">{d.departmentId}</div>
        </div>
      ),
    },
    {
      id: "designations",
      header: "Designations",
      minWidth: 240,
      accessorFn: (d) => d.designations.join(", ") || "—",
    },
    { id: "head", header: "Head", accessorFn: (d) => d.headName ?? "—", sortable: true },
    { id: "people", header: "People", accessorKey: "people", sortable: true, align: "right" },
    ...(manage
      ? [
          {
            id: "actions",
            header: "",
            cell: (d: DepartmentItem) => (
              <Btn size="sm" variant="secondary" onClick={() => setForm(d)}>
                Edit
              </Btn>
            ),
          },
        ]
      : []),
  ];
  return (
    <KCard
      title="Departments"
      bodyClass="p-4"
      right={
        <Btn needs="employees.manage" size="sm" onClick={() => setForm("new")}>
          <Plus size={15} aria-hidden />
          Add department
        </Btn>
      }
    >
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={q.data ?? []}
          columns={columns}
          keyExtractor={(d) => d.departmentId}
          loading={q.isPending}
          emptyTitle="No departments"
          searchPlaceholder="Search department, designation..."
        />
      )}
      {form && <DepartmentDialog d={form === "new" ? null : form} onClose={() => setForm(null)} />}
    </KCard>
  );
}

function DepartmentDialog({ d, onClose }: { d: DepartmentItem | null; onClose: () => void }) {
  const { addDepartment, editDepartment } = useEmployeeActions();
  const people = useAssignable().data ?? [];
  const [name, setName] = useState(d?.name ?? "");
  const [list, setList] = useState(d?.designations.join("\n") ?? "");
  const [headId, setHead] = useState(d?.headId ?? "");
  const [active, setActive] = useState(d?.active ?? true);
  const [reason, setReason] = useState("");
  const p = problems(d ? editDepartment.error : addDepartment.error);
  function submit() {
    const body = {
      name,
      designations: list
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
      headId: headId || null,
    };
    if (d)
      editDepartment.mutate(
        { id: d.departmentId, ...body, active, reason },
        { onSuccess: onClose },
      );
    else addDepartment.mutate(body, { onSuccess: onClose });
  }
  return (
    <FormDialog
      title={d ? `Edit · ${d.name}` : "Add department"}
      action="Save"
      busy={addDepartment.isPending || editDepartment.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field
        id="department-name"
        label="Name"
        required
        value={name}
        error={p?.fields["name"]}
        onChange={(e) => setName(e.target.value)}
      />
      <AreaField
        id="department-designations"
        label="Designations (one per line)"
        rows={5}
        value={list}
        onChange={setList}
        error={p?.fields["designations"]}
      />
      <SelectField
        id="department-head"
        label="Head"
        value={headId}
        onChange={setHead}
        empty="Nobody"
        options={people.map((x) => ({ value: x.userId, label: x.fullName }))}
        error={p?.fields["headId"]}
      />
      {d && (
        <>
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              className="size-4"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            In use
          </label>
          <Field
            id="department-why"
            label="Reason"
            required
            value={reason}
            error={p?.fields["reason"]}
            onChange={(e) => setReason(e.target.value)}
          />
        </>
      )}
    </FormDialog>
  );
}
