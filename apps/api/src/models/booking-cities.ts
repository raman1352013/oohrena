import type { Schema } from "mongoose";
import { Booking } from "./booking.js";

/** Records made for a booking (campaign, service work order) are in the booking's cities. */
export function citiesFromBooking(schema: Schema) {
  schema.add({ cityIds: { type: [String], default: [], index: true } });
  schema.pre("save", async function () {
    if (!this.isNew && !this.isModified("bookingId")) return;
    const b = await Booking.findById(String(this.get("bookingId"))).select("cityIds").session(this.$session()).lean<{ cityIds?: string[] }>();
    if (b) this.set("cityIds", b.cityIds ?? []);
  });
}
