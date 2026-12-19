import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { rankUsers } from "../lib/leaderboard.js";
import { parseRange } from "../lib/range.js";
import { notify } from "../lib/notify.js";

const requestSchema = z.object({ username: z.string().trim().min(1, "Enter your friend's username").max(50) });
const idSchema = z.coerce.number().int().positive();

const PAIR = "((requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1))";

export async function friendIdsOf(pool, userId) {
  const { rows } = await pool.query(
    `select case when requester_id = $1 then addressee_id else requester_id end as id
     from friendships where status = 'accepted' and (requester_id = $1 or addressee_id = $1)`,
    [userId],
  );
  return rows.map((r) => r.id);
}

export function friendsRouter({ pool, config, push }) {
  const router = Router();

  // Your friends, plus requests waiting for you and requests you sent.
  router.get("/", async (req, res) => {
    const { rows } = await pool.query(
      `select f.id as request_id, f.status, f.requester_id, u.id as other_id, u.username, u.avatar_icon, u.avatar_color
       from friendships f
       join users u on u.id = case when f.requester_id = $1 then f.addressee_id else f.requester_id end
       where f.requester_id = $1 or f.addressee_id = $1
       order by lower(u.username)`,
      [req.userId],
    );
    const friends = [];
    const incoming = [];
    const outgoing = [];
    for (const r of rows) {
      const person = { id: r.other_id, username: r.username, avatar: { icon: r.avatar_icon ?? null, color: r.avatar_color ?? "c0" } };
      if (r.status === "accepted") friends.push(person);
      else if (r.requester_id === req.userId) outgoing.push({ requestId: r.request_id, ...person });
      else incoming.push({ requestId: r.request_id, ...person });
    }
    res.json({ friends, incoming, outgoing });
  });

  const requestLimiter = config.rateLimit
    ? rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 30,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "You're sending too many friend requests. Try again later." },
      })
    : (_req, _res, next) => next();

  // Sends a friend request by username. If that person already asked you, you become friends right away.
  router.post("/requests", requestLimiter, async (req, res) => {
    const { username } = parse(requestSchema, req.body);
    const found = await pool.query("select id, username, avatar_icon, avatar_color from users where lower(username) = lower($1)", [username]);
    const other = found.rows[0];
    if (!other) throw new HttpError(404, "No one has that username");
    if (other.id === req.userId) throw new HttpError(400, "That's your own username");

    const existing = await pool.query(`select * from friendships where ${PAIR}`, [req.userId, other.id]);
    const row = existing.rows[0];
    const person = { id: other.id, username: other.username, avatar: { icon: other.avatar_icon ?? null, color: other.avatar_color ?? "c0" } };
    if (row) {
      if (row.status === "accepted") throw new HttpError(409, `You and ${other.username} are already friends`);
      if (row.requester_id === req.userId) throw new HttpError(409, `You already sent ${other.username} a request`);
      await pool.query("update friendships set status = 'accepted' where id = $1", [row.id]);
      await pool.query("update notifications set read_at = now() where user_id = $1 and type = 'friend_request' and actor_id = $2 and read_at is null", [req.userId, other.id]);
      await notify({ pool, push }, { userId: other.id, type: "friend_accepted", actorId: req.userId });
      return res.json({ status: "accepted", user: person });
    }
    try {
      await pool.query("insert into friendships (requester_id, addressee_id) values ($1, $2)", [req.userId, other.id]);
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, "A request already exists between you two");
      throw err;
    }
    await notify({ pool, push }, { userId: other.id, type: "friend_request", actorId: req.userId });
    res.status(201).json({ status: "pending", user: person });
  });

  router.post("/requests/:id/accept", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { rows } = await pool.query(
      "update friendships set status = 'accepted' where id = $1 and addressee_id = $2 and status = 'pending' returning requester_id",
      [id, req.userId],
    );
    if (!rows[0]) throw new HttpError(404, "Request not found");
    const from = rows[0].requester_id;
    await pool.query("update notifications set read_at = now() where user_id = $1 and type = 'friend_request' and actor_id = $2 and read_at is null", [req.userId, from]);
    await notify({ pool, push }, { userId: from, type: "friend_accepted", actorId: req.userId });
    res.status(204).end();
  });

  // Declines a request you received, or cancels one you sent.
  router.delete("/requests/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { rows } = await pool.query(
      "delete from friendships where id = $1 and status = 'pending' and (requester_id = $2 or addressee_id = $2) returning requester_id, addressee_id",
      [id, req.userId],
    );
    if (!rows[0]) throw new HttpError(404, "Request not found");
    // A cancelled or declined request no longer needs a bell entry.
    await pool.query("delete from notifications where user_id = $1 and type = 'friend_request' and actor_id = $2", [rows[0].addressee_id, rows[0].requester_id]);
    res.status(204).end();
  });

  // Ranking of you and your friends.
  router.get("/leaderboard", async (req, res) => {
    const range = parseRange(req.query, 35);
    const ids = [req.userId, ...(await friendIdsOf(pool, req.userId))];
    res.json({ leaderboard: await rankUsers(pool, ids, range, req.userId) });
  });

  router.delete("/:userId", async (req, res) => {
    const other = parse(idSchema, req.params.userId);
    const { rowCount } = await pool.query(`delete from friendships where status = 'accepted' and ${PAIR}`, [req.userId, other]);
    if (!rowCount) throw new HttpError(404, "You aren't friends with that person");
    res.status(204).end();
  });

  return router;
}
