// Ranks users by total study time in a date range.
//
// Total = finished sessions that started in the range + the session that is open right now (if it started in the range).
// Only the total and a coarse status ("studying", "paused" or "idle") are shared. Subjects and session
// details stay private to each user.
export async function rankUsers(pool, userIds, { from, to }, meId) {
  if (!userIds.length) return [];
  const { rows } = await pool.query(
    `select u.id, u.username, u.avatar_icon, u.avatar_color,
       coalesce((select sum(s.duration_ms) from sessions s
                 where s.user_id = u.id and s.started_at >= $2 and s.started_at < $3), 0)::float8 as finished_ms,
       (case when t.user_id is not null and t.session_start >= $2 and t.session_start < $3
          then t.accumulated_ms + case when t.running_since is null then 0
                 else floor(extract(epoch from (now() - t.running_since)) * 1000)::int end
          else 0 end)::float8 as live_ms,
       case when t.user_id is null then 'idle' when t.running_since is null then 'paused' else 'studying' end as status
     from users u left join timers t on t.user_id = u.id
     where u.id = any($1::int[])`,
    [userIds, from, to],
  );

  const list = rows
    .map((r) => ({
      userId: r.id,
      username: r.username,
      avatar: { icon: r.avatar_icon ?? null, color: r.avatar_color ?? "c0" },
      totalMs: Math.round(r.finished_ms + r.live_ms),
      status: r.status,
      isMe: r.id === meId,
    }))
    .sort((a, b) => b.totalMs - a.totalMs || a.username.localeCompare(b.username));

  // Equal totals share a rank (1, 1, 3).
  let rank = 0;
  let prev = null;
  list.forEach((row, i) => {
    if (row.totalMs !== prev) {
      rank = i + 1;
      prev = row.totalMs;
    }
    row.rank = rank;
  });
  return list;
}
