import { useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  BadgeCheck,
  BarChart3,
  Building2,
  BookOpen,
  IndianRupee,
  MapPinned,
  CalendarCheck,
  CircleAlert,
  ClipboardCheck,
  Images,
  Inbox,
  Layers,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Megaphone,
  Plus,
  ScanEye,
  Server,
  ShieldCheck,
  Store,
  Users,
  Wrench,
  type LucideIcon,
  FileBadge,
} from "lucide-react";
import { useDashboard } from "@/lib/deals-api";
import { useVerifyQueue } from "@/lib/verifier-api";
import { usePartnerQueue } from "@/lib/partners-api";
import { useOwnershipQueue } from "@/lib/partner-network-api";
import { useAdminInventory, useAdminVendors } from "@/lib/inventory-api";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";
import { NewLeadDialog } from "./NewLeadDialog";

export const ADMIN_TABS = [
  "overview",
  "inbox",
  "bookings",
  "campaigns",
  "inventory",
  "listings",
  "verify",
  "permits",
  "proofs",
  "allclear",
  "monitoring",
  "issues",
  "vendors",
  "partners",
  "work",
  "catalogue",
  "rates",
  "ownership",
  "users",
  "locations",
  "cities",
  "system",
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

/** Admin layout on the shared WorkspaceShell. The open section lives in `/admin?tab=`. */
export function AdminShell({ tab, children }: { tab: AdminTab; children: ReactNode }) {
  const d = useDashboard().data;
  const kyc = useAdminVendors("pending").data;
  const listings = useAdminInventory("pending").data;
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Live test 17 Dec (A13): these queues showed no count in the menu.
  const verifyQ = useVerifyQueue().data;
  const partnerQ = usePartnerQueue().data;
  const ownershipQ = useOwnershipQueue("declared").data;
  const partnersWaiting = partnerQ?.filter(
    (a) => a.status === "submitted" || a.status === "under_review",
  ).length;
  const onReports = path.startsWith("/reports");
  // Live test 17 Dec (A25): /account keeps the admin menu, with no admin section highlighted.
  const offTab = onReports || path.startsWith("/account");
  const [adding, setAdding] = useState(false);

  const to = (t: AdminTab, label: string, icon: LucideIcon, n?: number): NavItem => ({
    id: t,
    label,
    icon,
    n,
    to: "/admin",
    search: t === "overview" ? {} : { tab: t },
    active: !offTab && tab === t,
  });

  return (
    <WorkspaceShell
      label="Admin"
      action={{ label: "Log inquiry", icon: Plus, onClick: () => setAdding(true) }}
      groups={[
        {
          items: [
            to("overview", "Overview", LayoutDashboard),
            to("inbox", "Inbox", Inbox, d?.leads.new),
            to(
              "bookings",
              "Bookings",
              CalendarCheck,
              d && (d.bookings.confirmed ?? 0) + (d.bookings.live ?? 0),
            ),
            to("campaigns", "Campaigns", Megaphone),
            to("work", "Service Work Orders", Wrench),
            to("inventory", "Inventory", Layers),
            to("listings", "Listings", ListChecks, listings?.total),
            to("verify", "Verify listings", ClipboardCheck, verifyQ?.length),
            to("permits", "Permits", FileBadge),
            to("proofs", "Proofs", Images, d?.proofsToVerify),
            to("allclear", "All Clear", BadgeCheck),
            to("monitoring", "Monitoring", ScanEye),
            to("issues", "Issues", CircleAlert, d?.openIssues),
            to("vendors", "Vendors", Store, kyc?.total),
            to("partners", "Official Partners", ShieldCheck, partnersWaiting),
            to("rates", "Rate Cards", IndianRupee),
            to("ownership", "Site Ownership", MapPinned, ownershipQ?.length),
          ],
        },
        {
          label: "Manage",
          items: [
            to("users", "Users", Users),
            to("cities", "Cities", Building2),
            to("catalogue", "Service Catalogue", BookOpen),
            to("locations", "Location Masters", MapPin),
            to("system", "System", Server),
            { id: "reports", label: "Reports", icon: BarChart3, to: "/reports", active: onReports },
          ],
        },
      ]}
    >
      {children}
      <NewLeadDialog open={adding} onClose={() => setAdding(false)} />
    </WorkspaceShell>
  );
}
