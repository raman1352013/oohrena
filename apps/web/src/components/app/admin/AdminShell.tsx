import { useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  BarChart3,
  CalendarCheck,
  CircleAlert,
  FileCheck2,
  Images,
  Inbox,
  Layers,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Megaphone,
  Plus,
  Server,
  ShieldCheck,
  Store,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useDashboard } from "@/lib/deals-api";
import { useAdminInventory, useAdminVendors } from "@/lib/inventory-api";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";
import { NewLeadDialog } from "./NewLeadDialog";

export const ADMIN_TABS = [
  "overview",
  "inbox",
  "bookings",
  "operations",
  "campaigns",
  "verification",
  "inventory",
  "listings",
  "proofs",
  "issues",
  "vendors",
  "governance",
  "users",
  "locations",
  "system",
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

/** Admin layout on the shared WorkspaceShell. The open section lives in `/admin?tab=`. */
export function AdminShell({ tab, children }: { tab: AdminTab; children: ReactNode }) {
  const d = useDashboard().data;
  const kyc = useAdminVendors("pending").data;
  const listings = useAdminInventory("pending").data;
  const path = useRouterState({ select: (s) => s.location.pathname });
  const onReports = path.startsWith("/reports");
  const [adding, setAdding] = useState(false);

  const to = (t: AdminTab, label: string, icon: LucideIcon, n?: number): NavItem => ({
    id: t,
    label,
    icon,
    n,
    to: "/admin",
    search: t === "overview" ? {} : { tab: t },
    active: !onReports && tab === t,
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
            to("operations", "Operations", Workflow),
            to("campaigns", "Campaigns", Megaphone),
            to("verification", "Verification", FileCheck2),
            to("inventory", "Inventory", Layers),
            to("listings", "Listings", ListChecks, listings?.total),
            to("proofs", "Proofs", Images, d?.proofsToVerify),
            to("issues", "Issues", CircleAlert, d?.openIssues),
            to("vendors", "Vendors", Store, kyc?.total),
          ],
        },
        {
          label: "Manage",
          items: [
            to("governance", "Governance", ShieldCheck),
            to("users", "Users", Users),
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
