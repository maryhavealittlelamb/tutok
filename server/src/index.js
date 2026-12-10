import { config } from "./config.js";
import { createPool } from "./db.js";
import { createApp } from "./app.js";
import { createPush } from "./lib/push.js";
import { startGoalNotifier } from "./lib/goalNotifier.js";
import { startFocusSweeper } from "./lib/focus.js";

const pool = createPool(config.databaseUrl, config.databaseSsl);

try {
  await pool.query("select 1");
} catch (err) {
  console.error(`Can't reach the database (${err.code || err.message}).`);
  console.error("Is PostgreSQL running, and is DATABASE_URL in .env correct? See the README.");
  process.exit(1);
}

const push = createPush(config);
const app = createApp({ pool, config, push });
startGoalNotifier({ pool, push });
startFocusSweeper({ pool });
const server = app.listen(config.port, () => {
  console.log(`Tutok server listening on http://localhost:${config.port}`);
});

function shutdown() {
  server.close(() => pool.end().then(() => process.exit(0)));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
