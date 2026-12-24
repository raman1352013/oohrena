import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PERMIT_STATE_LABEL, type PermitState } from "@oohrena/shared";
import { ApiError, assetUrl } from "@/lib/api";
import { fmtDay } from "@/lib/format";
import { useAdminPermits, useMyPermit, useSavePermit, type PermitView } from "@/lib/permit-api";
import { Field, FormError } from "@/components/app/AuthShell";
import { Btn, Empty, KCard, Loading, Pill, Tabs } from "@/components/app/kit";

const TONE: Record<PermitState, "verified" | "hold" | "danger" | "neutral"> = {
  not_declared: "neutral",
  not_required: "neutral",
  valid: "verified",
  expiring: "hold",
  expired: "danger",
};

export function PermitPill({ p }: { p: Pick<PermitView, "state" | "daysLeft"> }) {
  const label =
    p.state === "expiring" && p.daysLeft !== null
      ? `Expires in ${p.daysLeft}d`
      : PERMIT_STATE_LABEL[p.state];
  return <Pill tone={TONE[p.state]}>{label}</Pill>;
}

/** Vendor: permit section inside the listing editor (Blueprint §5.4). */
export function PermitSection({ inventoryId }: { inventoryId: string }) {
  const q = useMyPermit(inventoryId);
  const save = useSavePermit();
  const [required, setRequired] = useState(true);
  const [permitNumber, setNumber] = useState("");
  const [authority, setAuthority] = useState("");
  const [validFrom, setFrom] = useState("");
  const [validTo, setTo] = useState("");
  const [file, setFile] = useState<File>();
  const [err, setErr] = useState<string>();
  const [fieldErr, setFieldErr] = useState<
    Partial<Record<"permitNumber" | "authority" | "validFrom" | "validTo" | "file", string>>
  >({});

  useEffect(() => {
    const p = q.data;
    if (!p) return;
    setRequired(p.state === "not_declared" ? true : p.required);
    setNumber(p.permitNumber ?? "");
    setAuthority(p.authority ?? "");
    setFrom(p.validFrom ?? "");
    setTo(p.validTo ?? "");
  }, [q.data]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    setFieldErr({});
    save.mutate(
      {
        inventoryId,
        required,
        ...(required ? { permitNumber, authority, validFrom, validTo, file } : {}),
      },
      {
        onSuccess: () => {
          setFile(undefined);
          toast.success("Permit saved");
        },
        onError: (x) => {
          setErr(x.message);
          if (x instanceof ApiError) {
            const fe =
              (x.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors ??
              {};
            setFieldErr(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v[0] ?? ""])));
          }
        },
      },
    );
  }

  return (
    <section className="border-t border-line pt-4 mt-2 space-y-3">
      <div className="flex items-center gap-3">
        <div className="font-semibold text-[14px] mr-auto">Permit</div>
        {q.data && <PermitPill p={q.data} />}
      </div>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <FormError message={q.error.message} />
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <FormError message={err} />
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
            />
            Site needs a permit
          </label>
          {required && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field
                id="permit-number"
                label="Permit number"
                value={permitNumber}
                onChange={(e) => setNumber(e.target.value)}
                error={fieldErr.permitNumber}
              />
              <Field
                id="permit-authority"
                label="Issued by"
                value={authority}
                onChange={(e) => setAuthority(e.target.value)}
                error={fieldErr.authority}
              />
              <Field
                id="permit-from"
                label="Valid from"
                type="date"
                value={validFrom}
                onChange={(e) => setFrom(e.target.value)}
                error={fieldErr.validFrom}
              />
              <Field
                id="permit-to"
                label="Valid to (no bookings after this)"
                type="date"
                value={validTo}
                onChange={(e) => setTo(e.target.value)}
                error={fieldErr.validTo}
              />
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="permit-file" className="text-[13px]">
                  {q.data?.hasFile
                    ? "Permit document (on file; attach the new one when renewing)"
                    : "Permit document (PDF, JPG or PNG)"}
                </label>
                <input
                  id="permit-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(e) => setFile(e.target.files?.[0])}
                  className="block text-[13px]"
                />
                {fieldErr.file && <p className="text-[12px] text-destructive">{fieldErr.file}</p>}
              </div>
            </div>
          )}
          <Btn type="submit" size="sm" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save permit"}
          </Btn>
        </form>
      )}
    </section>
  );
}

/** Admin: permits expiring within the reminder window, or expired. */
export function AdminPermits() {
  const [tab, setTab] = useState<"expiring" | "expired">("expiring");
  const q = useAdminPermits(tab);
  return (
    <KCard>
      <Tabs
        tabs={[
          { id: "expiring", label: "Expiring" },
          { id: "expired", label: "Expired" },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="pt-3">
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <FormError message={q.error.message} />
        ) : !q.data?.length ? (
          <Empty title={tab === "expiring" ? "No permits expiring" : "No expired permits"} />
        ) : (
          <div className="divide-y divide-line">
            {q.data.map((p) => (
              <div key={p.inventoryId} className="py-3 flex flex-wrap items-center gap-3">
                <span className="font-mono text-[12px]">{p.inventoryId}</span>
                <span className="text-[13px]">{p.permitNumber}</span>
                <span className="text-[12px] text-mute mr-auto">{p.authority}</span>
                <span className="text-[12px]">{fmtDay(p.validTo)}</span>
                <PermitPill p={p} />
                {p.fileId && (
                  <a
                    href={assetUrl(`/api/v1/files/${p.fileId}`)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[12px] underline"
                  >
                    Document
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </KCard>
  );
}
