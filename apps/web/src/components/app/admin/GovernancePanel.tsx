import { useState } from "react";
import { toast } from "sonner";
import { FileCheck2, IndianRupee, Plus, ShieldAlert, Users2 } from "lucide-react";
import {
  PARTNER_CATEGORIES,
  RATE_CARD_UNITS,
  rateCardCreateInput,
  todayIST,
  type PartnerCategory,
  type RateCardTargetType,
  type RateCardUnit,
} from "@oohrena/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Btn, KCard, Loading, Pill, Stats, Tabs } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ask } from "@/components/app/ask";
import { Field, FormError } from "@/components/app/AuthShell";
import { inr, selectCls } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { useAdminVendors } from "@/lib/inventory-api";
import {
  useAdminAuthorizations,
  useAdminRateCards,
  useCreateRateCard,
  useDecideAuthorization,
  useDecidePartnerCategory,
  useExpiringPermits,
  type AdminRateCardRow,
  type ExpiringPermitRow,
  type OwnerAuthorizationRow,
} from "@/lib/governance-api";

type GovTab = "categories" | "authorizations" | "rates" | "permits";

const CAT_LABEL: Record<PartnerCategory, string> = {
  media_owner: "Media Owner",
  media_vendor: "Media Vendor",
  printing_partner: "Printing Partner",
  execution_partner: "Execution Partner",
  monitoring_partner: "Monitoring Partner",
};

const statusTone = (s: string) =>
  s === "approved" || s === "active"
    ? "verified"
    : s === "pending" || s === "expiring_soon"
      ? "hold"
      : s === "rejected" || s === "revoked" || s === "suspended" || s === "expired"
        ? "danger"
        : "neutral";

/** Phase 1 Admin Governance Console: Partner Categories, Owner Authorizations, 4-Level Rate Cards & Permits. */
export function GovernancePanel() {
  const [tab, setTab] = useState<GovTab>("categories");
  const vendors = useAdminVendors();
  const auths = useAdminAuthorizations();
  const rates = useAdminRateCards();
  const permits = useExpiringPermits(30);

  const pendingCats = (vendors.data?.items ?? []).reduce(
    (sum, v) => sum + (v.categoryApprovals ?? []).filter((c) => c.status === "pending").length,
    0,
  );
  const pendingAuths = (auths.data?.items ?? []).filter((a) => a.status === "pending").length;
  const activeRates = (rates.data?.items ?? []).filter((r) => r.status === "active").length;
  const permitAlerts = (permits.data ?? []).length;

  return (
    <div className="space-y-5">
      <Stats
        items={[
          { label: "Pending categories", value: pendingCats, icon: Users2, iconTone: "bg-hold-soft text-hold" },
          { label: "Pending authorizations", value: pendingAuths, icon: FileCheck2, iconTone: "bg-navy text-white" },
          { label: "Active rate cards", value: activeRates, icon: IndianRupee, iconTone: "bg-verified-soft text-verified" },
          {
            label: "Permit alerts (30d)",
            value: permitAlerts,
            icon: ShieldAlert,
            iconTone: "bg-saffron/15 text-saffron-deep",
            alert: permitAlerts ? `${permitAlerts} need attention` : undefined,
          },
        ]}
      />

      <Tabs
        value={tab}
        onChange={(id) => setTab(id as GovTab)}
        tabs={[
          { id: "categories", label: "Partner categories", n: pendingCats },
          { id: "authorizations", label: "Owner authorizations", n: pendingAuths },
          { id: "rates", label: "4-level rate cards", n: activeRates },
          { id: "permits", label: "Expiring permits", n: permitAlerts },
        ]}
      />

      {tab === "categories" && <PartnerCategoriesSection />}
      {tab === "authorizations" && <AuthorizationsSection />}
      {tab === "rates" && <RateCardsSection />}
      {tab === "permits" && <ExpiringPermitsSection />}
    </div>
  );
}

type CategoryRow = {
  key: string;
  vendorId: string;
  legalName: string;
  city: string;
  kycStatus: string;
  category: PartnerCategory;
  status: string;
  reason: string | null;
};

