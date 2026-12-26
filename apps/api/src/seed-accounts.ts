import { type Role, isStaffRole } from "@oohrena/shared";
import type { Config } from "./config.js";
import { nextId } from "./lib/ids.js";
import { audit } from "./lib/audit.js";
import { Client, Consent, GrowthPartner, User, Vendor } from "./models/foundation.js";
import { hashPassword } from "./services/session.js";
import { consentDocs } from "./routes/auth.js";
import { saveUpload } from "./lib/storage.js";
import { VendorDocument } from "./models/vendor-kyc.js";
import { newReferralCode } from "./lib/referral-code.js";
import { cityRowFor } from "./lib/city-resolver.js";
import { Department, Employee } from "./models/employee.js";

/** Minimal valid PDF, so an approved test vendor has KYC documents on file like a real one. */
const SAMPLE_PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

type SeedCity = Parameters<typeof cityRowFor>[0];
const GWALIOR: SeedCity = { stateCode: "MP", district: "Gwalior", city: "Gwalior" }; // the city of the demo data
const ORAI: SeedCity = { stateCode: "UP", district: "Jalaun", city: "Orai" }; // the launch city

type Seed = { email: string; fullName: string; mobile: string; role: Role; kyc?: "approved" | "pending"; pan?: string; /** Limited to this city. */ city?: SeedCity };

/**
 * One named test account per role, and a second one where two people are needed: Admin and Finance (nobody approves their own
 * entry), City Manager and Field Executive (each sees one city only), client and vendor (nobody sees the other's records).
 */
export const TEST_ACCOUNTS: Seed[] = [
  { email: "admin@test.oohrena.local", fullName: "Test Admin", mobile: "+919000000001", role: "admin" },
  { email: "finance@test.oohrena.local", fullName: "Test Finance Checker", mobile: "+919000000002", role: "finance" },
  // A second Finance user so maker-checker can be exercised (the maker can never verify their own entry).
  { email: "finance2@test.oohrena.local", fullName: "Test Finance Checker B", mobile: "+919000000008", role: "finance" },
  { email: "client@test.oohrena.local", fullName: "Test Client A", mobile: "+919000000003", role: "client" },
  { email: "client2@test.oohrena.local", fullName: "Test Client B", mobile: "+919000000004", role: "client" },
  { email: "vendor@test.oohrena.local", fullName: "Test Vendor A", mobile: "+919000000005", role: "vendor", kyc: "approved", pan: "ABCDE1001F" },
  { email: "vendor2@test.oohrena.local", fullName: "Test Vendor B", mobile: "+919000000006", role: "vendor", kyc: "pending", pan: "ABCDE1002F" },
  { email: "partner@test.oohrena.local", fullName: "Test Growth Partner", mobile: "+919000000007", role: "growth_partner" },
  { email: "verifier@test.oohrena.local", fullName: "Test Verifier", mobile: "+919000000009", role: "verifier" },
  { email: "ops@test.oohrena.local", fullName: "Test Operations", mobile: "+919000000010", role: "ops" },
  { email: "auditor@test.oohrena.local", fullName: "Test Auditor", mobile: "+919000000011", role: "auditor" },
  { email: "founder@test.oohrena.local", fullName: "Test Founder", mobile: "+919000000012", role: "founder" },
  { email: "director@test.oohrena.local", fullName: "Test Director", mobile: "+919000000013", role: "director" },
  { email: "citymanager@test.oohrena.local", fullName: "Test City Manager", mobile: "+919000000014", role: "city_manager", city: GWALIOR },
  { email: "field@test.oohrena.local", fullName: "Test Field Executive", mobile: "+919000000015", role: "field_executive", city: GWALIOR },
  { email: "admin2@test.oohrena.local", fullName: "Test Admin B", mobile: "+919000000016", role: "admin" },
  { email: "citymanager.orai@test.oohrena.local", fullName: "Test City Manager Orai", mobile: "+919000000017", role: "city_manager", city: ORAI },
  { email: "field.orai@test.oohrena.local", fullName: "Test Field Executive Orai", mobile: "+919000000018", role: "field_executive", city: ORAI },
];

