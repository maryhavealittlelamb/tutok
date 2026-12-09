import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";
import { computeStreaks } from "../src/routes/stats.js";

const url = process.env.TEST_DATABASE_URL || "postgres://tutok:tutok@localhost:5432/tutok_test";
const here = path.dirname(fileURLToPath(import.meta.url));
const schema = fs.readFileSync(path.resolve(here, "../db/schema.sql"), "utf8");
const config = { isProd: false, jwtSecret: "test-secret", tokenDays: 7, rateLimit: false, trustProxy: false, clientDist: null };
const TZ = "Asia/Manila";

let pool, app;
before(async () => {
  pool = createPool(url);
  await pool.query(schema);
  app = createApp({ pool, config });
});
after(async () => {
  await pool.end();
});
beforeEach(async () => {
  await pool.query("truncate users restart identity cascade");
});

async function signedIn(username = "maxsienne") {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({ username, password: "correct horse" });
  assert.equal(res.status, 201);
  return { agent, id: res.body.user.id };
}

// Adds a finished session that started at noon (in TZ) `daysAgo` days ago and lasted `minutes`.
async function addSession(userId, daysAgo, minutes, name = "Java", color = "c0") {
  await pool.query(
    `with s as (select ((date_trunc('day', now() at time zone $6) - make_interval(days => $4)) + interval '12 hours') at time zone $6 as t)
     insert into sessions (user_id, subject_name, subject_color, started_at, ended_at, duration_ms)
     select $1, $2, $3, t, t + ($5::int * interval '1 minute'), $5::int * 60000 from s`,
    [userId, name, color, daysAgo, minutes, TZ],
  );
}

test("computeStreaks: current, longest, and the grace period for today", () => {
  const today = "2026-12-09";
  assert.deepEqual(computeStreaks([], today), { current: 0, longest: 0 });
  // Studied today and the two days before.
  assert.deepEqual(computeStreaks(["2026-12-07", "2026-12-08", "2026-12-09"], today), { current: 3, longest: 3 });
  // Nothing yet today: the streak from yesterday is still alive.
  assert.deepEqual(computeStreaks(["2026-12-07", "2026-12-08"], today), { current: 2, longest: 2 });
  // Missed yesterday: the streak is gone, but the best run is remembered.
  assert.deepEqual(computeStreaks(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-07"], today), { current: 0, longest: 3 });
  // Only yesterday and older gaps.
  assert.deepEqual(computeStreaks(["2026-12-06", "2026-12-08"], today), { current: 1, longest: 1 });
  // Duplicates and month boundaries.
  assert.deepEqual(computeStreaks(["2026-11-30", "2026-12-01", "2026-12-01", "2026-12-02"], "2026-12-02"), { current: 3, longest: 3 });
});

test("stats: needs a login and validates input", async () => {
  await request(app).get("/api/stats").expect(401);
  const { agent } = await signedIn();
  await agent.get("/api/stats").query({ days: 0 }).expect(400);
  await agent.get("/api/stats").query({ days: 400 }).expect(400);
  await agent.get("/api/stats").query({ days: "abc" }).expect(400);
  await agent.get("/api/stats").query({ tz: "Not/AZone" }).expect(400);
});

test("stats: a new account has empty, zeroed numbers", async () => {
  const { agent } = await signedIn();
  const res = await agent.get("/api/stats").query({ days: 7, tz: TZ });
  assert.equal(res.status, 200);
  assert.equal(res.body.daily.length, 7);
  assert.ok(res.body.daily.every((d) => d.totalMs === 0));
  assert.equal(res.body.daily[6].date, res.body.today);
  assert.equal(res.body.totals.totalMs, 0);
  assert.equal(res.body.totals.bestDay, null);
  assert.deepEqual([res.body.streak.current, res.body.streak.longest], [0, 0]);
  assert.deepEqual(res.body.bySubject, []);
});

test("stats: daily totals, subjects, totals and streak", async () => {
  const { agent, id } = await signedIn();
  await addSession(id, 0, 30, "Java", "c0"); // today
  await addSession(id, 0, 15, "Networking", "c1"); // today, second session
  await addSession(id, 1, 30, "Java", "c0");
  await addSession(id, 2, 30, "Java", "c0");
  await addSession(id, 4, 30, "Java", "c0"); // 3 days ago was skipped
  await addSession(id, 5, 5, "Java", "c0"); // under the 10 minute streak minimum
  await addSession(id, 6, 15, "Algorithms", "c2");

  const { body } = await agent.get("/api/stats").query({ days: 7, tz: TZ });
  const mins = body.daily.map((d) => d.totalMs / 60000);
  // Oldest first: 6 days ago ... today.
  assert.deepEqual(mins, [15, 5, 30, 0, 30, 30, 45]);
  assert.equal(body.daily[6].sessions, 2);

  assert.equal(body.totals.totalMs / 60000, 155);
  assert.equal(body.totals.sessions, 7);
  assert.equal(body.totals.activeDays, 6);
  assert.equal(body.totals.bestDay.totalMs / 60000, 45);
  assert.equal(body.totals.bestDay.date, body.today);
  assert.equal(body.totals.averagePerDayMs, Math.round((155 * 60000) / 7));

  assert.deepEqual(body.bySubject.map((s) => [s.name, s.totalMs / 60000]), [
    ["Java", 125],
    ["Algorithms", 15],
    ["Networking", 15],
  ]);

  // Days with at least 10 minutes: today, 1, 2 (streak of 3), 4, and 6. The 5 minute day doesn't count.
  assert.equal(body.streak.current, 3);
  assert.equal(body.streak.longest, 3);
  assert.equal(body.streak.todayCounts, true);
  assert.equal(body.streak.minMinutes, 10);

  // A shorter window only counts what it covers, but the streak still looks at all history.
  const short = (await agent.get("/api/stats").query({ days: 3, tz: TZ })).body;
  assert.equal(short.daily.length, 3);
  assert.equal(short.totals.totalMs / 60000, 30 + 30 + 45);
  assert.equal(short.streak.current, 3);
});

test("stats: streak survives a day you haven't studied yet; other users' sessions are not counted", async () => {
  const { agent, id } = await signedIn("alice");
  const other = await signedIn("bobby");
  await addSession(id, 1, 20);
  await addSession(id, 2, 20);
  await addSession(other.id, 0, 120);

  const { body } = await agent.get("/api/stats").query({ days: 7, tz: TZ });
  assert.equal(body.streak.current, 2); // not studied today yet, still alive
  assert.equal(body.streak.todayCounts, false);
  assert.equal(body.totals.totalMs / 60000, 40);

  // A day that missed the minimum ends the streak.
  const third = await signedIn("carol");
  await addSession(third.id, 1, 5);
  const c = (await third.agent.get("/api/stats").query({ days: 7, tz: TZ })).body;
  assert.equal(c.streak.current, 0);
});
