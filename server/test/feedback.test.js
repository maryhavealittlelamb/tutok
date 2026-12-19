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
const config = {  adminUsername: "maxsienne", isProd: false, jwtSecret: "test-secret", tokenDays: 7, rateLimit: false, trustProxy: false, clientDist: null };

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
const board = async (agent, sort = "top") => (await agent.get("/api/feedback").query({ sort })).body;

test("feedback: post, own vote, other people vote, sorted by votes", async () => {
  const admin = await signedIn("maxsienne");
  const a = await signedIn("jules");
  const b = await signedIn("kai");
  const first = (await a.post("/api/feedback").send({ category: "idea", body: "  Dark mode schedule  " })).body.item;
  assert.equal(first.body, "Dark mode schedule");
  assert.equal(first.votes, 1);
  assert.equal(first.voted, true);
  assert.equal(first.mine, true);
  assert.equal(first.status, "open");
  const second = (await b.post("/api/feedback").send({ category: "bug", body: "Timer tab title is stuck" })).body.item;

  await a.post(`/api/feedback/${second.id}/vote`).expect(200);
  await admin.post(`/api/feedback/${second.id}/vote`).expect(200);
  await admin.post(`/api/feedback/${second.id}/vote`).expect(200); // voting twice counts once
  let top = (await board(a)).items;
  assert.deepEqual(top.map((i) => [i.id, i.votes]), [[second.id, 3], [first.id, 1]]);
  assert.equal(top[0].voted, true);
  assert.equal(top[0].mine, false);
  assert.equal(top[0].author.username, "kai");

  await a.delete(`/api/feedback/${second.id}/vote`).expect(200);
  assert.equal((await board(a)).items[0].votes, 2);
  const newest = (await board(a, "new")).items;
  assert.equal(newest[0].id, second.id);
});

test("feedback: only the admin changes status or hides; hidden posts disappear for others", async () => {
  const admin = await signedIn("maxsienne");
  const a = await signedIn("jules");
  const item = (await a.post("/api/feedback").send({ body: "Add a pomodoro mode" })).body.item;
  assert.equal(item.category, "idea", "idea is the default");
  assert.equal((await board(a)).admin, false);
  assert.equal((await board(admin)).admin, true);
  await a.patch(`/api/feedback/${item.id}`).send({ status: "done" }).expect(403);

  const planned = (await admin.patch(`/api/feedback/${item.id}`).send({ status: "planned" })).body.item;
  assert.equal(planned.status, "planned");
  assert.equal((await board(a)).items[0].status, "planned");

  await admin.patch(`/api/feedback/${item.id}`).send({ hidden: true }).expect(200);
  assert.equal((await board(a)).items.length, 0, "hidden for others");
  const seen = (await board(admin)).items;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].hidden, true, "the admin still sees it");
  await a.post(`/api/feedback/${item.id}/vote`).expect(404);
  await admin.patch(`/api/feedback/${item.id}`).send({}).expect(400);
  await admin.patch(`/api/feedback/${item.id}`).send({ status: "nope" }).expect(400);
});

test("feedback: no admin is set means nobody is admin", async () => {
  const open = createApp({ pool, config: { ...config, adminUsername: "" } });
  const a = request.agent(open);
  await a.post("/api/auth/register").send({ username: "maxsienne", password: "correct horse" });
  assert.equal((await a.get("/api/feedback")).body.admin, false);
});

test("feedback: validation, a daily limit, deleting your own, and login required", async () => {
  const admin = await signedIn("maxsienne");
  const a = await signedIn("jules");
  const b = await signedIn("kai");
  for (const body of [{ body: "ab" }, { body: "x".repeat(501) }, { body: "   " }, { category: "spam", body: "hello there" }, {}]) {
    assert.equal((await a.post("/api/feedback").send(body)).status, 400, JSON.stringify(body));
  }
  const mine = (await a.post("/api/feedback").send({ body: "My idea here" })).body.item;
  await b.delete(`/api/feedback/${mine.id}`).expect(404);
  await a.delete(`/api/feedback/${mine.id}`).expect(204);
  const other = (await b.post("/api/feedback").send({ body: "Kai's idea" })).body.item;
  await admin.delete(`/api/feedback/${other.id}`).expect(204);
  assert.equal((await board(a)).items.length, 0);

  for (let i = 0; i < 5; i++) await a.post("/api/feedback").send({ body: `idea number ${i}` }).expect(201);
  await a.post("/api/feedback").send({ body: "one too many" }).expect(429);
  await request(app).get("/api/feedback").expect(401);
});
