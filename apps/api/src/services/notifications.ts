import { NO_RETRY_EVENTS, dayText, type NotificationChannel, type NotificationEvent } from "@oohrena/shared";
import { nextId } from "../lib/ids.js";
import { Notification, NotificationTemplate } from "../models/notification.js";
import { User } from "../models/foundation.js";
import { randomUUID } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import type { Config } from "../config.js";
import { logger } from "../lib/logger.js";
import { deferToCommit } from "../lib/tx.js";
import { getSetting } from "./settings.js";

export interface NotificationProvider {
  send(channel: NotificationChannel, to: string, rendered: { subject: string; body: string }): Promise<{ providerRef: string }>;
}

/**
 * Default provider. Delivers nothing; in development it prints the message to the API log so links
 * (password reset, invites) can be followed locally. Never used in production for email (SMTP_URL is required there).
 */
export class ConsoleNotificationProvider implements NotificationProvider {
  async send(channel: NotificationChannel, to: string, rendered: { subject: string; body: string }) {
    if (process.env.NODE_ENV === "development") {
      logger.info({ channel, to, subject: rendered.subject, body: rendered.body }, "[dev notification — not delivered]");
    }
    return { providerRef: `console_${channel}_${randomUUID()}` };
  }
}

/** nodemailer's own limits are 2 min to connect and 10 min on a silent line; a wrong or blocked port has to fail fast. */
const SMTP_TIMEOUTS = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 };

/** Email over SMTP (works with SES, Postmark, Brevo, Zoho, Google Workspace…); other channels go to `fallback`. */
export class SmtpNotificationProvider implements NotificationProvider {
  private transport: Transporter;
  constructor(
    smtpUrl: string,
    private from: string,
    private fallback: NotificationProvider,
  ) {
    this.transport = nodemailer.createTransport({ url: smtpUrl, ...SMTP_TIMEOUTS });
  }
  async send(channel: NotificationChannel, to: string, rendered: { subject: string; body: string }) {
    if (channel !== "email") return this.fallback.send(channel, to, rendered);
    const info = await this.transport.sendMail({ from: this.from, to, subject: rendered.subject, text: rendered.body });
    return { providerRef: String(info.messageId ?? `smtp_${randomUUID()}`) };
  }
}

/**
 * SMS/WhatsApp has no provider wired yet (needs a DLT-registered sender, e.g. MSG91/Gupshup/Twilio), and email has
 * none when SMTP_URL is unset. Outside development and tests, sending fails loudly so the notification row is marked
 * "failed" rather than "sent". (Until 23 Dec 2026 email was marked "sent" on staging without SMTP, so Add staff said
 * "Invitation sent" while nothing left the server.)
 */
export class UnconfiguredMessagingProvider implements NotificationProvider {
  async send(channel: NotificationChannel, to: string, rendered: { subject: string; body: string }): Promise<{ providerRef: string }> {
    if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
      return new ConsoleNotificationProvider().send(channel, to, rendered);
    }
    throw new Error(channel === "email" ? "No email provider configured (SMTP_URL is not set)" : `No ${channel} provider configured`);
  }
}

let provider: NotificationProvider = new ConsoleNotificationProvider();

export function setNotificationProvider(customProvider: NotificationProvider) {
  provider = customProvider;
}

/** Called once at API start-up. */
export function configureNotifications(cfg: Pick<Config, "SMTP_URL" | "EMAIL_FROM">) {
  const messaging = new UnconfiguredMessagingProvider();
  provider = cfg.SMTP_URL ? new SmtpNotificationProvider(cfg.SMTP_URL, cfg.EMAIL_FROM, messaging) : messaging;
}

/**
 * Admin → System: can the server send email, and what happened to the last ones. The SMTP address holds a password,
 * so only its host is shown.
 */
