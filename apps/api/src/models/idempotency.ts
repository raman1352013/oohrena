import { Schema, model } from "mongoose";

/**
 * Idempotency-Key cache for money and booking writes (Blueprint §11, §17). A key is reserved before the
 * request runs (`pending`), then holds the response (`done`) for 24 hours. Scoped per user, method and path.
 */
const idempotencySchema = new Schema(
  {
    key: { type: String, required: true },
    userId: { type: String, required: true },
    method: { type: String, required: true },
    path: { type: String, required: true },
    requestHash: { type: String, required: true },
    state: { type: String, enum: ["pending", "done"], required: true },
    statusCode: { type: Number, default: null },
    responseBody: { type: Schema.Types.Mixed, default: null },
    expiresAt: { type: Date, required: true },
  },
  { collection: "idempotency_records", timestamps: true, versionKey: false },
);
idempotencySchema.index({ key: 1, userId: 1, method: 1, path: 1 }, { unique: true });
idempotencySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const IdempotencyRecord = model("IdempotencyRecord", idempotencySchema);
