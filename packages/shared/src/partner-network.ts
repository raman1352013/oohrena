import { z } from "zod";
import { PARTNER_CATEGORIES, RATE_UNITS, type PartnerCategory, type RateUnit } from "./official-partner";

/**
 * Partner network, Phase A (Completion Blueprint §5–§10; build steps P-2, P-3, P-4).
 * Built on top of VBCC: everything here links to existing Vendor / Inventory / partner-application IDs
 * and never changes those records.
 */

const text = (max: number) =>
  z.string({ error: "This field is required" }).trim().min(1, "This field is required").max(max, `Use ${max} characters or fewer`);
const reason = z.string({ error: "Give a reason" }).trim().min(3, "Give a reason").max(500, "Use 500 characters or fewer");
const rupees = z.number({ error: "Enter an amount" }).positive("Must be more than 0").max(10_000_000);
const gstPct = z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)], { error: "Choose a GST rate" });

/* =====================================================================
 * P-3 Service catalogue — Admin-editable list of services partners are paid for.
 * ===================================================================== */

/** Each catalogue item belongs to one partner category, so only partners active in it can price it. */
export const serviceItemCreateInput = z
  .object({
    category: z.enum(PARTNER_CATEGORIES, { error: "Choose a category" }),
    name: text(120),
    unit: z.enum(RATE_UNITS, { error: "Choose a unit" }),
    /** Like-for-like key: material, finish, size class… Comparison only happens inside one item. */
    spec: text(200),
  })
  .strict();
export type ServiceItemCreateInput = z.infer<typeof serviceItemCreateInput>;

/** Name / spec fixes only. Category and unit can't change once rates exist; create a new item instead. */
export const serviceItemUpdateInput = z
  .object({
    name: text(120).optional(),
    spec: text(200).optional(),
    active: z.boolean().optional(),
    reason,
  })
  .strict()
  .refine((v) => v.name !== undefined || v.spec !== undefined || v.active !== undefined, { message: "Nothing to change" });
export type ServiceItemUpdateInput = z.infer<typeof serviceItemUpdateInput>;

export type ServiceItem = {
  itemId: string;
  category: PartnerCategory;
  name: string;
  unit: RateUnit;
  spec: string;
  active: boolean;
  updatedAt: string;
};

/** Starter items an Admin can add in one click (Completion Blueprint §6, §8, §9). */
export const STARTER_SERVICE_ITEMS: readonly ServiceItemCreateInput[] = [
  { category: "printing", name: "Flex printing", unit: "per_sqft", spec: "Star flex, solvent, standard" },
  { category: "printing", name: "Backlit flex printing", unit: "per_sqft", spec: "Backlit flex, solvent" },
  { category: "printing", name: "Vinyl printing", unit: "per_sqft", spec: "Self-adhesive vinyl, eco-solvent" },
  { category: "printing", name: "Sunboard print + mount", unit: "per_sqft", spec: "3 mm sunboard, vinyl pasted" },
  { category: "execution", name: "Flex mounting", unit: "per_sqft", spec: "Hoarding / unipole, rope or frame" },
  { category: "execution", name: "Dismantling", unit: "per_site", spec: "Remove old creative, dispose" },
  { category: "execution", name: "Transport to site", unit: "per_site", spec: "Within city limits" },
  { category: "monitoring", name: "Site check visit", unit: "per_visit", spec: "Day visit, GPS-stamped photos" },
  { category: "monitoring", name: "Night check visit", unit: "per_visit", spec: "Night visit, illumination check" },
];

/* =====================================================================
 * P-4 Rate cards — four price levels, versioned, never auto-approved.
 *
 *  partnerBase   what the partner asks           (partner, OOHRENA)
 *  negotiated    agreed after negotiation        (partner, OOHRENA)
 *  procurement   what OOHRENA approves to pay    (partner, OOHRENA)
 *  clientSelling what OOHRENA charges clients    (OOHRENA only)
 *
 *  Clients never see any of the four through this module. Partners never see clientSelling.
 * ===================================================================== */

