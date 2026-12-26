import type { Request } from "express";
import type { ClientSession } from "mongoose";
import { isStaffRole, type CreateStaffUserInput, type Role, type SessionUser } from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, forbidden } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { newReferralCode } from "../lib/referral-code.js";
import { hashToken, newToken } from "../middleware/auth.js";
import { CityRollout } from "../models/city-rollout.js";
import { GrowthPartner, User } from "../models/foundation.js";
import { notify } from "./notifications.js";
import { hashPassword, toSessionUser } from "./session.js";

/** Suspending, reinstating or ending these takes a second person; the others lose access at once. */
export const CHECKED_SUSPEND: readonly string[] = ["verifier", "ops", "auditor", "founder", "director"];

/** Every chosen city must exist; returns them sorted (null = every city). */
export async function checkCities(cityIds: string[] | null | undefined): Promise<string[] | null> {
  if (!cityIds) return null;
  const found = await CityRollout.find({ _id: { $in: cityIds } }).select("_id").lean();
  const missing = cityIds.filter((id) => !found.some((c) => c._id === id));
  if (missing.length) throw badRequest("Choose cities from the list", { fieldErrors: { cityIds: ["Choose cities from the list"] } });
  return [...cityIds].sort();
}

/**
 * Priority 1: an admin may add the very first Founder (there is nobody else to approve it yet). After that a person
 * becomes Founder only through a role change that an existing Founder approves.
 */
export async function assertMayGrant(req: Request, role: Role) {
  if (role !== "founder" || req.user!.role === "founder") return;
  if (await User.exists({ role: "founder", status: { $ne: "suspended" } })) throw forbidden("A Founder must approve this. Create the account with another role, then ask for the role change");
}

/** Checks that don't need the transaction: may this role be given, do the cities exist, is the contact free. */
export async function checkNewStaff(req: Request, input: CreateStaffUserInput): Promise<string[] | null> {
  await assertMayGrant(req, input.role);
  const cityIds = await checkCities(input.cityIds);
  const existing = await User.findOne({ $or: [{ email: input.email }, { mobile: input.mobile }] }).lean();
  if (existing) throw conflict(existing.email === input.email ? "Email is already registered" : "Mobile number is already registered");
  return cityIds;
}

/** Creates a named staff or Growth Partner login without a usable password; the person sets one from the invite link. */
export async function createStaffAccount(req: Request, cfg: Config, input: CreateStaffUserInput, cityIds: string[] | null, session: ClientSession): Promise<{ user: SessionUser; inviteToken: string }> {
  const inviteToken = newToken();
  const passwordHash = await hashPassword(cfg, newToken());
  const userId = await nextId("USR", session);
  let orgId: string | null = null;
  if (input.role === "growth_partner") {
    orgId = await nextId("GP", session);
    await GrowthPartner.create([{ _id: orgId, userId, name: input.fullName }], { session });
  }
  const [user] = await User.create(
    [
      {
        _id: userId,
        email: input.email,
        mobile: input.mobile,
        fullName: input.fullName,
        passwordHash,
        role: input.role,
        isStaff: isStaffRole(input.role),
        cityIds,
        status: "active",
        orgId,
        // Growth partners share links too (no coins for them yet — plan Q10); staff get no code.
        ...(input.role === "growth_partner" ? { referralCode: await newReferralCode(session) } : {}),
        createdBy: req.user!.userId,
        passwordResetTokenHash: hashToken(inviteToken),
        passwordResetExpiresAt: new Date(Date.now() + 7 * 86400_000), // 7-day invite validity
      },
    ],
    { session },
  );
  await audit(req, { action: "admin.user_created", entity: "user", entityId: userId, after: { role: input.role, email: input.email, fullName: input.fullName, orgId, cityIds } }, session);
  return { user: toSessionUser(user!.toObject()), inviteToken };
}

/**
 * The set-password link is a credential for the new user, so it goes only to their mailbox.
 * Local development has no mail server, so there (only) it is also returned for the admin to copy.
 */
export async function sendInvite(cfg: Config, event: "user.invited" | "vendor.invited" | "vendor.staff_invited", to: { userId: string; email: string }, inviteToken: string, words: Record<string, string>) {
  const inviteLink = `${cfg.webUrl}/reset-password?token=${inviteToken}`;
  // Whoever invites is told whether the mail left, so this one waits longer than the mail server's own limit.
  const sent = await notify(event, [to], { ...words, inviteLink }, { waitMs: 15_000 });
  const devOnly = cfg.NODE_ENV === "development" || cfg.NODE_ENV === "test";
  return { inviteSent: sent.some((n) => n.status === "sent"), ...(devOnly ? { devInviteLink: inviteLink } : {}) };
}
