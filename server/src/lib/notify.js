import { sendToUser } from "./goalNotifier.js";

const KEEP = 50; // newest notifications kept per person

export const notificationText = (type, actor, groupName) =>
  type === "friend_request"
    ? `${actor} sent you a friend request`
    : type === "friend_accepted"
      ? `${actor} accepted your friend request`
      : `${actor} joined ${groupName || "your group"}`;

const PAGE = { friend_request: "friends", friend_accepted: "friends", group_joined: "groups" };

// Adds a notification to someone's bell and, if push is set up, sends it to their devices too.
// A failure here never breaks the action that caused it.
export async function notify({ pool, push }, { userId, type, actorId, groupId = null, groupName = null }) {
  try {
    await pool.query("insert into notifications (user_id, type, actor_id, group_id, group_name) values ($1, $2, $3, $4, $5)", [userId, type, actorId, groupId, groupName]);
    await pool.query("delete from notifications where user_id = $1 and id not in (select id from notifications where user_id = $1 order by id desc limit $2)", [userId, KEEP]);
    if (push?.enabled) {
      const { rows } = await pool.query("select username from users where id = $1", [actorId]);
      sendToUser(pool, push, userId, { title: "Tutok", body: notificationText(type, rows[0]?.username ?? "Someone", groupName), url: `/#${PAGE[type]}`, tag: `tutok-bell-${Date.now()}` }).catch(() => {});
    }
  } catch (err) {
    console.error("Couldn't add a notification:", err.message);
  }
}
