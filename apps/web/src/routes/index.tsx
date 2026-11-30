import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  BrickWall,
  Bus,
  CalendarCheck2,
  CarFront,
  Check,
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
} from "@oohrena/shared";
import { ROLE_HOME, useSession } from "@/lib/auth";
import { inr, selectCls } from "@/lib/format";
import { useSearch, type SearchItem } from "@/lib/marketplace-api";
import { cn } from "@/lib/utils";
import { Btn, Photo, Pill, Stats } from "@/components/app/kit";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "OOHRENA — Every Media. One Marketplace." },
      {
        name: "description",
        content:
          "The Business Operating System for Outdoor Advertising. Discover, plan, book and track verified hoardings, LED screens, transit and retail media across India.",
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

const STEPS: { title: string; body: string; icon: LucideIcon }[] = [
  { title: "Explore", body: "Verified inventory by city, format and dates.", icon: Search },
  { title: "Plan", body: "Shortlist sites, compare specs and budgets.", icon: CalendarCheck2 },
  { title: "Book", body: "Itemised GST quotes and instant holds.", icon: Handshake },
  { title: "Track", body: "Time and GPS-stamped execution proof.", icon: ShieldCheck },
  { title: "Grow", body: "Campaign analytics and downloadable reports.", icon: TrendingUp },
];

const PILOT_CITIES = [
  { name: "Orai", state: "U.P.", landmark: "Vindhyavasini Temple" },
  { name: "Jhansi", state: "U.P.", landmark: "Jhansi Fort" },
  { name: "Gwalior", state: "M.P.", landmark: "Gwalior Fort" },
  { name: "Guna", state: "M.P.", landmark: "Parvati River Bridge" },
  { name: "Shivpuri", state: "M.P.", landmark: "Madhav National Park" },
] as const;

const CHAIN = [
  ["LD-2026-000128", "Inquiry"],
  ["QT-2026-000128-V1", "Quote"],
  ["BK-2026-000041", "Booking"],
  ["WO-2026-000057", "Work order"],
  ["PRF-2026-000212", "Proof"],
  ["PAY-2026-000033", "Payment"],
] as const;

const wrap = "max-w-[1216px] mx-auto px-4 md:px-8";

function Landing() {
  const { data: user } = useSession();

  return (
    <main>
      <Hero signedIn={!!user} homeHref={user ? ROLE_HOME[user.role] : undefined} />
      <PilotCities />
      <ThreePillars signedIn={!!user} />
      <Formats />
      <LiveMedia />
      <HowItWorks />
      <EcosystemBand signedIn={!!user} homeHref={user ? ROLE_HOME[user.role] : undefined} />
      <Footer />
    </main>
  );
}

function Hero({ signedIn, homeHref }: { signedIn: boolean; homeHref: string | undefined }) {
  const [slide, setSlide] = useState<0 | 1>(0);

  return (
    <section className="relative overflow-hidden bg-navy text-navy-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 right-[-10%] h-[520px] w-[520px] rounded-full bg-saffron/25 blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]"
      />

      <div className={`${wrap} relative py-12 md:py-20 grid gap-10 lg:grid-cols-[1.08fr_1fr] items-center`}>
        <div className="space-y-6 min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-navy-foreground/15 bg-navy-foreground/10 px-3.5 py-1.5 text-[12px] font-medium text-navy-foreground/90">
            <span className="h-2 w-2 rounded-full bg-saffron" aria-hidden />
            Now Live in 5 Pilot Cities · Orai · Jhansi · Gwalior · Guna · Shivpuri
          </div>

          <div className="space-y-3">
            <h1 className="text-[36px] leading-[1.05] md:text-[56px] font-semibold tracking-[-0.03em] text-balance">
              Every Media.{" "}
              <span className="bg-gradient-to-r from-saffron to-[oklch(0.82_0.15_70)] bg-clip-text text-transparent">
                One Marketplace.
              </span>
            </h1>
            <p className="text-[16px] md:text-[18px] text-navy-foreground/85 font-medium">
              The Business Operating System for Outdoor Advertising
            </p>
            <p lang="hi" className="text-[15px] md:text-[17px] text-navy-foreground/70">
              हर मीडिया, एक ही मार्केटप्लेस।
            </p>
          </div>

          <HeroSearch />

          <div className="flex flex-wrap items-center gap-3 pt-1 text-[13px]">
            <Link to="/marketplace">
              <Btn size="sm">
                Explore Inventory <ArrowRight size={14} />
              </Btn>
            </Link>
            {signedIn && homeHref ? (
              <Link to={homeHref}>
                <Btn variant="secondary" size="sm">
                  My Workspace <ArrowRight size={14} />
                </Btn>
              </Link>
            ) : (
              <Link to="/register" search={{ as: "vendor" }}>
                <Btn variant="secondary" size="sm">
                  List Your Sites <ArrowRight size={14} />
                </Btn>
              </Link>
            )}
            <span className="text-navy-foreground/60 hidden sm:inline">
              Discover · Plan · Book · Execute · Grow
            </span>
          </div>
        </div>

        <div className="space-y-3 min-w-0">
          <div className="relative overflow-hidden rounded-2xl border border-navy-foreground/15 bg-navy-foreground/5 shadow-[0_30px_80px_-28px_rgba(0,0,0,0.65)]">
            <img
              src={
                slide === 0
                  ? "/images/hero-mascot-billboard.jpeg"
                  : "/images/hero-highway-billboard.jpeg"
              }
              alt="OOHRENA — The Business Operating System for Outdoor Advertising"
              className="w-full aspect-[16/10] object-cover"
            />
            <div className="absolute bottom-3 right-3 flex gap-1.5 rounded-full bg-navy/80 p-1 backdrop-blur-sm border border-navy-foreground/15">
              <button
                type="button"
                onClick={() => setSlide(0)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors",
                  slide === 0
                    ? "bg-saffron text-primary-foreground"
                    : "text-navy-foreground/75 hover:text-navy-foreground",
                )}
              >
                Marketplace
              </button>
              <button
                type="button"
                onClick={() => setSlide(1)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors",
                  slide === 1
                    ? "bg-saffron text-primary-foreground"
                    : "text-navy-foreground/75 hover:text-navy-foreground",
                )}
              >
                Operating System
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 rounded-xl border border-navy-foreground/10 bg-navy-foreground/[0.04] p-2">
            {CHAIN.map(([id, label]) => (
              <div key={id} className="rounded-lg bg-navy-foreground/[0.04] px-2.5 py-2">
                <div className="text-[11px] font-medium text-navy-foreground/85">{label}</div>
                <div className="font-mono text-[10px] text-saffron truncate">{id}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroSearch() {
  const nav = useNavigate();
  const [city, setCity] = useState("");
  const [category, setCategory] = useState<CategoryId | "">("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void nav({
      to: "/marketplace",
      search: {
        ...(city.trim() ? { city: city.trim() } : {}),
        ...(category ? { category } : {}),
      },
    });
  }

  return (
    <form
      onSubmit={submit}
      role="search"
      className="grid gap-2 rounded-2xl bg-card p-2 text-ink shadow-[0_24px_60px_-24px_rgba(0,0,0,0.55)] sm:grid-cols-[1fr_1fr_auto]"
    >
      <label className="flex items-center gap-2 rounded-xl px-3 focus-within:ring-2 focus-within:ring-saffron/40">
        <MapPin size={16} className="shrink-0 text-mute" aria-hidden />
        <span className="sr-only">City</span>
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="City (Orai, Jhansi, Gwalior…)"
          maxLength={80}
          autoComplete="address-level2"
          className="h-11 border-0 px-0 shadow-none focus-visible:ring-0"
        />
      </label>
      <label className="flex items-center rounded-xl px-1 focus-within:ring-2 focus-within:ring-saffron/40">
        <span className="sr-only">Media format</span>
        <select
          value={category}
          onChange={(e) => {
            const v = e.target.value;
            setCategory(CATEGORY_IDS.includes(v as CategoryId) ? (v as CategoryId) : "");
          }}
          className={cn(selectCls, "h-11 w-full border-0 shadow-none")}
        >
          <option value="">All media formats</option>
          {CATEGORY_DEFS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <Btn type="submit" className="h-11 px-6 text-[14px]">
        <Search size={16} />
        Find Sites
      </Btn>
    </form>
  );
}

function PilotCities() {
  return (
    <section className="border-b border-line bg-card">
      <div className={`${wrap} py-10 space-y-6`}>
        <Stats
          items={[
            { label: "Media formats", value: CATEGORY_DEFS.length },
            { label: "Pilot cities live", value: PILOT_CITIES.length },
            { label: "Verified inventory", value: "100%", tone: "verified" },
          ]}
        />
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-[20px] md:text-[24px] font-semibold tracking-tight">
            Our 5 Pilot Cities
          </h2>
          <Link
            to="/marketplace"
            className="text-[13px] font-medium text-saffron-deep hover:underline inline-flex items-center gap-1"
          >
            Explore all cities <ArrowRight size={14} />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {PILOT_CITIES.map((c) => (
            <Link
              key={c.name}
              to="/marketplace"
              search={{ city: c.name }}
              className="group rounded-xl border border-line bg-canvas p-4 transition-all hover:-translate-y-0.5 hover:border-saffron/50 hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.2)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[16px] text-ink">{c.name}</span>
                <Pill tone="neutral">{c.state}</Pill>
              </div>
              <div className="mt-2 flex items-center gap-1 text-[12px] text-mute">
                <MapPin size={12} className="shrink-0 text-saffron-deep" aria-hidden />
                <span className="truncate">{c.landmark}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function ThreePillars({ signedIn }: { signedIn: boolean }) {
  return (
    <section className={`${wrap} py-14 md:py-20`}>
      <div className="grid md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-line bg-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="size-10 rounded-xl bg-saffron/10 text-saffron-deep grid place-items-center">
              <Handshake size={20} />
            </div>
            <h2 className="text-[19px] font-semibold">For Brands &amp; Clients</h2>
            <ul className="space-y-2 text-[13px] text-mute">
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Verified sites with honest availability
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Itemised GST quotations &amp; versions
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Time &amp; GPS-stamped proof of display
              </li>
            </ul>
          </div>
          <Link to="/marketplace">
            <Btn size="sm">
              Explore Inventory <ArrowRight size={14} />
            </Btn>
          </Link>
        </div>

        <div className="rounded-2xl border border-line bg-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="size-10 rounded-xl bg-verified-soft text-verified grid place-items-center">
              <Store size={20} />
            </div>
            <h2 className="text-[19px] font-semibold">For Vendors &amp; Partners</h2>
            <ul className="space-y-2 text-[13px] text-mute">
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Showcase inventory &amp; bulk CSV upload
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Live calendar &amp; offline date blocking
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Traceable work orders &amp; settlements
              </li>
            </ul>
          </div>
          {signedIn ? (
            <Link to="/vendor">
              <Btn variant="dark" size="sm">
                List Your Sites <ArrowRight size={14} />
              </Btn>
            </Link>
          ) : (
            <Link to="/register" search={{ as: "vendor" }}>
              <Btn variant="dark" size="sm">
                List Your Sites <ArrowRight size={14} />
              </Btn>
            </Link>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-card p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="size-10 rounded-xl bg-navy text-navy-foreground grid place-items-center">
              <BarChart3 size={20} />
            </div>
            <h2 className="text-[19px] font-semibold">For the Industry</h2>
            <ul className="space-y-2 text-[13px] text-mute">
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Trusted &amp; transparent marketplace
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Complete campaign &amp; audit trail
              </li>
              <li className="flex items-center gap-2">
                <Check size={14} className="text-verified shrink-0" /> Maker-checker finance &amp; reconciliation
              </li>
            </ul>
          </div>
          <Link to="/marketplace">
            <Btn variant="secondary" size="sm">
              View Live Media <ArrowRight size={14} />
            </Btn>
          </Link>
        </div>
      </div>
    </section>
  );
}

function Formats() {
  return (
    <section className="bg-card border-y border-line">
      <div className={`${wrap} py-14 md:py-20`}>
        <div className="flex items-end justify-between gap-4 mb-8">
          <h2 className="text-[22px] md:text-[28px] font-semibold tracking-tight">Media formats</h2>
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
                  className="group flex h-full items-center gap-3 rounded-xl border border-line bg-canvas px-4 py-4 transition-all hover:-translate-y-0.5 hover:border-saffron/40 hover:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.18)]"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-card text-ink transition-colors group-hover:bg-saffron/10 group-hover:text-saffron-deep">
                    <Icon size={20} strokeWidth={1.6} />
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
      </div>
    </section>
  );
}

function LiveMedia() {
  const search = useSearch({});
  const items = (search.data?.items ?? [])
    .filter((x) => x.verified && x.bookable && x.dataType !== "DEMO")
    .slice(0, 6);

  if (search.isPending) {
    return (
      <section className="bg-canvas" aria-busy>
        <div className={`${wrap} py-14 md:py-20`}>
          <div className="h-8 w-48 rounded-md bg-muted animate-pulse mb-8" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />
            ))}
          </div>
        </div>
      </section>
    );
  }
  if (search.isError || items.length === 0) return null;

  return (
    <section className="bg-canvas">
      <div className={`${wrap} py-14 md:py-20`}>
        <div className="flex items-end justify-between gap-4 mb-8">
          <h2 className="text-[22px] md:text-[28px] font-semibold tracking-tight">
            Live on OOHRENA
          </h2>
          <Link
            to="/marketplace"
            className="text-[13px] font-medium text-saffron-deep hover:underline inline-flex items-center gap-1"
          >
            View all <ArrowRight size={14} />
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((x) => (
            <li key={x.inventoryId}>
              <LiveCard x={x} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function LiveCard({ x }: { x: SearchItem }) {
  return (
    <Link
      to="/marketplace"
      search={{ category: x.category, city: x.city }}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-card transition hover:border-saffron/50 hover:shadow-[0_12px_32px_-16px_rgba(15,23,42,0.25)]"
    >
      <Photo
        src={x.photos[0]}
        alt={x.title}
        className="h-44 w-full transition-transform duration-500 group-hover:scale-[1.02]"
      />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold text-ink">{x.title}</div>
            <div className="mt-0.5 flex items-center gap-1 text-[12px] text-mute">
              <MapPin size={12} aria-hidden />
              <span className="truncate">
                {x.locality}, {x.city}
              </span>
            </div>
          </div>
          <Pill tone="verified">
            <BadgeCheck size={12} />
            Verified
          </Pill>
        </div>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2 text-[13px]">
          <span className="text-mute">{x.categoryName}</span>
          {x.indicativePrice !== null && (
            <span className="text-right">
              <span className="font-semibold text-ink">{inr(x.indicativePrice)}</span>
              <span className="text-mute"> {PRICING_UNIT_LABEL[x.pricingUnit]}</span>
            </span>
          )}
        </div>
        {x.availability && !x.availability.confirmed && (
          <div className="text-[12px] text-mute">{SUBJECT_TO_VENDOR}</div>
        )}
      </div>
    </Link>
  );
}

function HowItWorks() {
  return (
    <section className="bg-card border-y border-line">
      <div className={`${wrap} py-14 md:py-20`}>
        <h2 className="text-[22px] md:text-[28px] font-semibold tracking-tight mb-8">
          Discover. Plan. Book. Execute. Grow.
        </h2>
        <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-4 bg-canvas p-5">
              <div className="flex items-center justify-between">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-saffron/10 text-saffron-deep">
                  <s.icon size={20} strokeWidth={1.8} />
                </span>
                <span className="font-mono text-[12px] text-mute">0{i + 1}</span>
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-ink">{s.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-mute">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function EcosystemBand({ signedIn, homeHref }: { signedIn: boolean; homeHref: string | undefined }) {
  return (
    <section className={`${wrap} py-14 md:py-20`}>
      <div className="relative overflow-hidden rounded-2xl bg-navy text-navy-foreground p-6 md:p-10 grid gap-8 lg:grid-cols-[1.1fr_1fr] items-center">
        <div className="space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-navy-foreground/10 px-3 py-1 text-[12px] font-medium text-navy-foreground/90">
            <FileCheck2 size={13} className="text-saffron" />
            Outdoor. Digital. Beyond Borders.
          </span>
          <h2 className="text-[26px] md:text-[36px] font-semibold leading-[1.1] tracking-tight text-balance">
            Empowering the Outdoor Advertising Ecosystem in India
          </h2>
          <div className="grid sm:grid-cols-2 gap-3 text-[13px] text-navy-foreground/85">
            {[
              "Trusted & Transparent Marketplace",
              "Complete Campaign Control",
              "Real-Time Execution Proof",
              "Business Growth Opportunities",
            ].map((item) => (
              <div key={item} className="flex items-center gap-2">
                <Check size={15} className="text-saffron shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            {signedIn && homeHref ? (
              <Link to={homeHref}>
                <Btn>
                  Open Workspace <ArrowRight size={15} />
                </Btn>
              </Link>
            ) : (
              <Link to="/register" search={{ as: "vendor" }}>
                <Btn>
                  Join OOHRENA Today <ArrowRight size={15} />
                </Btn>
              </Link>
            )}
            <Link to="/marketplace">
              <Btn variant="secondary">Browse Sites</Btn>
            </Link>
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-navy-foreground/15">
          <img
            src="/images/ecosystem-poster.jpeg"
            alt="OOHRENA MVP — 5 Pilot Cities"
            className="w-full aspect-[4/3] object-cover"
          />
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line bg-card">
      <nav className={`${wrap} py-6 flex flex-wrap gap-4 text-[12px] text-mute`}>
        <span className="mr-auto">© {new Date().getFullYear()} OOHRENA</span>
        <Link to="/marketplace" className="hover:text-ink">
          Marketplace
        </Link>
        <Link to="/privacy" className="hover:text-ink">
          Privacy
        </Link>
        <Link to="/terms" className="hover:text-ink">
          Terms
        </Link>
        <Link to="/confidentiality" className="hover:text-ink">
          Confidentiality
        </Link>
      </nav>
    </footer>
  );
}
