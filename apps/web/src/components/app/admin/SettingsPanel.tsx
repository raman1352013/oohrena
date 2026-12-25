import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  isSensitiveSetting,
  settingChange,
  settingName,
  settingText,
  type CompanyDetails,
  type SystemSettingItem,
} from "@oohrena/shared";
import { Btn, Empty, KCard, Loading, Pill, Stats } from "@/components/app/kit";
import { ask } from "@/components/app/ask";
import { fmtDate } from "@/lib/format";
import {
  useApproveSetting,
  useRejectSetting,
  useRemoveUnknownSetting,
  useSettingsDrift,
  useSystemSettings,
  useUpdateSetting,
} from "@/lib/settings-api";
import { UserName } from "@/components/app/admin/UserName";
import { CancellationStagesCard } from "@/components/app/admin/CancellationStagesCard";
import { CompanyDetailsCard, CompanyRows } from "@/components/app/admin/CompanyDetailsCard";

/** Settings with a card of their own above the list. */
const OWN_CARD = ["company.details", "cancellation.stage_fee_pct"];

/** The stored form, for the edit box. */
function formatVal(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Like Row, but the left side holds the value: a long one wraps instead of pushing the page sideways. */
function DriftRow({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-[13px]">
      <div className="min-w-0 break-all">{k}</div>
      <div className="shrink-0">{v}</div>
    </div>
  );
}

/** F8: what live stores vs what the code says. Unknown keys can be removed; a default is proposed through the usual maker-checker. */
function SettingsDrift() {
  const q = useSettingsDrift();
  const update = useUpdateSetting();
  const remove = useRemoveUnknownSetting();
  if (q.isPending) return <Loading rows={1} />;
  if (q.isError) return <Empty title="Couldn't compare settings" />;
  const { unknown } = q.data;
  // The company and the stage fees are meant to differ from the empty default.
  const differs = q.data.differs.filter((s) => !OWN_CARD.includes(s.key));
  if (!unknown.length && !differs.length) return null;

  async function drop(key: string) {
    const r = await ask({ title: `Remove ${key}`, action: "Remove", danger: true });
    if (r)
      remove.mutate(
        { key, reason: r.reason },
        {
          onSuccess: () => toast.success(`${key} removed`),
          onError: (e) => toast.error(e.message),
        },
      );
  }
  async function propose(key: string, value: unknown) {
    const r = await ask({
      title: `Use code default for ${key}`,
      action: "Propose",
      body: settingText(key, value),
    });
    if (r)
      update.mutate(
        { key, value, reason: r.reason },
        {
          onSuccess: (s) =>
            toast.success(s.status === "pending_approval" ? "Sent for approval" : "Updated"),
          onError: (e) => toast.error(e.message),
        },
      );
  }

  return (
    <KCard title="Settings that differ from the code" bodyClass="px-5 divide-y divide-line">
      {unknown.map((s) => (
        <DriftRow
          key={s.key}
          k={
            <span className="flex flex-wrap items-center gap-2">
              <Pill tone="danger">Not used</Pill>
              <span className="font-mono text-[12px]">{s.key}</span>
              <span className="text-mute text-[12px]">{settingText(s.key, s.value)}</span>
            </span>
          }
          v={
            <Btn
              needs="settings.manage"
              variant="ghost"
              size="sm"
              disabled={remove.isPending}
              onClick={() => void drop(s.key)}
            >
              Remove
            </Btn>
          }
        />
      ))}
      {differs.map((s) => (
        <DriftRow
          key={s.key}
          k={
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px]">{s.key}</span>
              <span className="text-[12px]">{settingText(s.key, s.value)}</span>
              <span className="text-mute text-[12px]">
                code: {settingText(s.key, s.codeDefault)}
              </span>
              {s.pendingValue !== null && <Pill tone="hold">Pending</Pill>}
            </span>
          }
          v={
            s.pendingValue === null ? (
              <Btn
                needs="settings.manage"
                variant="ghost"
                size="sm"
                disabled={update.isPending}
                onClick={() => void propose(s.key, s.codeDefault)}
              >
                Use default
              </Btn>
            ) : null
          }
        />
      ))}
    </KCard>
  );
}

