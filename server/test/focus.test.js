import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";
import { applyAwayPauses } from "../src/lib/focus.js";

const url = process.env.TEST_DATABASE_URL || "postgres://tutok:tutok@localhost:5432/tutok_test";
const here = path.dirname(fileURLToPath(import.meta.url));
const schema = fs.readFileSync(path.resolve(here, "../db/schema.sql"), "utf8");
const config = { isProd: false, jwtSecret: "test-secret", tokenDays: 7, rateLimit: false, trustProxy: false, clientDist: null };

let pool, app;
before(async () => {
  pool = createPool(url);
  await pool.query(schema);
  app = createApp({ pool, config });
});
after(() => pool.end());
beforeEach(() => pool.query("truncate users restart identity cascade"));

async function signedIn(username = "maxsienne") {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ username, password: "correct horse" });
  return agent;
}
const secondsAgo = (n) => `now() - interval '${n} seconds'`;
// Pretends the timer started `ran` seconds ago and the user left `gone` seconds ago.
async function shift(ran, gone) {
  await pool.query(`update timers set session_start = ${secondsAgo(ran)}, running_since = ${secondsAgo(ran)}, left_at = ${gone == null ? "null" : secondsAgo(gone)}`);
}

test("focus settings default to off and can be changed one at a time", async () => {
  const a = await signedIn();
  const me = (await a.get("/api/me")).body.user;
  assert.equal(me.focusMode, false);
  assert.equal(me.focusPauseSeconds, 30);
  const on = await a.patch("/api/me").send({ focusMode: true });
  assert.equal(on.body.user.focusMode, true);
  assert.equal(on.body.user.dailyGoalMinutes, 240, "goal untouched");
  assert.equal((await a.patch("/api/me").send({ focusPauseSeconds: 60 })).body.user.focusPauseSeconds, 60);
  assert.equal((await a.patch("/api/me").send({ focusPauseSeconds: 45 })).status, 400);
  assert.equal((await a.patch("/api/me").send({})).status, 400);
  assert.equal((await a.patch("/api/me").send({ dailyGoalMinutes: 90 })).body.user.focusMode, true, "focus untouched");
});

test("leaving does nothing unless focus mode is on and the timer is running", async () => {
  const a = await signedIn();
  await a.post("/api/timer/start").send({});
  await a.post("/api/timer/leave");
  assert.equal((await pool.query("select left_at from timers")).rows[0].left_at, null, "focus mode off");
  await a.patch("/api/me").send({ focusMode: true });
  await a.post("/api/timer/pause");
  await a.post("/api/timer/leave");
  assert.equal((await pool.query("select left_at from timers")).rows[0].left_at, null, "paused timer");
});

test("a short trip is ignored, a longer one is counted with the time away", async () => {
  const a = await signedIn();
  await a.patch("/api/me").send({ focusMode: true, focusPauseSeconds: 0 });
  await a.post("/api/timer/start").send({});
  await a.post("/api/timer/leave");
  const quick = await a.post("/api/timer/return");
  assert.equal(quick.body.away, null);
  assert.equal(quick.body.timer.leaves, 0);

  await a.post("/api/timer/leave");
  await pool.query(`update timers set left_at = ${secondsAgo(20)}`);
  const back = await a.post("/api/timer/return");
  assert.equal(back.body.away.autoPaused, false);
  assert.ok(back.body.away.ms >= 20000 && back.body.away.ms < 22000);
  assert.equal(back.body.timer.leaves, 1);
  assert.ok(back.body.timer.runningSince, "pause limit 0 means never pause");
  assert.equal((await pool.query("select left_at from timers")).rows[0].left_at, null);

  assert.equal((await a.post("/api/timer/return")).body.away, null, "returning twice counts once");
});

test("staying away past the limit pauses the timer as of the limit, not as of your return", async () => {
  const a = await signedIn();
  await a.patch("/api/me").send({ focusMode: true, focusPauseSeconds: 30 });
  await a.post("/api/timer/start").send({});
  await shift(600, 120); // ran 10 min, left 2 min ago: should have stopped 90 s after the 8 min mark
  const back = await a.post("/api/timer/return");
  assert.equal(back.body.away.autoPaused, true);
  assert.equal(back.body.away.pauseSeconds, 30);
  const t = back.body.timer;
  assert.equal(t.runningSince, null);
  // 600 - 120 = 480 s of studying before leaving, plus 30 s of grace.
  assert.ok(Math.abs(t.accumulatedMs - 510000) < 2000, `accumulated ${t.accumulatedMs}`);
  assert.equal(t.leaves, 1);
  assert.ok(t.awayMs >= 120000);
  const resumed = await a.post("/api/timer/start").send({});
  assert.ok(resumed.body.timer.runningSince, "you can resume afterwards");
  assert.equal(resumed.body.timer.leaves, 1, "counts carry over within the session");
});

test("the sweeper pauses timers whose owner never came back", async () => {
  const a = await signedIn();
  const b = await signedIn("other");
  await a.patch("/api/me").send({ focusMode: true, focusPauseSeconds: 15 });
  await a.post("/api/timer/start").send({});
  await b.post("/api/timer/start").send({});
  await pool.query(`update timers set running_since = ${secondsAgo(300)}, session_start = ${secondsAgo(300)}`);
  await pool.query(`update timers set left_at = ${secondsAgo(100)} where user_id = 1`);
  await pool.query(`update timers set left_at = ${secondsAgo(100)} where user_id = 2`); // focus mode off for this one
  assert.equal(await applyAwayPauses(pool), 1);
  const rows = (await pool.query("select user_id, running_since, accumulated_ms from timers order by user_id")).rows;
  assert.equal(rows[0].running_since, null);
  assert.ok(Math.abs(rows[0].accumulated_ms - 215000) < 2000, "300 - 100 + 15 seconds");
  assert.ok(rows[1].running_since, "someone without focus mode is never paused");
  const status = await a.get("/api/timer");
  assert.equal(status.body.timer.runningSince, null);
});

test("a manual pause, resume or finish clears the away marker", async () => {
  const a = await signedIn();
  await a.patch("/api/me").send({ focusMode: true, focusPauseSeconds: 0 });
  await a.post("/api/timer/start").send({});
  await a.post("/api/timer/leave");
  await a.post("/api/timer/pause");
  assert.equal((await pool.query("select left_at from timers")).rows[0].left_at, null);
  await a.post("/api/timer/start").send({});
  assert.equal((await pool.query("select left_at from timers")).rows[0].left_at, null);
});

test("finishing saves leaves and away time on the session, and stats add them up", async () => {
  const a = await signedIn();
  await a.patch("/api/me").send({ focusMode: true, focusPauseSeconds: 0 });
  await a.post("/api/timer/start").send({});
  await shift(120, 40);
  await a.post("/api/timer/return");
  await a.post("/api/timer/leave");
  await pool.query(`update timers set left_at = ${secondsAgo(10)}`);
  await a.post("/api/timer/return");
  const done = await a.post("/api/timer/finish");
  assert.equal(done.body.session.leaves, 2);
  assert.ok(done.body.session.awayMs >= 50000);
  const stats = await a.get("/api/stats?days=7&tz=UTC");
  assert.equal(stats.body.totals.leaves, 2);
  assert.ok(stats.body.totals.awayMs >= 50000);
});
