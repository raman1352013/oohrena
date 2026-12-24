import type { PublicListing } from "@oohrena/shared";
import type { InventoryDoc } from "../models/inventory.js";
import { toPublic } from "./inventory.js";
import { priceableIds } from "./media-rates.js";

/** Public views of several listings; one look-up decides which have a price and which are "Price on request" (D45). */
export async function publicListings(docs: InventoryDoc[]): Promise<PublicListing[]> {
  const priced = await priceableIds(docs);
  return docs.map((d) => toPublic(d, priced.has(d._id)));
}

export async function publicListing(doc: InventoryDoc): Promise<PublicListing> {
  return (await publicListings([doc]))[0]!;
}
