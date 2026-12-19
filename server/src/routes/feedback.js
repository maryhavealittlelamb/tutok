import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";

const MAX_POSTS_PER_DAY = 5;
const LIMIT = 100;

const idSchema = z.coerce.number().int().positive();
const createSchema = z.object({
  category: z.enum(["idea", "bug", "other"]).default("idea"),
  body: z.string().trim().min(3, "Write at least a few words").max(500, "Keep it to 500 characters"),
});
const updateSchema = z
  .object({ status: z.enum(["open", "planned", "done", "declined"]).optional(), hidden: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");
const sortSchema = z.enum(["top", "new"]).default("top");

export function feedbackRouter({ pool, config }) {
  const router = Router();

  async function whoAmI(userId) {
    const { rows } = await pool.query("select username from users where id = $1", [userId]);
    const username = rows[0]?.username;
    return { username, admin: Boolean(config.adminUsername) && username === config.adminUsername };
  }

  const SELECT = `select f.id, f.category, f.body, f.status, f.hidden, f.created_at, f.user_id,
                         u.username, u.avatar_icon, u.avatar_color,
                         (select count(*)::int from feedback_votes v where v.feedback_id = f.id) as votes,
                         exists (select 1 from feedback_votes v where v.feedback_id = f.id and v.user_id = $1) as voted
                  from feedback f join users u on u.id = f.user_id`;
  const toItem = (r, me) => ({
    id: r.id,
    category: r.category,
    body: r.body,
    status: r.status,
    hidden: r.hidden,
    votes: r.votes,
    voted: r.voted,
    mine: r.user_id === me,
    author: { username: r.username, avatar: { icon: r.avatar_icon ?? null, color: r.avatar_color ?? "c0" } },
    createdAt: r.created_at.toISOString(),
  });
  async function one(id, me) {
    const { rows } = await pool.query(`${SELECT} where f.id = $2`, [me, id]);
    return rows[0] && toItem(rows[0], me);
  }

  router.get("/", async (req, res) => {
    const sort = parse(sortSchema, req.query.sort);
    const { admin } = await whoAmI(req.userId);
    const order = sort === "new" ? "f.id desc" : "votes desc, f.id desc";
    const { rows } = await pool.query(`${SELECT} where ${admin ? "true" : "f.hidden = false"} order by ${order} limit ${LIMIT}`, [req.userId]);
    res.json({ admin, items: rows.map((r) => toItem(r, req.userId)) });
  });

  router.post("/", async (req, res) => {
    const { category, body } = parse(createSchema, req.body);
    const recent = await pool.query("select count(*)::int as n from feedback where user_id = $1 and created_at > now() - interval '1 day'", [req.userId]);
    if (recent.rows[0].n >= MAX_POSTS_PER_DAY) throw new HttpError(429, `You can post ${MAX_POSTS_PER_DAY} ideas a day. Try again tomorrow.`);
    const { rows } = await pool.query("insert into feedback (user_id, category, body) values ($1, $2, $3) returning id", [req.userId, category, body]);
    // Your own idea starts with your vote.
    await pool.query("insert into feedback_votes (feedback_id, user_id) values ($1, $2)", [rows[0].id, req.userId]);
    res.status(201).json({ item: await one(rows[0].id, req.userId) });
  });

  async function visible(id, userId) {
    const { admin } = await whoAmI(userId);
    const { rows } = await pool.query("select id, hidden from feedback where id = $1", [id]);
    if (!rows[0] || (rows[0].hidden && !admin)) throw new HttpError(404, "Idea not found");
  }

  router.post("/:id/vote", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await visible(id, req.userId);
    await pool.query("insert into feedback_votes (feedback_id, user_id) values ($1, $2) on conflict do nothing", [id, req.userId]);
    res.json({ item: await one(id, req.userId) });
  });

  router.delete("/:id/vote", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await visible(id, req.userId);
    await pool.query("delete from feedback_votes where feedback_id = $1 and user_id = $2", [id, req.userId]);
    res.json({ item: await one(id, req.userId) });
  });

  // Only the admin account can change a status or hide a post.
  router.patch("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const v = parse(updateSchema, req.body);
    if (!(await whoAmI(req.userId)).admin) throw new HttpError(403, "Only the admin can do that");
    const { rowCount } = await pool.query("update feedback set status = coalesce($1, status), hidden = coalesce($2, hidden) where id = $3", [v.status ?? null, v.hidden ?? null, id]);
    if (!rowCount) throw new HttpError(404, "Idea not found");
    res.json({ item: await one(id, req.userId) });
  });

  // You can take down your own post. The admin can remove any.
  router.delete("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { admin } = await whoAmI(req.userId);
    const { rowCount } = await pool.query(`delete from feedback where id = $1 ${admin ? "" : "and user_id = $2"}`, admin ? [id] : [id, req.userId]);
    if (!rowCount) throw new HttpError(404, "Idea not found");
    res.status(204).end();
  });

  return router;
}
