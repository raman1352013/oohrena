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
  Camera,
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  Contact,
  Gavel,
  GraduationCap,
  Handshake,
  Images,
  Inbox,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  MapPin,
  NotebookPen,
  Megaphone,
  Plus,
  ScanEye,
  Server,
  ShieldCheck,
  Store,
  Sun,
  Tag,
  Users,
  Wrench,
  type LucideIcon,
  FileBadge,
} from "lucide-react";
import { can } from "@oohrena/shared";
import { canOpen, reportTabsFor, type AdminTab } from "@/lib/admin-access";
import { ROLE_LABEL, useSession } from "@/lib/auth";
import { useDashboard } from "@/lib/deals-api";
import { useVerifyQueue } from "@/lib/verifier-api";
import { usePartnerQueue } from "@/lib/partners-api";
import { useOwnershipQueue } from "@/lib/partner-network-api";
import { useAdminInventory, useAdminVendors } from "@/lib/inventory-api";
import { useApprovals } from "@/lib/management-api";
import { useTasks } from "@/lib/tasks-api";
import { useTickets } from "@/lib/support-api";
import { WorkspaceShell, type NavGroup, type NavItem } from "@/components/app/WorkspaceShell";
import { NewLeadDialog } from "./NewLeadDialog";

/** Admin layout on the shared WorkspaceShell. The open section lives in `/admin?tab=`. */
export function AdminShell({ tab, children }: { tab: AdminTab; children: ReactNode }) {
  const user = useSession().data;
  const path = useRouterState({ select: (s) => s.location.pathname });
  const open = (t: AdminTab) => !!user && canOpen(user, t);

  // Counts in the menu, loaded only for the sections this person has.
  const d = useDashboard(open("inbox")).data;
  const approvals = useApprovals(true, open("approvals")).data;
  const tasks = useTasks("mine", "open", open("tasks")).data?.counts;
  const support = useTickets("all", "open", open("support")).data?.counts;
  const kyc = useAdminVendors("pending", open("vendors")).data;
  const listings = useAdminInventory("pending", open("listings")).data;
  // Live test 17 Dec (A13): these queues showed no count in the menu.
  const verifyQ = useVerifyQueue(open("verify")).data;
  const partnerQ = usePartnerQueue(undefined, open("partners")).data;
  const ownershipQ = useOwnershipQueue("declared", open("ownership")).data;
  const partnersWaiting = partnerQ?.filter(
    (a) => a.status === "submitted" || a.status === "under_review",
  ).length;
  const onReports = path.startsWith("/reports");
  // Live test 17 Dec (A25): /account keeps the admin menu, with no admin section highlighted.
  const offTab = onReports || path.startsWith("/account");
  const [adding, setAdding] = useState(false);

  const to = (t: AdminTab, label: string, icon: LucideIcon, n?: number): NavItem[] =>
    open(t)
      ? [
          {
            id: t,
            label,
            icon,
            n,
            to: "/admin",
            search: { tab: t },
            active: !offTab && tab === t,
          },
        ]
      : [];

  const groups: NavGroup[] = [
    {
      items: [
        ...to("overview", "Overview", LayoutDashboard),
        ...to("my-day", "My day", Sun),
        ...to("approvals", "Approvals", Gavel, approvals?.items.length),
        ...to("tasks", "Tasks", ClipboardList, tasks?.mine),
        ...to("reports-daily", "Daily reports", NotebookPen),
        ...to("crm", "Sales leads", Handshake),
        ...to("surveys", "Site surveys", Camera),
        ...to("training", "Training", GraduationCap),
        ...to("support", "Support", LifeBuoy, support?.pastSla || undefined),
      ],
    },
    {
      label: "Campaigns",
      items: [
        ...to("inbox", "Inbox", Inbox, d?.leads.new),
        ...to(
          "bookings",
          "Bookings",
          CalendarCheck,
          d && (d.bookings.confirmed ?? 0) + (d.bookings.live ?? 0),
        ),
        ...to("campaigns", "Campaigns", Megaphone),
        ...to("work", "Service Work Orders", Wrench),
        ...to("proofs", "Proofs", Images, d?.proofsToVerify),
        ...to("allclear", "All Clear", BadgeCheck),
        ...to("monitoring", "Monitoring", ScanEye),
        ...to("issues", "Issues", CircleAlert, d?.openIssues),
      ],
    },
    {
      label: "Media and vendors",
      items: [
        ...to("vendors", "Vendors", Store, kyc?.total),
        ...to("inventory", "Inventory", Layers),
        ...to("listings", "Listings", ListChecks, listings?.total),
        ...to("verify", "Verify listings", ClipboardCheck, verifyQ?.length),
        ...to("permits", "Permits", FileBadge),
        ...to("ownership", "Site Ownership", MapPinned, ownershipQ?.length),
        ...to("agreements", "Agreements", Handshake),
        ...to("partners", "Official Partners", ShieldCheck, partnersWaiting),
        ...to("media-rates", "Media Rates", Tag),
        ...to("rates", "Partner Rates", IndianRupee),
        ...to("catalogue", "Service Catalogue", BookOpen),
      ],
    },
    {
      label: "Manage",
      items: [
        ...to("employees", "Employees", Contact),
        ...to("users", "Users", Users),
        ...to("cities", "Cities", Building2),
        ...to("locations", "Location Masters", MapPin),
        ...to("system", "System", Server),
        ...(user && reportTabsFor(user).length
          ? [
              {
                id: "reports",
                label: "Reports",
                icon: BarChart3,
                to: "/reports" as const,
                active: onReports,
              },
            ]
          : []),
      ],
    },
  ];

  return (
    <WorkspaceShell
      label={user ? ROLE_LABEL[user.role] : "Admin"}
      action={
        user && can(user.role, "leads.assign")
          ? { label: "Log inquiry", icon: Plus, onClick: () => setAdding(true) }
          : undefined
      }
      groups={groups}
    >
      {children}
      <NewLeadDialog open={adding} onClose={() => setAdding(false)} />
    </WorkspaceShell>
  );
}
