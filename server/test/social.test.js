import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";

// Needs a real PostgreSQL. See README: this wipes the tables of TEST_DATABASE_URL.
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

async function signedIn(username) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({ username, password: "correct horse" });
  assert.equal(res.status, 201);
  return agent;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hourAround = () => ({
  from: new Date(Date.now() - 3600e3).toISOString(),
  to: new Date(Date.now() + 3600e3).toISOString(),
});

// Makes two accounts into friends and returns both agents.
async function friendsPair(a = "alice", b = "bobby") {
  const A = await signedIn(a);
  const B = await signedIn(b);
  await A.post("/api/friends/requests").send({ username: b }).expect(201);
  const { incoming } = (await B.get("/api/friends")).body;
  await B.post(`/api/friends/requests/${incoming[0].requestId}/accept`).expect(204);
  return { A, B };
}

test("friends and groups need a login", async () => {
  for (const p of ["/api/friends", "/api/friends/leaderboard", "/api/groups", "/api/groups/1"]) {
    assert.equal((await request(app).get(p)).status, 401, p);
  }
});

test("friend request: send, see it, accept, unfriend", async () => {
  const A = await signedIn("alice");
  const B = await signedIn("bobby");

  const sent = await A.post("/api/friends/requests").send({ username: "BOBBY" });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.status, "pending");
  assert.equal(sent.body.user.username, "bobby");

  const a1 = (await A.get("/api/friends")).body;
  assert.equal(a1.outgoing.length, 1);
  assert.equal(a1.friends.length, 0);
  const b1 = (await B.get("/api/friends")).body;
  assert.equal(b1.incoming.length, 1);
  assert.equal(b1.incoming[0].username, "alice");

  // The sender can't accept their own request, and can't send it twice.
  await A.post(`/api/friends/requests/${a1.outgoing[0].requestId}/accept`).expect(404);
  await A.post("/api/friends/requests").send({ username: "bobby" }).expect(409);

  await B.post(`/api/friends/requests/${b1.incoming[0].requestId}/accept`).expect(204);
  await B.post(`/api/friends/requests/${b1.incoming[0].requestId}/accept`).expect(404);
  assert.deepEqual((await A.get("/api/friends")).body.friends.map((f) => f.username), ["bobby"]);
  assert.deepEqual((await B.get("/api/friends")).body.friends.map((f) => f.username), ["alice"]);
  await B.post("/api/friends/requests").send({ username: "alice" }).expect(409); // already friends

  const aliceId = (await B.get("/api/friends")).body.friends[0].id;
  await B.delete(`/api/friends/${aliceId}`).expect(204);
  await B.delete(`/api/friends/${aliceId}`).expect(404);
  assert.equal((await A.get("/api/friends")).body.friends.length, 0);
});

test("friend request: bad input, and mutual requests become friends", async () => {
  const A = await signedIn("alice");
  const B = await signedIn("bobby");
  await A.post("/api/friends/requests").send({ username: "nobody" }).expect(404);
  await A.post("/api/friends/requests").send({ username: "Alice" }).expect(400);
  await A.post("/api/friends/requests").send({ username: "" }).expect(400);

  await A.post("/api/friends/requests").send({ username: "bobby" }).expect(201);
  const back = await B.post("/api/friends/requests").send({ username: "alice" });
  assert.equal(back.status, 200);
  assert.equal(back.body.status, "accepted");
  assert.equal((await A.get("/api/friends")).body.friends.length, 1);
});

test("friend request: decline and cancel", async () => {
  const A = await signedIn("alice");
  const B = await signedIn("bobby");
  const C = await signedIn("carol");
  await A.post("/api/friends/requests").send({ username: "bobby" }).expect(201);
  await A.post("/api/friends/requests").send({ username: "carol" }).expect(201);

  const bobIn = (await B.get("/api/friends")).body.incoming[0];
  await B.delete(`/api/friends/requests/${bobIn.requestId}`).expect(204); // decline
  const carolOut = (await A.get("/api/friends")).body.outgoing.find((o) => o.username === "carol");
  await A.delete(`/api/friends/requests/${carolOut.requestId}`).expect(204); // cancel

  for (const agent of [A, B, C]) {
    const r = (await agent.get("/api/friends")).body;
    assert.equal(r.friends.length + r.incoming.length + r.outgoing.length, 0);
  }
  // A stranger can't touch someone else's request.
  await A.post("/api/friends/requests").send({ username: "bobby" }).expect(201);
  const id = (await B.get("/api/friends")).body.incoming[0].requestId;
  await C.delete(`/api/friends/requests/${id}`).expect(404);
});

