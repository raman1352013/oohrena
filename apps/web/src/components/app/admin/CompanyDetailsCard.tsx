import { useState } from "react";
import { toast } from "sonner";
import {
  companyDetailsInput,
  stateName,
  type CompanyDetails,
  type StateCode,
  type SystemSettingItem,
} from "@oohrena/shared";
import { Btn, KCard, Notice, Pill, Row } from "@/components/app/kit";
import { Field } from "@/components/app/AuthShell";
import { CascadingCityPicker } from "@/components/app/LocationFields";
import { ask } from "@/components/app/ask";
import { useUpdateSetting } from "@/lib/settings-api";

/** What a tax invoice prints about OOHRENA; also what a second Admin reads before approving a change. */
export function CompanyRows({ d }: { d: CompanyDetails }) {
  const a = d.address;
  return (
    <div className="divide-y divide-line">
      <Row k="Registered name" v={d.legalName} />
      <Row k="GSTIN" v={<span className="font-mono">{d.gstin}</span>} />
      <Row
        k="Address"
        v={[a.line1, a.line2, a.city, stateName(a.stateCode), a.pin].filter(Boolean).join(", ")}
      />
      <Row k="Clients pay to" v={d.bank.accountName} />
      <Row k="Account number" v={<span className="font-mono">{d.bank.accountNo}</span>} />
      <Row k="IFSC" v={<span className="font-mono">{d.bank.ifsc}</span>} />
      <Row k="Bank" v={d.bank.bankName} />
    </div>
  );
}

const toForm = (d: CompanyDetails | null) => ({
  legalName: d?.legalName ?? "",
  gstin: d?.gstin ?? "",
  line1: d?.address.line1 ?? "",
  line2: d?.address.line2 ?? "",
  city: d?.address.city ?? "",
  stateCode: (d?.address.stateCode ?? "") as StateCode | "",
  pin: d?.address.pin ?? "",
  accountName: d?.bank.accountName ?? "",
  accountNo: d?.bank.accountNo ?? "",
  // Typed twice: one wrong digit would send every client's money to somebody else.
  accountNoAgain: d?.bank.accountNo ?? "",
  ifsc: d?.bank.ifsc ?? "",
  bankName: d?.bank.bankName ?? "",
});
type Form = ReturnType<typeof toForm>;

