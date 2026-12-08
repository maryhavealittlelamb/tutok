import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env") });

const isProd = process.env.NODE_ENV === "production";

if (isProd && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production. See .env.example.");
}

export const config = {
  isProd,
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL || "postgres://tutok:tutok@localhost:5432/tutok",
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret-change-me",
  tokenDays: 7,
  rateLimit: true,
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || true : false,
  // The built React app. Served by Express only in production.
  clientDist: isProd ? path.resolve(here, "../../client/dist") : null,
};
