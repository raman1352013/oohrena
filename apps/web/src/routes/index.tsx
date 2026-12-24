import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  BrickWall,
  Bus,
  Calendar,
  CarFront,
  FileCheck2,
  Handshake,
  MapPin,
  Milestone,
  MonitorPlay,
  RectangleHorizontal,
  Search,
  ShieldCheck,
  Store,
  TrainFront,
  TrendingUp,
  Truck,
  type LucideIcon,
} from "lucide-react";
import {
  CATEGORY_DEFS,
  CATEGORY_IDS,
  PRICING_UNIT_LABEL,
  SUBJECT_TO_VENDOR,
  type CategoryId,
  tidyName,
} from "@oohrena/shared";
import { ROLE_HOME, useSession } from "@/lib/auth";
import { inr, selectCls } from "@/lib/format";
import { useSearch, useSiteCities, type SearchItem } from "@/lib/marketplace-api";
import { cn } from "@/lib/utils";
import { Btn, Photo, Pill, PinLogo, Tabs, btnClass } from "@/components/app/kit";
import { HeroParticles } from "@/components/app/HeroParticles";
import { MasterCitySelect } from "@/components/app/LocationFields";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "OOHRENA — Every Media. One Marketplace." },
      {
        name: "description",
        content:
          "Discover, plan, book, and verify outdoor media across India with complete transparency.",
      },
      { property: "og:title", content: "OOHRENA — Every Media. One Marketplace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const ICONS: Record<CategoryId, LucideIcon> = {
  hoarding: RectangleHorizontal,
  unipole: Milestone,
  wall_wrap: BrickWall,
  erickshaw_auto: CarFront,
  transit: Bus,
  railway_metro: TrainFront,
  led_screen: MonitorPlay,
  mobile_led_van: Truck,
  indoor_retail: Store,
};

const BRAND_STEPS: { title: string; body: string; icon: LucideIcon }[] = [
  {
    title: "Discover Verified Sites",
    body: "Filter by city, format, size and availability.",
    icon: Search,
  },
  {
    title: "Request Itemised Quote",
    body: "Transparent media, printing, mounting & GST.",
    icon: FileCheck2,
  },
  {
    title: "Atomic Booking",
    body: "Instant holds prevent double-booking conflicts.",
    icon: Handshake,
  },
  {
    title: "Timestamped Proof",
    body: "Time and GPS-stamped installation verification.",
    icon: ShieldCheck,
  },
];

const VENDOR_STEPS: { title: string; body: string; icon: LucideIcon }[] = [
  { title: "Free VBCC Workspace", body: "Manage your sites, team and availability.", icon: Store },
  {
    title: "Upload & Verify Inventory",
    body: "Add site photos or bulk import via CSV.",
    icon: BadgeCheck,
  },
  {
    title: "Receive Bookings",
    body: "Confirm holds and execute assigned work orders.",
    icon: Calendar,
  },
  {
    title: "Transparent Settlements",
    body: "Track verified proof payouts and invoices.",
    icon: TrendingUp,
  },
];

const PILOT_CITIES = [
  { name: "Orai", state: "U.P." },
  { name: "Jhansi", state: "U.P." },
  { name: "Gwalior", state: "M.P." },
  { name: "Guna", state: "M.P." },
  { name: "Shivpuri", state: "M.P." },
] as const;

const wrap = "max-w-[1216px] mx-auto px-4 md:px-8";

function Landing() {
  const { data: user } = useSession();

  return (
    <main className="bg-canvas text-ink">
      <Hero signedIn={!!user} homeHref={user ? ROLE_HOME[user.role] : undefined} />
      <LiveMedia />
      <HowItWorks signedIn={!!user} homeHref={user ? ROLE_HOME[user.role] : undefined} />
      <Formats />
      <Footer />
    </main>
  );
}

