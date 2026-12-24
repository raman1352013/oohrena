import { useState } from "react";
import { toast } from "sonner";
import {
  CANCELLATION_STAGES,
  CANCELLATION_STAGE_LABEL,
  stageFeesReady,
  type CancellationStage,
  type CancellationStageFees,
  type SystemSettingItem,
} from "@oohrena/shared";
import { Btn, KCard, Pill, Row } from "@/components/app/kit";
import { Field } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { useUpdateSetting } from "@/lib/settings-api";

const pctOf = (v: number | null | undefined) =>
  v === null || v === undefined ? <Pill tone="hold">Pending CA</Pill> : `${v}%`;

/** D16: the fee % of each cancellation stage. Blank = pending CA; a change waits for a second Admin. */
export function CancellationStagesCard({
  item,
  onApprove,
  onRefuse,
}: {
  item: SystemSettingItem;
  onApprove: () => void;
  onRefuse: () => void;
}) {
  const update = useUpdateSetting();
  const fees = item.value as CancellationStageFees;
  const proposed = item.pendingValue as CancellationStageFees | null | undefined;
  const [draft, setDraft] = useState<Record<CancellationStage, string>>();
  const [err, setErr] = useState<Partial<Record<CancellationStage, string>>>({});

  function startEdit() {
    setErr({});
    setDraft(
      Object.fromEntries(
        CANCELLATION_STAGES.map((s) => [s, fees[s] === null ? "" : String(fees[s])]),
      ) as Record<CancellationStage, string>,
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const bad: typeof err = {};
    for (const s of CANCELLATION_STAGES)
      if (!/^(\d{1,2}|100)?$/.test(draft[s].trim())) bad[s] = "0 to 100";
    setErr(bad);
    if (Object.keys(bad).length) return;
    const value = Object.fromEntries(
      CANCELLATION_STAGES.map((s) => [s, draft[s].trim() === "" ? null : Number(draft[s])]),
    );
    const r = await ask({
      title: "Change cancellation stage fees",
      action: "Send for approval",
      label: "CA letter reference",
    });
    if (!r) return;
    update.mutate(
      { key: item.key, value, reason: r.reason },
      {
        onSuccess: () => {
          toast.success("Sent for approval");
          setDraft(undefined);
        },
        onError: (x) => toast.error(x.message),
      },
    );
  }

  return (
    <KCard
      title="Cancellation stages"
      right={
        <div className="flex items-center gap-2">
          {proposed && (
            <>
              <Pill tone="hold">Pending Approval</Pill>
              <Btn needs="settings.approve" size="sm" variant="secondary" onClick={onRefuse}>
                Refuse
              </Btn>
              <Btn needs="settings.approve" size="sm" onClick={onApprove}>
                Approve
              </Btn>
            </>
          )}
          {!draft && (
            <Btn needs="settings.manage" size="sm" variant="secondary" onClick={startEdit}>
              Edit
            </Btn>
          )}
        </div>
      }
    >
      {draft ? (
        <form onSubmit={(e) => void save(e)} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {CANCELLATION_STAGES.map((s) => (
              <Field
                key={s}
                id={`stage-${s}`}
                label={`${CANCELLATION_STAGE_LABEL[s]} (%)`}
                placeholder="Pending CA"
                inputMode="numeric"
                value={draft[s]}
                error={err[s]}
                onChange={(e) => setDraft({ ...draft, [s]: e.target.value })}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Btn size="sm" variant="secondary" type="button" onClick={() => setDraft(undefined)}>
              Cancel
            </Btn>
            <Btn size="sm" type="submit" loading={update.isPending}>
              Send for approval
            </Btn>
          </div>
        </form>
      ) : (
        <div className="divide-y divide-line">
          {CANCELLATION_STAGES.map((s) => (
            <Row
              key={s}
              k={CANCELLATION_STAGE_LABEL[s]}
              v={
                proposed && proposed[s] !== fees[s] ? (
                  <span className="inline-flex items-center gap-2">
                    {pctOf(fees[s])} → {pctOf(proposed[s])}
                  </span>
                ) : (
                  pctOf(fees[s])
                )
              }
            />
          ))}
          <Row k="Fee in use" v={stageFeesReady(fees) ? "By stage" : "By days before start"} />
        </div>
      )}
    </KCard>
  );
}
