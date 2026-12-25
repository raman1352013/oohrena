import express, { type Request } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import Redis from "ioredis";
import type { Config } from "./config.js";
import { csrfGuard, loadSession, passwordChangeGate, restrictPrivilegedIps } from "./middleware/auth.js";
import { cityGuard } from "./middleware/city-guard.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { authRoutes } from "./routes/auth.js";
import { clientRoutes } from "./routes/clients.js";
import { vendorRoutes } from "./routes/vendors.js";
import { adminUserRoutes } from "./routes/admin-users.js";
import { auditRoutes } from "./routes/audit.js";
import { adminSystemRoutes, consentRoutes, healthRoutes } from "./routes/system.js";
import { inventoryRoutes } from "./routes/inventory.js";
import { publicRoutes } from "./routes/public.js";
import { fileRoutes } from "./routes/files.js";
import { adminVendorRoutes } from "./routes/admin-vendors.js";
import { adminInventoryRoutes } from "./routes/admin-inventory.js";
import { adminVerificationRoutes } from "./routes/admin-verification.js";
import { availabilityRequestRoutes, holdRoutes } from "./routes/availability.js";
import { adminLeadRoutes, leadRoutes, shortlistRoutes } from "./routes/leads.js";
import { adminTowerRoutes } from "./routes/admin-tower.js";
import { dealRoutes } from "./routes/deals.js";
import { executionRoutes } from "./routes/execution.js";
import { financeRoutes, ownFinanceRoutes } from "./routes/finance.js";
import { reportRoutes } from "./routes/reports.js";
import { notificationRoutes } from "./routes/notifications.js";
import { partnerRoutes } from "./routes/partner.js";
import { officialPartnerAdminRoutes, officialPartnerVendorRoutes } from "./routes/official-partners.js";
import { creativeRoutes, serviceWorkOrderAdminRoutes } from "./routes/service-work-orders.js";
import { assetOwnershipRoutes, rateCardRoutes, serviceCatalogueRoutes } from "./routes/partner-network.js";
import { settingsRoutes } from "./routes/settings.js";
import { jobRoutes } from "./routes/jobs.js";
import { referralRoutes, walletRoutes } from "./routes/referrals.js";
import { adminLocationRoutes, publicLocationRoutes } from "./routes/locations.js";
import { adminCityRoutes, publicCityRoutes } from "./routes/cities.js";
import { allClearRoutes } from "./routes/all-clear.js";
import { managementRoutes } from "./routes/management.js";
import { employeeRoutes, staffRoutes } from "./routes/employees.js";
import { dailyReportRoutes, taskRoutes } from "./routes/tasks.js";
import { crmRoutes } from "./routes/crm.js";
import { monitoringAdminRoutes } from "./routes/monitoring.js";
import { mediaRateRoutes } from "./routes/media-rates.js";
import { campaignStageRoutes } from "./routes/campaign-stages.js";
import { agreementRoutes, vendorActivationRoutes } from "./routes/agreements.js";
import { supportRoutes } from "./routes/support.js";
import { myDayRoutes } from "./routes/my-day.js";
import { surveyRoutes } from "./routes/surveys.js";
import { trainingRoutes } from "./routes/training.js";
import { verificationRoutes } from "./routes/verification.js";

const limitHandler: Parameters<typeof rateLimit>[0] = {
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests. Please slow down." } }),
};

/**
 * The address that connected to the API's host. For the website that is the web host, which passes the visitor's own address on
 * (`req.ip`, see TRUST_PROXY). Someone who calls the API's host directly can write any address in that place, but not this one.
 */
const connectedFrom = (proxies: number) => (req: Request) => ipKeyGenerator(req.ips.at(1 - proxies) ?? req.ip ?? "");
/** One connecting address may use as much as this many visitors: the web host's address carries everybody. */
const VISITORS_PER_CONNECTION = 20;