/** The setting `company.details`: name, GSTIN, address and bank account on every tax invoice. */
export function CompanyDetailsCard({
  item,
  onApprove,
  onRefuse,
}: {
  item: SystemSettingItem;
  onApprove: () => void;
  onRefuse: () => void;
}) {
  const update = useUpdateSetting();
  const now = item.value as CompanyDetails | null;
  const proposed = item.pendingValue as CompanyDetails | null | undefined;
  const [f, setF] = useState<Form>();
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((x) => (x ? { ...x, [k]: e.target.value } : x));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f) return;
    const r = companyDetailsInput.safeParse({
      legalName: f.legalName,
      gstin: f.gstin,
      address: {
        line1: f.line1,
        ...(f.line2.trim() ? { line2: f.line2 } : {}),
        city: f.city,
        stateCode: f.stateCode,
        pin: f.pin,
      },
      bank: {
        accountName: f.accountName,
        accountNo: f.accountNo,
        ifsc: f.ifsc,
        bankName: f.bankName,
      },
    });
    const bad: Record<string, string> = {};
    for (const i of r.error?.issues ?? []) bad[String(i.path.at(-1))] ??= i.message;
    if (f.accountNo.trim() !== f.accountNoAgain.trim())
      bad["accountNoAgain"] = "Account numbers don't match";
    setErr(bad);
    if (!r.success || Object.keys(bad).length) return;
    const why = await ask({
      title: "Change company details",
      action: "Send for approval",
      label: "Checked against (GST certificate, cancelled cheque)",
    });
    if (!why) return;
    update.mutate(
      { key: item.key, value: r.data, reason: why.reason },
      {
        onSuccess: () => {
          toast.success("Sent for approval");
          setF(undefined);
        },
        onError: (x) => toast.error(x.message),
      },
    );
  }

  return (
    <KCard
      title="Company details"
      right={
        <div className="flex items-center gap-2">
          {!now && !proposed && <Pill tone="danger">Not entered</Pill>}
          {proposed && <Pill tone="hold">Pending Approval</Pill>}
          {!f && (
            <Btn
              needs="settings.manage"
              size="sm"
              variant="secondary"
              onClick={() => {
                setErr({});
                setF(toForm(proposed ?? now));
              }}
            >
              {now || proposed ? "Edit" : "Add"}
            </Btn>
          )}
        </div>
      }
    >
      {f ? (
        <form onSubmit={(e) => void save(e)} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              id="co-name"
              label="Registered name"
              required
              value={f.legalName}
              error={err["legalName"]}
              onChange={set("legalName")}
            />
            <Field
              id="co-gstin"
              label="GSTIN"
              required
              autoCapitalize="characters"
              value={f.gstin}
              error={err["gstin"]}
              onChange={set("gstin")}
            />
            <Field
              id="co-line1"
              label="Registered address"
              required
              value={f.line1}
              error={err["line1"]}
              onChange={set("line1")}
            />
            <Field
              id="co-line2"
              label="Address line 2"
              value={f.line2}
              error={err["line2"]}
              onChange={set("line2")}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <CascadingCityPicker
              city={f.city}
              stateValue={f.stateCode}
              onCityChange={(city) => setF((x) => (x ? { ...x, city } : x))}
              onStateChange={(_, code) => setF((x) => (x ? { ...x, stateCode: code } : x))}
              required
              cityError={err["city"] ?? err["stateCode"]}
              idPrefix="co"
            />
            <Field
              id="co-pin"
              label="PIN"
              required
              inputMode="numeric"
              value={f.pin}
              error={err["pin"]}
              onChange={set("pin")}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              id="co-acname"
              label="Account holder (clients pay here)"
              required
              value={f.accountName}
              error={err["accountName"]}
              onChange={set("accountName")}
            />
            <Field
              id="co-bank"
              label="Bank"
              required
              value={f.bankName}
              error={err["bankName"]}
              onChange={set("bankName")}
            />
            <Field
              id="co-acno"
              label="Account number"
              required
              inputMode="numeric"
              autoComplete="off"
              value={f.accountNo}
              error={err["accountNo"]}
              onChange={set("accountNo")}
            />
            <Field
              id="co-acno2"
              label="Account number again"
              required
              inputMode="numeric"
              autoComplete="off"
              value={f.accountNoAgain}
              error={err["accountNoAgain"]}
              onChange={set("accountNoAgain")}
            />
            <Field
              id="co-ifsc"
              label="IFSC"
              required
              autoCapitalize="characters"
              value={f.ifsc}
              error={err["ifsc"]}
              onChange={set("ifsc")}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Btn size="sm" variant="secondary" type="button" onClick={() => setF(undefined)}>
              Cancel
            </Btn>
            <Btn size="sm" type="submit" loading={update.isPending}>
              Send for approval
            </Btn>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {now ? (
            <CompanyRows d={now} />
          ) : (
            <Notice tone="hold">
              No tax invoice can be issued until these are entered and approved.
            </Notice>
          )}
          {proposed && (
            <div className="rounded-lg border border-hold/30 p-3">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold">
                Waiting for a second Admin
                <span className="flex gap-2">
                  <Btn needs="settings.approve" size="sm" variant="secondary" onClick={onRefuse}>
                    Refuse
                  </Btn>
                  <Btn needs="settings.approve" size="sm" onClick={onApprove}>
                    Approve
                  </Btn>
                </span>
              </div>
              <CompanyRows d={proposed} />
            </div>
          )}
        </div>
      )}
    </KCard>
  );
}
