import { type ReactNode } from "react";
import {
  BadgeCheck,
  BarChart3,
  BookOpenCheck,
  CalendarCheck,
  CreditCard,
  FileCheck,
  GraduationCap,
  Handshake,
  Inbox,
  Layers,
  LifeBuoy,
  MapPinned,
  ShieldCheck,
  Store,
  Tag,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { VendorRole } from "@oohrena/shared";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";

export const VENDOR_TABS = [
  "overview",
  "inventory",
  "rates",
  "requests",
  "bookings",
  "work-orders",
  "all-clear",
  "finance",
  "wallet",
  "kyc",
  "agreement",
  "team",
  "partner",
  "ownership",
  "support",
  "training",
] as const;
export type VendorTab = (typeof VENDOR_TABS)[number];

interface VendorShellProps {
  /** "reports" / "account": the shared /reports and /account pages shown inside the vendor layout. */
  tab: VendorTab | "reports" | "account";
  vendorRole: VendorRole;
  counts?:
    | {
        inventory?: number | undefined;
        requests?: number | undefined;
        workOrders?: number | undefined;
        payables?: number | undefined;
      }
    | undefined;
  children: ReactNode;
}

/**
 * Vendor layout on the shared WorkspaceShell. Menu items follow the vendor team role (UX only: the
 * API enforces the same rules with requireVendorRole).
 */
export function VendorShell({ tab, vendorRole, counts, children }: VendorShellProps) {
  const can = (...roles: VendorRole[]) => roles.includes(vendorRole);

  const to = (t: VendorTab, label: string, icon: LucideIcon, n?: number): NavItem => ({
    id: t,
    label,
    icon,
    n,
    to: "/vendor",
    search: t === "overview" ? {} : { tab: t },
    active: tab === t,
  });

  return (
    <WorkspaceShell
      label="Vendor"
      padded
      groups={[
        {
          label: "Workspace",
          items: [
            to("overview", "Overview", Store),
            ...(can("owner", "manager")
              ? [
                  to("inventory", "Inventory", Layers, counts?.inventory),
                  to("requests", "Requests", Inbox, counts?.requests),
                ]
              : []),
            ...(can("owner", "manager", "accounts") ? [to("rates", "Rates", Tag)] : []),
            ...(can("owner", "manager", "accounts")
              ? [to("bookings", "My bookings", BookOpenCheck)]
              : []),
            ...(can("owner", "manager", "field")
              ? [to("work-orders", "Work Orders", CalendarCheck, counts?.workOrders)]
              : []),
            ...(can("owner", "manager") ? [to("all-clear", "All Clear", BadgeCheck)] : []),
          ],
        },
        {
          label: "Management",
          items: [
            ...(can("owner", "accounts")
              ? [to("finance", "Finances", CreditCard, counts?.payables)]
              : []),
            to("wallet", "Wallet", Wallet),
            {
              id: "reports",
              label: "Reports",
              icon: BarChart3,
              to: "/reports",
              active: tab === "reports",
            },
            ...(can("owner", "manager")
              ? [
                  to("kyc", "KYC & Profile", FileCheck),
                  to("agreement", "Agreement", Handshake),
                  to("team", "Team", Users),
                  to("partner", "Official Partner", ShieldCheck),
                  to("ownership", "Site Ownership", MapPinned),
                ]
              : []),
            to("support", "Support", LifeBuoy),
            ...(can("owner", "manager") ? [to("training", "Training", GraduationCap)] : []),
          ],
        },
      ]}
    >
      {children}
    </WorkspaceShell>
  );
}
