import { VendorAllClear } from "@/components/app/AllClear";
import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useSession } from "@/lib/auth";
import { useMyInventory, useVendorMe } from "@/lib/inventory-api";
import { KycPill } from "@/components/app/status";
import { BankPanel, KycPanel } from "@/components/app/vendor/KycPanel";
import { ProfilePanel } from "@/components/app/vendor/ProfilePanel";
import { CsvImportCard, InventoryPanel } from "@/components/app/vendor/InventoryPanel";
import { RequestsCard } from "@/components/app/vendor/RequestsCard";
import { WorkOrdersCard } from "@/components/app/vendor/WorkOrdersCard";
import { TeamPanel } from "@/components/app/vendor/TeamPanel";
import { PartnerApplications } from "@/components/app/vendor/PartnerApplications";
import { SiteOwnership } from "@/components/app/vendor/PartnerNetworkVendor";
import { VendorShell, VENDOR_TABS, type VendorTab } from "@/components/app/vendor/VendorShell";
import { Btn, KCard, Loading, Pill, btnClass } from "@/components/app/kit";
import { VendorPayables } from "@/components/app/FinanceCards";
import { VENDOR_ROLE_LABELS, type OnboardingReward, type VendorRole } from "@oohrena/shared";
import { OnboardingWizard } from "@/components/app/vendor/OnboardingWizard";
import { VendorDashboard } from "@/components/app/vendor/VendorDashboard";
import { ReverifyCard } from "@/components/app/vendor/ReverifyCard";
import { WalletPanel } from "@/components/app/WalletPanel";
import { GiftBox } from "@/components/app/GiftBox";
import { ServiceWorkOrdersCard } from "@/components/app/vendor/ServiceWorkOrdersCard";
import { MyAgreement } from "@/components/app/agreements/Agreements";
import { MySupport } from "@/components/app/support/Support";
import { TrainingRecords } from "@/components/app/training/Training";
import { MediaRates } from "@/components/app/media/MediaRates";
import { ExternalBookingsPanel } from "@/components/app/vendor/ExternalBookingsPanel";