export const RATE_VERSION_STATUSES = ["negotiating", "pending_approval", "approved", "rejected", "superseded"] as const;
export type RateVersionStatus = (typeof RATE_VERSION_STATUSES)[number];
export const RATE_VERSION_STATUS_LABEL: Record<RateVersionStatus, string> = {
  negotiating: "Negotiating",
  pending_approval: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
  superseded: "Superseded",
};

/** Partner proposes a base rate for one catalogue item (starts a new version). */
export const rateProposalInput = z
  .object({
    applicationId: text(40),
    itemId: text(40),
    partnerBase: rupees,
    gstPct,
    note: z.string().trim().max(300).optional(),
  })
  .strict();
export type RateProposalInput = z.infer<typeof rateProposalInput>;

/** One negotiation message with an offer, from either side. */
export const rateOfferInput = z
  .object({ amount: rupees, note: z.string().trim().max(300).optional() })
  .strict();
export type RateOfferInput = z.infer<typeof rateOfferInput>;

/** OOHRENA sets the three internal levels and sends the version for approval. */
export const rateSetLevelsInput = z
  .object({ negotiated: rupees, procurement: rupees, clientSelling: rupees })
  .strict()
  .superRefine((v, ctx) => {
    for (const i of rateLevelIssues(v)) ctx.addIssue({ code: "custom", path: [i.path], message: i.message });
  });
export type RateSetLevelsInput = z.infer<typeof rateSetLevelsInput>;

export const rateDecisionInput = z
  .object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => v.decision === "approve" || reason.safeParse(v.reason).success, { path: ["reason"], message: "Give a reason" });
export type RateDecisionInput = z.infer<typeof rateDecisionInput>;

/**
 * Level rules (pure, shared by API and screens):
 * procurement ≤ negotiated (OOHRENA never pays more than agreed) and clientSelling ≥ procurement (no selling at a loss).
 */
export function rateLevelIssues(v: { negotiated: number; procurement: number; clientSelling: number }) {
  const out: { path: "procurement" | "clientSelling"; message: string }[] = [];
  if (v.procurement > v.negotiated) out.push({ path: "procurement", message: "Procurement can't be above the negotiated rate" });
  if (v.clientSelling < v.procurement) out.push({ path: "clientSelling", message: "Client selling can't be below procurement" });
  return out;
}

/** Margin on one unit at the approved levels, rounded to 2 decimals. */
export function rateMargin(v: { procurement: number; clientSelling: number }) {
  const amount = Math.round((v.clientSelling - v.procurement) * 100) / 100;
  const pct = v.clientSelling > 0 ? Math.round((amount / v.clientSelling) * 10000) / 100 : 0;
  return { amount, pct };
}

export type RateOffer = { side: "partner" | "oohrena"; amount: number; note: string | null; by: string; at: string };

export type RateVersion = {
  version: number;
  status: RateVersionStatus;
  partnerBase: number;
  negotiated: number | null;
  procurement: number | null;
  /** Omitted for partners. */
  clientSelling?: number | null | undefined;
  gstPct: number;
  offers: RateOffer[];
  pricedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  createdAt: string;
};

export type RateCardItem = {
  rateCardId: string;
  vendorId: string;
  vendorName?: string | undefined;
  applicationId: string;
  category: PartnerCategory;
  itemId: string;
  itemName: string;
  unit: RateUnit;
  spec: string;
  /** Latest approved version number, or null before the first approval. */
  approvedVersion: number | null;
  versions: RateVersion[];
};

/* =====================================================================
 * P-2 Media Owner vs Media Vendor on each asset.
 * Stored beside the listing (keyed by inventoryId); the listing itself is not changed.
 * ===================================================================== */

