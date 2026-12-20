import { Link } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { Globe, HelpCircle, MapPin, type LucideIcon } from "lucide-react";
import { can } from "@oohrena/shared";
import { useSession } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { usePilotCityNames } from "@/lib/cities-api";
import { PinLogo } from "@/components/app/kit";
import { AccountMenu, LeadQuickSearch } from "@/components/app/AppHeader";

/** One sidebar entry. `to` + `search` is where it goes; the open section always lives in the URL. */
export type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  to: "/admin" | "/reports" | "/vendor" | "/client" | "/finance" | "/partner" | "/account";
  search?: Record<string, string> | undefined;
  active: boolean;
  /** Count of things waiting; shown only when above zero. */
  n?: number | undefined;
};

export type NavGroup = { label?: string | undefined; items: NavItem[] };

export type ShellAction = { label: string; icon: LucideIcon; onClick: () => void };

/**
 * The unified SaaS workspace layout for every role:
 * - Full-height Deep Navy sidebar on desktop with OOHRENA brand header
 * - Crisp white utility top bar on desktop (pilot strip, quick search, account menu)
 * - Horizontal scrolling pill bar on phones
 */
export function WorkspaceShell({
  label,
  groups,
  action,
  padded = false,
  children,
}: {
  label: string;
  groups: NavGroup[];
  action?: ShellAction | undefined;
  padded?: boolean | undefined;
  children: ReactNode;
}) {
  const { data: user } = useSession();
  const pilotCities = usePilotCityNames();
  const visible = groups.filter((g) => g.items.length > 0);
  const all = visible.flatMap((g) => g.items);
  const activeId = all.find((x) => x.active)?.id ?? "";

  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = row.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !el) return;
    nav.scrollTo({
      left: el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [activeId]);

  const item = (x: NavItem, compact = false) => (
    <Link
      key={x.id}
      to={x.to}
      search={(x.search ?? {}) as never}
      aria-current={x.active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-2.5 rounded-lg text-[13px] transition-[background-color,color,box-shadow] duration-150 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-saffron/50",
        compact ? "h-9 px-3 shrink-0" : "h-9 px-2.5",
        compact
          ? x.active
            ? "bg-navy text-navy-foreground font-semibold shadow-sm"
            : "text-mute hover:text-ink hover:bg-card"
          : x.active
            ? "bg-verified text-white font-semibold shadow-sm"
            : "text-navy-foreground/75 hover:text-white hover:bg-white/10",
      )}
    >
      <x.icon
        size={16}
        strokeWidth={1.75}
        className={cn(
          compact
            ? x.active
              ? "text-saffron"
              : ""
            : x.active
              ? "text-white"
              : "text-navy-foreground/65 group-hover:text-white",
        )}
      />
      {x.label}
      {!!x.n && (
        <span
          title={`${x.n} waiting`}
          aria-label={`${x.n} waiting`}
          className={cn(
            "ml-auto pl-2 text-[11px] font-semibold tabular-nums rounded-full px-1.5 py-0.5",
            compact
              ? x.active
                ? "text-navy-foreground"
                : "text-mute"
              : x.active
                ? "bg-white/20 text-white"
                : "bg-white/10 text-navy-foreground/85",
          )}
        >
          {x.n}
        </span>
      )}
    </Link>
  );

  return (
    <div
      data-workspace-shell="true"
      className="md:grid md:grid-cols-[248px_minmax(0,1fr)] min-h-screen"
    >
      {/* Full-height Deep Navy SaaS Sidebar */}
      <aside className="no-print hidden md:flex flex-col sticky top-0 h-screen overflow-y-auto [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent] bg-navy text-navy-foreground px-3.5 py-4 gap-1 border-r border-white/10">
        <Link to="/" className="flex items-center gap-2.5 px-2 pb-4 mb-2 border-b border-white/10">
          <PinLogo size={30} />
          <div className="min-w-0 leading-tight">
            <div className="font-bold tracking-wide text-[15px] text-white">OOHRENA</div>
            <div className="text-[10px] text-navy-foreground/60 truncate">
              Every Media. One Marketplace.
            </div>
          </div>
        </Link>

        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="mb-3 h-9 shrink-0 px-3 rounded-lg bg-saffron text-primary-foreground text-[13px] font-semibold flex items-center gap-2 hover:bg-saffron-deep transition-colors shadow-xs"
          >
            <action.icon size={16} strokeWidth={2} />
            {action.label}
          </button>
        )}

        <div className="flex-1 space-y-1">
          {visible.map((g, i) => (
            <div key={g.label ?? i}>
              {i > 0 && <div className="my-3 border-t border-white/10" />}
              {g.label && (
                <div className="px-2.5 py-1 text-[10px] font-semibold text-navy-foreground/45 uppercase tracking-wider">
                  {g.label}
                </div>
              )}
              <nav aria-label={g.label ? `${label} ${g.label}` : label} className="space-y-0.5">
                {g.items.map((x) => item(x))}
              </nav>
            </div>
          ))}
        </div>

        <div className="pt-3 mt-3 border-t border-white/10 space-y-1 text-[12px]">
          <Link
            to="/marketplace"
            className="flex items-center gap-2 rounded-lg px-2.5 h-8 text-navy-foreground/75 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Globe size={14} />
            Public Marketplace
          </Link>
          <Link
            to="/account"
            className="flex items-center gap-2 rounded-lg px-2.5 h-8 text-navy-foreground/75 hover:text-white hover:bg-white/10 transition-colors"
          >
            <HelpCircle size={14} />
            Account &amp; Security
          </Link>
        </div>
      </aside>

      {/* Main Content Area with Crisp White SaaS Top Bar */}
      <div className="min-w-0 flex flex-col bg-canvas">
        <header className="no-print hidden md:flex items-center gap-4 h-14 px-6 bg-card border-b border-line sticky top-0 z-30">
          {pilotCities.length > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 h-9 text-[12px] font-medium text-ink shrink-0">
              <MapPin size={13} className="text-saffron-deep" />
              <span>Pilot: {pilotCities.join(" · ")}</span>
            </div>
          )}
          {user && can(user.role, "deals.read") && <LeadQuickSearch />}
          <div className="ml-auto flex items-center gap-3">
            <Link
              to="/marketplace"
              className="text-[12px] font-medium text-mute hover:text-ink transition-colors"
            >
              Explore Media
            </Link>
            <AccountMenu />
          </div>
        </header>

        <nav
          ref={row}
          aria-label={label}
          className="no-print md:hidden relative flex gap-1 overflow-x-auto px-4 pt-4 pb-1 no-scrollbar"
        >
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="h-9 px-3 rounded-lg bg-navy text-navy-foreground text-[13px] font-semibold flex items-center gap-1.5 shrink-0 mr-1"
            >
              <action.icon size={15} strokeWidth={2} />
              {action.label}
            </button>
          )}
          {all.map((x) => item(x, true))}
        </nav>

        <div className={cn("flex-1", padded && "p-4 md:p-6")}>{children}</div>
      </div>
    </div>
  );
}
