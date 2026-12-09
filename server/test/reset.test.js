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

const config = {
  isProd: false, jwtSecret: "test-secret", tokenDays: 7, rateLimit: false, trustProxy: false, clientDist: null,
  appUrl: "https://tutok.test",
};

let pool, app, outbox;
const mailer = { enabled: true, send: async (m) => outbox.push(m) };

before(async () => {
  pool = createPool(url);
  await pool.query(schema);
  app = createApp({ pool, config, mailer });
});
after(() => pool.end());
beforeEach(async () => {
  outbox = [];
  await pool.query("truncate users restart identity cascade");
});

const register = (body) => request(app).post("/api/auth/register").send({ password: "correct horse", ...body });
const tokenFrom = (mail) => mail.text.match(/#reset=([0-9a-f]+)/)[1];

test("email is optional at sign-up, is lowercased, and must be unique", async () => {
  assert.equal((await register({ username: "no_email" })).status, 201);
  assert.equal((await register({ username: "blank", email: "  " })).status, 201);
  const ok = await register({ username: "maxsienne", email: "Max@Example.com" });
  assert.equal(ok.body.user.email, "max@example.com");
  const dup = await register({ username: "other", email: "max@example.com" });
  assert.equal(dup.status, 409);
  assert.match(dup.body.error, /email/);
  assert.equal((await register({ username: "bad", email: "not-an-email" })).status, 400);
});

test("a reset email contains a link that sets a new password, logs in, and works only once", async () => {
  await register({ username: "maxsienne", email: "max@example.com" });
  const res = await request(app).post("/api/auth/forgot").send({ email: "MAX@example.com" });
  assert.equal(res.status, 200);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].to, "max@example.com");
  assert.match(outbox[0].text, /^.*https:\/\/tutok\.test\/#reset=/m);

  const token = tokenFrom(outbox[0]);
  const stored = await pool.query("select token_hash from password_resets");
  assert.notEqual(stored.rows[0].token_hash, token, "only a hash is stored");

  const agent = request.agent(app);
  const done = await agent.post("/api/auth/reset").send({ token, password: "a brand new one" });
  assert.equal(done.status, 200);
  assert.equal(done.body.user.username, "maxsienne");
  assert.equal((await agent.get("/api/me")).status, 200, "reset logs you in");

  assert.equal((await request(app).post("/api/auth/login").send({ username: "maxsienne", password: "correct horse" })).status, 401);
  assert.equal((await request(app).post("/api/auth/login").send({ username: "maxsienne", password: "a brand new one" })).status, 200);

  const again = await request(app).post("/api/auth/reset").send({ token, password: "another password" });
  assert.equal(again.status, 400);
  assert.match(again.body.error, /invalid or has expired/);
});

test("unknown emails get the same answer and no email is sent", async () => {
  await register({ username: "maxsienne", email: "max@example.com" });
  const res = await request(app).post("/api/auth/forgot").send({ email: "nobody@example.com" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(outbox.length, 0);
});

test("expired and made-up tokens are refused, and a weak password keeps the link usable", async () => {
  await register({ username: "maxsienne", email: "max@example.com" });
  await request(app).post("/api/auth/forgot").send({ email: "max@example.com" });
  const token = tokenFrom(outbox[0]);

  const weak = await request(app).post("/api/auth/reset").send({ token, password: "short" });
  assert.equal(weak.status, 400);
  assert.equal((await pool.query("select 1 from password_resets")).rowCount, 1, "link survives a rejected password");

  assert.equal((await request(app).post("/api/auth/reset").send({ token: "a".repeat(64), password: "long enough pw" })).status, 400);

  await pool.query("update password_resets set expires_at = now() - interval '1 second'");
  const late = await request(app).post("/api/auth/reset").send({ token, password: "long enough pw" });
  assert.equal(late.status, 400);
});

test("a new request replaces the old link, and requests within a minute don't send again", async () => {
  await register({ username: "maxsienne", email: "max@example.com" });
  await request(app).post("/api/auth/forgot").send({ email: "max@example.com" });
  await request(app).post("/api/auth/forgot").send({ email: "max@example.com" });
  assert.equal(outbox.length, 1, "second request within a minute is ignored");

  await pool.query("update password_resets set created_at = now() - interval '2 minutes'");
  await request(app).post("/api/auth/forgot").send({ email: "max@example.com" });
  assert.equal(outbox.length, 2);
  const old = await request(app).post("/api/auth/reset").send({ token: tokenFrom(outbox[0]), password: "long enough pw" });
  assert.equal(old.status, 400, "the older link no longer works");
  const fresh = await request(app).post("/api/auth/reset").send({ token: tokenFrom(outbox[1]), password: "long enough pw" });
  assert.equal(fresh.status, 200);
});

test("a send failure still gives the generic answer", async () => {
  const failing = createApp({ pool, config, mailer: { enabled: true, send: async () => { throw new Error("smtp down"); } } });
  await register({ username: "maxsienne", email: "max@example.com" });
  const res = await request(failing).post("/api/auth/forgot").send({ email: "max@example.com" });
  assert.equal(res.status, 200);
});

test("reset is reported as unavailable when the server has no email set up", async () => {
  const off = createApp({ pool, config, mailer: { enabled: false, send: async () => {} } });
  assert.deepEqual((await request(off).get("/api/auth/options")).body, { passwordReset: false });
  assert.equal((await request(off).post("/api/auth/forgot").send({ email: "max@example.com" })).status, 503);
  assert.deepEqual((await request(app).get("/api/auth/options")).body, { passwordReset: true });
});

test("changing or removing your email needs your password", async () => {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ username: "maxsienne", password: "correct horse" });
  assert.equal((await agent.get("/api/me")).body.user.email, null);

  assert.equal((await agent.put("/api/me/email").send({ email: "max@example.com", password: "wrong one" })).status, 403);
  const set = await agent.put("/api/me/email").send({ email: "Max@Example.com", password: "correct horse" });
  assert.equal(set.body.user.email, "max@example.com");

  await register({ username: "other" });
  const other = request.agent(app);
  await other.post("/api/auth/login").send({ username: "other", password: "correct horse" });
  const taken = await other.put("/api/me/email").send({ email: "max@example.com", password: "correct horse" });
  assert.equal(taken.status, 409);

  const removed = await agent.put("/api/me/email").send({ email: "", password: "correct horse" });
  assert.equal(removed.body.user.email, null);
  assert.equal((await request(app).put("/api/me/email").send({ email: "a@b.co", password: "x" })).status, 401);
});