function PartnerCategoriesSection() {
  const vendors = useAdminVendors();
  const decide = useDecidePartnerCategory();

  const rows: CategoryRow[] = (vendors.data?.items ?? []).flatMap((v) =>
    (v.categoryApprovals ?? []).map((c) => ({
      key: `${v.vendorId}::${c.category}`,
      vendorId: v.vendorId,
      legalName: v.legalName,
      city: v.city,
      kycStatus: v.kycStatus,
      category: c.category,
      status: c.status,
      reason: c.reason ?? null,
    })),
  );

  async function act(row: CategoryRow, decision: "approve" | "reject" | "suspend" | "reinstate") {
    let reason: string | undefined;
    if (decision !== "approve") {
      const res = await ask({
        title: `${decision[0]!.toUpperCase()}${decision.slice(1)} ${CAT_LABEL[row.category]}`,
        action: decision[0]!.toUpperCase() + decision.slice(1),
        danger: decision === "reject" || decision === "suspend",
        body: `${row.legalName} (${row.vendorId})`,
      });
      if (!res) return;
      reason = res.reason;
    }
    decide.mutate(
      { vendorId: row.vendorId, category: row.category, decision, reason },
      {
        onSuccess: () => toast.success(`${row.legalName}: ${CAT_LABEL[row.category]} ${decision}d`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  const columns: ColumnDef<CategoryRow>[] = [
    {
      id: "vendor",
      header: "Partner",
      accessorFn: (r) => `${r.legalName} ${r.vendorId} ${r.city}`,
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-semibold">{r.legalName}</div>
          <div className="text-[12px] text-mute">
            <span className="font-mono">{r.vendorId}</span> · {r.city}
          </div>
        </div>
      ),
    },
    {
      id: "kycStatus",
      header: "Base KYC",
      accessorKey: "kycStatus",
      sortable: true,
      cell: (r) => <Pill tone={statusTone(r.kycStatus)}>{r.kycStatus}</Pill>,
    },
    {
      id: "category",
      header: "Category",
      accessorKey: "category",
      sortable: true,
      filterable: true,
      filterOptions: PARTNER_CATEGORIES.map((c) => ({ label: CAT_LABEL[c], value: c })),
      cell: (r) => <span className="font-medium">{CAT_LABEL[r.category]}</span>,
    },
    {
      id: "status",
      header: "Category Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (r) => (
        <div>
          <Pill tone={statusTone(r.status)}>{r.status}</Pill>
          {r.reason && <div className="text-[11px] text-mute mt-0.5">{r.reason}</div>}
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (r) => (
        <div className="inline-flex gap-1.5">
          {r.status === "pending" && (
            <>
              <Btn size="sm" disabled={decide.isPending} onClick={() => void act(r, "approve")}>
                Approve
              </Btn>
              <Btn size="sm" variant="danger" disabled={decide.isPending} onClick={() => void act(r, "reject")}>
                Reject
              </Btn>
            </>
          )}
          {r.status === "approved" && (
            <Btn size="sm" variant="danger" disabled={decide.isPending} onClick={() => void act(r, "suspend")}>
              Suspend
            </Btn>
          )}
          {r.status === "suspended" && (
            <Btn size="sm" variant="secondary" disabled={decide.isPending} onClick={() => void act(r, "reinstate")}>
              Reinstate
            </Btn>
          )}
        </div>
      ),
    },
  ];

  return (
    <KCard title={`Partner category approvals (${rows.length})`} bodyClass="p-4">
      {vendors.isPending ? (
        <Loading />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(r) => r.key}
          emptyTitle="No partner category applications"
          searchPlaceholder="Search partner or category..."
        />
      )}
    </KCard>
  );
}

function AuthorizationsSection() {
  const auths = useAdminAuthorizations();
  const decide = useDecideAuthorization();
  const rows = auths.data?.items ?? [];

  async function act(row: OwnerAuthorizationRow, decision: "approve" | "reject" | "revoke") {
    let reason: string | undefined;
    if (decision !== "approve") {
      const res = await ask({
        title: `${decision[0]!.toUpperCase()}${decision.slice(1)} ${row.authorizationId}`,
        action: decision[0]!.toUpperCase() + decision.slice(1),
        danger: true,
        body: `Owner: ${row.ownerName} → Vendor: ${row.authorizedVendorId}`,
      });
      if (!res) return;
      reason = res.reason;
    }
    decide.mutate(
      { id: row.authorizationId, decision, reason },
      {
        onSuccess: () => toast.success(`${row.authorizationId} updated`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  const columns: ColumnDef<OwnerAuthorizationRow>[] = [
    {
      id: "authorizationId",
      header: "Auth ID",
      accessorKey: "authorizationId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "ownerName",
      header: "Media Owner",
      accessorFn: (r) => `${r.ownerName} ${r.ownerVendorId ?? ""}`,
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-semibold">{r.ownerName}</div>
          {r.ownerVendorId && <div className="text-[11px] font-mono text-mute">{r.ownerVendorId}</div>}
        </div>
      ),
    },
    {
      id: "authorizedVendorId",
      header: "Authorized Vendor",
      accessorKey: "authorizedVendorId",
      sortable: true,
      className: "font-mono text-[12px]",
    },
    {
      id: "authority",
      header: "Permissions",
      accessorFn: (r) => `${r.scope} ${r.canSubmitAllClear ? "all_clear" : ""}`,
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          <Pill tone="neutral">{r.scope === "all_owner_assets" ? "All owner assets" : `${r.inventoryIds.length} asset(s)`}</Pill>
          {r.canSubmitAllClear && <Pill tone="saffron">All Clear authority</Pill>}
        </div>
      ),
    },
    {
      id: "validity",
      header: "Validity",
      accessorKey: "validTo",
      sortable: true,
      className: "text-[12px] whitespace-nowrap text-mute",
      cell: (r) => `${r.validFrom} → ${r.validTo}`,
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill>,
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (r) => (
        <div className="inline-flex gap-1.5">
          {r.status === "pending" && (
            <>
              <Btn size="sm" disabled={decide.isPending} onClick={() => void act(r, "approve")}>
                Approve
              </Btn>
              <Btn size="sm" variant="danger" disabled={decide.isPending} onClick={() => void act(r, "reject")}>
                Reject
              </Btn>
            </>
          )}
          {r.status === "approved" && (
            <Btn size="sm" variant="danger" disabled={decide.isPending} onClick={() => void act(r, "revoke")}>
              Revoke
            </Btn>
          )}
        </div>
      ),
    },
  ];

  return (
    <KCard title={`Owner-to-vendor authorizations (${rows.length})`} bodyClass="p-4">
      {auths.isPending ? (
        <Loading />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(r) => r.authorizationId}
          emptyTitle="No authorization letters"
          searchPlaceholder="Search ID, owner or vendor..."
        />
      )}
    </KCard>
  );
}

function RateCardsSection() {
  const rates = useAdminRateCards();
  const [creating, setCreating] = useState(false);
  const rows = rates.data?.items ?? [];

  const columns: ColumnDef<AdminRateCardRow>[] = [
    {
      id: "rateVersionId",
      header: "Version",
      accessorKey: "rateVersionId",
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-mono text-[12px]">{r.rateVersionId}</div>
          <div className="text-[11px] text-mute">v{r.version} · {r.pricingUnit.replace("_", " ")}</div>
        </div>
      ),
    },
    {
      id: "target",
      header: "Target",
      accessorFn: (r) => `${r.vendorId} ${r.inventoryId ?? ""} ${r.serviceName ?? ""}`,
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-medium">
            {r.targetType === "inventory" ? r.inventoryId : `${r.serviceName} (${r.partnerCategory})`}
          </div>
          <div className="text-[11px] font-mono text-mute">{r.vendorId}</div>
        </div>
      ),
    },
    {
      id: "partnerBaseRate",
      header: "Base",
      accessorKey: "partnerBaseRate",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (r) => inr(r.partnerBaseRate),
    },
    {
      id: "negotiatedRate",
      header: "Negotiated",
      accessorKey: "negotiatedRate",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (r) => (r.negotiatedRate != null ? inr(r.negotiatedRate) : "—"),
    },
    {
      id: "approvedProcurementRate",
      header: "Procurement",
      accessorKey: "approvedProcurementRate",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (r) => (r.approvedProcurementRate != null ? inr(r.approvedProcurementRate) : "—"),
    },
    {
      id: "clientSellingRate",
      header: "Client Rate",
      accessorKey: "clientSellingRate",
      sortable: true,
      className: "whitespace-nowrap font-semibold",
      cell: (r) => (
        <div>
          <div>{r.clientSellingRate != null ? inr(r.clientSellingRate) : "—"}</div>
          {r.marginPct != null && (
            <div className="text-[11px] text-verified">{r.marginPct}% margin</div>
          )}
        </div>
      ),
    },
    {
      id: "effectiveFrom",
      header: "Effective",
      accessorKey: "effectiveFrom",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (r) => `${r.effectiveFrom}${r.effectiveTo ? ` → ${r.effectiveTo}` : ""}`,
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (r) => <Pill tone={statusTone(r.status)}>{r.status}</Pill>,
    },
  ];

  return (
    <>
      <KCard
        title={`Immutable 4-level rate cards (${rows.length})`}
        bodyClass="p-4"
        right={
          <Btn size="sm" onClick={() => setCreating(true)}>
            <Plus size={14} />
            New version
          </Btn>
        }
      >
        {rates.isPending ? (
          <Loading />
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(r) => r.rateVersionId}
            emptyTitle="No rate cards"
            searchPlaceholder="Search vendor, asset or service..."
          />
        )}
      </KCard>
      <NewRateCardDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function NewRateCardDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateRateCard();
  const [targetType, setTargetType] = useState<RateCardTargetType>("inventory");
  const [vendorId, setVendorId] = useState("");
  const [inventoryId, setInventoryId] = useState("");
  const [partnerCategory, setPartnerCategory] = useState<PartnerCategory>("printing_partner");
  const [serviceName, setServiceName] = useState("");
  const [pricingUnit, setPricingUnit] = useState<RateCardUnit>("per_month");
  const [partnerBaseRate, setPartnerBaseRate] = useState("");
  const [negotiatedRate, setNegotiatedRate] = useState("");
  const [approvedProcurementRate, setApprovedProcurementRate] = useState("");
  const [clientSellingRate, setClientSellingRate] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(todayIST());
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(undefined);
    const payload = {
      targetType,
      vendorId: vendorId.trim(),
      ...(targetType === "inventory"
        ? { inventoryId: inventoryId.trim() }
        : { partnerCategory, serviceName: serviceName.trim() }),
      pricingUnit,
      partnerBaseRate: Number(partnerBaseRate),
      ...(negotiatedRate ? { negotiatedRate: Number(negotiatedRate) } : {}),
      ...(approvedProcurementRate ? { approvedProcurementRate: Number(approvedProcurementRate) } : {}),
      ...(clientSellingRate ? { clientSellingRate: Number(clientSellingRate) } : {}),
      effectiveFrom,
      reason: reason.trim(),
      syncToInventory: targetType === "inventory",
    };
    const parsed = rateCardCreateInput.safeParse(payload);
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Check highlighted rate card fields");
      return;
    }
    create.mutate(parsed.data, {
      onSuccess: (r) => {
        toast.success(`Created ${r.rateVersionId} (v${r.version})`);
        onClose();
      },
      onError: (error) => setErr(error instanceof ApiError ? error.message : String(error)),
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New 4-level rate card version</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <FormError message={err} />
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-[13px] text-ink">
              Target type
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as RateCardTargetType)}
                className={selectCls}
              >
                <option value="inventory">Inventory asset</option>
                <option value="partner_service">Partner service</option>
              </select>
            </label>
            <Field id="rc-vendor" label="Vendor ID" required value={vendorId} onChange={(e) => setVendorId(e.target.value)} />
          </div>

          {targetType === "inventory" ? (
            <Field id="rc-inv" label="Inventory ID" required value={inventoryId} onChange={(e) => setInventoryId(e.target.value)} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-[13px] text-ink">
                Partner category
                <select
                  value={partnerCategory}
                  onChange={(e) => setPartnerCategory(e.target.value as PartnerCategory)}
                  className={selectCls}
                >
                  {PARTNER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CAT_LABEL[c]}
                    </option>
                  ))}
                </select>
              </label>
              <Field id="rc-svc" label="Service name" required value={serviceName} onChange={(e) => setServiceName(e.target.value)} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-[13px] text-ink">
              Pricing unit
              <select
                value={pricingUnit}
                onChange={(e) => setPricingUnit(e.target.value as RateCardUnit)}
                className={selectCls}
              >
                {RATE_CARD_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u.replace("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <Field id="rc-from" label="Effective from" type="date" required value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field id="rc-base" label="Partner base rate (₹)" type="number" required value={partnerBaseRate} onChange={(e) => setPartnerBaseRate(e.target.value)} />
            <Field id="rc-neg" label="Negotiated rate (₹)" type="number" value={negotiatedRate} onChange={(e) => setNegotiatedRate(e.target.value)} />
            <Field id="rc-proc" label="Approved procurement (₹)" type="number" value={approvedProcurementRate} onChange={(e) => setApprovedProcurementRate(e.target.value)} />
            <Field id="rc-sell" label="Client selling rate (₹, hidden from partner)" type="number" value={clientSellingRate} onChange={(e) => setClientSellingRate(e.target.value)} />
          </div>

          <Field id="rc-reason" label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />

          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={create.isPending}>
              {create.isPending ? "Saving…" : "Create version"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExpiringPermitsSection() {
  const permits = useExpiringPermits(30);
  const rows = permits.data ?? [];

  const columns: ColumnDef<ExpiringPermitRow>[] = [
    {
      id: "inventoryId",
      header: "Asset",
      accessorFn: (r) => `${r.inventoryId} ${r.title} ${r.city}`,
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-semibold">{r.title}</div>
          <div className="text-[12px] text-mute">
            <span className="font-mono">{r.inventoryId}</span> · {r.city}
            {r.zone ? ` (${r.zone})` : ""}
          </div>
        </div>
      ),
    },
    {
      id: "vendorName",
      header: "Partner",
      accessorKey: "vendorName",
      sortable: true,
    },
    {
      id: "permit",
      header: "Permit",
      accessorFn: (r) => `${r.permit?.authorityName ?? ""} ${r.permit?.permitNumber ?? ""}`,
      cell: (r) => (
        <div className="text-[12px]">
          <div className="font-medium">{r.permit?.authorityName ?? "—"}</div>
          <div className="font-mono text-mute">{r.permit?.permitNumber ?? "No number"}</div>
        </div>
      ),
    },
    {
      id: "validTo",
      header: "Expiry",
      accessorFn: (r) => r.permit?.validTo ?? "",
      sortable: true,
      className: "whitespace-nowrap text-[12px]",
      cell: (r) => (
        <div>
          <div>{r.permit?.validTo ?? "—"}</div>
          {r.permit?.daysRemaining != null && (
            <div className={r.permit.daysRemaining < 0 ? "text-destructive font-medium" : "text-mute"}>
              {r.permit.daysRemaining < 0
                ? `${Math.abs(r.permit.daysRemaining)}d overdue`
                : `${r.permit.daysRemaining}d left`}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "status",
      header: "Permit Status",
      accessorFn: (r) => r.permit?.status ?? "unknown",
      sortable: true,
      cell: (r) => <Pill tone={statusTone(r.permit?.status ?? "")}>{r.permit?.status ?? "—"}</Pill>,
    },
  ];

  return (
    <KCard title={`Permits expiring within 30 days (${rows.length})`} bodyClass="p-4">
      {permits.isPending ? (
        <Loading />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(r) => r.inventoryId}
          emptyTitle="No expiring permits"
          searchPlaceholder="Search asset, partner or permit..."
        />
      )}
    </KCard>
  );
}
