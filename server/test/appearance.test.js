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

test("new accounts start with initials, the Tutok accent and the system mode", async () => {
  const a = await signedIn("maxsienne");
  const me = (await a.get("/api/me")).body.user;
  assert.deepEqual(me.avatar, { icon: null, color: "c0" });
  assert.equal(me.themeMode, "system");
  assert.equal(me.themeAccent, "tutok");
});

test("avatar and theme can be changed one at a time and the rest stays", async () => {
  const a = await signedIn("maxsienne");
  await a.patch("/api/me").send({ dailyGoalMinutes: 90 });
  let me = (await a.patch("/api/me").send({ avatarIcon: "rocket", avatarColor: "c3" })).body.user;
  assert.deepEqual(me.avatar, { icon: "rocket", color: "c3" });
  me = (await a.patch("/api/me").send({ themeMode: "dark", themeAccent: "grape" })).body.user;
  assert.equal(me.themeMode, "dark");
  assert.equal(me.themeAccent, "grape");
  assert.deepEqual(me.avatar, { icon: "rocket", color: "c3" }, "avatar untouched");
  assert.equal(me.dailyGoalMinutes, 90, "goal untouched");
  me = (await a.patch("/api/me").send({ avatarIcon: null })).body.user;
  assert.deepEqual(me.avatar, { icon: null, color: "c3" }, "null goes back to initials");
  assert.equal((await a.get("/api/me")).body.user.themeAccent, "grape", "saved on the server");
});

test("avatar and theme choices outside the lists are refused", async () => {
  const a = await signedIn("maxsienne");
  for (const body of [{ avatarIcon: "skull" }, { avatarColor: "#ff0000" }, { themeMode: "neon" }, { themeAccent: "<b>" }, {}]) {
    assert.equal((await a.patch("/api/me").send(body)).status, 400, JSON.stringify(body));
  }
});

test("friends, groups and leaderboards show each person's avatar", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  await b.patch("/api/me").send({ avatarIcon: "leaf", avatarColor: "c5" });
  await a.post("/api/friends/requests").send({ username: "jules" });
  const incoming = (await b.get("/api/friends")).body.incoming[0];
  assert.equal(incoming.username, "maxsienne");
  assert.deepEqual(incoming.avatar, { icon: null, color: "c0" });
  await b.post(`/api/friends/requests/${incoming.requestId}/accept`).expect(204);
  const friends = (await a.get("/api/friends")).body.friends;
  assert.deepEqual(friends[0].avatar, { icon: "leaf", color: "c5" });

  const rows = (await a.get("/api/friends/leaderboard").query({ from: new Date(Date.now() - 3600e3).toISOString(), to: new Date(Date.now() + 3600e3).toISOString() })).body.leaderboard;
  const jules = rows.find((r) => r.username === "jules");
  assert.deepEqual(jules.avatar, { icon: "leaf", color: "c5" });

  const group = (await a.post("/api/groups").send({ name: "Study crew" })).body.group;
  await b.post("/api/groups/join").send({ code: group.inviteCode });
  const detail = await a.get(`/api/groups/${group.id}`);
  const members = detail.body.members;
  assert.deepEqual(members.find((m) => m.username === "jules").avatar, { icon: "leaf", color: "c5" });
});
