import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  CheckCircle2,
  Heart,
  LayoutGrid,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  CATEGORY_DEFS,
  PRICING_UNIT_LABEL,
  SUBJECT_TO_VENDOR,
  categoryDef,
  leadCreateInput,
  type PublicListing,
  CATEGORY_IDS,
  type CategoryId,
  tidyName,
  todayIST,
} from "@oohrena/shared";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSession } from "@/lib/auth";
import { CART_MAX, toCartSite, useQuoteCart } from "@/lib/quote-cart";
import { QuickQuote } from "@/components/app/client/QuickQuote";
import { hasQuoteDraft } from "@/lib/quote-draft";
import { inr, fmtDate } from "@/lib/format";
import {
  useCalendar,
  useCompare,
  useCreateLead,
  useSearch,
  useShortlist,
  useToggleShortlist,
  type SearchItem,
  useSiteCities,
} from "@/lib/marketplace-api";
import { cn } from "@/lib/utils";
import { Btn, Empty, Photo, Pill, Row } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { MasterCitySelect } from "@/components/app/LocationFields";
import { AvailabilityCalendar } from "@/components/app/AvailabilityCalendar";
import { usePilotCityNames } from "@/lib/cities-api";

const MapView = lazy(() => import("@/components/app/MapView"));

export const Route = createFileRoute("/marketplace")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    category?: CategoryId | undefined;
    city?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    /** Opens this listing: a link to one site can be shared (test report 14 Dec). */
    listing?: string | undefined;
    q?: string | undefined;
  } => {
    const q = typeof s["q"] === "string" ? s["q"].trim().slice(0, 100) : "";
    const city = typeof s["city"] === "string" ? s["city"].trim().slice(0, 80) : "";
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const from = typeof s["from"] === "string" && dateRe.test(s["from"]) ? s["from"] : "";
    const to = typeof s["to"] === "string" && dateRe.test(s["to"]) ? s["to"] : "";
    const listing =
      typeof s["listing"] === "string" && /^INV-[A-Z]+-\d{6}$/.test(s["listing"])
        ? s["listing"]
        : "";
    return {
      ...(CATEGORY_IDS.includes(s["category"] as CategoryId)
        ? { category: s["category"] as CategoryId }
        : {}),
      ...(city ? { city } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(listing ? { listing } : {}),
      ...(q ? { q } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Media — OOHRENA" },
      {
        name: "description",
        content:
          "Search verified hoardings, LED screens, transit and retail media by city, locality, landmark, PIN or map. Check dates and request an itemised quote.",
      },
      { property: "og:title", content: "OOHRENA Media Marketplace" },
      {
        property: "og:description",
        content: "Verified outdoor and digital media with honest, date-wise availability.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Marketplace,
});

const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (n: number) => todayIST(Date.now() + n * 86_400_000);
const priceText = (l: PublicListing) =>
  l.indicativePrice
    ? `${inr(l.indicativePrice)} ${PRICING_UNIT_LABEL[l.pricingUnit]}`
    : "Price on request";

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function Marketplace() {
  const PILOT_CITIES = usePilotCityNames();
  const { data: user } = useSession();
  const isClient = user?.role === "client";
  const initial = Route.useSearch();
  const [query, setQuery] = useState(initial.q ?? "");
  const [city, setCity] = useState(initial.city ?? "");
  const siteCities = useSiteCities();
  const [cat, setCat] = useState<string>(initial.category ?? "");
  const [budget, setBudget] = useState("");
  const [from, setFrom] = useState(initial.from ?? "");
  const [to, setTo] = useState(initial.to ?? "");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [point, setPoint] = useState<{ lat: number; lng: number }>();
  // Phones show search + a Filters toggle; the other fields would push results off the first screen.
  const [moreFilters, setMoreFilters] = useState(false);
  const hideOnPhone = moreFilters ? "" : "hidden md:flex";
  const [radius, setRadius] = useState(10);
  const [view, setView] = useState<"grid" | "map">("grid");
  const [open, setOpenState] = useState<SearchItem>();
  const navigate = useNavigate({ from: "/marketplace" });
  // The open listing lives in the URL, so it can be copied and shared.
  const setOpen = (x: SearchItem | undefined) => {
    setOpenState(x);
    void navigate({ search: (p) => ({ ...p, listing: x?.inventoryId }), replace: true });
  };
  const linked = useQuery({
    queryKey: ["listing", initial.listing],
    enabled: !!initial.listing,
    queryFn: () => api<SearchItem>(`/inventory/${initial.listing}`),
    retry: false,
  });
  useEffect(() => {
    if (linked.data && !open) setOpenState(linked.data);
    if (linked.isError) {
      toast.error(`Listing ${initial.listing} not found`);
      void navigate({ search: (p) => ({ ...p, listing: undefined }), replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked.data, linked.isError]);
  const [compare, setCompare] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);

  const datesOk = !!from && !!to && to >= from;
  const params = useDebounced({
    q: query.trim() || undefined,
    city: city.trim() || undefined,
    category: cat || undefined,
    maxPrice: budget ? Number(budget) : undefined,
    from: datesOk ? from : undefined,
    to: datesOk ? to : undefined,
    onlyAvailable: datesOk && onlyAvailable,
    lat: point?.lat,
    lng: point?.lng,
    radiusKm: point ? radius : undefined,
  });
  const search = useSearch(params);
  const cart = useQuoteCart(isClient);
  const savedIds = useMemo(() => new Set(cart.sites.map((s) => s.inventoryId)), [cart.sites]);
  const quotable = cart.sites.filter((s) => s.bookable);
  const quotableEstimate = useMemo(() => {
    const byId = new Map((search.data?.items ?? []).map((x) => [x.inventoryId, x.indicativePrice]));
    let sum = 0;
    let hasPrice = false;
    for (const s of quotable) {
      const p = byId.get(s.inventoryId);
      if (typeof p === "number" && p > 0) {
        sum += p;
        hasPrice = true;
      }
    }
    return hasPrice ? sum : 0;
  }, [quotable, search.data?.items]);
  /** Monthly list price of the shortlist, only when every site is priced per month. */
  const quotableMonthly = useMemo(() => {
    const byId = new Map((search.data?.items ?? []).map((x) => [x.inventoryId, x]));
    let sum = 0;
    for (const s of quotable) {
      const x = byId.get(s.inventoryId);
      if (!x || x.pricingUnit !== "per_month" || !x.indicativePrice) return undefined;
      sum += x.indicativePrice;
    }
    return sum || undefined;
  }, [quotable, search.data?.items]);
  const [quoting, setQuoting] = useState(false);
  // Back from "Sign in" in the middle of the shortlist quote form: open it again with what was typed.
  const quotableKey = quotable.map((s) => s.inventoryId).join(",");
  // (A draft for one listing opened by its link belongs to that listing's own form instead.)
  const linkedListing = initial.listing;
  useEffect(() => {
    if (quotableKey && !linkedListing && hasQuoteDraft(quotableKey.split(","))) setQuoting(true);
  }, [quotableKey, linkedListing]);
  const items = (search.data?.items ?? []).filter((x) => !savedOnly || savedIds.has(x.inventoryId));

  /** Anyone can build a shortlist; visitors keep it in this browser, clients on their account. */
  function save(item: SearchItem) {
    cart
      .toggle(toCartSite(item))
      .then((ok) => {
        if (!ok) toast.message(`Up to ${CART_MAX} sites per quote`);
      })
      .catch((e: Error) => toast.error(e.message));
  }
  function locate() {
    if (!navigator.geolocation) return toast.error("Location isn't available on this device");
    navigator.geolocation.getCurrentPosition(
      (p) => setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => toast.error("Location permission denied"),
    );
    return undefined;
  }

  return (
    <div>
      <div className="max-w-[1216px] mx-auto px-4 md:px-8 py-6">
        <h1 className="text-[22px] md:text-[26px] font-semibold tracking-tight text-navy mb-4">
          Media
        </h1>
        <div className="rounded-2xl border border-line bg-card p-3 shadow-[0_10px_30px_-24px_rgba(15,23,42,0.35)] mb-3">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_160px_150px_150px_150px] gap-3">
            <label className="relative">
              <Search size={15} className="absolute left-3 top-3 text-mute" />
              <Input
                aria-label="Search"
                placeholder="Locality, landmark, PIN code or Inventory ID"
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <MasterCitySelect
              className={cn(hideOnPhone, "h-10 bg-canvas")}
              ariaLabel="City"
              placeholder="All cities"
              value={city}
              onChange={setCity}
              only={siteCities.data?.map((c) => c.city) ?? []}
            />
            <Input
              className={hideOnPhone}
              aria-label="Maximum price per month"
              type="number"
              min={0}
              placeholder="Max ₹ / month"
              value={budget}
              onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ""))}
            />
            <Input
              className={hideOnPhone}
              aria-label="Campaign start"
              type="date"
              min={plus(0)}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (!to || e.target.value > to)
                  setTo(iso(new Date(Date.parse(e.target.value) + 29 * 86_400_000)));
              }}
            />
            <Input
              className={hideOnPhone}
              aria-label="Campaign end"
              type="date"
              min={from || plus(0)}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 mb-4 text-[12px]">
            <Btn variant={point ? "dark" : "secondary"} className="h-9 px-3" onClick={locate}>
              <LocateFixed size={14} />
              Near me
            </Btn>
            <Btn
              variant={moreFilters ? "dark" : "secondary"}
              className="h-9 px-3 md:hidden"
              aria-expanded={moreFilters}
              onClick={() => setMoreFilters((v) => !v)}
            >
              <SlidersHorizontal size={14} />
              Filters
              {[city, budget, from].filter(Boolean).length > 0 &&
                ` · ${[city, budget, from].filter(Boolean).length}`}
            </Btn>
            {point && (
              <>
                <select
                  aria-label="Radius"
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                  className="h-9 bg-canvas border border-line rounded-md px-2"
                >
                  {[2, 5, 10, 25, 50].map((km) => (
                    <option key={km} value={km}>
                      {km} km
                    </option>
                  ))}
                </select>
                <button
                  aria-label="Clear location"
                  onClick={() => setPoint(undefined)}
                  className="text-mute"
                >
                  <X size={15} />
                </button>
              </>
            )}
            {datesOk && (
              <label className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-line bg-canvas cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => setOnlyAvailable(e.target.checked)}
                />
                Only free for my dates
              </label>
            )}
            {savedIds.size > 0 && (
              <>
                <Btn
                  variant={savedOnly ? "dark" : "secondary"}
                  className="h-9 px-3"
                  onClick={() => setSavedOnly(!savedOnly)}
                >
                  <Heart size={14} />
                  Shortlist ({savedIds.size})
                </Btn>
                <Btn
                  variant="secondary"
                  className="h-9 px-3"
                  disabled={savedIds.size < 2}
                  onClick={() => setCompare(true)}
                >
                  Compare
                </Btn>
              </>
            )}
            <span className="ml-auto text-mute">
              {search.isFetching
                ? "Searching…"
                : `${items.length} result${items.length === 1 ? "" : "s"}`}
              {datesOk ? ` · ${fmtDay(from)} – ${fmtDay(to)}` : ""}
            </span>
            <div className="flex rounded-lg border border-line bg-card p-0.5">
              <button
                onClick={() => setView("grid")}
                className={cn(
                  "h-7 px-3 rounded-md flex items-center gap-1",
                  view === "grid" && "bg-navy text-navy-foreground",
                )}
              >
                <LayoutGrid size={13} />
                List
              </button>
              <button
                onClick={() => setView("map")}
                className={cn(
                  "h-7 px-3 rounded-md flex items-center gap-1",
                  view === "map" && "bg-navy text-navy-foreground",
                )}
              >
                <MapIcon size={13} />
                Map
              </button>
            </div>
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2 mb-2 no-scrollbar">
          {PILOT_CITIES.map((c) => {
            const active = city.trim().toLowerCase() === c.toLowerCase();
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCity(active ? "" : c)}
                className={cn(
                  "shrink-0 px-3 py-1 rounded-full text-[12px] border transition-colors",
                  active
                    ? "bg-saffron text-primary-foreground border-saffron font-semibold"
                    : "border-line bg-card text-ink hover:border-saffron",
                )}
              >
                {c}
              </button>
            );
          })}
        </div>
        <div className="flex gap-6 border-b border-line text-[13px] overflow-x-auto no-scrollbar">
          {[{ id: "", name: "All media" }, ...CATEGORY_DEFS].map((c) => (
            <button
              key={c.id || "all"}
              onClick={() => setCat(c.id)}
              className={cn(
                "pt-2 pb-2.5 border-b-2 whitespace-nowrap",
                cat === c.id ? "border-navy font-semibold" : "border-transparent text-mute",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="mt-5">
          {search.isError ? (
            <div className="py-16 text-center text-[13px]">
              <div className="text-destructive">{search.error.message}</div>
              <Btn variant="secondary" className="mt-3" onClick={() => void search.refetch()}>
                Try again
              </Btn>
            </div>
          ) : search.isPending ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-80 rounded-xl bg-muted animate-pulse" />
              ))}
            </div>
          ) : !items.length ? (
            <Empty title={savedOnly ? "Shortlist is empty" : "No media found"} />
          ) : view === "map" ? (
            <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-5 items-start">
              <div className="hidden lg:block max-h-[580px] overflow-y-auto pr-1 space-y-4">
                {items.map((x) => (
                  <ListingCard
                    key={x.inventoryId}
                    x={x}
                    saved={savedIds.has(x.inventoryId)}
                    onSave={() => save(x)}
                    onOpen={() => setOpen(x)}
                  />
                ))}
              </div>
              <div className="lg:sticky lg:top-20">
                <Suspense
                  fallback={<div className="h-[560px] rounded-xl bg-muted animate-pulse" />}
                >
                  <MapView
                    points={items.map((x) => ({
                      id: x.inventoryId,
                      lat: x.lat,
                      lng: x.lng,
                      title: x.title,
                      subtitle: `${tidyName(x.locality)}, ${tidyName(x.city)}`,
                      price: priceText(x),
                    }))}
                    onOpen={(id) => setOpen(items.find((x) => x.inventoryId === id))}
                  />
                </Suspense>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {items.map((x) => (
                <ListingCard
                  key={x.inventoryId}
                  x={x}
                  saved={savedIds.has(x.inventoryId)}
                  onSave={() => save(x)}
                  onOpen={() => setOpen(x)}
                />
              ))}
            </div>
          )}
          {search.data?.truncated && (
            <p className="text-[12px] text-mute mt-4">Showing the first 500.</p>
          )}
        </div>
      </div>

      <ListingDialog
        item={open}
        onClose={() => setOpen(undefined)}
        from={datesOk ? from : undefined}
        to={datesOk ? to : undefined}
        saved={!!open && savedIds.has(open.inventoryId)}
        onSave={() => open && save(open)}
      />
      <CompareDialog
        open={compare}
        onClose={() => setCompare(false)}
        ids={[...savedIds].slice(0, 4)}
      />

      {quotable.length > 0 && (
        <>
          {/* Keeps the last results clear of the bar. */}
          <div className="h-20" aria-hidden />
          <div className="no-print fixed bottom-0 inset-x-0 z-30 border-t border-line bg-card/95 backdrop-blur">
            <div className="max-w-[1216px] mx-auto px-4 md:px-8 py-3 flex items-center gap-3">
              <Heart size={16} className="text-saffron-deep" aria-hidden />
              <span className="text-[13px]">
                <span className="font-semibold">{quotable.length}</span>{" "}
                {quotable.length === 1 ? "site" : "sites"} selected
                {quotableEstimate > 0 && (
                  <span className="text-saffron-deep font-semibold ml-2">
                    ~{inr(quotableEstimate)}
                  </span>
                )}
              </span>
              <Btn className="ml-auto" onClick={() => setQuoting(true)}>
                Get quote
              </Btn>
            </div>
          </div>
        </>
      )}
      <Dialog open={quoting} onOpenChange={setQuoting}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="sr-only">Get a quote</DialogTitle>
          </DialogHeader>
          {quoting && (
            <QuickQuote
              sites={quotable}
              monthlyPrice={quotableMonthly}
              defaultFrom={datesOk ? from : undefined}
              onDone={() => setQuoting(false)}
              onSubmitted={cart.clearLocal}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const fmtDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function AvailabilityPill({ a }: { a: SearchItem["availability"] }) {
  if (!a) return null;
  if (a.state === "unavailable") return <Pill tone="neutral">Not available for these dates</Pill>;
  if (a.state === "limited") return <Pill tone="hold">Partly available</Pill>;
  return (
    <Pill tone={a.confirmed ? "verified" : "hold"}>
      {a.confirmed
        ? `Available${a.capacity > 1 ? ` · ${a.minFree} ${a.unitLabel}` : ""}`
        : `Available · ${SUBJECT_TO_VENDOR.toLowerCase()}`}
    </Pill>
  );
}

function ListingCard({
  x,
  saved,
  onSave,
  onOpen,
}: {
  x: SearchItem;
  saved: boolean;
  onSave: () => void;
  onOpen: () => void;
}) {
  return (
    <article className="bg-card border border-line rounded-xl overflow-hidden hover:border-saffron transition min-w-0 flex flex-col">
      <button onClick={onOpen} className="text-left relative">
        <Photo src={x.photos[0]} alt={x.title} className="h-44 w-full" />
        {x.photos.length > 1 && (
          <span className="absolute bottom-2 right-2 rounded-md bg-navy/80 px-2 py-0.5 text-[11px] font-medium text-navy-foreground backdrop-blur-sm">
            {x.photos.length} photos
          </span>
        )}
      </button>
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="font-semibold truncate">{x.title}</div>
            <div className="text-[12px] text-mute flex items-center gap-1 mt-0.5">
              <MapPin size={12} />
              {/* Live test 17 Dec (P11): same address as the detail (landmark, locality, city), PIN only there. */}
              {[x.landmark, x.locality, x.city]
                .filter(Boolean)
                .map((p) => tidyName(String(p)))
                .join(", ")}
              {x.distanceKm !== undefined && ` · ${x.distanceKm} km`}
            </div>
          </div>
          {x.dataType === "DEMO" ? (
            <Pill tone="hold">DEMO · not bookable</Pill>
          ) : (
            x.verified && (
              <Pill tone="verified">
                <BadgeCheck size={12} />
                Verified
              </Pill>
            )
          )}
        </div>
        <div className="mt-3">
          <AvailabilityPill a={x.availability} />
        </div>
        <div className="flex justify-between mt-3 text-[13px]">
          <span className="text-mute">{x.categoryName}</span>
          <span className="font-semibold">{priceText(x)}</span>
        </div>
        <div className="flex items-center justify-between mt-auto pt-3">
          <Btn variant="secondary" className="h-9 px-3" onClick={onOpen}>
            View details
          </Btn>
          <Btn
            variant={saved ? "dark" : "ghost"}
            className="h-9 w-9 p-0"
            aria-label={`${saved ? "Remove from" : "Add to"} shortlist`}
            onClick={onSave}
          >
            <Heart size={16} />
          </Btn>
        </div>
      </div>
    </article>
  );
}

function ListingDialog({
  item,
  onClose,
  from,
  to,
  saved,
  onSave,
}: {
  item: SearchItem | undefined;
  onClose: () => void;
  from?: string | undefined;
  to?: string | undefined;
  saved: boolean;
  onSave: () => void;
}) {
  const calFrom = from ?? plus(0);
  const calTo =
    to && Date.parse(to) - Date.parse(calFrom) < 120 * 86_400_000
      ? to
      : iso(new Date(Date.parse(calFrom) + 59 * 86_400_000));
  const cal = useCalendar(item?.inventoryId, calFrom, calTo);
  const [ask, setAsk] = useState(false);
  // Back from "Sign in" in the middle of the quote form: open the form again with what was typed.
  const askId = item?.bookable ? item.inventoryId : undefined;
  useEffect(() => setAsk(!!askId && hasQuoteDraft([askId])), [askId]);
  if (!item) return null;
  const def = categoryDef(item.category);
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl p-0 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex gap-1 overflow-x-auto bg-muted snap-x snap-mandatory no-scrollbar">
          {item.photos.length ? (
            item.photos.map((p) => (
              <Photo
                key={p}
                src={p}
                alt={item.title}
                width={1280}
                className={cn(
                  "h-60 sm:h-72 snap-start",
                  item.photos.length === 1 ? "w-full" : "min-w-[85%] sm:min-w-[60%]",
                )}
              />
            ))
          ) : (
            <Photo src={undefined} alt="" className="h-40 w-full" />
          )}
        </div>
        <div className="p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl flex flex-wrap items-center gap-2">
              {item.title}
              {item.dataType === "DEMO" ? (
                <Pill tone="hold">DEMO · not bookable</Pill>
              ) : (
                item.verified && (
                  <Pill tone="verified">
                    <BadgeCheck size={12} />
                    Verified by OOHRENA
                  </Pill>
                )
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="text-[13px] text-mute -mt-2">
            {[item.landmark, item.locality, item.city, item.pin]
              .filter(Boolean)
              .map((p) => tidyName(String(p)))
              .join(", ")}{" "}
            · <span className="font-mono">{item.inventoryId}</span>
          </div>
          {item.description && <p className="text-[13px]">{item.description}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 divide-y sm:divide-y-0 divide-line">
            <div>
              <Row k="Category" v={item.categoryName} />
              {def?.attributes.map(
                (a) =>
                  item.attributes[a.key] !== undefined && (
                    <Row
                      key={a.key}
                      k={a.label}
                      v={
                        typeof item.attributes[a.key] === "boolean"
                          ? item.attributes[a.key]
                            ? "Yes"
                            : "No"
                          : `${String(item.attributes[a.key])}${"unit" in a && a.unit ? ` ${a.unit}` : ""}`
                      }
                    />
                  ),
              )}
              <Row k="Quantity" v={item.quantity} />
            </div>
            <div>
              <Row k="Indicative price" v={priceText(item)} />
              <Row
                k="Location"
                v={
                  <a
                    href={`https://www.google.com/maps?q=${item.lat},${item.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-saffron-deep hover:underline"
                  >
                    <MapPin size={13} />
                    Open map
                  </a>
                }
              />
              <Row k="Last updated" v={fmtDate(item.updatedAt)} />
            </div>
          </div>

          <section className="border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <div className="font-semibold text-[14px] mr-auto">
                Availability {fmtDay(calFrom)} – {fmtDay(calTo)}
              </div>
              {cal.data && (
                <span className="text-[12px] text-mute">
                  Updated {fmtDate(cal.data.summary.lastUpdatedAt)}
                  {cal.data.minDays > 1 ? ` · min ${cal.data.minDays} days` : ""}
                </span>
              )}
            </div>
            {cal.isPending ? (
              <div className="h-40 rounded-lg bg-muted animate-pulse" />
            ) : cal.isError ? (
              <p className="text-[13px] text-destructive">{cal.error.message}</p>
            ) : (
              <>
                {cal.data.note && (
                  <Pill tone="hold" className="mb-2">
                    {cal.data.note}
                  </Pill>
                )}
                <AvailabilityCalendar
                  days={cal.data.days}
                  unitLabel={cal.data.unitLabel}
                  showUnits={cal.data.capacityModel !== "period"}
                />
              </>
            )}
          </section>

          {ask ? (
            <QuickQuote
              sites={[toCartSite(item)]}
              monthlyPrice={
                item.pricingUnit === "per_month" ? (item.indicativePrice ?? undefined) : undefined
              }
              defaultFrom={from}
              days={cal.data?.days}
              onDone={onClose}
            />
          ) : (
            <div className="sticky bottom-0 -mx-6 -mb-6 px-6 py-4 flex gap-2 bg-card/95 backdrop-blur border-t border-line">
              <Btn className="flex-1" disabled={!item.bookable} onClick={() => setAsk(true)}>
                {item.bookable ? "Request quotation" : "Not bookable"}
              </Btn>
              <Btn variant={saved ? "dark" : "secondary"} onClick={onSave}>
                <Heart size={15} />
                {saved ? "Shortlisted" : "Shortlist"}
              </Btn>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CompareDialog({
  open,
  onClose,
  ids,
}: {
  open: boolean;
  onClose: () => void;
  ids: string[];
}) {
  const cmp = useCompare(open ? ids : []);
  const rows: [string, (l: PublicListing) => string][] = [
    ["City", (l) => `${tidyName(l.locality)}, ${tidyName(l.city)}`],
    ["Category", (l) => l.categoryName],
    ["Indicative price", priceText],
    ["Quantity", (l) => String(l.quantity)],
    [
      "Size",
      (l) =>
        l.attributes["widthFt"]
          ? `${String(l.attributes["widthFt"])} × ${String(l.attributes["heightFt"])} ft`
          : "—",
    ],
    ["Verified", (l) => (l.verified ? "Yes" : "No")],
  ];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Compare</DialogTitle>
        </DialogHeader>
        {cmp.isPending ? (
          <div className="h-40 bg-muted rounded-lg animate-pulse" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] min-w-[540px]">
              <thead>
                <tr>
                  <th className="text-left p-3" />
                  {(cmp.data ?? []).map((x) => (
                    <th key={x.inventoryId} className="text-left p-3 align-top">
                      {x.title}
                      <div className="font-mono text-[11px] text-mute font-normal">
                        {x.inventoryId}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, fn]) => (
                  <tr key={label} className="border-t border-line">
                    <td className="p-3 text-mute">{label}</td>
                    {(cmp.data ?? []).map((x) => (
                      <td key={x.inventoryId} className="p-3">
                        {fn(x)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
