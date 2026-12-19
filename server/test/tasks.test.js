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
const range = { from: "2026-12-01", to: "2026-12-31" };

test("planner: add, list in order, tick off, move, clear time and subject, delete", async () => {
  const a = await signedIn("maxsienne");
  const subj = (await a.post("/api/subjects").send({ name: "Networking", color: "c2" })).body.subject;
  const late = (await a.post("/api/tasks").send({ day: "2026-12-20", title: "  Subnetting drills ", time: "19:30", subjectId: subj.id })).body.task;
  assert.equal(late.title, "Subnetting drills");
  assert.equal(late.time, "19:30");
  assert.deepEqual(late.subject, { id: subj.id, name: "Networking", color: "c2" });
  assert.equal(late.done, false);
  await a.post("/api/tasks").send({ day: "2026-12-20", title: "Read chapter 4", time: "08:00" }).expect(201);
  await a.post("/api/tasks").send({ day: "2026-12-20", title: "No time set" }).expect(201);
  await a.post("/api/tasks").send({ day: "2027-01-02", title: "Next month" }).expect(201);

  const list = (await a.get("/api/tasks").query(range)).body.tasks;
  assert.deepEqual(list.map((t) => t.title), ["Read chapter 4", "Subnetting drills", "No time set"], "by time, untimed last, other month left out");
  assert.equal(list[0].day, "2026-12-20");

  const ticked = (await a.patch(`/api/tasks/${late.id}`).send({ done: true })).body.task;
  assert.equal(ticked.done, true);
  assert.equal(ticked.title, "Subnetting drills", "other fields untouched");
  const moved = (await a.patch(`/api/tasks/${late.id}`).send({ day: "2026-12-22", time: null, subjectId: null })).body.task;
  assert.equal(moved.day, "2026-12-22");
  assert.equal(moved.time, null);
  assert.equal(moved.subject, null);

  await a.delete(`/api/tasks/${late.id}`).expect(204);
  await a.delete(`/api/tasks/${late.id}`).expect(404);
  assert.equal((await a.get("/api/tasks").query(range)).body.tasks.length, 2);
});

test("planner: deleting a subject keeps the task; renaming shows on the task", async () => {
  const a = await signedIn("maxsienne");
  const subj = (await a.post("/api/subjects").send({ name: "Jva", color: "c1" })).body.subject;
  await a.post("/api/tasks").send({ day: "2026-12-20", title: "Lab", subjectId: subj.id });
  await a.patch(`/api/subjects/${subj.id}`).send({ name: "Java" });
  assert.equal((await a.get("/api/tasks").query(range)).body.tasks[0].subject.name, "Java");
  await a.delete(`/api/subjects/${subj.id}`).expect(204);
  const t = (await a.get("/api/tasks").query(range)).body.tasks;
  assert.equal(t.length, 1);
  assert.equal(t[0].subject, null);
});

test("planner: bad input is refused and tasks are private", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  for (const body of [{ day: "2026-13-40", title: "x" }, { day: "12/20/2026", title: "x" }, { day: "2026-12-20", title: "  " }, { day: "2026-12-20", title: "x".repeat(121) }, { day: "2026-12-20", title: "x", time: "25:00" }, { title: "x" }]) {
    assert.equal((await a.post("/api/tasks").send(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await a.get("/api/tasks").query({ from: "2026-01-01", to: "2026-12-31" })).status, 400, "range too long");
  assert.equal((await a.get("/api/tasks").query({ from: "2026-12-05", to: "2026-12-01" })).status, 400, "backwards range");
  assert.equal((await a.get("/api/tasks")).status, 400, "range required");

  const bSubj = (await b.post("/api/subjects").send({ name: "Theirs" })).body.subject;
  await a.post("/api/tasks").send({ day: "2026-12-20", title: "x", subjectId: bSubj.id }).expect(404);
  const mine = (await a.post("/api/tasks").send({ day: "2026-12-20", title: "mine" })).body.task;
  await b.patch(`/api/tasks/${mine.id}`).send({ done: true }).expect(404);
  await b.delete(`/api/tasks/${mine.id}`).expect(404);
  assert.equal((await b.get("/api/tasks").query(range)).body.tasks.length, 0);
  await request(app).get("/api/tasks").query(range).expect(401);
});

test("planner: at most 50 tasks per day", async () => {
  const a = await signedIn("maxsienne");
  await pool.query("insert into tasks (user_id, day, title) select (select id from users limit 1), '2026-12-20', 't' || g from generate_series(1, 50) g");
  await a.post("/api/tasks").send({ day: "2026-12-20", title: "one too many" }).expect(400);
  await a.post("/api/tasks").send({ day: "2026-12-21", title: "other day is fine" }).expect(201);
});