export async function seedTestAccounts(cfg: Config, password: string, log: (m: string) => void = console.log) {
  if (cfg.NODE_ENV === "production") throw new Error("Refusing to seed test accounts into production");
  const hash = await hashPassword(cfg, password);
  for (const a of TEST_ACCOUNTS) {
    if (await User.exists({ email: a.email })) {
      log(`exists  ${a.role.padEnd(15)} ${a.email}`);
      continue;
    }
    const userId = await nextId("USR");
    let orgId: string | null = null;
    if (a.role === "client") {
      orgId = await nextId("CLT");
      await Client.create({ _id: orgId, userId, companyName: `${a.fullName} Pvt Ltd` });
    } else if (a.role === "vendor") {
      orgId = await nextId("VND");
      const approved = a.kyc === "approved";
      await Vendor.create({
        _id: orgId, userId, legalName: `${a.fullName} Media`, pan: a.pan, city: "Gwalior", categories: ["media_owner"],
        kycStatus: a.kyc, approvedBy: approved ? "seed" : null, approvedAt: approved ? new Date() : null,
        // An approved vendor has finished onboarding; without this the demo vendor lands in the wizard.
        ...(approved ? { onboarding: { submittedAt: new Date() } } : {}),
      });
      if (approved) {
        for (const type of ["pan", "gst"] as const) {
          const f = await saveUpload(cfg, SAMPLE_PDF, {
            kind: "kyc_document", allowed: ["application/pdf"], maxBytes: 1024 * 1024, encryptAtRest: true,
            ownerUserId: userId, vendorId: orgId, originalName: `${type}-sample.pdf`,
          });
          await VendorDocument.create({ vendorId: orgId, type, fileId: f._id, status: "verified", verifiedBy: "seed", verifiedAt: new Date(), uploadedBy: userId });
        }
      }
    } else if (a.role === "growth_partner") {
      orgId = await nextId("GP");
      await GrowthPartner.create({ _id: orgId, userId, name: a.fullName, city: "Gwalior" });
    }
    const referralCode = isStaffRole(a.role) ? undefined : await newReferralCode();
    const cityIds = a.city ? [await cityRowFor(a.city)] : null;
    await User.create({ _id: userId, email: a.email, mobile: a.mobile, fullName: a.fullName, passwordHash: hash, role: a.role, isStaff: isStaffRole(a.role), cityIds, orgId, createdBy: "seed", emailVerifiedAt: new Date(), ...(referralCode ? { referralCode } : {}) });
    await Consent.create(consentDocs(userId, "seed"));
    await audit(null, { action: "seed.user.create", entity: "user", entityId: userId, after: { role: a.role, email: a.email }, userId: null, role: "system" });
    log(`created ${a.role.padEnd(15)} ${a.email} (${userId}${orgId ? ` / ${orgId}` : ""})`);
  }
}

/** Departments and reporting lines for the test staff: Founder → Director → Admins → everyone else; a Field Executive reports to the City Manager of their city. */
const TEST_DEPARTMENTS = [
  { name: "Management", designations: ["Founder", "Director", "Central Administrator"] },
  { name: "City Operations", designations: ["City Manager", "Operations Executive", "Verification Executive"] },
  { name: "Field Sales", designations: ["Field Executive", "Team Lead"] },
  { name: "Finance and Audit", designations: ["Accounts Executive", "Auditor"] },
];
const TEST_POSTS: { email: string; department: string; designation: string; manager: string | null }[] = [
  { email: "founder", department: "Management", designation: "Founder", manager: null },
  { email: "director", department: "Management", designation: "Director", manager: "founder" },
  { email: "admin", department: "Management", designation: "Central Administrator", manager: "director" },
  { email: "citymanager", department: "City Operations", designation: "City Manager", manager: "admin" },
  { email: "field", department: "Field Sales", designation: "Field Executive", manager: "citymanager" },
  { email: "ops", department: "City Operations", designation: "Operations Executive", manager: "admin" },
  { email: "verifier", department: "City Operations", designation: "Verification Executive", manager: "admin" },
  { email: "finance", department: "Finance and Audit", designation: "Accounts Executive", manager: "admin" },
  { email: "finance2", department: "Finance and Audit", designation: "Accounts Executive", manager: "admin" },
  { email: "auditor", department: "Finance and Audit", designation: "Auditor", manager: "director" },
  { email: "admin2", department: "Management", designation: "Central Administrator", manager: "director" },
  { email: "citymanager.orai", department: "City Operations", designation: "City Manager", manager: "admin" },
  { email: "field.orai", department: "Field Sales", designation: "Field Executive", manager: "citymanager.orai" },
];
export async function seedTestEmployees(cfg: Config, log: (m: string) => void = console.log) {
  if (cfg.NODE_ENV === "production") throw new Error("Refusing to seed test accounts into production");
  const departments = new Map<string, string>();
  for (const d of TEST_DEPARTMENTS) {
    const nameKey = d.name.toLowerCase();
    const found = await Department.findOne({ nameKey }).select("_id").lean();
    const id = found?._id ?? (await nextId("DPT"));
    if (!found) await Department.create({ _id: id, name: d.name, nameKey, designations: d.designations, createdBy: "seed" });
    departments.set(d.name, id);
  }
  const users = new Map((await User.find({ email: { $in: TEST_POSTS.map((p) => `${p.email}@test.oohrena.local`) } }).select("email").lean()).map((u) => [u.email.split("@")[0]!, u._id]));
  for (const p of TEST_POSTS) {
    const userId = users.get(p.email);
    if (!userId || (await Employee.exists({ userId }))) continue;
    await Employee.create({ _id: await nextId("EMP"), userId, departmentId: departments.get(p.department)!, designation: p.designation, managerId: p.manager ? (users.get(p.manager) ?? null) : null, joinedOn: "2026-11-01", status: "active", createdBy: "seed", history: [{ at: new Date(), by: "seed", what: "Employee record created" }] });
    log(`employee ${p.designation.padEnd(24)} ${p.email}@test.oohrena.local`);
  }
}
