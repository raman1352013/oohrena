import type { Role, VendorRole } from "./roles";

/**
 * API contract: every success is `{ data }`, every failure is `{ error }`.
 * HTTP status carries the class (400 validation, 401 unauthenticated, 403 forbidden,
 * 404 not found / not yours, 409 conflict, 423 locked, 429 throttled).
 */
export type ApiSuccess<T> = { data: T };
export type ApiError = { error: { code: ErrorCode; message: string; details?: unknown } };

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "DUPLICATE_PAN"
  | "ACCOUNT_LOCKED"
  | "RATE_LIMITED"
  | "INVALID_TRANSITION"
  | "COMPANY_DETAILS_MISSING"
  | "REAUTH_REQUIRED"
  | "PASSWORD_CHANGE_REQUIRED"
  | "TWO_FACTOR_REQUIRED"
  | "TWO_FACTOR_ALREADY_ENABLED"
  | "SMS_NOT_CONFIGURED"
  | "NOT_ACTIVE_PARTNER"
  | "BOOKING_NOT_ACTIVE"
  | "CREATIVE_NOT_APPROVED"
  | "QC_NOT_PASSED"
  | "IDEMPOTENCY_CONFLICT"
  | "CONFLICT_OF_INTEREST"
  | "VERIFICATION_INCOMPLETE"
  | "DUPLICATE_REFERENCE"
  | "PERMIT_EXPIRED"
  | "POSSIBLE_DUPLICATE"
  | "CONSENT_REQUIRED"
  | "GPS_NOTE_REQUIRED"
  | "INTERNAL_ERROR";

export type SessionUser = {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  vendorRole?: VendorRole;
  status: "active" | "pending" | "suspended";
  /** CLT-/VND-/GP- id of the organisation profile tied to this login, if any. */
  orgId: string | null;
  twoFactorEnabled?: boolean;
  emailVerified?: boolean;
  mobileVerified?: boolean;
  isStaff?: boolean;
  /** Staff only: the cities this person may work in (CTY- ids). null = every city. */
  cityIds?: string[] | null;
  /** Signed in with a temporary password an admin set: nothing else works until they choose their own. */
  mustChangePassword?: boolean;
};
