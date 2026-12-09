// Sends "daily goal reached" to a person's devices at the moment a running timer crosses their goal.
// It runs on the server, so it works with the browser closed.

const GOAL_QUERY = `
  select u.id as user_id, u.daily_goal_minutes, s.tz,
         (select coalesce(sum(x.duration_ms), 0) from sessions x
           where x.user_id = u.id and (x.started_at at time zone s.tz)::date = (now() at time zone s.tz)::date)::float8 as finished_ms,
         t.accumulated_ms::float8 as accumulated_ms,
         (extract(epoch from (now() - t.running_since)) * 1000)::float8 as run_ms,
         (now() at time zone s.tz)::date::text as day
    from users u
    join timers t on t.user_id = u.id and t.running_since is not null
    join (select user_id, (array_agg(tz order by id desc))[1] as tz from push_subscriptions group by user_id) s on s.user_id = u.id
   where not exists (select 1 from push_goal_sent g where g.user_id = u.id and g.day = (now() at time zone s.tz)::date)`;

export async function sendToUser(pool, push, userId, payload) {
  const { rows } = await pool.query("select id, endpoint, p256dh, auth from push_subscriptions where user_id = $1", [userId]);
  let sent = 0;
  for (const sub of rows) {
    try {
      await push.send(sub, payload);
      sent++;
    } catch (err) {
      // 404 and 410 mean the device unsubscribed or the browser dropped it, so forget it.
      if (err.statusCode === 404 || err.statusCode === 410) await pool.query("delete from push_subscriptions where id = $1", [sub.id]);
      else console.error("Push failed:", err.statusCode || err.message);
    }
  }
  return sent;
}

// One pass. Only a goal crossed during the current running stretch counts, so turning notifications on
// after you already passed your goal today never sends a late "you did it".
export async function checkGoals({ pool, push }) {
  const { rows } = await pool.query(GOAL_QUERY);
  let notified = 0;
  for (const r of rows) {
    const goalMs = r.daily_goal_minutes * 60000;
    const before = r.finished_ms + r.accumulated_ms;
    if (!(before < goalMs && before + r.run_ms >= goalMs)) continue;
    // The insert is the claim: if two servers race, only one gets a row back.
    const claim = await pool.query("insert into push_goal_sent (user_id, day) values ($1, $2) on conflict do nothing returning 1", [r.user_id, r.day]);
    if (!claim.rowCount) continue;
    const hours = goalMs >= 3600000 ? `${Math.floor(goalMs / 3600000)}h${goalMs % 3600000 ? ` ${Math.round((goalMs % 3600000) / 60000)}m` : ""}` : `${Math.round(goalMs / 60000)}m`;
    await sendToUser(pool, push, r.user_id, { title: "Daily goal reached", body: `You've studied ${hours} today. Nice work.`, url: "/" });
    notified++;
  }
  await pool.query("delete from push_goal_sent where day < (now() at time zone 'UTC')::date - 3");
  return notified;
}

export function startGoalNotifier({ pool, push, everyMs = 20000 }) {
  if (!push.enabled) return () => {};
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await checkGoals({ pool, push });
    } catch (err) {
      console.error("Goal check failed:", err.message);
    } finally {
      busy = false;
    }
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