export const OWNER_TYPES = ["self", "third_party"] as const;
export type OwnerType = (typeof OWNER_TYPES)[number];
export const OWNER_TYPE_LABEL: Record<OwnerType, string> = {
  self: "I own this site",
  third_party: "Owned by someone else; I'm authorised",
};
export const ALL_CLEAR_PARTIES = ["listing_vendor", "owner"] as const;
export type AllClearParty = (typeof ALL_CLEAR_PARTIES)[number];
export const ALL_CLEAR_PARTY_LABEL: Record<AllClearParty, string> = {
  listing_vendor: "Listing vendor",
  owner: "Media owner",
};
export const OWNERSHIP_STATUSES = ["declared", "verified", "rejected"] as const;
export type OwnershipStatus = (typeof OWNERSHIP_STATUSES)[number];
/**
 * G-08 (Founder gap register, 13 Dec 2026): an ownership / authorisation document is uploaded with the declaration
 * and checked before the declaration can be verified; a listing is approved only on a verified declaration.
 */
export const MAX_OWNERSHIP_DOCS = 5;
export type OwnershipDocument = { fileId: string; uploadedAt: string };

export const assetOwnershipInput = z
  .discriminatedUnion("ownerType", [
    z.object({ ownerType: z.literal("self") }).strict(),
    z
      .object({
        ownerType: z.literal("third_party"),
        ownerName: text(200),
        /** Set when the owner is also a registered OOHRENA vendor. */
        ownerVendorId: z.string().trim().regex(/^VND-\d{6}$/, "Use a Vendor ID like VND-000001").optional(),
        ownerContact: z.string().trim().max(120).optional(),
        authorisationRef: text(200),
        authorisedUntil: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
        allClearBy: z.enum(ALL_CLEAR_PARTIES, { error: "Choose who gives the All Clear" }),
      })
      .strict(),
  ]);
export type AssetOwnershipInput = z.infer<typeof assetOwnershipInput>;

export const ownershipVerifyInput = z
  .object({ result: z.enum(["verified", "rejected"]), note: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => v.result === "verified" || reason.safeParse(v.note).success, { path: ["note"], message: "Give a reason" });
export type OwnershipVerifyInput = z.infer<typeof ownershipVerifyInput>;

/** Where a listing's ownership check stands, for the listing review row. Only "verified" lets it be approved (T-015, G-08). */
export type SiteOwnerBrief = { status: OwnershipStatus; documents: number; authorisationEnded: boolean };
export type SiteOwnerState = "verified" | "to_verify" | "no_document" | "not_declared" | "rejected" | "ended";
export const SITE_OWNER_LABEL: Record<SiteOwnerState, string> = {
  verified: "Ownership verified",
  to_verify: "Ownership to verify",
  no_document: "No ownership document",
  not_declared: "Ownership not declared",
  rejected: "Ownership rejected",
  ended: "Owner's authorisation ended",
};
export const siteOwnerState = (o: SiteOwnerBrief | null): SiteOwnerState =>
  !o ? "not_declared" : o.status === "rejected" ? "rejected" : o.authorisationEnded ? "ended" : o.status === "verified" ? "verified" : o.documents ? "to_verify" : "no_document";

export type AssetOwnershipItem = {
  inventoryId: string;
  title: string;
  city: string;
  listingVendorId: string;
  ownerType: OwnerType;
  ownerName: string | null;
  ownerVendorId: string | null;
  ownerContact: string | null;
  authorisationRef: string | null;
  authorisedUntil: string | null;
  allClearBy: AllClearParty;
  /** The vendor responsible for the Layer 2 All Clear (P-9), or null when the owner isn't on OOHRENA yet. */
  allClearVendorId: string | null;
  status: OwnershipStatus;
  note: string | null;
  /** G-08: ownership / authorisation documents (encrypted). Verify needs at least one. */
  documents: OwnershipDocument[];
  updatedAt: string;
};
