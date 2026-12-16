import { useState } from "react";
import { useMissingFiles, useSystemOverview } from "@/lib/admin-users-api";
import { fmtDate } from "@/lib/format";
import { Btn, Empty, KCard, Loading, Pill, Row, Stats } from "@/components/app/kit";
import { SettingsPanel } from "./SettingsPanel";

const str = (d: Record<string, unknown>, k: string) =>
  typeof d[k] === "string" ? d[k] : undefined;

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

      <KCard title="Backups" bodyClass="px-5 divide-y divide-line">
        {data.backups.length ? (
          data.backups.map((b) => {
            const bytes = Number(b.detail["sizeBytes"]);
            return (
              <Row
                key={b._id}
                k={
                  <span className="flex items-center gap-2">
                    <Pill tone={b.type === "restore" ? "hold" : "verified"}>{b.type}</Pill>
                    {bytes > 0 && `${Math.round(bytes / 1024)} KB`}
                    {str(b.detail, "status")}
                  </span>
                }
                v={fmtDate(b.at)}
              />
            );
          })
        ) : (
          <Empty title="No backups" />
        )}
      </KCard>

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
