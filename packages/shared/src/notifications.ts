import { z } from "zod";

export const NOTIFICATION_CHANNELS = ["email", "sms", "whatsapp"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ["queued", "sent", "failed"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_EVENTS = [
  "lead.created",
  "quote.released",
  "quote.decision",
  "booking.created",
  "booking.rescheduled",
  "booking.cancelled",
  "workorder.issued",
  "serviceorder.issued",
  "serviceorder.cancelled",
  "serviceorder.rejected",
  "hold.requested",
  "proof.rejected",
  "proof.verified",
  "payment.verified",
  "reconciliation.mismatch",
  "issue.raised",
  "issue.resolved",
  "vendor.kyc.decision",
  "vendor.onboarding.submitted",
  "inventory.decision",
  "proof.overdue",
  "allclear.requested",
  "allclear.reminder",
  "allclear.overdue",
  "allclear.escalated",
  "allclear.rejected",
  "allclear.extended",
  "permit.expiring",
  "permit.expired",
  "reverify.due",
  "reverify.expired",
  "reverify.requested",
  "reverify.correction",
  "task.assigned",
  "task.review",
  "task.returned",
  "task.escalated",
  "crm.assigned",
  "agreement.issued",
  "support.assigned",
  "support.escalated",
  "support.reply",
  "support.resolved",
  "support.reopened",
  "survey.accepted",
  "vendor.invited",
  "vendor.staff_invited",
  "user.invited",
  "user.password_reset",
  "user.password_reset_by_admin",
  "auth.mobile_otp",
  "auth.verify_email",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

/**
 * G-15: messages carrying a sign-in link or code are never stored for a retry (the user asks again instead).
 */
export const NO_RETRY_EVENTS: readonly NotificationEvent[] = ["user.invited", "vendor.invited", "vendor.staff_invited", "user.password_reset", "auth.mobile_otp", "auth.verify_email"];

export const notificationTemplateInput = z.object({
  event: z.enum(NOTIFICATION_EVENTS),
  channel: z.enum(NOTIFICATION_CHANNELS),
  subject: z.string().trim().min(3).max(200),
  body: z.string().trim().min(5).max(4000),
  active: z.boolean().default(true),
});

export const notificationTemplateUpdateInput = notificationTemplateInput.partial();

