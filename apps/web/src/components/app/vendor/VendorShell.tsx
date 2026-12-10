import { type ReactNode } from "react";
import {
  CalendarCheck,
  CreditCard,
  FileCheck,
  Inbox,
  Layers,
  Printer,
  ShieldCheck,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { VendorRole } from "@oohrena/shared";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";

export const VENDOR_TABS = [
  "overview",
  "inventory",
  "requests",
  "work-orders",
  "production",
  "verification",
  "finance",
  "wallet",
  "kyc",
  "team",
] as const;
export type VendorTab = (typeof VENDOR_TABS)[number];

interface VendorShellProps {
  tab: VendorTab;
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
            ...(can("owner", "manager", "field")
              ? [
                  to("work-orders", "Work Orders", CalendarCheck, counts?.workOrders),
                  to("production", "Production", Printer),
                  to("verification", "Verification", ShieldCheck),
                ]
              : []),
          ],
        },
        {
          label: "Management",
          items: [
            ...(can("owner", "accounts")
              ? [to("finance", "Finances", CreditCard, counts?.payables)]
              : []),
            to("wallet", "Wallet", Wallet),
            ...(can("owner", "manager")
              ? [to("kyc", "KYC & Profile", FileCheck), to("team", "Team", Users)]
              : []),
          ],
        },
      ]}
    >
      {children}
    </WorkspaceShell>
  );
}
