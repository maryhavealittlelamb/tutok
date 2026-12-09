import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../src/config.js";
import { createPool } from "../src/db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.resolve(here, "../db/schema.sql"), "utf8");

const pool = createPool(config.databaseUrl, config.databaseSsl);
try {
  await pool.query(sql);
  console.log("Database is up to date.");
} catch (err) {
  console.error("Migration failed:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
