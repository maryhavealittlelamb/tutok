import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";
import { checkGoals } from "../src/lib/goalNotifier.js";

const url = process.env.TEST_DATABASE_URL || "postgres://tutok:tutok@localhost:5432/tutok_test";
const here = path.dirname(fileURLToPath(import.meta.url));
const schema = fs.readFileSync(path.resolve(here, "../db/schema.sql"), "utf8");
const config = { isProd: false, jwtSecret: "test-secret", tokenDays: 7, rateLimit: false, trustProxy: false, clientDist: null, appUrl: "http://x" };

let pool, app, sent, failWith;
const push = {
  enabled: true,
  publicKey: "PUBLIC",
  send: async (sub, payload) => {
    if (failWith) throw Object.assign(new Error("gone"), { statusCode: failWith });
    sent.push({ endpoint: sub.endpoint, payload });
  },
};
const sub = (n = 1) => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: "p".repeat(20), auth: "a".repeat(16) } });

before(async () => {
  pool = createPool(url);
  await pool.query(schema);
  app = createApp({ pool, config, push, mailer: { enabled: false, send: async () => {} } });
});
after(() => pool.end());
beforeEach(async () => {
  sent = [];
  failWith = null;
  await pool.query("truncate users restart identity cascade");
});

async function signedIn(username = "maxsienne") {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ username, password: "correct horse" });
  return agent;
}

// Puts the user in a state like "goal 30m, 29m already studied today, timer running for `runningSec` seconds".
async function setup(agent, { finishedMin = 29, accumulatedMs = 0, runningSec = 0, goal = 30 } = {}) {
  const me = (await agent.get("/api/me")).body.user;
  await agent.patch("/api/me").send({ dailyGoalMinutes: goal });
  if (finishedMin) {
    await pool.query(
      `insert into sessions (user_id, subject_name, started_at, ended_at, duration_ms)
       values ($1, 'Java', now() - interval '3 minutes', now() - interval '2 minutes', $2)`,
      [me.id, finishedMin * 60000],
    );
  }
  await pool.query(
    `insert into timers (user_id, subject_name, session_start, running_since, accumulated_ms)
     values ($1, 'Java', now() - make_interval(secs => $2), now() - make_interval(secs => $2), $3)`,
    [me.id, runningSec, accumulatedMs],
  );
  return me;
}

test("options say whether push is available and give the public key", async () => {
  const agent = await signedIn();
  assert.deepEqual((await agent.get("/api/push/options")).body, { enabled: true, publicKey: "PUBLIC" });
  const off = createApp({ pool, config, push: { enabled: false, publicKey: null, send: async () => {} }, mailer: { enabled: false, send: async () => {} } });
  const other = request.agent(off);
  await other.post("/api/auth/login").send({ username: "maxsienne", password: "correct horse" });
  assert.deepEqual((await other.get("/api/push/options")).body, { enabled: false, publicKey: null });
  assert.equal((await other.post("/api/push/subscribe").send({ subscription: sub(), tz: "UTC" })).status, 503);
});

test("subscribing needs login, validates input, and is idempotent per device", async () => {
  assert.equal((await request(app).post("/api/push/subscribe").send({ subscription: sub() })).status, 401);
  const agent = await signedIn();
  assert.equal((await agent.post("/api/push/subscribe").send({ subscription: { endpoint: "http://insecure.example/1", keys: sub().keys } })).status, 400);
  assert.equal((await agent.post("/api/push/subscribe").send({ subscription: sub(), tz: "Not/AZone" })).status, 400);
  assert.equal((await agent.post("/api/push/subscribe").send({ subscription: sub(), tz: "Asia/Manila" })).status, 201);
  assert.equal((await agent.post("/api/push/subscribe").send({ subscription: sub(), tz: "Asia/Manila" })).status, 201);
  assert.equal((await pool.query("select 1 from push_subscriptions")).rowCount, 1);
  assert.equal((await agent.post("/api/push/unsubscribe").send({ endpoint: sub().endpoint })).status, 204);
  assert.equal((await pool.query("select 1 from push_subscriptions")).rowCount, 0);
});

