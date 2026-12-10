import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";

// A day counts toward your streak when you studied at least this long.
export const STREAK_MIN_MS = 10 * 60 * 1000;

const querySchema = z.object({
  days: z.coerce.number().int("days must be a whole number").min(1).max(366).default(7),
  // The viewer's IANA time zone, e.g. "Asia/Manila", so days start and end at the viewer's midnight.
  tz: z.string().min(1).max(64).default("UTC"),
});

const dayNumber = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};
const dayString = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

// `days` are the dates ("YYYY-MM-DD") on which the streak requirement was met.
// The current streak isn't broken until today ends: if you haven't studied yet today, it counts back from yesterday.
export function computeStreaks(days, today) {
  const nums = [...new Set(days.map(dayNumber))].sort((a, b) => a - b);
  const have = new Set(nums);
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const n of nums) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = n;
  }
  const t = dayNumber(today);
  let cursor = have.has(t) ? t : t - 1;
  let current = 0;
  while (have.has(cursor)) {
    current++;
    cursor--;
  }
  return { current, longest };
}

export function statsRouter({ pool }) {
  const router = Router();

  // Your own numbers for the last N days (finished sessions only; a session counts on the day it started).
  router.get("/", async (req, res) => {
    const { days, tz } = parse(querySchema, req.query);

    let today;
    try {
      today = (await pool.query("select (now() at time zone $1)::date::text as today", [tz])).rows[0].today;
    } catch (err) {
      if (err.code === "22023") throw new HttpError(400, "Unknown time zone");
      throw err;
    }

    const localDay = "(started_at at time zone $2)::date";
    const [daily, subjects, qualifying, focus] = await Promise.all([
      pool.query(
        `select ${localDay}::text as day, sum(duration_ms)::float8 as total_ms, count(*)::int as n
         from sessions where user_id = $1 and ${localDay} > $3::date - $4::int
         group by 1`,
        [req.userId, tz, today, days],
      ),
      pool.query(
        `select subject_name, (array_agg(subject_color order by started_at desc))[1] as subject_color,
                sum(duration_ms)::float8 as total_ms
         from sessions where user_id = $1 and ${localDay} > $3::date - $4::int
         group by subject_name order by total_ms desc, subject_name`,
        [req.userId, tz, today, days],
      ),
      pool.query(
        `select ${localDay}::text as day from sessions where user_id = $1
         group by 1 having sum(duration_ms) >= $3 order by 1`,
        [req.userId, tz, STREAK_MIN_MS],
      ),
      pool.query(
        `select coalesce(sum(leaves), 0)::int as leaves, coalesce(sum(away_ms), 0)::float8 as away_ms
         from sessions where user_id = $1 and ${localDay} > $3::date - $4::int`,
        [req.userId, tz, today, days],
      ),
    ]);

    const byDay = new Map(daily.rows.map((r) => [r.day, r]));
    const todayNum = dayNumber(today);
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = dayString(todayNum - i);
      const row = byDay.get(date);
      series.push({ date, totalMs: row ? Math.round(row.total_ms) : 0, sessions: row ? row.n : 0 });
    }

    const totalMs = series.reduce((sum, d) => sum + d.totalMs, 0);
    const best = series.reduce((b, d) => (d.totalMs > (b?.totalMs ?? 0) ? d : b), null);
    const streak = computeStreaks(qualifying.rows.map((r) => r.day), today);
    const todayMs = series[series.length - 1].totalMs;

    res.json({
      tz,
      days,
      today,
      daily: series,
      bySubject: subjects.rows.map((r) => ({ name: r.subject_name, color: r.subject_color, totalMs: Math.round(r.total_ms) })),
      totals: {
        totalMs,
        sessions: series.reduce((sum, d) => sum + d.sessions, 0),
        activeDays: series.filter((d) => d.totalMs > 0).length,
        averagePerDayMs: Math.round(totalMs / days),
        bestDay: best ? { date: best.date, totalMs: best.totalMs } : null,
        leaves: focus.rows[0].leaves,
        awayMs: Math.round(focus.rows[0].away_ms),
      },
      streak: { ...streak, minMinutes: STREAK_MIN_MS / 60000, todayMs, todayCounts: todayMs >= STREAK_MIN_MS },
    });
  });

  return router;
}
