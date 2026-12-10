import mongoose from "mongoose";

mongoose.set("strictQuery", true);
mongoose.set("bufferCommands", false);

export async function connectDb(uri: string) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
    // Build declared indexes (unique email/mobile/PAN, TTL on sessions, audit indexes).
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  } catch (err) {
    console.warn("MongoDB not connected — running with database offline fallback:", err instanceof Error ? err.message : err);
  }
  return mongoose.connection;
}

export const disconnectDb = () => mongoose.disconnect();
