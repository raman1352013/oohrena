import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { ADMIN_TABS, AdminShell, type AdminTab } from "@/components/app/admin/AdminShell";

/** Layout for every /admin page: the sidebar, with the open section in `?tab=`. */
export const Route = createFileRoute("/admin")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { tab?: AdminTab | undefined; vendor?: string | undefined } => ({
    ...(ADMIN_TABS.includes(s["tab"] as AdminTab) ? { tab: s["tab"] as AdminTab } : {}),
    ...(typeof s["vendor"] === "string" && s["vendor"].trim()
      ? { vendor: s["vendor"].trim() }
      : {}),
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const search = Route.useSearch();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // A lead page belongs to the Inbox section.
  const tab = search.tab ?? (path.startsWith("/admin/leads/") ? "inbox" : "overview");
  return (
    <AdminShell tab={tab}>
      <Outlet />
    </AdminShell>
  );
}
