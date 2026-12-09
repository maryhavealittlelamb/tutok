import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";

// These tests need a real PostgreSQL. Point TEST_DATABASE_URL at an empty database you don't mind wiping.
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

after(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query("truncate users restart identity cascade");
});

// A supertest agent keeps cookies between requests, like a browser.
async function signedIn(username = "maxsienne") {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({ username, password: "correct horse" });
  assert.equal(res.status, 201);
  return agent;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("register, read profile, log out, log back in", async () => {
  const agent = await signedIn();
  let me = await agent.get("/api/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.user.username, "maxsienne");
  assert.equal(me.body.user.dailyGoalMinutes, 240);

  await agent.post("/api/auth/logout").expect(204);
  await agent.get("/api/me").expect(401);

  await agent.post("/api/auth/login").send({ username: "MAXSIENNE", password: "correct horse" }).expect(200);
  me = await agent.get("/api/me");
  assert.equal(me.status, 200);
});

test("rejects bad credentials and duplicate usernames", async () => {
  await signedIn("maxsienne");
  const dup = await request(app).post("/api/auth/register").send({ username: "Maxsienne", password: "another long one" });
  assert.equal(dup.status, 409);

  const short = await request(app).post("/api/auth/register").send({ username: "bob", password: "short" });
  assert.equal(short.status, 400);

  const wrong = await request(app).post("/api/auth/login").send({ username: "maxsienne", password: "nope nope nope" });
  assert.equal(wrong.status, 401);
  const ghost = await request(app).post("/api/auth/login").send({ username: "nobody", password: "whatever long" });
  assert.equal(ghost.status, 401);
});

test("protected routes need a login", async () => {
  for (const p of ["/api/me", "/api/subjects", "/api/timer", "/api/sessions?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z"]) {
    const res = await request(app).get(p);
    assert.equal(res.status, 401, p);
  }
});

test("daily goal can be changed within limits", async () => {
  const agent = await signedIn();
  const ok = await agent.patch("/api/me").send({ dailyGoalMinutes: 150 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.dailyGoalMinutes, 150);
  await agent.patch("/api/me").send({ dailyGoalMinutes: 5 }).expect(400);
  await agent.patch("/api/me").send({ dailyGoalMinutes: 5000 }).expect(400);
});

test("subjects: create, color, rename, duplicate, delete", async () => {
  const agent = await signedIn();
  assert.deepEqual((await agent.get("/api/subjects")).body.subjects, []);

  const made = await agent.post("/api/subjects").send({ name: "  Java Programming ", color: "c2" });
  assert.equal(made.status, 201);
  assert.equal(made.body.subject.name, "Java Programming");
  assert.equal(made.body.subject.color, "c2");
  const id = made.body.subject.id;

  const custom = await agent.post("/api/subjects").send({ name: "Networking", color: "#12ab9f" });
  assert.equal(custom.body.subject.color, "#12ab9f");

  await agent.post("/api/subjects").send({ name: "java programming" }).expect(409);
  await agent.post("/api/subjects").send({ name: "Bad", color: "red" }).expect(400);
  await agent.post("/api/subjects").send({ name: "" }).expect(400);

  const patched = await agent.patch(`/api/subjects/${id}`).send({ color: "c5" });
  assert.equal(patched.body.subject.color, "c5");
  assert.equal(patched.body.subject.name, "Java Programming");

  await agent.delete(`/api/subjects/${id}`).expect(204);
  await agent.delete(`/api/subjects/${id}`).expect(404);
  assert.equal((await agent.get("/api/subjects")).body.subjects.length, 1);
});

test("users can't see or change each other's subjects", async () => {
  const a = await signedIn("alice");
  const b = await signedIn("bobby");
  const made = await a.post("/api/subjects").send({ name: "Private" });
  const id = made.body.subject.id;
  assert.deepEqual((await b.get("/api/subjects")).body.subjects, []);
  await b.patch(`/api/subjects/${id}`).send({ name: "Mine now" }).expect(404);
  await b.delete(`/api/subjects/${id}`).expect(404);
  await b.post("/api/timer/start").send({ subjectId: id }).expect(404);
});

test("timer: start, pause, resume, finish saves a session", async () => {
  const agent = await signedIn();
  const subj = (await agent.post("/api/subjects").send({ name: "Networking", color: "c1" })).body.subject;

  let t = await agent.get("/api/timer");
  assert.equal(t.body.timer, null);

  t = await agent.post("/api/timer/start").send({ subjectId: subj.id });
  assert.equal(t.status, 200);
  assert.equal(t.body.timer.subjectName, "Networking");
  assert.ok(t.body.timer.runningSince);
  assert.ok(t.body.serverNow);
  await agent.post("/api/timer/start").send({ subjectId: subj.id }).expect(409);

  await sleep(700);
  t = await agent.post("/api/timer/pause");
  assert.equal(t.body.timer.runningSince, null);
  const first = t.body.timer.accumulatedMs;
  assert.ok(first >= 600 && first < 2500, `accumulated ${first}`);
  await agent.post("/api/timer/pause").expect(409);

  await sleep(300); // paused time must not count
  t = await agent.post("/api/timer/start");
  assert.equal(t.body.timer.accumulatedMs, first);
  assert.ok(t.body.timer.runningSince);

  await sleep(700);
  const done = await agent.post("/api/timer/finish");
  assert.equal(done.status, 200);
  const s = done.body.session;
  assert.equal(s.subjectName, "Networking");
  assert.equal(s.subjectColor, "c1");
  assert.ok(s.durationMs >= 1300 && s.durationMs < 3500, `duration ${s.durationMs}`);

  assert.equal((await agent.get("/api/timer")).body.timer, null);
  await agent.post("/api/timer/finish").expect(404);

  const from = new Date(Date.now() - 3600e3).toISOString();
  const to = new Date(Date.now() + 3600e3).toISOString();
  const list = await agent.get("/api/sessions").query({ from, to });
  assert.equal(list.body.sessions.length, 1);
  assert.equal(list.body.sessions[0].id, s.id);
});

test("sessions keep their subject name after the subject is deleted", async () => {
  const agent = await signedIn();
  const subj = (await agent.post("/api/subjects").send({ name: "Algorithms", color: "#abcdef" })).body.subject;
  await agent.post("/api/timer/start").send({ subjectId: subj.id });
  await sleep(1100);
  await agent.post("/api/timer/finish").expect(200);
  await agent.delete(`/api/subjects/${subj.id}`).expect(204);

  const from = new Date(Date.now() - 3600e3).toISOString();
  const to = new Date(Date.now() + 3600e3).toISOString();
  const { sessions } = (await agent.get("/api/sessions").query({ from, to })).body;
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].subjectName, "Algorithms");
  assert.equal(sessions[0].subjectColor, "#abcdef");
  assert.equal(sessions[0].subjectId, null);
});

test("sessions shorter than a second are not saved; no-subject sessions are General", async () => {
  const agent = await signedIn();
  await agent.post("/api/timer/start").send({});
  const quick = await agent.post("/api/timer/finish");
  assert.equal(quick.status, 200);
  assert.equal(quick.body.session, null);

  await agent.post("/api/timer/start").send({});
  await sleep(1100);
  const done = await agent.post("/api/timer/finish");
  assert.equal(done.body.session.subjectName, "General");
});

test("sessions: date range validation and delete", async () => {
  const agent = await signedIn();
  await agent.get("/api/sessions").expect(400);
  await agent.get("/api/sessions").query({ from: "yesterday", to: "today" }).expect(400);
  await agent.get("/api/sessions").query({ from: "2026-05-01T00:00:00Z", to: "2026-04-01T00:00:00Z" }).expect(400);
  await agent.get("/api/sessions").query({ from: "2020-01-01T00:00:00Z", to: "2026-01-01T00:00:00Z" }).expect(400);

  await agent.post("/api/timer/start").send({});
  await sleep(1100);
  const id = (await agent.post("/api/timer/finish")).body.session.id;
  await agent.delete(`/api/sessions/${id}`).expect(204);
  await agent.delete(`/api/sessions/${id}`).expect(404);
});

test("invalid JSON and unknown API routes return JSON errors", async () => {
  const res = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{oops");
  assert.equal(res.status, 400);
  assert.equal(res.body.error, "Invalid JSON");
  const nf = await request(app).get("/api/nope");
  assert.equal(nf.status, 404);
});

test("renaming or recoloring a subject also updates its history and the open timer", async () => {
  const agent = await signedIn();
  const subj = (await agent.post("/api/subjects").send({ name: "Java", color: "c0" })).body.subject;
  await agent.post("/api/subjects").send({ name: "Networking" });

  await agent.post("/api/timer/start").send({ subjectId: subj.id });
  await sleep(1100);
  await agent.post("/api/timer/finish").expect(200);
  await agent.post("/api/timer/start").send({ subjectId: subj.id }); // an open session too

  const clash = await agent.patch(`/api/subjects/${subj.id}`).send({ name: "networking" });
  assert.equal(clash.status, 409);

  const patched = await agent.patch(`/api/subjects/${subj.id}`).send({ name: "Java 2", color: "#112233" });
  assert.equal(patched.status, 200);

  const from = new Date(Date.now() - 3600e3).toISOString();
  const to = new Date(Date.now() + 3600e3).toISOString();
  const { sessions } = (await agent.get("/api/sessions").query({ from, to })).body;
  assert.equal(sessions[0].subjectName, "Java 2");
  assert.equal(sessions[0].subjectColor, "#112233");
  const { timer } = (await agent.get("/api/timer")).body;
  assert.equal(timer.subjectName, "Java 2");
  assert.equal(timer.subjectColor, "#112233");
});
