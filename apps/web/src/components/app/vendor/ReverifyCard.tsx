import { toast } from "sonner";
import { reasonLabel, type ReverifyItem } from "@oohrena/shared";
import { fmtDate, fmtDay } from "@/lib/format";
import { useAskReverification, useMyReverification } from "@/lib/inventory-api";
import { ask } from "@/components/app/ask";
import { Btn, KCard, Pill } from "@/components/app/kit";

/** Listings the vendor has to act on: due soon, asked for, sent back by the verifier, or expired. */
const needsAction = (i: ReverifyItem) =>
  i.state === "due_soon" ||
  i.state === "expired" ||
  !!i.requestedAt ||
  !!i.openRound ||
  i.lastRound?.result === "correction_requested";

function dueText(i: ReverifyItem) {
  if (i.daysLeft === null) return "";
  if (i.daysLeft < 0) return "Overdue";
  if (i.daysLeft === 0) return "Due today";
  if (i.daysLeft === 1) return "Due tomorrow";
  return `Due in ${i.daysLeft} days`;
}

/** V1.17: re-verification of live listings. Renders nothing while no listing needs the vendor. */
export function ReverifyCard() {
  const q = useMyReverification();
  const askFor = useAskReverification();
  const items = (q.data?.items ?? []).filter(needsAction);
  if (!items.length) return null;

  async function request(i: ReverifyItem) {
    const r = await ask({
      title: `Ask for re-verification of ${i.inventoryId}`,
      action: "Ask",
      body: "The listing stays live while the verifier checks it.",
      label: "Note for the verifier",
      required: false,
    });
    if (!r) return;
    askFor.mutate(
      { id: i.inventoryId, ...(r.reason.trim() ? { note: r.reason.trim() } : {}) },
      {
        onSuccess: () => toast.success("Re-verification asked for"),
        onError: (x) => toast.error(x.message),
      },
    );
  }

  return (
    <KCard title="Re-verification" right={<Pill tone="hold">{items.length}</Pill>} bodyClass="p-0">
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li
            key={i.inventoryId}
            className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5"
          >
            <div className="min-w-0 flex-1">
              <div className="font-medium text-ink truncate">{i.title}</div>
              <div className="text-[12px] text-mute">
                {i.inventoryId} · {i.city}
                {i.dueOn && ` · re-verify by ${fmtDay(i.dueOn)}`}
              </div>
              {i.lastRound?.result === "correction_requested" && !i.requestedAt && (
                <div className="text-[12px] text-hold mt-0.5">Verifier: {i.lastRound.remarks}</div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {i.state === "expired" ? (
                <Pill tone="danger">Expired · submit again</Pill>
              ) : i.openRound ? (
                <Pill tone="saffron">Being checked</Pill>
              ) : i.requestedAt ? (
                <Pill tone="saffron">Asked {fmtDate(i.requestedAt)}</Pill>
              ) : (
                <>
                  {i.state === "due_soon" && <Pill tone="hold">{dueText(i)}</Pill>}
                  {i.lastRound?.result === "correction_requested" && (
                    <Pill tone="danger">{reasonLabel("correction_requested")}</Pill>
                  )}
                  <Btn
                    size="sm"
                    variant="secondary"
                    loading={askFor.isPending && askFor.variables?.id === i.inventoryId}
                    onClick={() => void request(i)}
                  >
                    Ask for re-verification
                  </Btn>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </KCard>
  );
}
