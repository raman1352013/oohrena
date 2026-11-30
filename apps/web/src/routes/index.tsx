import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  BrickWall,
  Bus,
  CarFront,
  Check,
  FileCheck2,
  Handshake,
  MapPin,
  Milestone,
  MonitorPlay,
  RectangleHorizontal,
  Search,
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
import { Btn, Photo, Pill } from "@/components/app/kit";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "OOHRENA — Every Media. One Marketplace." },
      {
        name: "description",
        content:
          "Discover, plan, book and track verified hoardings, LED screens, transit and retail media across India.",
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
  { title: "Discover", body: "Search verified media by city, format and dates.", icon: Search },
  { title: "Plan", body: "Shortlist sites, compare specs and request quotes.", icon: Handshake },
  { title: "Book", body: "Approve itemised GST quotes with instant holds.", icon: FileCheck2 },
  { title: "Track", body: "Time and GPS-stamped proof for every campaign.", icon: TrendingUp },
];

const PILOT_CITIES = [
  { name: "Orai", state: "U.P.", landmark: "Vindhyavasini Temple" },
  { name: "Jhansi", state: "U.P.", landmark: "Jhansi Fort" },
  { name: "Gwalior", state: "M.P.", landmark: "Gwalior Fort" },
  { name: "Guna", state: "M.P.", landmark: "Parvati River Bridge" },
  { name: "Shivpuri", state: "M.P.", landmark: "Madhav National Park" },
] as const;

const wrap = "max-w-[1216px] mx-auto px-4 md:px-8";

function Landing() {
  const { data: user } = useSession();

  return (
    <main>
      <Hero signedIn={!!user} homeHref={user ? ROLE_HOME[user.role] : undefined} />
      <PilotCities />
      <Formats />
      <LiveMedia />
      <HowItWorks />
      {!user && <AudienceCtas />}
      <Footer />
    </main>
  );
}

