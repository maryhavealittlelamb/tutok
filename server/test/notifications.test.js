import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";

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

async function signedIn(username) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ username, password: "correct horse" });
  return agent;
}
const bell = async (agent) => (await agent.get("/api/notifications")).body;

test("bell: a friend request, then accepting it, notifies each person", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  assert.deepEqual(await bell(a), { unread: 0, notifications: [] });

  await a.post("/api/friends/requests").send({ username: "jules" }).expect(201);
  let jb = await bell(b);
  assert.equal(jb.unread, 1);
  assert.equal(jb.notifications[0].text, "maxsienne sent you a friend request");
  assert.equal(jb.notifications[0].type, "friend_request");
  assert.equal(jb.notifications[0].page, "friends");
  assert.equal(jb.notifications[0].read, false);
  assert.equal((await bell(a)).unread, 0, "the sender isn't notified");

  const rid = (await b.get("/api/friends")).body.incoming[0].requestId;
  await b.post(`/api/friends/requests/${rid}/accept`).expect(204);
  jb = await bell(b);
  assert.equal(jb.unread, 0, "accepting marks the request as read");
  const ma = await bell(a);
  assert.equal(ma.unread, 1);
  assert.equal(ma.notifications[0].text, "jules accepted your friend request");
});

test("bell: asking someone who already asked you makes you friends and tells them", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  await a.post("/api/friends/requests").send({ username: "jules" });
  await b.post("/api/friends/requests").send({ username: "maxsienne" }).expect(200);
  const ma = await bell(a);
  assert.equal(ma.notifications[0].text, "jules accepted your friend request");
  assert.equal((await bell(b)).unread, 0, "their own pending request notice is read");
});

test("bell: a cancelled or declined request disappears", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  await a.post("/api/friends/requests").send({ username: "jules" });
  const rid = (await a.get("/api/friends")).body.outgoing[0].requestId;
  await a.delete(`/api/friends/requests/${rid}`).expect(204);
  assert.deepEqual(await bell(b), { unread: 0, notifications: [] });
});

test("bell: the group owner hears about new members, once", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  const g = (await a.post("/api/groups").send({ name: "Finals crew" })).body.group;
  await b.post("/api/groups/join").send({ code: g.inviteCode }).expect(200);
  await b.post("/api/groups/join").send({ code: g.inviteCode }).expect(200); // again: nothing new
  const ma = await bell(a);
  assert.equal(ma.notifications.length, 1);
  assert.equal(ma.notifications[0].text, "jules joined Finals crew");
  assert.equal(ma.notifications[0].page, "groups");
  assert.deepEqual(ma.notifications[0].actor.avatar, { icon: null, color: "c0" });
  assert.equal((await bell(b)).unread, 0);
});

test("bell: mark all read, clear, privacy, and a cap of 50", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  await a.post("/api/friends/requests").send({ username: "jules" });
  assert.equal((await bell(b)).unread, 1);
  await b.post("/api/notifications/read").expect(204);
  const after = await bell(b);
  assert.equal(after.unread, 0);
  assert.equal(after.notifications.length, 1);
  assert.equal(after.notifications[0].read, true);
  assert.equal((await bell(a)).notifications.length, 0, "private to each person");
  await b.delete("/api/notifications").expect(204);
  assert.equal((await bell(b)).notifications.length, 0);
  await request(app).get("/api/notifications").expect(401);

  const jid = (await pool.query("select id from users where username = 'jules'")).rows[0].id;
  const aid = (await pool.query("select id from users where username = 'maxsienne'")).rows[0].id;
  await pool.query("insert into notifications (user_id, type, actor_id) select $1, 'friend_request', $2 from generate_series(1, 60)", [jid, aid]);
  await a.delete("/api/friends/jules").catch(() => {});
  const { notify } = await import("../src/lib/notify.js");
  await notify({ pool, push: null }, { userId: jid, type: "friend_accepted", actorId: aid });
  assert.equal((await pool.query("select count(*)::int n from notifications where user_id = $1", [jid])).rows[0].n, 50);
});

test("bell: with push set up, the person's devices get the message too", async () => {
  const sent = [];
  const pushApp = createApp({ pool, config, push: { enabled: true, publicKey: "k", send: async (sub, payload) => sent.push({ sub, payload }) } });
  const a = request.agent(pushApp);
  const b = request.agent(pushApp);
  await a.post("/api/auth/register").send({ username: "maxsienne", password: "correct horse" });
  await b.post("/api/auth/register").send({ username: "jules", password: "correct horse" });
  const jid = (await pool.query("select id from users where username = 'jules'")).rows[0].id;
  await pool.query("insert into push_subscriptions (user_id, endpoint, p256dh, auth, tz) values ($1, 'https://push.example/1', 'p256dhp256dh', 'authauthauth', 'UTC')", [jid]);
  await a.post("/api/friends/requests").send({ username: "jules" }).expect(201);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.body, "maxsienne sent you a friend request");
  assert.equal(sent[0].payload.url, "/#friends");
});
