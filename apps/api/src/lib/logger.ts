import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info"),
  redact: {
    paths: [
      "req.headers.cookie",
      "req.headers.authorization",
      "password",
      "passwordHash",
      "accountNo",
      "accountNoEnc",
      "pan",
      "secret",
      "twoFactorSecret",
      // The same keys one level down (e.g. a logged object or error that carries a user or a body).
      "*.password",
      "*.passwordHash",
      "*.token",
      "*.accountNo",
      "*.accountNoEnc",
      "*.pan",
      "*.secret",
      "*.twoFactorSecret",
      "req.body.password",
    ],
    remove: true,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
