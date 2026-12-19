import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { rankUsers } from "../lib/leaderboard.js";
import { parseRange } from "../lib/range.js";
import { notify } from "../lib/notify.js";

const MAX_OWNED = 10;
const MAX_MEMBERS = 50;
// No 0/O, 1/I/L so codes are easy to read out loud.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const nameSchema = z.object({ name: z.string().trim().min(1, "Give the group a name").max(40, "Group names can be up to 40 characters") });
const joinSchema = z.object({ code: z.string().min(1, "Enter an invite code").max(40) });
const idSchema = z.coerce.number().int().positive();

function newCode() {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

const toGroup = (g, userId) => ({
  id: g.id,
  name: g.name,
  isOwner: g.owner_id === userId,
  memberCount: g.member_count,
  inviteCode: g.invite_code,
});

export function groupsRouter({ pool, push }) {
  const router = Router();

  const groupSql = `select g.*, (select count(*)::int from group_members m where m.group_id = g.id) as member_count
                    from study_groups g`;

  // Returns the group if the user belongs to it. Non-members get a 404 so group ids can't be probed.
  async function memberGroup(groupId, userId) {
    const { rows } = await pool.query(
      `${groupSql} where g.id = $1 and exists (select 1 from group_members m where m.group_id = g.id and m.user_id = $2)`,
      [groupId, userId],
    );
    if (!rows[0]) throw new HttpError(404, "Group not found");
    return rows[0];
  }

  router.get("/", async (req, res) => {
    const { rows } = await pool.query(
      `${groupSql} where exists (select 1 from group_members m where m.group_id = g.id and m.user_id = $1)
       order by g.created_at desc, g.id desc`,
      [req.userId],
    );
    res.json({ groups: rows.map((g) => toGroup(g, req.userId)) });
  });

  router.post("/", async (req, res) => {
    const { name } = parse(nameSchema, req.body);
    const owned = await pool.query("select count(*)::int as n from study_groups where owner_id = $1", [req.userId]);
    if (owned.rows[0].n >= MAX_OWNED) throw new HttpError(400, `You can own up to ${MAX_OWNED} groups`);

    for (let attempt = 0; attempt < 5; attempt++) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const made = await client.query(
          "insert into study_groups (name, owner_id, invite_code) values ($1, $2, $3) returning id",
          [name, req.userId, newCode()],
        );
        await client.query("insert into group_members (group_id, user_id) values ($1, $2)", [made.rows[0].id, req.userId]);
        await client.query("commit");
        const group = await memberGroup(made.rows[0].id, req.userId);
        return res.status(201).json({ group: toGroup(group, req.userId) });
      } catch (err) {
        await client.query("rollback").catch(() => {});
        if (err.code !== "23505") throw err; // an invite-code collision: try a new code
      } finally {
        client.release();
      }
    }
    throw new HttpError(500, "Couldn't create the group. Please try again.");
  });

  router.post("/join", async (req, res) => {
    const { code } = parse(joinSchema, req.body);
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const { rows } = await pool.query(`${groupSql} where g.invite_code = $1`, [clean]);
    const group = rows[0];
    if (!group) throw new HttpError(404, "No group has that invite code");
    if (group.member_count >= MAX_MEMBERS) {
      const already = await pool.query("select 1 from group_members where group_id = $1 and user_id = $2", [group.id, req.userId]);
      if (!already.rowCount) throw new HttpError(400, "That group is full");
    }
    const joinedNow = await pool.query("insert into group_members (group_id, user_id) values ($1, $2) on conflict do nothing", [group.id, req.userId]);
    if (joinedNow.rowCount && group.owner_id !== req.userId) {
      await notify({ pool, push }, { userId: group.owner_id, type: "group_joined", actorId: req.userId, groupId: group.id, groupName: group.name });
    }
    const fresh = await memberGroup(group.id, req.userId);
    res.json({ group: toGroup(fresh, req.userId) });
  });

  router.get("/:id", async (req, res) => {
    const group = await memberGroup(parse(idSchema, req.params.id), req.userId);
    const { rows } = await pool.query(
      `select u.id, u.username, u.avatar_icon, u.avatar_color, m.joined_at from group_members m join users u on u.id = m.user_id
       where m.group_id = $1 order by m.joined_at, u.id`,
      [group.id],
    );
    res.json({
      group: toGroup(group, req.userId),
      members: rows.map((r) => ({ id: r.id, username: r.username, avatar: { icon: r.avatar_icon ?? null, color: r.avatar_color ?? "c0" }, isOwner: r.id === group.owner_id, joinedAt: r.joined_at.toISOString() })),
    });
  });

  router.get("/:id/leaderboard", async (req, res) => {
    const group = await memberGroup(parse(idSchema, req.params.id), req.userId);
    const range = parseRange(req.query, 35);
    const { rows } = await pool.query("select user_id from group_members where group_id = $1", [group.id]);
    res.json({ leaderboard: await rankUsers(pool, rows.map((r) => r.user_id), range, req.userId) });
  });

  // Gives the group a new invite code. The old code stops working; current members stay.
  router.post("/:id/invite-code", async (req, res) => {
    const group = await memberGroup(parse(idSchema, req.params.id), req.userId);
    if (group.owner_id !== req.userId) throw new HttpError(403, "Only the owner can change the invite code");
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await pool.query("update study_groups set invite_code = $1 where id = $2", [newCode(), group.id]);
        const fresh = await memberGroup(group.id, req.userId);
        return res.json({ group: toGroup(fresh, req.userId) });
      } catch (err) {
        if (err.code !== "23505") throw err; // collision with another group's code: try again
      }
    }
    throw new HttpError(500, "Couldn't create a new code. Please try again.");
  });

  router.post("/:id/leave", async (req, res) => {
    const group = await memberGroup(parse(idSchema, req.params.id), req.userId);
    if (group.owner_id === req.userId) throw new HttpError(400, "Owners can't leave their group. Delete it instead.");
    await pool.query("delete from group_members where group_id = $1 and user_id = $2", [group.id, req.userId]);
    res.status(204).end();
  });

  router.delete("/:id", async (req, res) => {
    const group = await memberGroup(parse(idSchema, req.params.id), req.userId);
    if (group.owner_id !== req.userId) throw new HttpError(403, "Only the owner can delete the group");
    await pool.query("delete from study_groups where id = $1", [group.id]);
    res.status(204).end();
  });

  router.delete("/:id/members/:userId", async (req, res) => {
    const group = await memberGroup(parse(idSchema, req.params.id), req.userId);
    const target = parse(idSchema, req.params.userId);
    if (group.owner_id !== req.userId) throw new HttpError(403, "Only the owner can remove members");
    if (target === req.userId) throw new HttpError(400, "You can't remove yourself. Delete the group instead.");
    const { rowCount } = await pool.query("delete from group_members where group_id = $1 and user_id = $2", [group.id, target]);
    if (!rowCount) throw new HttpError(404, "That person isn't in the group");
    res.status(204).end();
  });

  return router;
}