test("a device can't be unsubscribed by another account, and keeps at most 10 devices", async () => {
  const a = await signedIn("alice");
  const b = await signedIn("bobby");
  await a.post("/api/push/subscribe").send({ subscription: sub(1), tz: "UTC" });
  await b.post("/api/push/unsubscribe").send({ endpoint: sub(1).endpoint });
  assert.equal((await pool.query("select 1 from push_subscriptions")).rowCount, 1);
  for (let i = 2; i <= 13; i++) await a.post("/api/push/subscribe").send({ subscription: sub(i), tz: "UTC" });
  assert.equal((await pool.query("select 1 from push_subscriptions")).rowCount, 10);
});

test("the goal notification is sent once, when a running timer crosses the goal", async () => {
  const agent = await signedIn();
  await agent.post("/api/push/subscribe").send({ subscription: sub(1), tz: "Asia/Manila" });
  await agent.post("/api/push/subscribe").send({ subscription: sub(2), tz: "Asia/Manila" });
  await setup(agent, { finishedMin: 29, runningSec: 30 });
  assert.equal(await checkGoals({ pool, push }), 0, "29m30s of 30m: not yet");
  assert.equal(sent.length, 0);

  await pool.query("update timers set running_since = now() - interval '90 seconds'");
  assert.equal(await checkGoals({ pool, push }), 1);
  assert.equal(sent.length, 2, "sent to both devices");
  assert.equal(sent[0].payload.title, "Daily goal reached");
  assert.match(sent[0].payload.body, /30m/);

  assert.equal(await checkGoals({ pool, push }), 0, "never twice in a day");
  assert.equal(sent.length, 2);
});

test("no notification for a goal that was already passed, a paused timer, or a user without devices", async () => {
  const agent = await signedIn();
  await agent.post("/api/push/subscribe").send({ subscription: sub(), tz: "UTC" });
  await setup(agent, { finishedMin: 40, runningSec: 120 }); // already past 30m before this stretch
  assert.equal(await checkGoals({ pool, push }), 0);

  await pool.query("update timers set running_since = null, accumulated_ms = 0");
  await pool.query("delete from sessions");
  await pool.query("update users set daily_goal_minutes = 30");
  await pool.query("update timers set accumulated_ms = 31 * 60000");
  assert.equal(await checkGoals({ pool, push }), 0, "paused timers don't cross anything");

  const lone = await signedIn("loner");
  await setup(lone, { finishedMin: 29, runningSec: 120 });
  assert.equal(await checkGoals({ pool, push }), 0, "no subscribed device, nothing to send");
  assert.equal(sent.length, 0);
});

test("accumulated time from earlier in the session counts toward the goal", async () => {
  const agent = await signedIn();
  await agent.post("/api/push/subscribe").send({ subscription: sub(), tz: "UTC" });
  await setup(agent, { finishedMin: 0, accumulatedMs: 29 * 60000, runningSec: 90 });
  assert.equal(await checkGoals({ pool, push }), 1);
});

test("devices that report 404 or 410 are forgotten", async () => {
  const agent = await signedIn();
  await agent.post("/api/push/subscribe").send({ subscription: sub(), tz: "UTC" });
  await setup(agent, { finishedMin: 29, runningSec: 120 });
  failWith = 410;
  await checkGoals({ pool, push });
  assert.equal((await pool.query("select 1 from push_subscriptions")).rowCount, 0);
});

test("the test message goes only to your own subscribed device and is rate limited", async () => {
  const a = await signedIn("alice");
  const b = await signedIn("bobby");
  await a.post("/api/push/subscribe").send({ subscription: sub(1), tz: "UTC" });
  assert.equal((await b.post("/api/push/test").send({ endpoint: sub(1).endpoint })).status, 404);
  assert.equal((await a.post("/api/push/test").send({ endpoint: sub(1).endpoint })).status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.title, "Tutok test");
  assert.equal((await a.post("/api/push/test").send({ endpoint: sub(1).endpoint })).status, 429);
});
