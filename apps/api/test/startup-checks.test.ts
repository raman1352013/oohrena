import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { User } from "../src/models/foundation.js";
import { assertNoTestAccounts } from "../src/services/startup-checks.js";
import { createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Launch-day set-up mistakes that would otherwise go unnoticed until real clients are in the wrong place. */
describe("a production that is set up wrong doesn't start", () => {
  beforeAll(startTestDb);
  afterAll(stopTestDb);

  const base = {
    NODE_ENV: "production", DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"), SMTP_URL: "smtps://u:p@smtp.example.com:465",
    CORS_ORIGINS: "https://oohrena.example", BCRYPT_COST: 12,
  };
  const start = (o: Record<string, unknown>) => {
    try {
      return loadConfig({ ...base, ...o }).MONGODB_URI;
    } catch (e) {
      return (e as Error).message;
    }
  };

  it("needs a database name in MONGODB_URI, and never prints the password", () => {
    for (const uri of ["mongodb+srv://app:s3cret-pw@prod.abc.mongodb.net/?retryWrites=true&w=majority", "mongodb+srv://app:s3cret-pw@prod.abc.mongodb.net", "mongodb+srv://app:s3cret-pw@prod.abc.mongodb.net/"]) {
      expect(start({ MONGODB_URI: uri })).toMatch(/MONGODB_URI must name the database/);
      expect(start({ MONGODB_URI: uri })).not.toContain("s3cret-pw");
    }
    for (const uri of ["mongodb+srv://app:pw@prod.abc.mongodb.net/oohrena?retryWrites=true", "mongodb://h1:27017,h2:27017/oohrena?replicaSet=rs0"]) expect(start({ MONGODB_URI: uri })).toBe(uri);
    // The testing site is left as it is.
    expect(start({ NODE_ENV: "staging", MONGODB_URI: "mongodb+srv://app:pw@test.abc.mongodb.net/" })).toMatch(/^mongodb/);
  });

  it("needs the website's address in CORS_ORIGINS", () => {
    expect(start({ MONGODB_URI: "mongodb://h/oohrena", CORS_ORIGINS: undefined })).toMatch(/CORS_ORIGINS is required in production/);
    expect(start({ MONGODB_URI: "mongodb://h/oohrena", CORS_ORIGINS: "" })).toMatch(/CORS_ORIGINS is required in production/);
  });

  it("refuses the testing database: one with working seeded accounts", async () => {
    const { app, cfg } = testApp();
    await expect(assertNoTestAccounts({ NODE_ENV: "production" })).resolves.toBeUndefined(); // empty
    const real = await createStaff(app, cfg, "admin");
    await expect(assertNoTestAccounts({ NODE_ENV: "production" })).resolves.toBeUndefined(); // real people only
    await User.updateOne({ _id: real.userId }, { $set: { createdBy: "seed" } });
    await expect(assertNoTestAccounts({ NODE_ENV: "production" })).rejects.toThrow(/1 working test accounts.*testing database/);
    await expect(assertNoTestAccounts({ NODE_ENV: "staging" })).resolves.toBeUndefined();
    await User.updateOne({ _id: real.userId }, { $set: { status: "suspended" } });
    await expect(assertNoTestAccounts({ NODE_ENV: "production" })).resolves.toBeUndefined();
  });
});
