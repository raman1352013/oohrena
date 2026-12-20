import { Router, type Request } from "express";
import { z } from "zod";
import {
  MEDIA_RATE_FILTERS,
  can,
  mediaRateDecisionInput,
  mediaRateOfferInput,
  mediaRatePriceInput,
  mediaRateProposalInput,
  mediaRateStartInput,
  type MediaRatePriceInput,
  type RateDecisionInput,
  type RateOfferInput,
} from "@oohrena/shared";
import { badRequest, forbidden } from "../lib/errors.js";
import { requirePermission, requireVendorRole } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { currentVendor } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { cityScopeOf } from "../services/city-scope.js";
import { decideMediaRate, listMediaRates, mediaRateView, offerMediaRate, priceMediaRate, proposeMediaRate, rateListing } from "../services/media-rates.js";

allowCityRoutes(["GET /media-rates"]);

const isVendor = (req: Request) => req.user!.role === "vendor";
const listQuery = z.object({
  state: z.enum(MEDIA_RATE_FILTERS).optional(),
  vendorId: z.string().trim().max(40).optional(),
  cityId: z.string().trim().max(40).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/** Vendors work on their own listings (owner and manager; accounts may read), staff on every listing in their cities. */
async function listingFor(req: Request) {
  return rateListing(String(req.params.inventoryId), isVendor(req) ? (await currentVendor(req))._id : undefined);
}
/** requireVendorRole lets only vendors and Admin through, so staff skip it here. */
const vendorRole = (...roles: Parameters<typeof requireVendorRole>) => {
  const check = requireVendorRole(...roles);
  return (req: Request, res: Parameters<typeof check>[1], next: Parameters<typeof check>[2]) => (isVendor(req) ? check(req, res, next) : next());
};

/** /api/v1/media-rates — Module 08, rates per media listing. */
export function mediaRateRoutes() {
  const r = Router();
  r.use(requirePermission("rates.read"), vendorRole("owner", "manager", "accounts"));

  r.get("/", async (req, res) => {
    const { vendorId, cityId: _city, ...q } = parseQuery(listQuery, req);
    const own = isVendor(req) ? (await currentVendor(req))._id : undefined;
    res.json({ data: await listMediaRates({ ...q, scope: cityScopeOf(req), vendorId: own ?? vendorId, forVendor: !!own }) });
  });

  r.get("/:inventoryId", async (req, res) => {
    res.json({ data: await mediaRateView(await listingFor(req), isVendor(req)) });
  });

  /** Vendor: own amount and dates. OOHRENA: dates only; the amount is the one the vendor gave on the listing. */
  r.post("/:inventoryId", vendorRole("owner", "manager"), async (req, res) => {
    const vendor = isVendor(req);
    if (!can(req.user!.role, vendor ? "rates.propose" : "rates.negotiate")) throw forbidden();
    const p = (vendor ? mediaRateProposalInput : mediaRateStartInput).safeParse(req.body);
    if (!p.success) throw badRequest("Please correct the highlighted fields", p.error.flatten());
    const l = await listingFor(req);
    await proposeMediaRate(req, l, p.data);
    res.status(201).json({ data: await mediaRateView(l, vendor) });
  });

  r.post("/:inventoryId/offers", vendorRole("owner", "manager"), validateBody(mediaRateOfferInput), async (req, res) => {
    const vendor = isVendor(req);
    if (!can(req.user!.role, vendor ? "rates.propose" : "rates.negotiate")) throw forbidden();
    const l = await listingFor(req);
    await offerMediaRate(req, l, vendor ? "vendor" : "oohrena", req.body as RateOfferInput);
    res.json({ data: await mediaRateView(l, vendor) });
  });

  r.post("/:inventoryId/price", requirePermission("rates.negotiate"), validateBody(mediaRatePriceInput), async (req, res) => {
    const l = await listingFor(req);
    await priceMediaRate(req, l, req.body as MediaRatePriceInput);
    res.json({ data: await mediaRateView(l, false) });
  });

  r.post("/:inventoryId/decision", requirePermission("rates.approve"), validateBody(mediaRateDecisionInput), async (req, res) => {
    const l = await listingFor(req);
    await decideMediaRate(req, l, req.body as RateDecisionInput);
    res.json({ data: await mediaRateView(l, false) });
  });

  return r;
}
