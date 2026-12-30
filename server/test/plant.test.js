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
const MIN = 60000;
// Adds a finished session after the plant was planted.
async function addSession(username, { minutes, leaves = 0, awayMinutes = 0 }) {
  const uid = (await pool.query("select id from users where username = $1", [username])).rows[0].id;
  const start = new Date(Date.now() + 1000 * (await pool.query("select count(*)::int n from sessions")).rows[0].n);
  await pool.query(
    "insert into sessions (user_id, subject_name, started_at, ended_at, duration_ms, leaves, away_ms) values ($1, 'Java', $2, $3, $4, $5, $6)",
    [uid, start, new Date(start.getTime() + minutes * MIN), minutes * MIN, leaves, awayMinutes * MIN],
  );
}

test("plant: none at first, then plant one and rename or restyle it", async () => {
  const a = await signedIn("maxsienne");
  const first = (await a.get("/api/plant")).body;
  assert.equal(first.plant, null);
  assert.deepEqual(first.kinds, ["flower", "bonsai", "cactus", "sunflower", "fern"]);

  const p = (await a.post("/api/plant").send({ kind: "bonsai", name: "  Mochi " })).body.plant;
  assert.equal(p.kind, "bonsai");
  assert.equal(p.name, "Mochi");
  assert.equal(p.stage, 0);
  assert.equal(p.health, 100);
  assert.equal(p.status, "thriving");
  assert.equal(p.dead, false);
  assert.equal(p.nextStageMinutes, 20);

  await a.post("/api/plant").send({ kind: "fern", name: "Second" }).expect(409);
  const changed = (await a.patch("/api/plant").send({ kind: "cactus" })).body.plant;
  assert.equal(changed.kind, "cactus");
  assert.equal(changed.name, "Mochi", "name untouched");
  assert.equal((await a.patch("/api/plant").send({ name: "Spike" })).body.plant.name, "Spike");
});

test("plant: studying makes it grow through the stages", async () => {
  const a = await signedIn("maxsienne");
  await a.post("/api/plant").send({ kind: "flower", name: "Daisy" });
  await addSession("maxsienne", { minutes: 30 });
  let p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.growthMinutes, 30);
  assert.equal(p.stage, 1);
  assert.equal(p.nextStageMinutes, 60);
  await addSession("maxsienne", { minutes: 60 });
  p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.growthMinutes, 90);
  assert.equal(p.stage, 2);
  for (let i = 0; i < 4; i++) await addSession("maxsienne", { minutes: 300 });
  p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.stage, 5);
  assert.equal(p.nextStageMinutes, null, "fully grown");
});

test("plant: study from before planting doesn't count", async () => {
  const a = await signedIn("maxsienne");
  await pool.query("insert into sessions (user_id, subject_name, started_at, ended_at, duration_ms) select id, 'Old', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', 3600000 from users");
  await a.post("/api/plant").send({ kind: "fern", name: "Fresh" });
  assert.equal((await a.get("/api/plant")).body.plant.growthMinutes, 0);
});

test("plant: leaving Tutok hurts it, good sessions heal it, and it can die", async () => {
  const a = await signedIn("maxsienne");
  await a.post("/api/plant").send({ kind: "flower", name: "Daisy" });
  await addSession("maxsienne", { minutes: 10, leaves: 2, awayMinutes: 5 }); // -8 -5 = 87
  let p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.health, 87);
  assert.equal(p.status, "thirsty");
  await addSession("maxsienne", { minutes: 30 }); // a good session: +8
  p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.health, 95);
  assert.equal(p.status, "thriving");

  await addSession("maxsienne", { minutes: 20, leaves: 8, awayMinutes: 5 }); // -32 -5 = 40
  p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.dead, true);
  assert.equal(p.status, "dead");
  assert.equal(p.health, 0);
  assert.ok(p.diedAt);
  const grown = p.growthMinutes;
  await addSession("maxsienne", { minutes: 100 });
  assert.equal((await a.get("/api/plant")).body.plant.growthMinutes, grown, "a dead plant stops growing");

  // Start again with a different plant. (The test's sessions were dated a few seconds ahead; move them into the past.)
  await pool.query("update plants set planted_at = planted_at - interval '2 days'");
  await pool.query("update sessions set started_at = started_at - interval '1 day', ended_at = ended_at - interval '1 day'");
  const next = (await a.post("/api/plant").send({ kind: "sunflower", name: "Sunny" })).body.plant;
  assert.equal(next.health, 100);
  assert.equal(next.growthMinutes, 0);
  assert.equal(next.kind, "sunflower");
  const rows = (await pool.query("select count(*)::int n, count(ended_at)::int ended from plants")).rows[0];
  assert.deepEqual(rows, { n: 2, ended: 1 }, "the old plant is kept as history");
});

test("plant: the timer that is running now already counts", async () => {
  const a = await signedIn("maxsienne");
  await a.post("/api/plant").send({ kind: "flower", name: "Daisy" });
  const uid = (await pool.query("select id from users")).rows[0].id;
  await pool.query("insert into timers (user_id, subject_id, subject_name, session_start, accumulated_ms, leaves, away_ms) values ($1, null, 'Java', now(), $2, 3, 0) on conflict (user_id) do update set accumulated_ms = $2, leaves = 3", [uid, 22 * MIN]);
  const p = (await a.get("/api/plant")).body.plant;
  assert.equal(p.growthMinutes, 22);
  assert.equal(p.health, 76, "3 leaves = -24, and 22 minutes is not yet a good session");
});

test("plant: bad input is refused, plants are private, and login is needed", async () => {
  const a = await signedIn("maxsienne");
  const b = await signedIn("jules");
  for (const body of [{ kind: "rose", name: "x" }, { kind: "flower", name: "  " }, { kind: "flower", name: "x".repeat(31) }, { name: "no kind" }]) {
    assert.equal((await a.post("/api/plant").send(body)).status, 400, JSON.stringify(body));
  }
  await a.patch("/api/plant").send({ name: "x" }).expect(404);
  await a.post("/api/plant").send({ kind: "flower", name: "Mine" });
  assert.equal((await b.get("/api/plant")).body.plant, null);
  await a.patch("/api/plant").send({}).expect(400);
  await request(app).get("/api/plant").expect(401);
});