function Hero({ signedIn, homeHref }: { signedIn: boolean; homeHref: string | undefined }) {
  return (
    <section className="relative overflow-hidden bg-navy text-navy-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 right-[-10%] h-[480px] w-[480px] rounded-full bg-saffron/20 blur-[120px]"
      />
      <div className={`${wrap} relative py-16 md:py-24 max-w-4xl space-y-8`}>
        <div className="space-y-4">
          <h1 className="text-[38px] leading-[1.06] md:text-[60px] font-semibold tracking-[-0.03em] text-balance">
            Every Media.{" "}
            <span className="bg-gradient-to-r from-saffron to-[oklch(0.82_0.15_70)] bg-clip-text text-transparent">
              One Marketplace.
            </span>
          </h1>
          <p className="text-[16px] md:text-[18px] text-navy-foreground/80 max-w-2xl">
            Discover, plan, book and track verified outdoor advertising across India.
          </p>
          <p lang="hi" className="text-[15px] text-navy-foreground/65">
            हर मीडिया, एक ही मार्केटप्लेस।
          </p>
        </div>

        <HeroSearch />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px]">
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 font-medium text-saffron hover:underline"
          >
            Browse all media <ArrowRight size={14} />
          </Link>
          {signedIn && homeHref ? (
            <Link
              to={homeHref}
              className="inline-flex items-center gap-1.5 font-medium text-navy-foreground/90 hover:text-saffron"
            >
              Open workspace <ArrowRight size={14} />
            </Link>
          ) : (
            <Link
              to="/register"
              search={{ as: "vendor" }}
              className="inline-flex items-center gap-1.5 font-medium text-navy-foreground/90 hover:text-saffron"
            >
              List your media <ArrowRight size={14} />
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
          list="pilot-cities"
          maxLength={80}
          autoComplete="address-level2"
          className="h-11 border-0 px-0 shadow-none focus-visible:ring-0"
        />
        <datalist id="pilot-cities">
          {PILOT_CITIES.map((c) => (
            <option key={c.name} value={c.name} />
          ))}
        </datalist>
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
          <option value="">All formats</option>
          {CATEGORY_DEFS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <Btn type="submit" className="h-11 px-6 text-[14px]">
        <Search size={16} />
        Search
      </Btn>
    </form>
  );
}

function PilotCities() {
  return (
    <section className="border-b border-line bg-card">
      <div className={`${wrap} py-10 space-y-5`}>
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-[18px] md:text-[22px] font-semibold tracking-tight">Pilot cities</h2>
          <Link
            to="/marketplace"
            className="text-[13px] font-medium text-saffron-deep hover:underline inline-flex items-center gap-1"
          >
            All locations <ArrowRight size={14} />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {PILOT_CITIES.map((c) => (
            <Link
              key={c.name}
              to="/marketplace"
              search={{ city: c.name }}
              className="group rounded-xl border border-line bg-canvas p-4 transition-all hover:border-saffron/50 hover:shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[15px] text-ink">{c.name}</span>
                <Pill tone="neutral">{c.state}</Pill>
              </div>
              <div className="mt-1.5 flex items-center gap-1 text-[12px] text-mute">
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

function Formats() {
  return (
    <section className={`${wrap} py-14 md:py-20`}>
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
                className="group flex h-full items-center gap-3 rounded-xl border border-line bg-card px-4 py-4 transition-all hover:border-saffron/40 hover:shadow-sm"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-canvas text-ink transition-colors group-hover:bg-saffron/10 group-hover:text-saffron-deep">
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
      <section className="bg-card border-y border-line" aria-busy>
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
    <section className="bg-card border-y border-line">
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
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-canvas transition hover:border-saffron/50 hover:shadow-sm"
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
    <section className={`${wrap} py-14 md:py-20`}>
      <h2 className="text-[22px] md:text-[28px] font-semibold tracking-tight mb-8">How it works</h2>
      <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-4 bg-card p-6">
            <div className="flex items-center justify-between">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-saffron/10 text-saffron-deep">
                <s.icon size={20} strokeWidth={1.8} />
              </span>
              <span className="font-mono text-[12px] text-mute">0{i + 1}</span>
            </div>
            <div>
              <h3 className="text-[17px] font-semibold text-ink">{s.title}</h3>
              <p className="mt-1 text-[14px] leading-relaxed text-mute">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function AudienceCtas() {
  return (
    <section className={`${wrap} pb-16 md:pb-20`}>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-line bg-card p-6 md:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <Pill tone="saffron">For Brands &amp; Agencies</Pill>
            <h2 className="text-[22px] font-semibold tracking-tight">Plan &amp; book verified OOH</h2>
            <ul className="space-y-2 text-[14px] text-mute">
              <li className="flex items-center gap-2">
                <Check size={15} className="text-verified shrink-0" /> Verified sites with date-wise availability
              </li>
              <li className="flex items-center gap-2">
                <Check size={15} className="text-verified shrink-0" /> Itemised GST quotations
              </li>
              <li className="flex items-center gap-2">
                <Check size={15} className="text-verified shrink-0" /> Time &amp; GPS-stamped proof of display
              </li>
            </ul>
          </div>
          <div>
            <Link to="/marketplace">
              <Btn>
                Explore inventory <ArrowRight size={15} />
              </Btn>
            </Link>
          </div>
        </div>
        <div className="rounded-2xl bg-navy text-navy-foreground p-6 md:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <Pill tone="verified">For Media Owners &amp; Vendors</Pill>
            <h2 className="text-[22px] font-semibold tracking-tight">Manage inventory &amp; payouts</h2>
            <ul className="space-y-2 text-[14px] text-navy-foreground/75">
              <li className="flex items-center gap-2">
                <Check size={15} className="text-saffron shrink-0" /> Bulk CSV &amp; mobile site onboarding
              </li>
              <li className="flex items-center gap-2">
                <Check size={15} className="text-saffron shrink-0" /> Live calendar &amp; offline date blocking
              </li>
              <li className="flex items-center gap-2">
                <Check size={15} className="text-saffron shrink-0" /> Traceable work orders &amp; settlements
              </li>
            </ul>
          </div>
          <div>
            <Link to="/register" search={{ as: "vendor" }}>
              <Btn>
                List your sites <ArrowRight size={15} />
              </Btn>
            </Link>
          </div>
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
