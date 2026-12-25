import { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import {
  useMissingFiles,
  useSendTestEmail,
  useSystemOverview,
  type SystemOverviewData,
} from "@/lib/admin-users-api";
import { useCan } from "@/lib/auth";
import { useBackupActions, useBackups } from "@/lib/management-api";
import { fmtDate } from "@/lib/format";
import { Btn, Empty, KCard, Loading, Notice, Pill, Row, Stats } from "@/components/app/kit";
import { SettingsPanel } from "./SettingsPanel";

const str = (d: Record<string, unknown>, k: string) =>
  typeof d[k] === "string" ? d[k] : undefined;
/** "booking.created" → "Booking created". */
const eventText = (event: string) =>
  event.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Uploads whose bytes are gone; the vendor or installer has to upload them again. */
function MissingFiles() {
  const [run, setRun] = useState(false);
  const q = useMissingFiles(run);
  return (
    <KCard
      title="Missing files"
      bodyClass="px-5 divide-y divide-line"
      right={
        <Btn
          variant="ghost"
          size="sm"
          disabled={q.isFetching}
          onClick={() => (run ? void q.refetch() : setRun(true))}
        >
          Check
        </Btn>
      }
    >
      {!run ? null : q.isPending ? (
        <Loading rows={1} />
      ) : q.isError ? (
        <Empty title="Couldn't check files" />
      ) : !q.data.missing.length ? (
        <Empty title={`No missing files (${q.data.checked} checked)`} />
      ) : (
        q.data.missing.map((f) => (
          <Row
            key={f.fileId}
            k={
              <span className="flex flex-wrap items-center gap-2">
                <Pill tone="danger">{f.kind}</Pill>
                <span className="font-mono text-[12px]">{f.vendorId ?? f.ownerUserId}</span>
                <span className="text-mute">{f.storage}</span>
              </span>
            }
            v={fmtDate(f.uploadedAt)}
          />
        ))
      )}
    </KCard>
  );
}

const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Priority 1: the daily encrypted backup, the last restore test, and a copy to keep outside the server. */
function Backups() {
  const q = useBackups();
  const a = useBackupActions();
  const fail = (e: Error) => toast.error(e.message);
  return (
    <KCard
      title="Backups"
      bodyClass="px-5 divide-y divide-line"
      right={
        <>
          <Btn
            needs="system.backup"
            size="sm"
            variant="secondary"
            loading={a.save.isPending}
            onClick={() => a.save.mutate(undefined, { onError: fail })}
          >
            <Download size={14} />
            Download
          </Btn>
          <Btn
            needs="system.backup"
            size="sm"
            loading={a.run.isPending}
            disabled={!q.data?.configured}
            onClick={() =>
              a.run.mutate(undefined, {
                onSuccess: () => toast.success("Backup saved and checked"),
                onError: fail,
              })
            }
          >
            Back up now
          </Btn>
        </>
      }
    >
      {q.isPending ? (
        <Loading rows={2} />
      ) : q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <>
          {!q.data.configured && (
            <div className="py-3">
              <Notice tone="hold">
                No backup storage is set on the server, so the daily backup can't run.
              </Notice>
            </div>
          )}
          <Row
            k="Last good backup"
            v={
              q.data.lastGood ? (
                <span className="inline-flex flex-wrap items-center justify-end gap-2">
                  {q.data.stale && <Pill tone="danger">Older than a day</Pill>}
                  {fmtDate(q.data.lastGood.at)} · {size(q.data.lastGood.bytes)} ·{" "}
                  {q.data.lastGood.documents.toLocaleString("en-IN")} records
                </span>
              ) : (
                <Pill tone="danger">None</Pill>
              )
            }
          />
          <Row
            k="Last restore test"
            v={
              q.data.lastRestoreTest ? (
                <span className="inline-flex flex-wrap items-center justify-end gap-2">
                  <Pill tone={q.data.lastRestoreTest.ok ? "verified" : "danger"}>
                    {q.data.lastRestoreTest.ok ? "Passed" : "Failed"}
                  </Pill>
                  {fmtDate(q.data.lastRestoreTest.at)}
                </span>
              ) : (
                <Pill tone="danger">None</Pill>
              )
            }
          />
          {q.data.events.slice(0, 8).map((e) => {
            const ok = e.detail["ok"] !== false;
            const bytes = Number(e.detail["bytes"] ?? e.detail["sizeBytes"]);
            return (
              <Row
                key={`${e.type}${e.at}`}
                k={
                  <span className="flex flex-wrap items-center gap-2">
                    <Pill tone={ok ? "neutral" : "danger"}>{e.type}</Pill>
                    {[bytes > 0 && size(bytes), str(e.detail, "error") ?? str(e.detail, "where")]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                }
                v={fmtDate(e.at)}
              />
            );
          })}
        </>
      )}
    </KCard>
  );
}

/** Can the server send invites and reset links, and what happened to the last emails. */
function EmailDelivery({ email }: { email: SystemOverviewData["email"] }) {
  const test = useSendTestEmail();
  const canTest = useCan("settings.manage");
  return (
    <KCard
      title="Email"
      bodyClass="px-5 divide-y divide-line"
      right={
        canTest ? (
          <Btn
            variant="ghost"
            size="sm"
            disabled={test.isPending}
            onClick={() =>
              test.mutate(undefined, {
                onSuccess: (r) =>
                  r.sent
                    ? toast.success(`Test email sent to ${r.to}`)
                    : toast.error(`Test email failed: ${r.error ?? "unknown error"}`),
                onError: (e) => toast.error(e.message),
              })
            }
          >
            Send test email
          </Btn>
        ) : undefined
      }
    >
      {!email.configured && (
        <div className="py-3">
          <Notice tone="hold">
            Email is not set up (SMTP_URL). Invitations and password reset emails are not sent.
          </Notice>
        </div>
      )}
      <Row
        k="Provider"
        v={
          <Pill tone={email.configured ? "verified" : "danger"}>{email.smtpHost ?? "Not set"}</Pill>
        }
      />
      <Row k="From" v={email.from} />
      <Row k="Links open" v={<span className="font-mono">{email.linksOpen}</span>} />
      <Row
        k="Last sent"
        v={
          email.lastSent
            ? `${fmtDate(email.lastSent.at)} · ${eventText(email.lastSent.event)}`
            : "—"
        }
      />
      <Row
        k="Last failed"
        v={
          email.lastFailed ? (
            <span className="text-destructive">
              {fmtDate(email.lastFailed.at)} · {eventText(email.lastFailed.event)}
              {email.lastFailed.error ? ` · ${email.lastFailed.error}` : ""}
            </span>
          ) : (
            "—"
          )
        }
      />
    </KCard>
  );
}

export function SystemOverview() {
  const { data, isLoading } = useSystemOverview();
  if (isLoading || !data) return <Loading />;

  const lastDeploy = data.deployments[0];
  return (
    <div className="space-y-6">
      <Stats
        items={[
          { label: "Errors", value: data.errorCount, tone: data.errorCount ? "danger" : undefined },
          { label: "Last deploy", value: lastDeploy ? fmtDate(lastDeploy.at) : "—" },
        ]}
      />

      <KCard title="Running" bodyClass="px-5 divide-y divide-line">
        <Row
          k="API commit"
          v={<span className="font-mono">{data.running.commit ?? "Unknown"}</span>}
        />
        <Row k="API started" v={fmtDate(data.running.startedAt)} />
        <Row k="Web commit" v={<span className="font-mono">{__WEB_COMMIT__ || "Unknown"}</span>} />
        <Row k="Environment" v={data.running.environment} />
        <Row
          k="File storage"
          v={
            <Pill tone={data.running.storage === "disk" ? "danger" : "verified"}>
              {data.running.storage}
            </Pill>
          }
        />
      </KCard>

      <KCard title="Deploys" bodyClass="px-5 divide-y divide-line">
        {data.deployments.length ? (
          data.deployments.map((d) => (
            <Row
              key={d._id}
              k={
                <span className="font-mono">
                  {[str(d.detail, "version"), str(d.detail, "commit"), str(d.detail, "environment")]
                    .filter(Boolean)
                    .join(" · ") || "Release"}
                </span>
              }
              v={fmtDate(d.at)}
            />
          ))
        ) : (
          <Empty title="No deploys" />
        )}
      </KCard>

      <EmailDelivery email={data.email} />

      <Backups />

      <MissingFiles />

      {data.recentErrors.length > 0 && (
        <KCard title="Recent errors" bodyClass="divide-y divide-line">
          {data.recentErrors.map((err) => (
            <div key={err._id} className="p-4 text-[12px]">
              <div className="text-mute">{fmtDate(err.at)}</div>
              <pre className="mt-1 p-2 bg-muted rounded text-[11px] font-mono overflow-x-auto">
                {JSON.stringify(err.detail, null, 2)}
              </pre>
            </div>
          ))}
        </KCard>
      )}

      <SettingsPanel />
    </div>
  );
}