export function createApp(cfg: Config) {
  const app = express();
  app.disable("x-powered-by");
  if (cfg.TRUST_PROXY) app.set("trust proxy", cfg.TRUST_PROXY);

  app.use((req, res, next) => {
    const reqId = (req.headers["x-request-id"] as string) || crypto.randomUUID();
    req.headers["x-request-id"] = reqId;
    res.setHeader("X-Request-Id", reqId);
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://unpkg.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:", "blob:", "https://*.tile.openstreetmap.org"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    }),
  );
  app.use(cors({ origin: cfg.corsOrigins, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  const redisClient = cfg.REDIS_URL ? new Redis(cfg.REDIS_URL) : null;
  // One store per limiter: with a shared one every API call would count towards the 10 sign-ins a minute.
  const storeFor = (limiter: string) =>
    redisClient
      ? new RedisStore({
          prefix: `rl:${limiter}:`,
          // @ts-expect-error - ioredis call signature
          sendCommand: (...args: string[]) => redisClient.call(...args),
        })
      : undefined;

  // API answers are per-user and change on every save: never let a browser or CDN reuse one
  // (test report 14 Dec: lists showed old rows until a full reload). Routes that serve files set their own header.
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  /** Per visitor, and 20 times that per connecting address, so that made-up visitor addresses don't lift the limit. */
  const limits = (name: string, perMinute: number) =>
    express.Router().use(
      rateLimit({ store: storeFor(name), ...limitHandler, windowMs: 60_000, limit: perMinute }),
      rateLimit({
        store: storeFor(`${name}-connection`), ...limitHandler, windowMs: 60_000, limit: perMinute * VISITORS_PER_CONNECTION,
        standardHeaders: false, keyGenerator: connectedFrom(cfg.TRUST_PROXY),
      }),
    );
  app.use("/api", limits("api", cfg.RATE_LIMIT_PER_MINUTE));
  // Stricter for credential endpoints (login / register).
  const authLimiter = limits("auth", cfg.AUTH_RATE_LIMIT_PER_MINUTE);

  const v1 = express.Router();
  v1.use(loadSession());
  v1.use(restrictPrivilegedIps(cfg));
  v1.use(csrfGuard(cfg));
  v1.use(passwordChangeGate());
  v1.use(cityGuard());
  v1.use("/system", healthRoutes());
  v1.use("/auth", authRoutes(cfg, authLimiter));
  v1.use("/clients", clientRoutes());
  v1.use("/vendors", vendorRoutes(cfg, authLimiter));
  v1.use("/consents", consentRoutes());
  v1.use("/audit-logs", auditRoutes());
  v1.use("/admin/audit-logs", auditRoutes());
  v1.use("/inventory", inventoryRoutes(cfg));
  v1.use("/public", publicRoutes(cfg));
  v1.use("/holds", holdRoutes(cfg));
  v1.use("/availability-requests", availabilityRequestRoutes());
  v1.use("/leads", leadRoutes());
  v1.use("/shortlists", shortlistRoutes());
  v1.use("/files", fileRoutes(cfg));
  v1.use("/admin/vendors", adminVendorRoutes());
  v1.use("/admin/cities", adminCityRoutes());
  v1.use("/cities", publicCityRoutes());
  v1.use("/management", managementRoutes());
  v1.use("/admin", employeeRoutes(cfg));
  v1.use("/", staffRoutes());
  v1.use("/tasks", taskRoutes(cfg));
  v1.use("/daily-reports", dailyReportRoutes());
  v1.use("/crm", crmRoutes(cfg));
  v1.use("/all-clears", allClearRoutes(cfg));
  v1.use("/admin/monitoring-inspections", monitoringAdminRoutes(cfg));
  v1.use("/", verificationRoutes());
  v1.use("/admin/official-partners", officialPartnerAdminRoutes());
  v1.use("/official-partners", officialPartnerVendorRoutes(cfg));
  v1.use("/admin/service-work-orders", serviceWorkOrderAdminRoutes(cfg));
  v1.use("/creatives", creativeRoutes(cfg));
  v1.use("/service-catalogue", serviceCatalogueRoutes());
  v1.use("/rate-cards", rateCardRoutes());
  v1.use("/media-rates", mediaRateRoutes());
  v1.use("/campaign-stages", campaignStageRoutes());
  v1.use("/agreements", agreementRoutes());
  v1.use("/support", supportRoutes(cfg));
  v1.use("/my-day", myDayRoutes());
  v1.use("/surveys", surveyRoutes(cfg));
  v1.use("/training", trainingRoutes(cfg));
  v1.use("/vendor-activation", vendorActivationRoutes());
  v1.use("/asset-ownership", assetOwnershipRoutes(cfg));
  v1.use("/admin", adminUserRoutes(cfg));
  v1.use("/admin", adminSystemRoutes(cfg));
  v1.use("/admin/verifications", adminVerificationRoutes(cfg));
  v1.use("/admin", adminInventoryRoutes(cfg));
  v1.use("/admin", adminLeadRoutes());
  v1.use("/admin", adminTowerRoutes(cfg));
  v1.use("/admin/settings", settingsRoutes());
  v1.use("/admin/locations", adminLocationRoutes());
  v1.use("/admin/jobs", jobRoutes());
  v1.use("/geo", publicLocationRoutes());
  v1.use("/", dealRoutes());
  v1.use("/", executionRoutes(cfg));
  v1.use("/finance", financeRoutes(cfg));
  v1.use("/", ownFinanceRoutes());
  v1.use("/reports", reportRoutes(cfg));
  v1.use("/", notificationRoutes());
  v1.use("/partner", partnerRoutes(cfg));
  v1.use("/referrals", referralRoutes(cfg));
  v1.use("/wallet", walletRoutes());

  app.use("/api/v1", v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
