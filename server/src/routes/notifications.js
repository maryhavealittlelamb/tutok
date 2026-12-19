import { Router } from "express";
import { notificationText } from "../lib/notify.js";

export function notificationsRouter({ pool }) {
  const router = Router();

  // The newest notifications and how many are unread. The app asks for this every so often.
  router.get("/", async (req, res) => {
    const { rows } = await pool.query(
      `select n.id, n.type, n.group_id, n.group_name, n.created_at, n.read_at, u.username, u.avatar_icon, u.avatar_color
       from notifications n left join users u on u.id = n.actor_id
       where n.user_id = $1 order by n.id desc limit 30`,
      [req.userId],
    );
    const unread = (await pool.query("select count(*)::int as n from notifications where user_id = $1 and read_at is null", [req.userId])).rows[0].n;
    res.json({
      unread,
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        text: notificationText(r.type, r.username ?? "Someone", r.group_name),
        page: r.type === "group_joined" ? "groups" : "friends",
        actor: { username: r.username ?? "Someone", avatar: { icon: r.avatar_icon ?? null, color: r.avatar_color ?? "c0" } },
        createdAt: r.created_at.toISOString(),
        read: r.read_at !== null,
      })),
    });
  });

  router.post("/read", async (req, res) => {
    await pool.query("update notifications set read_at = now() where user_id = $1 and read_at is null", [req.userId]);
    res.status(204).end();
  });

  router.delete("/", async (req, res) => {
    await pool.query("delete from notifications where user_id = $1", [req.userId]);
    res.status(204).end();
  });

  return router;
}
