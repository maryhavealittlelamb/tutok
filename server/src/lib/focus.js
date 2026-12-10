// Focus mode: when you leave Tutok with a running timer, the server notes when. If you stay away longer
// than your chosen limit, the timer is paused as of that limit, even if the browser is closed or asleep.

// Shorter trips (a notification glance, a mis-click) are ignored.
export const MIN_AWAY_MS = 3000;
export const MAX_AWAY_MS = 24 * 3600 * 1000;
export const PAUSE_CHOICES = [0, 15, 30, 60, 120, 300]; // seconds; 0 means never pause automatically

// Pauses every running timer whose owner has been away past their limit (or just one user's).
// The paused time is left_at + limit, so a late check never gives extra study time.
export async function applyAwayPauses(db, userId = null) {
  const { rowCount } = await db.query(
    `update timers t set
       accumulated_ms = t.accumulated_ms + greatest(0, floor(extract(epoch from
         (t.left_at + make_interval(secs => u.focus_pause_seconds) - t.running_since)) * 1000))::int,
       running_since = null
     from users u
     where u.id = t.user_id and t.running_since is not null and t.left_at is not null
       and u.focus_mode and u.focus_pause_seconds > 0
       and now() >= t.left_at + make_interval(secs => u.focus_pause_seconds)
       and ($1::int is null or t.user_id = $1)`,
    [userId],
  );
  return rowCount;
}

export function startFocusSweeper({ pool, everyMs = 15000 }) {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await applyAwayPauses(pool);
    } catch (err) {
      console.error("Focus check failed:", err.message);
    } finally {
      busy = false;
    }
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