export const Route = createFileRoute("/vendor")({
  validateSearch: (search: Record<string, unknown>): { tab?: VendorTab | undefined } => {
    const t = search["tab"] as string | undefined;
    return {
      tab: t && (VENDOR_TABS as readonly string[]).includes(t) ? (t as VendorTab) : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Vendor Space Hub — OOHRENA" },
      {
        name: "description",
        content: "Complete KYC, list verified media inventory and manage work orders.",
      },
      { property: "og:title", content: "Vendor Space Hub — OOHRENA" },
      {
        property: "og:description",
        content: "Media owners list sites and upload GPS-stamped proofs.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VendorHub,
});

function VendorHub() {
  const me = useVendorMe();
  const { data: user } = useSession();
  const nav = useNavigate();
  const search = Route.useSearch();
  const currentTab: VendorTab = search.tab ?? "overview";
  const [reward, setReward] = useState<OnboardingReward>(null);

  if (me.isPending) return <Loading />;
  if (me.isError)
    return (
      <div className="max-w-[1216px] mx-auto px-4 md:px-8 py-16 text-center text-[13px]">
        <div className="text-destructive">{me.error.message}</div>
        <Btn variant="secondary" className="mt-3" onClick={() => void me.refetch()}>
          Try again
        </Btn>
      </div>
    );

  const v = me.data;
  // Vendors approved before the onboarding wizard existed have no submittedAt; KYC approval means they're done.
  const isSubmitted = !!v.onboarding?.submittedAt || v.kycStatus === "approved";

  if (!isSubmitted) {
    // Next step after the profile is the vendor's sites, so open Inventory straight away.
    return (
      <OnboardingWizard
        onSubmitted={(res) => {
          if (res.reward) setReward(res.reward);
          void nav({ to: "/vendor", search: { tab: "inventory" } });
        }}
      />
    );
  }

  const vRole = (user?.vendorRole ?? "owner") as VendorRole;
  const isOwner = vRole === "owner";
  const isManager = vRole === "manager";
  const isField = vRole === "field";
  const isAccounts = vRole === "accounts";

  return (
    <VendorShell tab={currentTab} vendorRole={vRole}>
      <div className="space-y-6">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
          <div className="flex items-center gap-3">
            <h1 className="text-[22px] md:text-[26px] font-semibold tracking-tight text-navy">
              {v.legalName}
            </h1>
            <Pill
              tone={isOwner ? "navy" : isManager ? "saffron" : isField ? "verified" : "neutral"}
            >
              {VENDOR_ROLE_LABELS[vRole] ?? vRole}
            </Pill>
          </div>
          <div className="flex items-center gap-2">
            {v.kycStatus === "pending" && <Pill tone="saffron">Under review</Pill>}
            {v.kycStatus === "approved" && (
              <Link
                to="/v/$vendorId"
                params={{ vendorId: v.vendorId }}
                className="text-[12px] font-medium text-saffron-deep hover:underline"
              >
                View public profile
              </Link>
            )}
            <KycPill status={v.kycStatus} />
          </div>
        </div>

        {/* Tab content */}
        {currentTab === "overview" && (
          <div className="space-y-6">
            {/* Quick KYC alert if incomplete */}
            {v.kycStatus !== "approved" && (
              <KCard className="border-saffron/40 bg-saffron/5 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-ink text-[14px]">KYC Verification Pending</div>
                  <div className="text-[12px] text-mute">
                    {v.missingDocuments.length > 0
                      ? `${v.missingDocuments.length} mandatory document(s) required to verify your profile.`
                      : "Your documents are submitted and under review by OOHRENA admin."}
                  </div>
                </div>
                <Link
                  to="/vendor"
                  search={{ tab: "kyc" }}
                  className={btnClass({ variant: "secondary", size: "sm" })}
                >
                  Complete KYC
                </Link>
              </KCard>
            )}

            {(isOwner || isManager) && <FirstSiteCard />}

            {(isOwner || isManager) && <ReverifyCard />}

            {(isOwner || isManager) && <VendorDashboard showRequests />}

            {/* Overview dashboard grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {!isAccounts && <WorkOrdersCard />}
              {(isOwner || isManager) && <RequestsCard />}
            </div>

            {(isOwner || isAccounts) && <VendorPayables />}
          </div>
        )}

        {currentTab === "inventory" && (isOwner || isManager) && (
          <div className="space-y-6">
            <ReverifyCard />
            <InventoryPanel canList={v.kycStatus === "approved"} />
            <CsvImportCard />
          </div>
        )}

        {currentTab === "requests" && (isOwner || isManager) && <RequestsCard />}

        {currentTab === "bookings" && (isOwner || isManager || isAccounts) && (
          <ExternalBookingsPanel canWrite={isOwner || isManager} />
        )}

        {currentTab === "work-orders" && !isAccounts && (
          <div className="space-y-6">
            <WorkOrdersCard />
            <ServiceWorkOrdersCard />
          </div>
        )}

        {currentTab === "finance" && (isOwner || isAccounts) && (
          <div className="space-y-6">
            <VendorPayables />
            {isOwner && <BankPanel me={v} />}
          </div>
        )}

        {currentTab === "wallet" && <WalletPanel role="vendor" />}

        {currentTab === "kyc" && (isOwner || isManager) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <KycPanel me={v} />
            {/* The bank card lives on Finances only (test report 14 Dec); this tab carries the public profile. */}
            <ProfilePanel
              vendorId={v.vendorId}
              legalName={v.legalName}
              canEdit={isOwner || isManager}
            />
          </div>
        )}

        {currentTab === "team" && (isOwner || isManager) && <TeamPanel isOwner={isOwner} />}

        {currentTab === "partner" && (isOwner || isManager) && (
          <PartnerApplications kycApproved={v.kycStatus === "approved"} />
        )}

        {currentTab === "ownership" && (isOwner || isManager) && <SiteOwnership />}
        {currentTab === "rates" && !isField && <MediaRates />}
        {currentTab === "agreement" && (isOwner || isManager) && <MyAgreement />}
        {currentTab === "support" && <MySupport />}
        {currentTab === "training" && (isOwner || isManager) && <TrainingRecords />}
        {currentTab === "all-clear" && (isOwner || isManager) && <VendorAllClear />}
      </div>
      <GiftBox
        reward={reward}
        onShare={() => {
          setReward(null);
          void nav({ to: "/vendor", search: { tab: "wallet" } });
        }}
        onClose={() => setReward(null)}
      />
    </VendorShell>
  );
}

/** Shown on Overview until the vendor has at least one site, so the next step is never hidden. */
function FirstSiteCard() {
  const inv = useMyInventory();
  if (inv.isPending || inv.isError || (inv.data?.items.length ?? 0) > 0) return null;
  return (
    <KCard className="p-5 flex flex-wrap items-center justify-between gap-3">
      <div className="font-semibold text-navy text-[15px]">Add your first site</div>
      <Link to="/vendor" search={{ tab: "inventory" }} className={btnClass()}>
        <Plus size={16} />
        Add site
      </Link>
    </KCard>
  );
}
