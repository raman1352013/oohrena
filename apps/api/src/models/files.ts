import mongoose, { Schema } from "mongoose";

/** Metadata for every uploaded file. Bytes live in private storage; access always goes through an authorised route. */
const fileSchema = new Schema(
  {
    _id: { type: String, required: true }, // uuid
    kind: { type: String, enum: ["kyc_document", "inventory_photo", "proof", "payment_proof", "creative", "permit_document", "vendor_logo", "ownership_document", "task_evidence", "visit_photo", "support_file", "training_evidence"], required: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true, index: true },
    storagePath: { type: String, required: true },
    /** Backend holding the bytes. Missing on files saved before this field existed = local disk. */
    storage: { type: String, enum: ["s3", "mongo", "disk"], default: "disk" },
    encrypted: { type: Boolean, required: true },
    ownerUserId: { type: String, required: true },
    vendorId: { type: String, default: null, index: true },
    originalName: { type: String, default: null },
    /** Server upload time — authoritative; client-supplied capture times are stored separately. */
    uploadedAt: { type: Date, default: () => new Date(), immutable: true },
  },
  { versionKey: false },
);
export const StoredFile = mongoose.model("StoredFile", fileSchema, "files");