test("friends leaderboard: only you and friends, with live status and no private details", async () => {
  const { A, B } = await friendsPair("alice", "bobby");
  const C = await signedIn("carol"); // a stranger
  await C.post("/api/timer/start").send({});

  // Bobby finishes a session; Alice has a timer running.
  const subj = (await B.post("/api/subjects").send({ name: "Secret subject" })).body.subject;
  await B.post("/api/timer/start").send({ subjectId: subj.id });
  await sleep(1100);
  await B.post("/api/timer/finish").expect(200);
  await A.post("/api/timer/start").send({});

  const board = (await A.get("/api/friends/leaderboard").query(hourAround())).body.leaderboard;
  assert.deepEqual(board.map((r) => r.username).sort(), ["alice", "bobby"]); // not carol
  const alice = board.find((r) => r.username === "alice");
  const bob = board.find((r) => r.username === "bobby");
  assert.equal(alice.isMe, true);
  assert.equal(alice.status, "studying");
  assert.equal(bob.isMe, false);
  assert.equal(bob.status, "idle");
  assert.ok(bob.totalMs >= 1000, `bob total ${bob.totalMs}`);
  assert.ok(alice.totalMs >= 0);
  assert.ok(board[0].totalMs >= board[1].totalMs);

  // Only coarse data is shared.
  const keys = Object.keys(bob).sort();
  assert.deepEqual(keys, ["avatar", "isMe", "rank", "status", "totalMs", "userId", "username"]);
  assert.ok(!JSON.stringify(board).includes("Secret subject"));

  // Bobby sees the same two people from his side.
  const bobsBoard = (await B.get("/api/friends/leaderboard").query(hourAround())).body.leaderboard;
  assert.deepEqual(bobsBoard.map((r) => r.username).sort(), ["alice", "bobby"]);

  // A range in the past has no study time, but the live status still shows.
  const past = (
    await A.get("/api/friends/leaderboard").query({ from: "2020-01-01T00:00:00Z", to: "2020-01-02T00:00:00Z" })
  ).body.leaderboard;
  assert.ok(past.every((r) => r.totalMs === 0));
  assert.equal(past.find((r) => r.username === "alice").status, "studying");
});

test("leaderboard: equal totals share a rank; paused shows as paused; range is validated", async () => {
  const { A, B } = await friendsPair("alice", "bobby");
  const tied = (await A.get("/api/friends/leaderboard").query(hourAround())).body.leaderboard;
  assert.deepEqual(tied.map((r) => r.rank), [1, 1]);

  await B.post("/api/timer/start").send({});
  await B.post("/api/timer/pause").expect(200);
  const board = (await A.get("/api/friends/leaderboard").query(hourAround())).body.leaderboard;
  assert.equal(board.find((r) => r.username === "bobby").status, "paused");

  await A.get("/api/friends/leaderboard").expect(400);
  await A.get("/api/friends/leaderboard").query({ from: "2020-01-01T00:00:00Z", to: "2026-01-01T00:00:00Z" }).expect(400);
});

