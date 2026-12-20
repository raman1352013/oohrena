import type { ClientSession, Schema } from "mongoose";
import { uniqueIds } from "../lib/city-resolver.js";
import { Inventory } from "./inventory.js";

/**
 * The master cities of these listings. If even one listing has no link the answer is [] (not linked), so a record
 * with an unknown site is never shown to someone limited to the other site's city.
 */
export async function cityIdsOfListings(inventoryIds: readonly string[], session: ClientSession | null = null): Promise<string[]> {
  const ids = uniqueIds([...inventoryIds]);
  if (!ids.length) return [];
  const rows = await Inventory.find({ _id: { $in: ids } }).select("cityId").session(session).lean<{ cityId?: string | null }[]>();
  if (rows.length !== ids.length || rows.some((r) => !r.cityId)) return [];
  return uniqueIds(rows.map((r) => r.cityId));
}

/** Records with site lines (quote, booking, work order): `cityIds` follows the sites on every save. */
export function citiesFromItems(schema: Schema) {
  schema.add({ cityIds: { type: [String], default: [], index: true } });
  schema.pre("save", async function () {
    if (!this.isNew && !this.isModified("items")) return;
    const items = (this.get("items") ?? []) as { inventoryId: string }[];
    this.set("cityIds", await cityIdsOfListings(items.map((i) => i.inventoryId), this.$session()));
  });
}
