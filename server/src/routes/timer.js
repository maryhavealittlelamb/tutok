import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { toSession, toTimer } from "../lib/serialize.js";
import { applyAwayPauses, MAX_AWAY_MS, MIN_AWAY_MS } from "../lib/focus.js";

const startSchema = z.object({ subjectId: z.number().int().positive().nullish() });

// Elapsed milliseconds of the running stretch, computed by the database clock.
const RUNNING_MS = "floor(extract(epoch from (now() - running_since)) * 1000)::int";

// The timer lives on the server as timestamps. The browser only displays it,
// so refreshing, closing the tab or switching device never loses time.
export function timerRouter({ pool }) {
  const router = Router();

  async function reply(res, row, extra = {}) {
    const { rows } = await pool.query("select now() as now");
    res.json({ timer: toTimer(row), serverNow: rows[0].now.toISOString(), ...extra });
  }

  router.get("/", async (req, res) => {
    await applyAwayPauses(pool, req.userId);
    const { rows } = await pool.query("select * from timers where user_id = $1", [req.userId]);
    await reply(res, rows[0] || null);
  });

  // Starts a new session, or resumes a paused one.
  router.post("/start", async (req, res) => {
    const { subjectId } = parse(startSchema, req.body ?? {});
    let subject = { id: null, name: "General", color: null };
    if (subjectId != null) {
      const { rows } = await pool.query("select id, name, color from subjects where id = $1 and user_id = $2", [subjectId, req.userId]);
      if (!rows[0]) throw new HttpError(404, "Subject not found");
      subject = rows[0];
    }
    const { rows } = await pool.query(
      `insert into timers (user_id, subject_id, subject_name, subject_color, session_start, running_since, accumulated_ms)
       values ($1, $2, $3, $4, now(), now(), 0)
       on conflict (user_id) do update set running_since = now(), left_at = null where timers.running_since is null
       returning *`,
      [req.userId, subject.id, subject.name, subject.color],
    );
    if (!rows[0]) throw new HttpError(409, "The timer is already running");
    await reply(res, rows[0]);
  });

  router.post("/pause", async (req, res) => {
    await applyAwayPauses(pool, req.userId);
    const { rows } = await pool.query(
      `update timers set accumulated_ms = accumulated_ms + ${RUNNING_MS}, running_since = null, left_at = null
       where user_id = $1 and running_since is not null returning *`,
      [req.userId],
    );
    if (!rows[0]) throw new HttpError(409, "The timer isn't running");
    await reply(res, rows[0]);
  });

  // Ends the session and saves it. Sessions shorter than one second are dropped.
  router.post("/finish", async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await applyAwayPauses(client, req.userId);
      const { rows } = await client.query(
        `delete from timers where user_id = $1
         returning *, now() as finished_at,
           accumulated_ms + case when running_since is null then 0 else ${RUNNING_MS} end as total_ms`,
        [req.userId],
      );
      const t = rows[0];
      if (!t) throw new HttpError(404, "There is no session to finish");
      let session = null;
      if (t.total_ms >= 1000) {
        const ins = await client.query(
          `insert into sessions (user_id, subject_id, subject_name, subject_color, started_at, ended_at, duration_ms, leaves, away_ms)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
          [req.userId, t.subject_id, t.subject_name, t.subject_color, t.session_start, t.finished_at, t.total_ms, t.leaves, t.away_ms],
        );
        session = ins.rows[0];
      }
      await client.query("commit");
      res.json({ session: toSession(session) });
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  });

  // The browser reports that you left Tutok (tab hidden or window unfocused) while the timer runs. Only in focus mode.
  router.post("/leave", async (req, res) => {
    await pool.query(
      `update timers set left_at = now()
       where user_id = $1 and running_since is not null and left_at is null
         and (select focus_mode from users where id = $1)`,
      [req.userId],
    );
    res.json({ ok: true });
  });

  // ...and that you came back. Counts the leave, adds the time away, and pauses retroactively if you were gone too long.
  router.post("/return", async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select 1 from timers where user_id = $1 for update", [req.userId]);
      await applyAwayPauses(client, req.userId);
      const cur = await client.query(
        `select t.*, floor(extract(epoch from (now() - t.left_at)) * 1000)::float8 as gone_ms, u.focus_pause_seconds
         from timers t join users u on u.id = t.user_id where t.user_id = $1`,
        [req.userId],
      );
      const t = cur.rows[0];
      let away = null;
      let row = t || null;
      if (t && t.left_at) {
        const ms = Math.min(t.gone_ms, MAX_AWAY_MS);
        if (ms >= MIN_AWAY_MS) {
          const upd = await client.query(
            "update timers set leaves = leaves + 1, away_ms = away_ms + $2, left_at = null where user_id = $1 returning *",
            [req.userId, ms],
          );
          row = upd.rows[0];
          away = { ms, autoPaused: row.running_since === null, pauseSeconds: t.focus_pause_seconds };
        } else {
          const upd = await client.query("update timers set left_at = null where user_id = $1 returning *", [req.userId]);
          row = upd.rows[0];
        }
      }
      await client.query("commit");
      await reply(res, row, { away });
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  });

  return router;
}
