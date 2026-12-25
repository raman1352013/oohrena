import { VENDOR_CATEGORY_LABEL, type VendorCategory, tidyName } from "@oohrena/shared";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, MapPin, Share2 } from "lucide-react";
import { PRICING_UNIT_LABEL, type PublicListing, type VendorProfileView } from "@oohrena/shared";
import { api, ApiError, assetUrl } from "@/lib/api";
import { inr } from "@/lib/format";
import { SHARE_COPY } from "@/lib/share-text";
import { Btn, Empty, Loading, Photo, Pill, btnClass } from "@/components/app/kit";

type PublicVendorProfile = {
  vendorId: string;
  name: string;
  city: string;
  state: string | null;
  categories: string[];
  memberSince: string | null;
  verified: true;
  listings: PublicListing[];
  profile?: VendorProfileView | undefined;
};

export const Route = createFileRoute("/v/$vendorId")({
  head: () => ({
    meta: [{ title: "Vendor Profile — OOHRENA" }],
  }),
  component: PublicVendorPage,
});

function PublicVendorPage() {
  const { vendorId } = Route.useParams();
  const q = useQuery({
    queryKey: ["public", "vendor", vendorId],
    queryFn: () => api<PublicVendorProfile>(`/public/vendors/${vendorId}`),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 1,
  });

  useEffect(() => {
    if (q.data?.name) document.title = `${q.data.name} — OOHRENA`;
  }, [q.data?.name]);

  if (q.isPending) {
    return (
      <div className="max-w-[1216px] mx-auto px-4 md:px-8 py-10">
        <Loading rows={4} />
      </div>
    );
  }

  if (q.isError) {
    return (
      <div className="max-w-[1216px] mx-auto px-4 md:px-8 py-20 text-center space-y-4">
        <h1 className="text-2xl font-semibold">Vendor not found</h1>
        <Link to="/marketplace" className={btnClass({ variant: "secondary" })}>
          Browse media
        </Link>
      </div>
    );
  }

  const v = q.data;
  const initials = v.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  const since = v.memberSince
    ? new Date(v.memberSince).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : null;

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const text = SHARE_COPY.profileText(v.name);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${v.name} — OOHRENA`, text, url });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <main className="max-w-[1216px] mx-auto px-4 md:px-8 py-8 space-y-8">
      <section className="rounded-2xl border border-line bg-card p-6 flex flex-wrap items-start gap-5">
        {v.profile?.logoUrl ? (
          <img
            src={assetUrl(v.profile.logoUrl)}
            alt={`${v.name} logo`}
            className="size-16 rounded-2xl border border-line object-cover shrink-0"
          />
        ) : (
          <div className="size-16 rounded-2xl bg-navy text-navy-foreground grid place-items-center text-xl font-bold shrink-0">
            {initials || "V"}
          </div>
        )}
        <div className="flex-1 min-w-56 space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold">{v.profile?.displayName ?? v.name}</h1>
            <Pill tone="verified">
              <BadgeCheck size={13} />
              Verified
            </Pill>
          </div>
          <div className="text-[13px] text-mute flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <MapPin size={13} />
              {tidyName(v.city)}
              {v.state ? `, ${v.state}` : ""}
            </span>
            {v.categories.length > 0 && (
              <span>
                ·{" "}
                {v.categories
                  .map((c) => VENDOR_CATEGORY_LABEL[c as VendorCategory] ?? c)
                  .join(" · ")}
              </span>
            )}
            {since && <span>· Member since {since}</span>}
          </div>
          {v.profile?.about && (
            <p className="text-[14px] text-ink max-w-2xl whitespace-pre-line">{v.profile.about}</p>
          )}
          {!!v.profile?.cities.length && (
            <div className="text-[13px] text-mute">Operates in {v.profile.cities.join(", ")}</div>
          )}
          {(v.profile?.contactPhone || v.profile?.contactEmail || v.profile?.website) && (
            <div className="text-[13px] flex flex-wrap gap-x-4 gap-y-1">
              {v.profile.contactPhone && (
                <a className="text-navy hover:underline" href={`tel:${v.profile.contactPhone}`}>
                  {v.profile.contactPhone}
                </a>
              )}
              {v.profile.contactEmail && (
                <a className="text-navy hover:underline" href={`mailto:${v.profile.contactEmail}`}>
                  {v.profile.contactEmail}
                </a>
              )}
              {v.profile.website && (
                <a
                  className="text-navy hover:underline"
                  href={v.profile.website}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {v.profile.website.replace(/^https?:\/\//, "")}
                </a>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" size="sm" onClick={() => void share()}>
            <Share2 size={14} />
            Share
          </Btn>
          <Link to="/marketplace" search={{ city: v.city }} className={btnClass({ size: "sm" })}>
            Request a quote
          </Link>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-[18px] font-semibold">Sites ({v.listings.length})</h2>
        {!v.listings.length ? (
          <Empty title="No verified sites yet" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {v.listings.map((x) => (
              <Link
                key={x.inventoryId}
                to="/marketplace"
                search={{ listing: x.inventoryId }}
                className="bg-card border border-line rounded-xl overflow-hidden hover:border-saffron transition min-w-0 flex flex-col"
              >
                <Photo src={x.photos[0]} alt={x.title} className="h-44 w-full" />
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{x.title}</div>
                      <div className="text-[12px] text-mute flex items-center gap-1 mt-0.5">
                        <MapPin size={12} />
                        {tidyName(x.locality)}, {tidyName(x.city)}
                      </div>
                    </div>
                    <Pill tone="verified">
                      <BadgeCheck size={12} />
                      Verified
                    </Pill>
                  </div>
                  <div className="flex justify-between mt-auto pt-2 text-[13px]">
                    <span className="text-mute">{x.categoryName}</span>
                    <span className="font-semibold">
                      {x.indicativePrice
                        ? `${inr(x.indicativePrice)} ${PRICING_UNIT_LABEL[x.pricingUnit]}`
                        : "Price on request"}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
