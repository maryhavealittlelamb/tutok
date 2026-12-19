import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env") });

const isProd = process.env.NODE_ENV === "production";

if (isProd && process.env.SMTP_HOST && !process.env.APP_URL) {
  throw new Error("APP_URL must be set when SMTP_HOST is set, for example https://tutok.example.com");
}

if (isProd && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production. See .env.example.");
}

export const config = {
  isProd,
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL || "postgres://tutok:tutok@localhost:5432/tutok",
  // Set DATABASE_SSL=true (or "verify") for hosted databases that require an encrypted connection.
  databaseSsl: process.env.DATABASE_SSL === "verify" ? "verify" : process.env.DATABASE_SSL === "true",
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret-change-me",
  tokenDays: 7,
  rateLimit: true,
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || true : false,
  // Where reset links point. Required in production when email is set up (links must not depend on the request's Host header).
  appUrl: (process.env.APP_URL || "http://localhost:5173").replace(/\/+$/, ""),
  // Email for password reset. Without SMTP_HOST, links are printed in the server console (development only).
  smtp: process.env.SMTP_HOST
    ? {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === "true", // true for port 465
        user: process.env.SMTP_USER || undefined,
        pass: process.env.SMTP_PASS || undefined,
      }
    : null,
  mailFrom: process.env.MAIL_FROM || "Tutok <no-reply@localhost>",
  // Push notifications (optional). Generate keys with: npm run vapid
  push: process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
    ? {
        publicKey: process.env.VAPID_PUBLIC_KEY,
        privateKey: process.env.VAPID_PRIVATE_KEY,
        subject: process.env.VAPID_SUBJECT || process.env.APP_URL || "mailto:admin@localhost",
      }
    : null,
  // The one account that can set an idea's status and hide posts on the feedback board.
  adminUsername: (process.env.ADMIN_USERNAME || "").trim().toLowerCase(),
  // The built React app. Served by Express only in production.
  clientDist: isProd ? path.resolve(here, "../../client/dist") : null,
};