function Hero({ signedIn, homeHref }: { signedIn: boolean; homeHref: string | undefined }) {
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  return (
    <section
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        pointerRef.current = { x: e.clientX - r.left, y: e.clientY - r.top, active: true };
      }}
      onMouseLeave={() => {
        pointerRef.current.active = false;
      }}
      className="relative overflow-hidden border-b border-line bg-gradient-to-b from-card via-card to-canvas"
    >
      {/* Ambient floating gradient orbs */}
      <div
        aria-hidden
        className="animate-orb pointer-events-none absolute -top-28 -left-24 h-80 w-80 rounded-full bg-verified/10 blur-3xl"
      />
      <div
        aria-hidden
        className="animate-orb pointer-events-none absolute -bottom-24 -right-20 h-96 w-96 rounded-full bg-saffron/10 blur-3xl [animation-delay:-4s]"
      />
      {/* Interactive weightless particle constellation */}
      <HeroParticles pointerRef={pointerRef} />

      <div className={`${wrap} relative py-14 md:py-20 text-center space-y-8`}>
        <div className="max-w-3xl mx-auto space-y-3 animate-float-up">
          <h1 className="text-[32px] leading-[1.12] md:text-[48px] font-bold tracking-[-0.025em] text-navy text-balance">
            The Business Operating System for Outdoor Advertising
          </h1>
          <p className="text-[16px] md:text-[18px] text-mute">
            <span className="font-medium text-verified">Discover, plan, book,</span> and{" "}
            <span className="font-medium text-verified">verify</span> outdoor media across India
            with complete transparency.
          </p>
        </div>

        <div className="animate-float-up [animation-delay:90ms]">
          <HeroSearch />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1 animate-float-up [animation-delay:160ms]">
          {PILOT_CITIES.map((c) => (
            <Link
              key={c.name}
              to="/marketplace"
              search={{ city: c.name }}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border border-line bg-card/90 backdrop-blur-xs px-3.5 py-1.5 text-[12px] font-medium text-ink shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-saffron hover:text-saffron-deep hover:shadow-md"
            >
              <MapPin size={12} className="text-saffron-deep" aria-hidden />
              {c.name} ({c.state})
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-[13px] animate-float-up [animation-delay:220ms]">
          {signedIn && homeHref ? (
            <Link
              to={homeHref}
              className="cursor-pointer inline-flex items-center gap-1 font-semibold text-navy hover:text-saffron-deep transition-colors"
            >
              Open my workspace <ArrowRight size={14} />
            </Link>
          ) : (
            <Link
              to="/register"
              search={{ as: "vendor" }}
              className="cursor-pointer inline-flex items-center gap-1 font-semibold text-navy hover:text-saffron-deep transition-colors"
            >
              List your media free <ArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

function HeroSearch() {
  const nav = useNavigate();
  const [city, setCity] = useState("");
  const siteCities = useSiteCities();
  const [category, setCategory] = useState<CategoryId | "">("");
  const [from, setFrom] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const to =
      from && !Number.isNaN(Date.parse(from))
        ? new Date(Date.parse(from) + 29 * 86_400_000).toISOString().slice(0, 10)
        : undefined;
    void nav({
      to: "/marketplace",
      search: {
        ...(city.trim() ? { city: city.trim() } : {}),
        ...(category ? { category } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      },
    });
  }

  return (
    <form
      onSubmit={submit}
      role="search"
      className="max-w-4xl mx-auto grid grid-cols-1 gap-2 rounded-2xl border border-line bg-card p-2.5 text-left shadow-[0_16px_40px_-20px_rgba(15,23,42,0.18)] md:grid-cols-[1fr_1fr_170px_auto] items-center"
    >
      <label className="px-3 py-1 rounded-xl focus-within:bg-canvas transition-colors">
        <span className="block text-[11px] font-semibold text-mute uppercase tracking-wide">
          City
        </span>
        <div className="flex items-center gap-2">
          <MapPin size={15} className="shrink-0 text-mute" aria-hidden />
          <MasterCitySelect
            value={city}
            onChange={setCity}
            only={siteCities.data?.map((c) => c.city) ?? []}
            placeholder="All cities (Orai, Jhansi, Gwalior…)"
            ariaLabel="City"
            className="h-8 w-full border-0 bg-transparent px-0 text-[14px] font-medium shadow-none focus:ring-0"
          />
        </div>
      </label>

      <label className="px-3 py-1 rounded-xl md:border-l md:border-line focus-within:bg-canvas transition-colors">
        <span className="block text-[11px] font-semibold text-mute uppercase tracking-wide">
          Media Type
        </span>
        <select
          value={category}
          onChange={(e) => {
            const v = e.target.value;
            setCategory(CATEGORY_IDS.includes(v as CategoryId) ? (v as CategoryId) : "");
          }}
          className={cn(
            selectCls,
            "h-8 w-full border-0 bg-transparent px-0 text-[14px] font-medium shadow-none",
          )}
        >
          <option value="">All formats</option>
          {CATEGORY_DEFS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <label className="px-3 py-1 rounded-xl md:border-l md:border-line focus-within:bg-canvas transition-colors">
        <span className="block text-[11px] font-semibold text-mute uppercase tracking-wide">
          Start Date
        </span>
        <input
          type="date"
          value={from}
          min={new Date().toISOString().slice(0, 10)}
          onChange={(e) => setFrom(e.target.value)}
          className="h-8 w-full border-0 bg-transparent px-0 text-[13px] font-medium outline-none"
        />
      </label>

      <Btn type="submit" className="h-12 px-6 text-[14px] w-full md:w-auto">
        Explore Media
        <Search size={16} />
      </Btn>
    </form>
  );
}

function LiveMedia() {
  const search = useSearch({});
  const items = (search.data?.items ?? [])
    .filter((x) => x.verified && x.bookable && x.dataType !== "DEMO")
    .slice(0, 6);

  if (search.isPending) {
    return (
      <section className={`${wrap} py-12`} aria-busy>
        <div className="h-7 w-56 rounded-md bg-muted animate-pulse mb-6" />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      </section>
    );
  }
  if (search.isError || items.length === 0) return null;

  return (
    <section className={`${wrap} py-12 md:py-16`}>
      <div className="flex items-end justify-between gap-4 mb-6">
        <h2 className="text-[20px] md:text-[24px] font-semibold tracking-tight text-navy">
          Featured Verified Inventory
        </h2>
        <Link
          to="/marketplace"
          className="text-[13px] font-medium text-saffron-deep hover:underline inline-flex items-center gap-1"
        >
          View all <ArrowRight size={14} />
        </Link>
      </div>
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((x) => (
          <li key={x.inventoryId}>
            <LiveCard x={x} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function LiveCard({ x }: { x: SearchItem }) {
  const w = x.attributes["widthFt"];
  const h = x.attributes["heightFt"];
  const dims = w && h ? `${String(w)}×${String(h)} ft` : null;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-card shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-saffron/50 hover:shadow-lg">
      <Link to="/marketplace" search={{ listing: x.inventoryId }}>
        <Photo
          src={x.photos[0]}
          alt={x.title}
          className="h-44 w-full transition-transform duration-500 group-hover:scale-[1.02]"
        />
      </Link>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[12px] font-semibold text-navy">{x.inventoryId}</span>
          <Pill tone="verified">
            <BadgeCheck size={12} />
            OOHRENA Verified
          </Pill>
        </div>
        <div>
          <div className="font-semibold text-ink truncate">{x.title}</div>
          <div className="mt-0.5 flex items-center gap-1 text-[12px] text-mute">
            <MapPin size={12} aria-hidden />
            <span className="truncate">
              {tidyName(x.locality)}, {tidyName(x.city)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {dims && (
            <span className="rounded bg-canvas border border-line px-2 py-0.5 text-[11px] font-medium text-ink">
              {dims}
            </span>
          )}
          <span className="rounded bg-canvas border border-line px-2 py-0.5 text-[11px] text-mute">
            {x.categoryName.split(" /")[0]}
          </span>
        </div>
        {x.availability && !x.availability.confirmed && (
          <div className="text-[11px] text-mute">{SUBJECT_TO_VENDOR}</div>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 border-t border-line">
          {x.indicativePrice !== null ? (
            <div>
              <span className="font-bold text-[15px] text-ink">{inr(x.indicativePrice)}</span>
              <span className="text-[12px] text-mute"> {PRICING_UNIT_LABEL[x.pricingUnit]}</span>
            </div>
          ) : (
            <span className="text-[12px] text-mute">Price on request</span>
          )}
          <Link
            to="/marketplace"
            search={{ listing: x.inventoryId }}
            className="inline-flex h-8 items-center rounded-lg bg-verified px-3 text-[12px] font-semibold text-white hover:bg-verified/90"
          >
            View Details
          </Link>
        </div>
      </div>
    </article>
  );
}

function HowItWorks({ signedIn, homeHref }: { signedIn: boolean; homeHref: string | undefined }) {
  const [audience, setAudience] = useState<"brands" | "vendors">("brands");
  const steps = audience === "brands" ? BRAND_STEPS : VENDOR_STEPS;

  return (
    <section className="bg-card border-y border-line">
      <div className={`${wrap} py-14 md:py-18 space-y-6`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-[20px] md:text-[26px] font-semibold tracking-tight text-navy">
            How OOHRENA works
          </h2>
          <Tabs
            tabs={[
              { id: "brands", label: "For Brands & Agencies" },
              { id: "vendors", label: "For Media Vendors" },
            ]}
            value={audience}
            onChange={setAudience}
          />
        </div>

        <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li
              key={s.title}
              className="group rounded-xl border border-line bg-canvas p-5 space-y-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-verified/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-verified-soft text-verified transition-transform duration-200 group-hover:scale-110">
                  <s.icon size={18} strokeWidth={1.8} />
                </span>
                <span className="font-mono text-[12px] text-mute">0{i + 1}</span>
              </div>
              <div>
                <h3 className="text-[15px] font-semibold text-ink">{s.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-mute">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link to="/marketplace" className={btnClass()}>
            Explore Media <ArrowRight size={15} />
          </Link>
          {signedIn && homeHref ? (
            <Link to={homeHref} className={btnClass({ variant: "secondary" })}>
              Open Workspace
            </Link>
          ) : (
            <Link
              to="/register"
              search={{ as: "vendor" }}
              className={btnClass({ variant: "dark" })}
            >
              List Your Media (Free)
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

function Formats() {
  return (
    <section className={`${wrap} py-14 md:py-16`}>
      <div className="flex items-end justify-between gap-4 mb-6">
        <h2 className="text-[20px] md:text-[24px] font-semibold tracking-tight text-navy">
          Media formats
        </h2>
        <Link
          to="/marketplace"
          className="text-[13px] font-medium text-saffron-deep hover:underline inline-flex items-center gap-1"
        >
          Browse all <ArrowRight size={14} />
        </Link>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {CATEGORY_DEFS.map((c) => {
          const Icon = ICONS[c.id];
          return (
            <li key={c.id}>
              <Link
                to="/marketplace"
                search={{ category: c.id }}
                className="group flex h-full items-center gap-3 rounded-xl border border-line bg-card px-4 py-3.5 transition-all hover:border-saffron/40 hover:shadow-xs"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-canvas text-navy transition-colors group-hover:bg-saffron/10 group-hover:text-saffron-deep">
                  <Icon size={18} strokeWidth={1.6} />
                </span>
                <span className="text-[14px] font-medium text-ink leading-snug">{c.name}</span>
                <ArrowRight
                  size={15}
                  className="ml-auto text-mute opacity-0 transition-opacity group-hover:opacity-100"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line bg-navy text-navy-foreground">
      <div className={`${wrap} py-10 md:py-12 grid gap-8 md:grid-cols-[1.5fr_1fr_1fr]`}>
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <PinLogo size={24} />
            <span className="font-bold tracking-wide text-[16px]">OOHRENA</span>
          </div>
          <p className="text-[13px] leading-relaxed text-navy-foreground/70 max-w-xs">
            The business operating system for outdoor advertising — discover, book and verify every
            media site with timestamped proof.
          </p>
        </div>
        <nav aria-label="Product" className="space-y-2.5 text-[13px]">
          <div className="font-semibold text-[12px] uppercase tracking-wide text-navy-foreground/50">
            Product
          </div>
          <Link
            to="/marketplace"
            className="block text-navy-foreground/80 hover:text-white transition-colors"
          >
            Explore media
          </Link>
          <Link
            to="/register"
            search={{ as: "vendor" }}
            className="block text-navy-foreground/80 hover:text-white transition-colors"
          >
            For vendors
          </Link>
          <Link
            to="/register"
            className="block text-navy-foreground/80 hover:text-white transition-colors"
          >
            For brands
          </Link>
        </nav>
        <nav aria-label="Legal" className="space-y-2.5 text-[13px]">
          <div className="font-semibold text-[12px] uppercase tracking-wide text-navy-foreground/50">
            Legal
          </div>
          <Link
            to="/privacy"
            className="block text-navy-foreground/80 hover:text-white transition-colors"
          >
            Privacy
          </Link>
          <Link
            to="/terms"
            className="block text-navy-foreground/80 hover:text-white transition-colors"
          >
            Terms
          </Link>
          <Link
            to="/confidentiality"
            className="block text-navy-foreground/80 hover:text-white transition-colors"
          >
            Confidentiality
          </Link>
        </nav>
        <div className="md:col-span-3 pt-6 border-t border-navy-foreground/15 text-[12px] text-navy-foreground/60 flex flex-wrap gap-x-4 gap-y-1">
          <span>© {new Date().getFullYear()} OOHRENA. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
