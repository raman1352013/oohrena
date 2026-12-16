import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Menu, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_HOME, ROLE_LABEL, isPublicPath, useLogout, useSession } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { Btn, PinLogo, btnClass } from "@/components/app/kit";
import { cn } from "@/lib/utils";
import { tidyName } from "@oohrena/shared";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "U";

export function LeadQuickSearch({ dark = false }: { dark?: boolean | undefined }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");

  function search(e: React.FormEvent) {
    e.preventDefault();
    const id = q.trim().toUpperCase();
    if (!id) return;
    if (/^LD-\d{4}-\d{6}$/.test(id))
      return nav({ to: "/admin/leads/$leadId", params: { leadId: id } });
    toast.error("Enter a Lead ID like LD-2026-000001");
    return undefined;
  }

  return (
    <form
      onSubmit={search}
      className={cn(
        "flex-1 max-w-md h-9 rounded-lg flex items-center px-3 gap-2",
        dark
          ? "bg-navy-foreground/10 text-navy-foreground/60"
          : "bg-canvas border border-line text-mute focus-within:border-navy",
      )}
    >
      <Search size={15} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search Lead ID (e.g. LD-2026-000001)"
        aria-label="Open a Lead ID"
        className={cn(
          "bg-transparent outline-none flex-1 text-[13px]",
          dark
            ? "text-navy-foreground placeholder:text-navy-foreground/50"
            : "text-ink placeholder:text-mute",
        )}
      />
    </form>
  );
}

export function AccountMenu({ dark = false }: { dark?: boolean | undefined }) {
  const nav = useNavigate();
  const { data: user } = useSession();
  const logout = useLogout();
  if (!user) return null;

  function signOut() {
    logout.mutate(undefined, {
      onSuccess: () => {
        toast.success("Signed out");
        void nav({ to: "/login", replace: true });
      },
      onError: (e) => {
        if (e instanceof ApiError && e.status === 401) {
          void nav({ to: "/login", replace: true });
          return;
        }
        toast.error(`Couldn't sign out: ${e.message}. Please try again.`);
      },
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className={cn(
          "flex items-center gap-2 rounded-full pl-1.5 pr-2.5 py-1 transition-colors",
          dark
            ? "bg-white/10 hover:bg-white/15 text-white"
            : "border border-line bg-card hover:bg-canvas text-ink",
        )}
      >
        <span className="w-7 h-7 rounded-full bg-verified text-white grid place-items-center text-[11px] font-semibold shrink-0">
          {initials(user.fullName)}
        </span>
        <span className="hidden lg:block text-left leading-tight">
          <span className="block text-[12px] font-semibold max-w-28 truncate">
            {tidyName(user.fullName)}
          </span>
          <span className={cn("block text-[10px]", dark ? "text-navy-foreground/65" : "text-mute")}>
            {ROLE_LABEL[user.role]}
          </span>
        </span>
        <ChevronDown size={13} className={dark ? "text-navy-foreground/60" : "text-mute"} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <div className="font-semibold text-ink truncate">{tidyName(user.fullName)}</div>
          <div className="text-mute text-[12px] font-normal truncate">{user.email}</div>
          <div className="text-mute text-[12px] font-normal">
            {ROLE_LABEL[user.role]} · {user.userId}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => nav({ to: ROLE_HOME[user.role] })}>
          My workspace
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => nav({ to: "/marketplace" })}>
          Explore media
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => nav({ to: "/reports" })}>Reports</DropdownMenuItem>
        <DropdownMenuItem onClick={() => nav({ to: "/account" })}>Account</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut} disabled={logout.isPending}>
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Phones: the primary links in a menu, since the inline nav is hidden below md. */
function PublicMenu({ signedIn }: { signedIn: boolean }) {
  const nav = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu"
        className="md:hidden h-8 w-8 inline-flex items-center justify-center rounded-lg text-navy-foreground/80 hover:text-navy-foreground"
      >
        <Menu size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuItem onClick={() => nav({ to: "/marketplace" })}>
          Explore Media
        </DropdownMenuItem>
        {!signedIn && (
          <DropdownMenuItem onClick={() => nav({ to: "/register", search: { as: "vendor" } })}>
            For Vendors
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppHeader() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data: user, isPending } = useSession();
  const isAdmin = user?.role === "admin";

  // #20: on a protected page, show no public links or "Sign in" while the session loads.
  if (isPending && !isPublicPath(path)) {
    return <header className="app-top-header no-print bg-navy h-14 sticky top-0 z-40 md:hidden" />;
  }

  return (
    <header className="app-top-header no-print bg-navy text-navy-foreground h-14 px-4 md:px-6 flex items-center gap-3 md:gap-6 sticky top-0 z-40">
      <PublicMenu signedIn={!!user} />
      <Link to="/" className="flex items-center gap-2 shrink-0">
        <PinLogo size={26} />
        <span className="font-bold tracking-wide hidden sm:inline">OOHRENA</span>
      </Link>
      <nav
        aria-label="Primary"
        className="hidden md:flex items-center gap-5 text-[13px] text-navy-foreground/80"
      >
        <Link to="/marketplace" className="hover:text-white transition-colors">
          Explore Media
        </Link>
        {!user && (
          <Link
            to="/register"
            search={{ as: "vendor" }}
            className="hover:text-white transition-colors"
          >
            For Vendors
          </Link>
        )}
      </nav>
      {isAdmin && (
        <div className="hidden md:flex flex-1 max-w-md">
          <LeadQuickSearch dark />
        </div>
      )}
      <div className="ml-auto flex items-center gap-2 md:gap-3">
        {user ? (
          <>
            <Link
              to={ROLE_HOME[user.role]}
              className="hidden sm:inline-flex h-8 px-3 rounded-lg bg-saffron text-[12px] font-semibold items-center"
            >
              My workspace
            </Link>
            <AccountMenu dark />
          </>
        ) : (
          path !== "/login" &&
          path !== "/register" && (
            <>
              <Link
                to="/login"
                search={path === "/" ? {} : { redirect: path }}
                className="h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center text-navy-foreground/80 hover:text-navy-foreground"
              >
                Sign in
              </Link>
              <Link to="/register" className={btnClass({ className: "h-8 px-3 text-[12px]" })}>
                Create account
              </Link>
            </>
          )
        )}
      </div>
    </header>
  );
}
