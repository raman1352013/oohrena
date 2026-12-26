import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AdminShell } from "@/components/app/admin/AdminShell";
import { ADMIN_TABS, firstTab, type AdminTab } from "@/lib/admin-access";
import { useSession } from "@/lib/auth";

/** Layout for every /admin page: the sidebar, with the open section in `?tab=`. */
export const Route = createFileRoute("/admin")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    tab?: AdminTab | undefined;
    vendor?: string | undefined;
    show?: string | undefined;
  } => ({
    ...(ADMIN_TABS.includes(s["tab"] as AdminTab) ? { tab: s["tab"] as AdminTab } : {}),
    ...(typeof s["vendor"] === "string" && s["vendor"].trim()
      ? { vendor: s["vendor"].trim() }
      : {}),
    // The filter a list opens with, when a figure on the Overview led to it.
    ...(typeof s["show"] === "string" && s["show"].trim() ? { show: s["show"].trim() } : {}),
  }),
  component: AdminLayout,
});

/** A detail page belongs to the section it was opened from. */
const PAGES: readonly [prefix: string, tab: AdminTab][] = [
  ["/admin/leads/", "inbox"],
  ["/admin/tasks/", "tasks"],
  ["/admin/sales/", "crm"],
  ["/admin/vendors/", "vendors"],
];
const tabOfPage = (path: string) => PAGES.find(([p]) => path.startsWith(p))?.[1];

function AdminLayout() {
  const search = Route.useSearch();
  const user = useSession().data;
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tab = search.tab ?? tabOfPage(path) ?? (user && firstTab(user)) ?? "overview";
  return (
    <AdminShell tab={tab}>
      <Outlet />
    </AdminShell>
  );
}
