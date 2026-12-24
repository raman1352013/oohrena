import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import {
  CAMPAIGN_OUTCOMES,
  CAMPAIGN_OUTCOME_LABEL,
  CAMPAIGN_STAGES,
  CAMPAIGN_STAGE_LABEL,
  SWO_STATUS_LABEL,
  SWO_TYPE_LABEL,
  type CampaignOutcome,
  type CampaignStage,
  type CampaignStageRow,
  type CampaignStagesView,
} from "@oohrena/shared";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, FormDialog, problemsOf, type Errors } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Pill, Tabs } from "@/components/app/kit";
import {
  CAMPAIGN_PAGE,
  useCampaignStages,
  useCampaignStageList,
  useRecordPrinting,
  useSavePlan,
} from "@/lib/campaign-stages-api";
import { dayRange, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const OUTCOME_TONE = {
  open: "saffron",
  completed: "verified",
  lost: "danger",
  cancelled: "danger",
} as const;

/** What the campaign waits for now, or how it ended. */
export const StagePill = ({ c }: { c: Pick<CampaignStageRow, "stage" | "outcome"> }) => (
  <Pill tone={OUTCOME_TONE[c.outcome]}>
    {c.outcome === "open" ? CAMPAIGN_STAGE_LABEL[c.stage] : CAMPAIGN_OUTCOME_LABEL[c.outcome]}
  </Pill>
);

/** The nine stages in order: done with date and person, the next one marked, the rest open. */
export function StageSteps({ c }: { c: CampaignStagesView }) {
  return (
    <ol className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
      {c.steps.map((s, i) => {
        const next = s.stage === c.nextStage;
        return (
          <li
            key={s.stage}
            aria-current={next ? "step" : undefined}
            className="flex gap-2 sm:block sm:space-y-1.5"
          >
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
                s.at
                  ? "bg-verified text-white"
                  : next
                    ? "border-2 border-saffron text-saffron-deep"
                    : "border border-line text-mute",
              )}
            >
              {s.at ? <Check size={13} aria-label="Done" /> : i + 1}
            </span>
            <div className="min-w-0 text-[12px]">
              <div
                className={cn("font-semibold", s.at || next ? "text-ink" : "font-normal text-mute")}
              >
                {CAMPAIGN_STAGE_LABEL[s.stage]}
              </div>
              {s.at && <div className="text-mute">{fmtDate(s.at)}</div>}
              {s.byName && <div className="text-mute truncate">{s.byName}</div>}
              {s.note && <div className="text-mute break-words">{s.note}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** On the inquiry page: the campaign's ID, stages, plan and partners. */
export function CampaignStagesCard({ leadId }: { leadId: string }) {
  const q = useCampaignStages(leadId);
  const [form, setForm] = useState<"plan" | "printing">();
  const c = q.data;
  if (q.isPending) return <Loading rows={1} />;
  if (q.isError || !c) return <Empty title={q.error?.message ?? "No campaign"} />;
  const canPlan = c.outcome === "open" && !c.steps.find((s) => s.stage === "approval")?.at;
  return (
    <KCard
      title={<span className="font-mono">{c.campaignId}</span>}
      right={<StagePill c={c} />}
      bodyClass="p-5 space-y-4"
    >
      <StageSteps c={c} />
      {c.printingToRecord && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-hold-soft px-3 py-2 text-[13px]">
          <span className="text-hold">No printing work order for the quoted printing</span>
          <Btn needs="quotes.manage" size="sm" onClick={() => setForm("printing")}>
            Record printing
          </Btn>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 text-[13px] md:grid-cols-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">Plan</h3>
            {canPlan && (
              <Btn
                needs="quotes.manage"
                size="sm"
                variant="secondary"
                onClick={() => setForm("plan")}
              >
                {c.plan ? "Edit" : "Add plan"}
              </Btn>
            )}
          </div>
          {c.plan ? (
            <>
              <p className="mt-1 whitespace-pre-wrap">{c.plan.text}</p>
              <p className="mt-1 text-[12px] text-mute">
                {[c.plan.byName, fmtDate(c.plan.at)].filter(Boolean).join(" · ")}
              </p>
            </>
          ) : (
            <p className="mt-1 text-mute">No plan</p>
          )}
        </div>
        <div>
          <h3 className="font-semibold">Partners</h3>
          {c.partners.length ? (
            <ul className="mt-1 space-y-1">
              {c.partners.map((p) => (
                <li key={p.workOrderId}>
                  {p.name}{" "}
                  <span className="text-mute">
                    · {SWO_TYPE_LABEL[p.type as keyof typeof SWO_TYPE_LABEL] ?? p.type} ·{" "}
                    {SWO_STATUS_LABEL[p.status as keyof typeof SWO_STATUS_LABEL] ?? p.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-mute">No partners</p>
          )}
        </div>
      </div>
      {form && <StageForm c={c} kind={form} onClose={() => setForm(undefined)} />}
    </KCard>
  );
}

function StageForm({
  c,
  kind,
  onClose,
}: {
  c: CampaignStagesView;
  kind: "plan" | "printing";
  onClose: () => void;
}) {
  const plan = useSavePlan();
  const printing = useRecordPrinting();
  const [text, setText] = useState(kind === "plan" ? (c.plan?.text ?? "") : "");
  const [err, setErr] = useState<{ message?: string; fields: Errors }>({ fields: {} });
  const m = kind === "plan" ? plan : printing;
  return (
    <FormDialog
      title={kind === "plan" ? "Campaign plan" : "Record printing"}
      action="Save"
      busy={m.isPending}
      error={err.message}
      onClose={onClose}
      onSubmit={() =>
        m.mutate(
          { id: c.campaignId, text },
          {
            onSuccess: () => {
              toast.success(kind === "plan" ? "Plan saved" : "Printing recorded");
              onClose();
            },
            onError: (e) => setErr(problemsOf(e)),
          },
        )
      }
    >
      <AreaField
        id="stage-text"
        label={kind === "plan" ? "Plan" : "Printed by"}
        required
        rows={kind === "plan" ? 6 : 3}
        value={text}
        onChange={setText}
        error={err.fields["text"] ?? err.fields["note"]}
      />
    </FormDialog>
  );
}

/** Every campaign from its inquiry on, filtered by the stage it is in. */
export function CampaignPipeline() {
  const [stage, setStage] = useState<CampaignStage | "all">("all");
  const [outcome, setOutcome] = useState<CampaignOutcome>("open");
  const [page, setPage] = useState(1);
  const q = useCampaignStageList({ stage: stage === "all" ? undefined : stage, outcome, page });
  const columns: ColumnDef<CampaignStageRow>[] = [
    {
      id: "campaign",
      header: "Campaign",
      accessorFn: (c) => `${c.campaignId} ${c.leadId}`,
      sortable: true,
      className: "whitespace-nowrap",
      cell: (c) => <CampaignName c={c} />,
    },
    { id: "client", header: "Client", accessorFn: (c) => c.client ?? "—", sortable: true },
    { id: "city", header: "City", accessorFn: (c) => c.city ?? "—", sortable: true },
    {
      id: "dates",
      header: "Dates",
      accessorFn: (c) => dayRange(c.from, c.to),
      sortValue: (c) => c.from,
      sortable: true,
      className: "whitespace-nowrap",
    },
    {
      id: "stage",
      header: "Stage",
      accessorFn: (c) => CAMPAIGN_STAGE_LABEL[c.stage],
      sortValue: (c) => CAMPAIGN_STAGES.indexOf(c.stage),
      sortable: true,
      cell: (c) => <StagePill c={c} />,
    },
    {
      id: "next",
      header: "Next",
      accessorFn: (c) => (c.nextStage ? CAMPAIGN_STAGE_LABEL[c.nextStage] : "—"),
      sortable: true,
    },
    {
      id: "since",
      header: "Since",
      accessorFn: (c) => fmtDate(c.since),
      sortValue: (c) => c.since,
      sortable: true,
      className: "whitespace-nowrap",
    },
  ];
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / CAMPAIGN_PAGE));
  return (
    <div className="space-y-4">
      <Tabs
        value={stage}
        onChange={(s) => {
          setStage(s);
          setPage(1);
        }}
        tabs={[
          { id: "all" as const, label: "All" },
          ...CAMPAIGN_STAGES.map((s) => ({
            id: s,
            label: CAMPAIGN_STAGE_LABEL[s],
            n: q.data?.counts[s],
          })),
        ]}
      />
      <KCard
        title="Campaigns by stage"
        bodyClass="p-4 space-y-3"
        right={
          <div className="flex flex-wrap gap-1">
            {CAMPAIGN_OUTCOMES.map((o) => (
              <Btn
                key={o}
                size="sm"
                variant={outcome === o ? "dark" : "ghost"}
                aria-pressed={outcome === o}
                onClick={() => {
                  setOutcome(o);
                  setPage(1);
                }}
              >
                {CAMPAIGN_OUTCOME_LABEL[o]}
              </Btn>
            ))}
          </div>
        }
      >
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data?.items ?? []}
            columns={columns}
            keyExtractor={(c) => c.campaignId}
            loading={q.isPending}
            emptyTitle="No campaigns"
            searchPlaceholder="Search campaign, client, city..."
            exportable
            exportFilename="campaign-stages.csv"
            mobileCard={(c) => (
              <div className="space-y-1.5 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  <CampaignName c={c} />
                  <StagePill c={c} />
                </div>
                <div>{c.client ?? "—"}</div>
                <div className="text-[12px] text-mute">
                  {[c.city, dayRange(c.from, c.to)].filter(Boolean).join(" · ")}
                </div>
              </div>
            )}
          />
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-[13px]">
            <Btn
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Btn>
            <span className="text-mute">
              {page} / {pages}
            </span>
            <Btn
              size="sm"
              variant="secondary"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Btn>
          </div>
        )}
      </KCard>
    </div>
  );
}

const CampaignName = ({ c }: { c: CampaignStageRow }) => (
  <div className="font-mono">
    <Link
      to="/admin/leads/$leadId"
      params={{ leadId: c.leadId }}
      className="font-medium hover:underline"
    >
      {c.campaignId}
    </Link>
    <div className="text-[11px] text-mute">{c.leadId}</div>
  </div>
);