test("groups: create, join by code, leaderboard, leave, kick, delete", async () => {
  const A = await signedIn("alice");
  const B = await signedIn("bobby");
  const C = await signedIn("carol");

  const made = await A.post("/api/groups").send({ name: "  Finals crew " });
  assert.equal(made.status, 201);
  const g = made.body.group;
  assert.equal(g.name, "Finals crew");
  assert.equal(g.isOwner, true);
  assert.equal(g.memberCount, 1);
  assert.match(g.inviteCode, /^[A-HJKMNP-Z2-9]{8}$/);
  await A.post("/api/groups").send({ name: "" }).expect(400);

  // Joining accepts lowercase and spaces or dashes in the code.
  const messy = `${g.inviteCode.slice(0, 4)}-${g.inviteCode.slice(4)}`.toLowerCase();
  const joined = await B.post("/api/groups/join").send({ code: messy });
  assert.equal(joined.status, 200);
  assert.equal(joined.body.group.memberCount, 2);
  assert.equal(joined.body.group.isOwner, false);
  const again = await B.post("/api/groups/join").send({ code: g.inviteCode });
  assert.equal(again.body.group.memberCount, 2); // joining twice changes nothing
  await C.post("/api/groups/join").send({ code: "NOPE1234" }).expect(404);

  // Non-members can't see anything about the group.
  await C.get(`/api/groups/${g.id}`).expect(404);
  await C.get(`/api/groups/${g.id}/leaderboard`).query(hourAround()).expect(404);
  assert.deepEqual((await C.get("/api/groups")).body.groups, []);

  const detail = (await B.get(`/api/groups/${g.id}`)).body;
  assert.deepEqual(detail.members.map((m) => m.username), ["alice", "bobby"]);
  assert.equal(detail.members[0].isOwner, true);

  await B.post("/api/timer/start").send({});
  const board = (await A.get(`/api/groups/${g.id}/leaderboard`).query(hourAround())).body.leaderboard;
  assert.deepEqual(board.map((r) => r.username).sort(), ["alice", "bobby"]);
  assert.equal(board.find((r) => r.username === "bobby").status, "studying");

  // Owners can't leave; members can; only the owner can delete or remove people.
  await A.post(`/api/groups/${g.id}/leave`).expect(400);
  await B.post(`/api/groups/${g.id}/leave`).expect(204);
  await B.get(`/api/groups/${g.id}`).expect(404);
  await B.post("/api/groups/join").send({ code: g.inviteCode }).expect(200);
  await B.delete(`/api/groups/${g.id}`).expect(403);
  await B.delete(`/api/groups/${g.id}/members/1`).expect(403);

  const bobId = detail.members[1].id;
  await A.delete(`/api/groups/${g.id}/members/${bobId}`).expect(204);
  await A.delete(`/api/groups/${g.id}/members/${bobId}`).expect(404);
  await A.delete(`/api/groups/${g.id}/members/${detail.members[0].id}`).expect(400); // not yourself
  await B.get(`/api/groups/${g.id}`).expect(404);

  await B.post("/api/groups/join").send({ code: g.inviteCode }).expect(200);
  await A.delete(`/api/groups/${g.id}`).expect(204);
  await B.get(`/api/groups/${g.id}`).expect(404);
  assert.deepEqual((await B.get("/api/groups")).body.groups, []);
});

test("groups: list shows only your groups with member counts", async () => {
  const A = await signedIn("alice");
  const B = await signedIn("bobby");
  const one = (await A.post("/api/groups").send({ name: "One" })).body.group;
  await A.post("/api/groups").send({ name: "Two" });
  await B.post("/api/groups/join").send({ code: one.inviteCode });

  const mine = (await A.get("/api/groups")).body.groups;
  assert.deepEqual(mine.map((g) => g.name).sort(), ["One", "Two"]);
  assert.equal(mine.find((g) => g.name === "One").memberCount, 2);
  const theirs = (await B.get("/api/groups")).body.groups;
  assert.deepEqual(theirs.map((g) => g.name), ["One"]);
  assert.equal(theirs[0].isOwner, false);
});

test("groups: the owner can rotate the invite code", async () => {
  const A = await signedIn("alice");
  const B = await signedIn("bobby");
  const C = await signedIn("carol");
  const g = (await A.post("/api/groups").send({ name: "Rotate me" })).body.group;
  await B.post("/api/groups/join").send({ code: g.inviteCode }).expect(200);

  await B.post(`/api/groups/${g.id}/invite-code`).expect(403); // members can't
  await C.post(`/api/groups/${g.id}/invite-code`).expect(404); // outsiders can't see it exists

  const rotated = await A.post(`/api/groups/${g.id}/invite-code`);
  assert.equal(rotated.status, 200);
  const fresh = rotated.body.group.inviteCode;
  assert.match(fresh, /^[A-HJKMNP-Z2-9]{8}$/);
  assert.notEqual(fresh, g.inviteCode);

  await C.post("/api/groups/join").send({ code: g.inviteCode }).expect(404); // old code is dead
  await C.post("/api/groups/join").send({ code: fresh }).expect(200);
  // Existing members stay, and see the new code.
  const seen = (await B.get(`/api/groups/${g.id}`)).body;
  assert.equal(seen.group.inviteCode, fresh);
  assert.equal(seen.members.length, 3);
});
