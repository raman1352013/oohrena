import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import type { ApprovalItem } from "@oohrena/shared";
import { ask } from "@/components/app/ask";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { Btn, Empty, KCard, Pill, Tabs, btnClass } from "@/components/app/kit";
import { TaskLink } from "@/components/app/work/TaskBits";
import { canOpen, type AdminTab } from "@/lib/admin-access";
import { useCan, useSession } from "@/lib/auth";
import { count, fmtDate } from "@/lib/format";
import { useApprovals, useDecide } from "@/lib/management-api";

const waited = (h: number) =>
  h < 1 ? "Just now" : h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`;

/** Sections that open the one record named in the address. */
const OPENS_ONE = ["media_rate", "ownership"];

function Waiting({ i }: { i: ApprovalItem }) {
  return (
    <div className="space-y-1">
      <Pill tone={i.late ? "danger" : "neutral"}>{waited(i.waitingHours)}</Pill>
      {i.blockedBy && <div className="text-[12px] text-mute">{i.blockedBy}</div>}
      {i.deciders && (
        <div className="text-[12px] text-ink">
          {i.deciders.length
            ? `Can decide: ${i.deciders.join(", ")}`
            : "Nobody else can decide yet"}
        </div>
      )}
    </div>
  );
}

/** Module 2: everything that waits for a decision, in one list. The rule for each decision stays where it was. */
export function ApprovalQueue() {
  const wide = useCan("management.view");
  const [mine, setMine] = useState(true);
  const [type, setType] = useState("all");
  const q = useApprovals(mine);
  const user = useSession().data;
  const decide = useDecide();
  const counts = q.data?.counts ?? [];
  const open = counts.some((c) => c.type === type) ? type : "all";
  const rows = (q.data?.items ?? []).filter((i) => open === "all" || i.type === open);

  async function go(i: ApprovalItem, yes: boolean) {
    const call = yes ? i.approve : i.reject;
    if (!call) return;
    const r = await ask({
      title: `${yes ? "Approve" : "Reject"}: ${i.title}`,
      action: yes ? "Approve" : "Reject",
      danger: !yes,
      body: i.detail ?? undefined,
      label: yes ? "Note" : "Reason",
      required: !yes,
    });
    if (!r) return;
    decide.mutate(
      { call, reason: r.reason || undefined },
      {
        onSuccess: () => toast.success(`${i.title}: ${yes ? "approved" : "rejected"}`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  const buttons = (i: ApprovalItem) => (
    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
      {i.reject && (
        <Btn
          size="sm"
          variant="secondary"
          disabled={decide.isPending}
          onClick={() => void go(i, false)}
        >
          Reject
        </Btn>
      )}
      {i.approve && (
        <Btn size="sm" variant="dark" disabled={decide.isPending} onClick={() => void go(i, true)}>
          Approve
        </Btn>
      )}
      {i.type === "task" && user?.role !== "finance" && (
        <TaskLink taskId={i.id} className={btnClass({ variant: "secondary", size: "sm" })}>
          Open
        </TaskLink>
      )}
      {i.type !== "task" && !i.approve && user && canOpen(user, i.tab) && (
        <Link
          to="/admin"
          search={{ tab: i.tab as AdminTab, ...(OPENS_ONE.includes(i.type) && { show: i.id }) }}
          className={btnClass({ variant: "secondary", size: "sm" })}
        >
          Open
        </Link>
      )}
    </div>
  );
  const request = (i: ApprovalItem) => (
    <div>
      <div className="font-semibold">{i.title}</div>
      <div className="text-[12px] text-mute">
        {i.typeLabel}
        {i.id !== i.title && <span className="font-mono"> · {i.id}</span>}
      </div>
      {i.detail && <div className="text-[12px] text-ink mt-0.5">{i.detail}</div>}
    </div>
  );

  const columns: ColumnDef<ApprovalItem>[] = [
    {
      id: "title",
      header: "Request",
      minWidth: 220,
      accessorFn: (i) => `${i.title} ${i.id} ${i.typeLabel}`,
      sortable: true,
      cell: request,
    },
    {
      id: "city",
      header: "City",
      accessorFn: (i) => i.city ?? "—",
      sortable: true,
      filterable: true,
    },
    {
      id: "requestedBy",
      header: "Asked by",
      accessorFn: (i) => i.requestedByName ?? "—",
      sortable: true,
      cell: (i) => (
        <div>
          <div>{i.requestedByName ?? "—"}</div>
          <div className="text-[12px] text-mute whitespace-nowrap">{fmtDate(i.requestedAt)}</div>
        </div>
      ),
    },
    {
      id: "waiting",
      header: "Waiting",
      accessorKey: "waitingHours",
      sortable: true,
      cell: (i) => <Waiting i={i} />,
    },
    {
      id: "actions",
      header: "",
      cell: buttons,
    },
  ];

  return (
    <KCard
      title="Waiting for a decision"
      bodyClass="p-4 space-y-3"
      right={
        wide ? (
          <div className="flex gap-1">
            {[
              { v: true, label: "For me" },
              { v: false, label: "Everyone" },
            ].map((x) => (
              <Btn
                key={x.label}
                size="sm"
                variant={mine === x.v ? "dark" : "ghost"}
                aria-pressed={mine === x.v}
                onClick={() => setMine(x.v)}
              >
                {x.label}
              </Btn>
            ))}
          </div>
        ) : undefined
      }
    >
      {mine && !!q.data?.ownWaiting && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-mute">
          {count(q.data.ownWaiting, "request")} of yours waiting for someone else
          {wide && (
            <Btn size="sm" variant="secondary" onClick={() => setMine(false)}>
              Show
            </Btn>
          )}
        </div>
      )}
      {counts.length > 1 && (
        <Tabs
          value={open}
          onChange={setType}
          tabs={[
            { id: "all", label: "All", n: q.data?.items.length },
            ...counts.map((c) => ({ id: c.type, label: c.label, n: c.count })),
          ]}
        />
      )}
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(i) => `${i.type}:${i.id}`}
          loading={q.isPending}
          emptyTitle={mine ? "Nothing waits for you" : "Nothing is waiting"}
          searchPlaceholder="Search name, ID, city..."
          mobileCard={(i) => (
            <div className="space-y-2 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                {request(i)}
                <Waiting i={i} />
              </div>
              <div className="text-[12px] text-mute">
                {[i.city, i.requestedByName, fmtDate(i.requestedAt)].filter(Boolean).join(" · ")}
              </div>
              {buttons(i)}
            </div>
          )}
        />
      )}
    </KCard>
  );
}