export async function emailDeliveryStatus(cfg: Pick<Config, "SMTP_URL" | "EMAIL_FROM" | "webUrl">) {
  let smtpHost: string | null = null;
  if (cfg.SMTP_URL) {
    try {
      smtpHost = new URL(cfg.SMTP_URL).hostname;
    } catch {
      smtpHost = null;
    }
  }
  const [lastSent, lastFailed] = await Promise.all([
    // Rows the console provider marked "sent" (development, or staging before 23 Dec 2026) never left the server.
    Notification.findOne({ channel: "email", status: "sent", providerRef: { $not: /^console_/ } }).sort({ createdAt: -1 }).select("event createdAt").lean(),
    Notification.findOne({ channel: "email", status: "failed" }).sort({ createdAt: -1 }).select("event createdAt error").lean(),
  ]);
  return {
    configured: !!cfg.SMTP_URL,
    smtpHost,
    from: cfg.EMAIL_FROM,
    linksOpen: cfg.webUrl,
    lastSent: lastSent ? { event: lastSent.event, at: lastSent.createdAt } : null,
    lastFailed: lastFailed ? { event: lastFailed.event, at: lastFailed.createdAt, error: lastFailed.error ?? null } : null,
  };
}

/** Admin → System → Send test email: goes straight to the provider, so the answer is the provider's own. */
export async function sendTestEmail(to: string): Promise<{ sent: boolean; error: string | null }> {
  try {
    await provider.send("email", to, { subject: "OOHRENA test email", body: "This is a test email from OOHRENA. Email delivery works." });
    return { sent: true, error: null };
  } catch (e) {
    return { sent: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** True when an SMS provider can deliver OTPs (none is integrated yet; development logs them instead). */
export function smsDeliveryAvailable() {
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

const DEFAULT_TEMPLATES: Array<{
  templateId: string;
  event: NotificationEvent;
  channel: NotificationChannel;
  subject: string;
  body: string;
}> = [
    {
      templateId: "TPL-LEAD-CREATED-EMAIL",
      event: "lead.created",
      channel: "email",
      subject: "New Inquiry {{leadId}} Received — OOHRENA",
      body: "Inquiry {{leadId}} is created. Requirement: {{requirement}}. Our team is reviewing availability.",
    },
    {
      templateId: "TPL-QUOTE-RELEASED-EMAIL",
      event: "quote.released",
      channel: "email",
      subject: "Quotation {{quoteId}} is ready for your review",
      body: "Your quotation {{quoteId}} for inquiry {{leadId}} is ready. Total: ₹{{total}}. Valid until {{validUntil}}.",
    },
    {
      templateId: "TPL-QUOTE-DECISION-EMAIL",
      event: "quote.decision",
      channel: "email",
      subject: "Client Decision on Quotation {{quoteId}}: {{decision}}",
      body: "The client's decision on quotation {{quoteId}}: {{decision}}. Note: {{comment}}.",
    },
    {
      templateId: "TPL-BOOKING-CREATED-EMAIL",
      event: "booking.created",
      channel: "email",
      subject: "Booking Confirmed: {{bookingId}} — OOHRENA",
      body: "Booking {{bookingId}} is confirmed. Campaign period: {{start}} to {{end}}.",
    },
    {
      templateId: "TPL-BOOKING-RESCHEDULED-EMAIL",
      event: "booking.rescheduled",
      channel: "email",
      subject: "New dates for booking {{bookingId}}",
      body: "Booking {{bookingId}} now runs from {{start}} to {{end}}. Earlier dates: {{oldStart}} to {{oldEnd}}.",
    },
    {
      templateId: "TPL-BOOKING-CANCELLED-EMAIL",
      event: "booking.cancelled",
      channel: "email",
      subject: "Booking {{bookingId}} is cancelled",
      body: "Booking {{bookingId}} ({{start}} to {{end}}) is cancelled. {{note}}",
    },
    {
      templateId: "TPL-WORKORDER-ISSUED-EMAIL",
      event: "workorder.issued",
      channel: "email",
      subject: "New Work Order Issued: {{workOrderId}}",
      body: "Work order {{workOrderId}} has been issued for booking {{bookingId}}. Instructions: {{instructions}}.",
    },
    {
      templateId: "TPL-SERVICEORDER-ISSUED-EMAIL",
      event: "serviceorder.issued",
      channel: "email",
      subject: "New partner work order {{serviceOrderId}}: {{work}}",
      body: "OOHRENA has issued partner work order {{serviceOrderId}} ({{work}}) to you. Sites: {{sites}}. Due: {{dueDate}}. Details: {{instructions}}. Accept or reject it in your workspace under Work Orders.",
    },
    {
      templateId: "TPL-SERVICEORDER-CANCELLED-EMAIL",
      event: "serviceorder.cancelled",
      channel: "email",
      subject: "Partner work order {{serviceOrderId}} is cancelled",
      body: "Please stop the work on {{serviceOrderId}} ({{work}}): it is cancelled. Reason: {{reason}}.",
    },
    {
      templateId: "TPL-SERVICEORDER-REJECTED-EMAIL",
      event: "serviceorder.rejected",
      channel: "email",
      subject: "{{partner}} rejected work order {{serviceOrderId}}",
      body: "{{partner}} rejected {{serviceOrderId}} ({{work}}) for booking {{bookingId}}. Reason: {{reason}}. Give the work to another partner under Service Work Orders.",
    },
    {
      templateId: "TPL-AGREEMENT-ISSUED-EMAIL",
      event: "agreement.issued",
      channel: "email",
      subject: "Agreement {{agreementId}} is ready for you",
      body: "OOHRENA has sent you agreement {{agreementId}}, from {{effectiveFrom}} until {{expiresOn}}. Read and accept it in your workspace under Agreement.",
    },
    {
      templateId: "TPL-SURVEY-ACCEPTED-EMAIL",
      event: "survey.accepted",
      channel: "email",
      subject: "Your site {{inventoryId}} is in your inventory",
      body: "The OOHRENA field team surveyed your site \"{{title}}\" on {{day}}. It is now in your inventory as a draft ({{inventoryId}}). Check the details and the rate, declare the permit and the site owner, and send it for verification.",
    },
    {
      templateId: "TPL-SUPPORT-ASSIGNED-EMAIL",
      event: "support.assigned",
      channel: "email",
      subject: "Ticket {{ticketId}} is with you",
      body: "Support ticket {{ticketId}} ({{subject}}) was given to you on {{at}}. {{note}}",
    },
    {
      templateId: "TPL-SUPPORT-ESCALATED-EMAIL",
      event: "support.escalated",
      channel: "email",
      subject: "Ticket {{ticketId}} escalated to you",
      body: "Support ticket {{ticketId}} ({{subject}}) needs your attention: {{note}}. Open it under Support.",
    },
    {
      templateId: "TPL-SUPPORT-REPLY-EMAIL",
      event: "support.reply",
      channel: "email",
      subject: "New reply on ticket {{ticketId}}",
      body: "There is a new reply on support ticket {{ticketId}} ({{subject}}):\n\n{{note}}\n\nAnswer it under Support.",
    },
    {
      templateId: "TPL-SUPPORT-RESOLVED-EMAIL",
      event: "support.resolved",
      channel: "email",
      subject: "Ticket {{ticketId}} resolved",
      body: "OOHRENA resolved your support ticket {{ticketId}} ({{subject}}): {{note}}\n\nPlease confirm under Support that it is fixed, or reopen it with a reason.",
    },
    {
      templateId: "TPL-SUPPORT-REOPENED-EMAIL",
      event: "support.reopened",
      channel: "email",
      subject: "Ticket {{ticketId}} reopened",
      body: "Support ticket {{ticketId}} ({{subject}}) was reopened: {{note}}",
    },
    {
      templateId: "TPL-HOLD-REQUESTED-EMAIL",
      event: "hold.requested",
      channel: "email",
      subject: "Action Required: Hold request for {{inventoryId}}",
      body: "A hold has been requested on {{title}} ({{inventoryId}}) for {{from}} to {{to}}. Confirm or decline it by {{respondBy}}; after that the request expires.",
    },
    {
      templateId: "TPL-PROOF-REJECTED-EMAIL",
      event: "proof.rejected",
      channel: "email",
      subject: "Proof Rejected for Work Order {{workOrderId}}",
      body: "Proof {{proofId}} was rejected. Reason: {{reason}}. Please upload revised proof promptly.",
    },
    {
      templateId: "TPL-PROOF-VERIFIED-EMAIL",
      event: "proof.verified",
      channel: "email",
      subject: "New Verified Proof for Booking {{bookingId}}",
      body: "Verified proof has been published for your campaign {{bookingId}} on media {{inventoryId}}.",
    },
    {
      templateId: "TPL-PAYMENT-VERIFIED-EMAIL",
      event: "payment.verified",
      channel: "email",
      subject: "Payment Verified: {{paymentId}}",
      body: "Payment {{paymentId}} for ₹{{amount}} has been verified by OOHRENA Finance.",
    },
    {
      templateId: "TPL-ISSUE-RAISED-EMAIL",
      event: "issue.raised",
      channel: "email",
      subject: "Issue Raised: {{issueId}} on Campaign {{campaignId}}",
      body: "An issue ({{category}}) was raised: {{description}}.",
    },
    {
      templateId: "TPL-ISSUE-RESOLVED-EMAIL",
      event: "issue.resolved",
      channel: "email",
      subject: "Issue Resolved: {{issueId}}",
      body: "Issue {{issueId}} has been resolved. Note: {{resolution}}.",
    },
    {
      templateId: "TPL-VENDOR-KYC-EMAIL",
      event: "vendor.kyc.decision",
      channel: "email",
      subject: "KYC Decision: Your profile is {{status}}",
      body: "Your KYC status is now {{status}}. Note: {{reason}}.",
    },
    {
      templateId: "TPL-INVENTORY-DECISION-EMAIL",
      event: "inventory.decision",
      channel: "email",
      subject: "Listing {{inventoryId}}: {{status}}",
      body: "Status of your listing {{title}} ({{inventoryId}}): {{status}}. Note: {{reason}}.",
    },
    {
      templateId: "TPL-VENDOR-ONBOARDING-SUBMITTED-EMAIL",
      event: "vendor.onboarding.submitted",
      channel: "email",
      subject: "Vendor Onboarding Submitted: {{legalName}} ({{vendorId}})",
      body: "Vendor {{legalName}} ({{vendorId}}) has submitted their onboarding wizard for review.",
    },
    {
      templateId: "TPL-RECONCILIATION-MISMATCH-EMAIL",
      event: "reconciliation.mismatch",
      channel: "email",
      subject: "Bookings that don't add up: {{count}}",
      body: "The daily check found money that doesn't add up on:\n\n{{list}}\n\nOpen Finance, Bookings, Reconciliation to see each one.",
    },
    {
      templateId: "TPL-PROOF-OVERDUE-EMAIL",
      event: "proof.overdue",
      channel: "email",
      subject: "Overdue proof of display: {{count}}",
      body: "Proof of display is overdue for:\n\n{{list}}",
    },
    {
      templateId: "TPL-TASK-ASSIGNED-EMAIL",
      event: "task.assigned",
      channel: "email",
      subject: "New task {{taskId}}: {{title}}",
      body: "You have a new task: {{title}}. Due {{dueAt}}. Details: {{note}}",
    },
    {
      templateId: "TPL-TASK-REVIEW-EMAIL",
      event: "task.review",
      channel: "email",
      subject: "Task {{taskId}} is ready for your review",
      body: "{{title}} was submitted for your review. Note: {{note}}",
    },
    {
      templateId: "TPL-TASK-RETURNED-EMAIL",
      event: "task.returned",
      channel: "email",
      subject: "Task {{taskId}} needs your attention",
      body: "{{title}}: {{note}}",
    },
    {
      templateId: "TPL-TASK-ESCALATED-EMAIL",
      event: "task.escalated",
      channel: "email",
      subject: "Escalated to you: task {{taskId}}",
      body: "{{title}} was escalated to you. Reason: {{note}}. It was due {{dueAt}}.",
    },
    {
      templateId: "TPL-CRM-ASSIGNED-EMAIL",
      event: "crm.assigned",
      channel: "email",
      subject: "New lead for you: {{businessName}}",
      body: "Lead {{salesLeadId}} ({{businessName}}) is now yours. Stage: {{stage}}.",
    },
    {
      templateId: "TPL-VENDOR-INVITED-EMAIL",
      event: "vendor.invited",
      channel: "email",
      subject: "Your OOHRENA vendor account for {{legalName}}",
      body: "Hello {{fullName}},\n\nYour vendor account for {{legalName}} is ready. Set your password within 7 days using this link:\n{{inviteLink}}",
    },
    {
      templateId: "TPL-VENDOR-STAFF-INVITED-EMAIL",
      event: "vendor.staff_invited",
      channel: "email",
      subject: "You have been added to {{legalName}} on OOHRENA",
      body: "Hello {{fullName}},\n\n{{invitedBy}} added you to {{legalName}} ({{role}}). Set your password within 7 days using this link:\n{{inviteLink}}\n\nIf you were not expecting this, ignore this email.",
    },
    {
      templateId: "TPL-ALLCLEAR-REQUESTED-EMAIL",
      event: "allclear.requested",
      channel: "email",
      subject: "All Clear needed for {{inventoryId}} by {{dueDate}}",
      body: "Installation at {{inventoryId}} (campaign {{campaignId}}) is approved. Submit All Clear {{allClearId}} with fresh site photos by {{dueDate}}.",
    },
    {
      templateId: "TPL-ALLCLEAR-REMINDER-EMAIL",
      event: "allclear.reminder",
      channel: "email",
      subject: "Reminder: All Clear {{allClearId}} due {{dueDate}}",
      body: "All Clear {{allClearId}} for {{inventoryId}} is due on {{dueDate}}. Submit fresh site photos and the checklist.",
    },
    {
      templateId: "TPL-ALLCLEAR-OVERDUE-EMAIL",
      event: "allclear.overdue",
      channel: "email",
      subject: "Overdue: All Clear {{allClearId}} for {{inventoryId}}",
      body: "All Clear {{allClearId}} for {{inventoryId}} was due on {{dueDate}} and has not been submitted.",
    },
    {
      templateId: "TPL-ALLCLEAR-ESCALATED-EMAIL",
      event: "allclear.escalated",
      channel: "email",
      subject: "Escalated: All Clear {{allClearId}} still missing",
      body: "All Clear {{allClearId}} for {{inventoryId}} (due {{dueDate}}) is still missing. Exception {{issueId}} is open.",
    },
    {
      templateId: "TPL-ALLCLEAR-REJECTED-EMAIL",
      event: "allclear.rejected",
      channel: "email",
      subject: "All Clear {{allClearId}} needs correction",
      body: "All Clear {{allClearId}} for {{inventoryId}} was sent back. Reason: {{reason}}.",
    },
    {
      templateId: "TPL-ALLCLEAR-EXTENDED-EMAIL",
      event: "allclear.extended",
      channel: "email",
      subject: "All Clear {{allClearId}} now due {{dueDate}}",
      body: "The deadline for All Clear {{allClearId}} ({{inventoryId}}) moved to {{dueDate}}. Reason: {{reason}}.",
    },
    {
      templateId: "TPL-PERMIT-EXPIRING-EMAIL",
      event: "permit.expiring",
      channel: "email",
      subject: "Permit for {{inventoryId}} expires on {{validTo}}",
      body: "Permit {{permitNumber}} for {{inventoryId}} expires on {{validTo}}. Days left: {{daysLeft}}. Upload the renewed permit; the site can't be booked past that date.",
    },
    {
      templateId: "TPL-PERMIT-EXPIRED-EMAIL",
      event: "permit.expired",
      channel: "email",
      subject: "Permit for {{inventoryId}} has expired",
      body: "Permit {{permitNumber}} for {{inventoryId}} expired on {{validTo}}. New bookings are blocked until a renewed permit is uploaded. Bookings affected: {{issues}}.",
    },
    {
      templateId: "TPL-REVERIFY-DUE-EMAIL",
      event: "reverify.due",
      channel: "email",
      subject: "Re-verify {{inventoryId}} by {{dueOn}}",
      body: "{{title}} ({{inventoryId}}) must be re-verified by {{dueOn}}. Days left: {{daysLeft}}. Add fresh site photos and the current permit, then press \"Ask for re-verification\". After that date the listing leaves the marketplace until it is verified again.",
    },
    {
      templateId: "TPL-REVERIFY-EXPIRED-EMAIL",
      event: "reverify.expired",
      channel: "email",
      subject: "{{inventoryId}} expired: re-verification missed",
      body: "{{title}} ({{inventoryId}}) was due for re-verification on {{dueOn}} and is now Expired. It no longer shows in search. Running bookings are not changed ({{runningBookings}}). Update the evidence and submit the listing again.",
    },
    {
      templateId: "TPL-REVERIFY-REQUESTED-EMAIL",
      event: "reverify.requested",
      channel: "email",
      subject: "Re-verification asked for {{inventoryId}}",
      body: "Re-verification of {{title}} ({{inventoryId}}) was asked for by the {{source}}. {{reason}}",
    },
    {
      templateId: "TPL-REVERIFY-CORRECTION-EMAIL",
      event: "reverify.correction",
      channel: "email",
      subject: "Re-verification of {{inventoryId}}: correction needed",
      body: "The verifier asked for a correction on {{title}} ({{inventoryId}}): {{reason}}. Fix it and ask for re-verification again before {{dueOn}}.",
    },
    {
      templateId: "TPL-PASSWORD-RESET-EMAIL",
      event: "user.password_reset",
      channel: "email",
      subject: "Reset your OOHRENA password",
      body: "We received a request to reset your OOHRENA password.\n\nOpen this link within 1 hour to choose a new password:\n{{resetLink}}\n\nIf you did not ask for this, ignore this email — your password stays the same.",
    },
    {
      templateId: "TPL-PASSWORD-RESET-BY-ADMIN-EMAIL",
      event: "user.password_reset_by_admin",
      channel: "email",
      subject: "Your OOHRENA password was reset",
      body: "Hello {{fullName}},\n\n{{adminName}} (Central Admin) reset your OOHRENA password on {{at}}. You were signed out everywhere.\n\nSign in with the temporary password they give you, then choose a new one.\n\nIf you did not ask for this, tell your manager at once.",
    },
    {
      templateId: "TPL-USER-INVITED-EMAIL",
      event: "user.invited",
      channel: "email",
      subject: "You have been invited to OOHRENA ({{role}})",
      body: "Hello {{fullName}},\n\nAn OOHRENA administrator created an account for you ({{role}}). Set your password within 7 days using this link:\n{{inviteLink}}\n\nIf you were not expecting this, contact your administrator.",
    },
    {
      templateId: "TPL-VERIFY-EMAIL",
      event: "auth.verify_email",
      channel: "email",
      subject: "Confirm your email address — OOHRENA",
      body: "Confirm your email address by opening this link within 24 hours:\n{{link}}",
    },
    {
      templateId: "TPL-MOBILE-OTP-SMS",
      event: "auth.mobile_otp",
      channel: "sms",
      subject: "OOHRENA verification code",
      body: "{{otp}} is your OOHRENA verification code. It expires in 10 minutes. Do not share it with anyone.",
    },
  ];

/** Adds the default templates that are missing and gives the ones nobody edited the current wording (an Admin's edit is never overwritten). */
export const syncDefaultTemplates = () =>
  NotificationTemplate.bulkWrite(
    DEFAULT_TEMPLATES.flatMap((t) => {
      const { templateId, subject, body } = t;
      return [
        { updateOne: { filter: { templateId }, update: { $setOnInsert: { _id: templateId, ...t, approvedBy: "SYSTEM", active: true } }, upsert: true } },
        { updateOne: { filter: { templateId, approvedBy: "SYSTEM", $or: [{ subject: { $ne: subject } }, { body: { $ne: body } }] }, update: { $set: { subject, body } } } },
      ];
    }),
    { ordered: false },
  );

let templatesReady: Promise<unknown> | null = null;
/** Once per process, in one write: it used to be 45 writes before every email, seconds of waiting when the database is in another city. */
export function ensureDefaultTemplates(): Promise<unknown> {
  templatesReady ??= syncDefaultTemplates().catch((err: unknown) => {
    templatesReady = null;
    // Another instance starting at the same moment added them first.
    if ((err as { code?: number }).code !== 11000) throw err;
  });
  return templatesReady;
}

/** Sanitize context: never include bank, KYC or password details */
function sanitizeContext(ctx: Record<string, unknown>) {
  const safe: Record<string, unknown> = {};
  const forbidden = ["password", "pan", "accountNo", "accountNoEnc", "bank", "token", "secret", "kycDocs"];
  for (const [k, v] of Object.entries(ctx)) {
    if (forbidden.some((f) => k.toLowerCase().includes(f.toLowerCase()))) continue;
    safe[k] = v;
  }
  return safe;
}

/** How a value reads in a message: a day, a number or a code (missing_proof) is never printed raw. */
function inWords(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") return v.toLocaleString("en-IN");
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return dayText(s);
  return /^[a-z]+(_[a-z]+)+$/.test(s) ? s.replaceAll("_", " ") : s;
}

/** "Note: {{x}}." goes with its label when there is no note; a value that ends its own sentence gets no second full stop. */
export function renderTemplate(text: string, ctx: Record<string, unknown>): string {
  return text
    .replace(/ ?\b(?:Reason\/note|Reason|Note|Details|Due): \{\{(\w+)\}\}\.?/g, (part, key: string) => (inWords(ctx[key]) ? part : ""))
    .replace(/\{\{(\w+)\}\}/g, (_, key: string) => inWords(ctx[key]))
    .replace(/(?<!\.)([.!?])\.(?!\.)/g, "$1")
    .trim();
}

export type Recipient = {
  userId: string;
  email?: string | null;
  mobile?: string | null;
};

/**
 * How long a request waits for one round of sending; most real mail servers need longer. The send goes on in the background
 * and updates its row. Short, because some requests send several rounds: a quote asks for one hold per site.
 */
const SEND_WAIT_MS = 500;
type SendResult = { ok: true; providerRef: string } | { ok: false; error: string };

/**
 * Triggers notification sending for an event: one row per message, sent to everyone at the same time.
 * Safe: logs to notifications collection, calls the provider, never reveals sensitive fields.
 * Inside a transaction it waits for the commit and returns []. A row that comes back "queued" is still being sent.
 * Someone whose account is suspended gets nothing: they have left, or may no longer see this work.
 */
export async function notify(
  event: NotificationEvent,
  recipients: Recipient[],
  rawContext: Record<string, unknown>,
  opts: { waitMs?: number } = {},
) {
  if (deferToCommit(() => notify(event, recipients, rawContext, opts))) return [];
  await ensureDefaultTemplates();
  const templates = await NotificationTemplate.find({ event, active: true }).lean();
  if (!templates.length) return [];
  const safeCtx = sanitizeContext(rawContext);
  const waitMs = opts.waitMs ?? SEND_WAIT_MS;
  const suspended = new Set((await User.find({ _id: { $in: recipients.map((r) => r.userId) }, status: "suspended" }).select("_id").lean()).map((u) => u._id));

  const messages = recipients.filter((r) => !suspended.has(r.userId)).flatMap((r) =>
    templates.flatMap((t) => {
      const to = t.channel === "email" ? r.email : r.mobile;
      return to ? [{ userId: r.userId, t, to, subject: renderTemplate(t.subject, safeCtx), body: renderTemplate(t.body, safeCtx) }] : [];
    }),
  );
  return Promise.all(
    messages.map(async ({ userId, t, to, subject, body }) => {
      const notificationId = await nextId("NTF");
      const at = new Date();
      const sending: Promise<SendResult> = provider.send(t.channel, to, { subject, body }).then(
        (res) => ({ ok: true, providerRef: res.providerRef }),
        (err: unknown) => ({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
      let timer: NodeJS.Timeout | undefined;
      const first = await Promise.race([sending, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), waitMs)))]);
      clearTimeout(timer);

      const doc = await Notification.create({
        _id: notificationId,
        notificationId,
        userId,
        channel: t.channel,
        template: t.templateId,
        event,
        recipient: to,
        attempts: 1,
        lastAttemptAt: at,
        ...(await sendState(event, first, at, subject, body)),
        attemptLog: first ? [{ at, ok: first.ok, error: first.ok ? null : first.error }] : [],
      });
      if (first) logFailure(notificationId, event, t.channel, first);
      else
        void sending
          .then(async (r) => {
            // Only while it is still ours: after a restart the retry job may have taken the row over.
            await Notification.updateOne(
              { _id: notificationId, status: "queued" },
              { $set: await sendState(event, r, at, subject, body), $push: { attemptLog: { at, ok: r.ok, error: r.ok ? null : r.error } } },
            );
            logFailure(notificationId, event, t.channel, r);
          })
          .catch((err: unknown) => logger.error({ err, notificationId }, "notification row not updated"));
      return doc.toObject();
    }),
  );
}

/**
 * The part of a row that depends on how the first send went (null = not finished yet). G-15: a failed send is tried again
 * later, and so is one a restart cut off, unless it carries a sign-in link or code.
 */
async function sendState(event: NotificationEvent, r: SendResult | null, at: Date, subject: string, body: string) {
  const retry = !r?.ok && !NO_RETRY_EVENTS.includes(event) ? await retryDelayMs(1) : null;
  return {
    status: r === null ? ("queued" as const) : r.ok ? ("sent" as const) : ("failed" as const),
    sentAt: r?.ok ? new Date() : null,
    providerRef: r?.ok ? r.providerRef : null,
    error: r && !r.ok ? r.error : null,
    nextAttemptAt: retry !== null ? new Date(at.getTime() + retry) : null,
    pendingSubject: retry !== null ? subject : null,
    pendingBody: retry !== null ? body : null,
  };
}

function logFailure(notificationId: string, event: NotificationEvent, channel: string, r: SendResult) {
  if (!r.ok) logger.warn({ notificationId, event, channel, error: r.error }, "notification send failed");
}

/** Wait before retry number `n` (1 = first retry), or null when no retry is left. */
async function retryDelayMs(n: number): Promise<number | null> {
  const minutes = (await getSetting("notifications.retry_minutes")) ?? [];
  const m = minutes[n - 1];
  return typeof m === "number" && m > 0 ? m * 60_000 : null;
}

/**
 * G-15 retry job: sends failed notifications whose retry is due, and ones still "queued" by then (the server restarted
 * during the send). Each row is claimed first (so two API instances
 * never send it twice); a failure schedules the next retry, and after the last one the row stays "failed".
 */
export async function retryFailedNotifications(now = new Date()) {
  const due = await Notification.find({ status: { $in: ["failed", "queued"] }, nextAttemptAt: { $ne: null, $lte: now } }).sort({ nextAttemptAt: 1 }).limit(100).lean();
  let sent = 0;
  let failed = 0;
  for (const n of due) {
    const claimed = await Notification.findOneAndUpdate(
      { _id: n._id, status: n.status, nextAttemptAt: n.nextAttemptAt },
      { $set: { nextAttemptAt: null } },
      { returnDocument: "after" },
    ).lean();
    if (!claimed || !claimed.recipient || !claimed.pendingBody) continue;
    const at = new Date();
    const attempts = (claimed.attempts ?? 1) + 1;
    try {
      const res = await provider.send(claimed.channel as NotificationChannel, claimed.recipient, { subject: claimed.pendingSubject ?? "", body: claimed.pendingBody });
      await Notification.updateOne(
        { _id: n._id },
        {
          $set: { status: "sent", sentAt: at, providerRef: res.providerRef, error: null, attempts, lastAttemptAt: at, pendingSubject: null, pendingBody: null },
          $push: { attemptLog: { at, ok: true, error: null } },
        },
      );
      sent++;
    } catch (err: unknown) {
      const error = err instanceof Error ? err.message : String(err);
      const next = await retryDelayMs(attempts);
      await Notification.updateOne(
        { _id: n._id },
        {
          $set: {
            status: "failed", error, attempts, lastAttemptAt: at,
            nextAttemptAt: next !== null ? new Date(at.getTime() + next) : null,
            ...(next === null ? { pendingSubject: null, pendingBody: null } : {}),
          },
          $push: { attemptLog: { at, ok: false, error } },
        },
      );
      logger.warn({ notificationId: n._id, attempts, error, gaveUp: next === null }, "notification retry failed");
      failed++;
    }
  }
  return { processedCount: due.length, sent, failed };
}

/** Convenience helper to resolve User ids to Recipient objects */
export async function recipientsForUsers(userIds: string[]): Promise<Recipient[]> {
  const users = await User.find({ _id: { $in: userIds } }).select("_id email mobile").lean();
  return users.map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile }));
}

/** Everyone with a login at these clients and vendors. */
export async function recipientsForOrgs(orgIds: (string | null | undefined)[]): Promise<Recipient[]> {
  const users = await User.find({ orgId: { $in: orgIds.filter((x): x is string => !!x) } }).select("_id email mobile").lean();
  return users.map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile }));
}