export function SettingsPanel() {
  const { data: settings, isLoading, isError, error } = useSystemSettings();
  const update = useUpdateSetting();
  const approve = useApproveSetting();
  const reject = useRejectSetting();
  const [filter, setFilter] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const [editReason, setEditReason] = useState<string>("");
  const [editErr, setEditErr] = useState<string | null>(null);

  if (isLoading) return <Loading />;
  if (isError) return <div className="text-destructive text-[13px]">{error.message}</div>;

  const items = settings ?? [];
  const pendingCount = items.filter((s) => s.status === "pending_approval").length;
  const stageFees = items.find((s) => s.key === "cancellation.stage_fee_pct");
  const company = items.find((s) => s.key === "company.details");

  const filtered = items.filter(
    (s) =>
      !OWN_CARD.includes(s.key) &&
      (s.key.toLowerCase().includes(filter.toLowerCase()) ||
        settingText(s.key, s.value).toLowerCase().includes(filter.toLowerCase())),
  );

  function startEdit(item: SystemSettingItem) {
    setEditingKey(item.key);
    setEditValue(formatVal(item.value));
    setEditReason("");
    setEditErr(null);
  }

  function handleSaveEdit(e: React.FormEvent, key: string) {
    e.preventDefault();
    setEditErr(null);
    if (!editReason.trim() || editReason.trim().length < 3) {
      setEditErr("Reason must be at least 3 characters");
      return;
    }

    let parsedVal: unknown = editValue;
    try {
      parsedVal = JSON.parse(editValue);
    } catch {
      parsedVal = editValue;
    }

    update.mutate(
      { key, value: parsedVal, reason: editReason.trim() },
      {
        onSuccess: (res) => {
          if (res.status === "pending_approval") {
            toast.success("Change submitted for maker-checker approval");
          } else {
            toast.success("Setting updated");
          }
          setEditingKey(null);
        },
        onError: (e) => setEditErr(e.message),
      },
    );
  }

  async function handleApprove(item: SystemSettingItem) {
    const res = await ask({
      title: `Approve ${settingName(item.key)}`,
      action: "Approve",
      label: "Approval note",
      body: (
        <div className="space-y-1 text-[12px] text-mute mb-2">
          {item.key === "company.details" ? (
            <CompanyRows d={item.pendingValue as CompanyDetails} />
          ) : (
            <div className="text-ink font-semibold">
              {settingChange(item.key, item.value, item.pendingValue)}
            </div>
          )}
          <div>
            Requested by:{" "}
            <span className="font-semibold">
              <UserName id={item.pendingChangedBy} />
            </span>
          </div>
          <div>
            Reason: <span className="italic">{item.pendingReason}</span>
          </div>
        </div>
      ),
      required: false,
    });
    if (!res) return;

    approve.mutate(
      { key: item.key, reason: res.reason || undefined },
      {
        onSuccess: () => toast.success("Setting change approved"),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  async function handleReject(item: SystemSettingItem) {
    const res = await ask({
      title: `Refuse ${settingName(item.key)}`,
      action: "Refuse",
      danger: true,
      body:
        item.key === "company.details" ? (
          <CompanyRows d={item.pendingValue as CompanyDetails} />
        ) : (
          settingChange(item.key, item.value, item.pendingValue)
        ),
    });
    if (!res) return;
    reject.mutate(
      { key: item.key, reason: res.reason },
      {
        onSuccess: () => toast.success("Change refused"),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  return (
    <div className="space-y-5">
      <SettingsDrift />
      <Stats
        items={[
          { label: "Total Settings", value: items.length },
          {
            label: "Pending Approvals",
            value: pendingCount,
            tone: pendingCount > 0 ? "hold" : undefined,
            alert: pendingCount > 0 ? `${pendingCount} need maker-checker` : undefined,
          },
        ]}
      />

      {company && (
        <CompanyDetailsCard
          item={company}
          onApprove={() => void handleApprove(company)}
          onRefuse={() => void handleReject(company)}
        />
      )}
      {stageFees && (
        <CancellationStagesCard
          item={stageFees}
          onApprove={() => void handleApprove(stageFees)}
          onRefuse={() => void handleReject(stageFees)}
        />
      )}

      <KCard
        title="System Settings & Thresholds"
        right={
          <input
            type="search"
            aria-label="Filter settings"
            placeholder="Filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-8 px-2.5 text-[12px] bg-card border border-line rounded-lg text-ink w-48"
          />
        }
      >
        {filtered.length === 0 ? (
          <Empty title="No settings match filter" />
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((s) => {
              const sensitive = isSensitiveSetting(s.key);
              const isPending = s.status === "pending_approval";
              const isEditing = editingKey === s.key;
              return (
                <div key={s.key} className="py-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 max-w-xl min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium text-ink text-[13px] break-all">
                          {s.key}
                        </span>
                        {sensitive && <Pill tone="navy">Maker-Checker</Pill>}
                        {isPending && <Pill tone="hold">Pending Approval</Pill>}
                      </div>

                      <div className="text-[12px] text-mute flex flex-wrap items-center gap-x-4 gap-y-1">
                        <div className="min-w-0">
                          Value:{" "}
                          <span className="text-ink font-semibold bg-muted px-1.5 py-0.5 rounded break-words">
                            {settingText(s.key, s.value)}
                          </span>
                        </div>
                        {isPending && (
                          <div className="min-w-0">
                            Proposed:{" "}
                            <span className="text-saffron-deep font-semibold bg-saffron/10 px-1.5 py-0.5 rounded break-words">
                              {settingText(s.key, s.pendingValue)}
                            </span>
                          </div>
                        )}
                        <div>v{s.version}</div>
                        <div>Effective {fmtDate(s.effectiveFrom)}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isPending && (
                        <>
                          <Btn
                            needs="settings.approve"
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleReject(s)}
                          >
                            Refuse
                          </Btn>
                          <Btn
                            needs="settings.approve"
                            size="sm"
                            variant="primary"
                            onClick={() => void handleApprove(s)}
                          >
                            Approve
                          </Btn>
                        </>
                      )}
                      <Btn
                        needs="settings.manage"
                        size="sm"
                        variant="secondary"
                        onClick={() => (isEditing ? setEditingKey(null) : startEdit(s))}
                      >
                        {isEditing ? "Cancel" : "Edit"}
                      </Btn>
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, s.key)}
                      className="bg-canvas p-4 rounded-lg border border-line space-y-3 text-[13px]"
                    >
                      {editErr && <div className="text-destructive text-[12px]">{editErr}</div>}
                      {sensitive && (
                        <div className="text-[12px] text-saffron-deep font-medium">
                          Note: This setting is sensitive. Changes require maker-checker approval by
                          another administrator.
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="setting-value"
                            className="text-[12px] text-ink font-medium block mb-1"
                          >
                            New value
                          </label>
                          <input
                            id="setting-value"
                            required
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            className="w-full h-9 px-3 bg-card border border-line rounded-lg text-ink font-mono text-[12px]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="setting-reason"
                            className="text-[12px] text-ink font-medium block mb-1"
                          >
                            Reason
                          </label>
                          <input
                            id="setting-reason"
                            required
                            value={editReason}
                            onChange={(e) => setEditReason(e.target.value)}
                            className="w-full h-9 px-3 bg-card border border-line rounded-lg text-ink text-[12px]"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <Btn
                          size="sm"
                          variant="secondary"
                          type="button"
                          onClick={() => setEditingKey(null)}
                        >
                          Cancel
                        </Btn>
                        <Btn size="sm" type="submit" disabled={update.isPending}>
                          {update.isPending ? "Saving…" : "Save change"}
                        </Btn>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </KCard>
    </div>
  );
}
