import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";

const MAX_PER_DAY = 50;
const MAX_RANGE_DAYS = 62;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-25").refine((s) => !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s), "That isn't a real date");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30");
const title = z.string().trim().min(1, "Write what you plan to study").max(120, "Tasks can be up to 120 characters");
const idSchema = z.coerce.number().int().positive();

const rangeSchema = z.object({ from: day, to: day });
const createSchema = z.object({ day, title, subjectId: z.number().int().positive().nullable().optional(), time: time.nullable().optional() });
const updateSchema = z
  .object({ day: day.optional(), title: title.optional(), subjectId: z.number().int().positive().nullable().optional(), time: time.nullable().optional(), done: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

const toTask = (r) => ({
  id: r.id,
  day: r.day,
  title: r.title,
  time: r.start_time ? r.start_time.slice(0, 5) : null,
  done: r.done,
  subject: r.subject_id ? { id: r.subject_id, name: r.subject_name, color: r.subject_color } : null,
});

const SELECT = `select t.id, t.day::text as day, t.title, t.start_time::text as start_time, t.done, t.subject_id,
                       s.name as subject_name, s.color as subject_color
                from tasks t left join subjects s on s.id = t.subject_id`;

export function tasksRouter({ pool }) {
  const router = Router();

  async function ownSubject(subjectId, userId) {
    if (subjectId == null) return;
    const { rowCount } = await pool.query("select 1 from subjects where id = $1 and user_id = $2", [subjectId, userId]);
    if (!rowCount) throw new HttpError(404, "Subject not found");
  }
  const one = async (id, userId) => (await pool.query(`${SELECT} where t.id = $1 and t.user_id = $2`, [id, userId])).rows[0];

  // Tasks from one date to another (inclusive), for a month grid or a single day.
  router.get("/", async (req, res) => {
    const { from, to } = parse(rangeSchema, req.query);
    if (to < from) throw new HttpError(400, "The end date is before the start date");
    if ((Date.parse(to) - Date.parse(from)) / 864e5 > MAX_RANGE_DAYS) throw new HttpError(400, `Ask for at most ${MAX_RANGE_DAYS} days at a time`);
    const { rows } = await pool.query(
      `${SELECT} where t.user_id = $1 and t.day between $2 and $3 order by t.day, t.start_time nulls last, t.id`,
      [req.userId, from, to],
    );
    res.json({ tasks: rows.map(toTask) });
  });

  router.post("/", async (req, res) => {
    const body = parse(createSchema, req.body);
    await ownSubject(body.subjectId, req.userId);
    const n = (await pool.query("select count(*)::int as n from tasks where user_id = $1 and day = $2", [req.userId, body.day])).rows[0].n;
    if (n >= MAX_PER_DAY) throw new HttpError(400, `You can plan up to ${MAX_PER_DAY} tasks per day`);
    const { rows } = await pool.query(
      "insert into tasks (user_id, day, title, subject_id, start_time) values ($1, $2, $3, $4, $5) returning id",
      [req.userId, body.day, body.title, body.subjectId ?? null, body.time ?? null],
    );
    res.status(201).json({ task: toTask(await one(rows[0].id, req.userId)) });
  });

  router.patch("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const v = parse(updateSchema, req.body);
    await ownSubject(v.subjectId, req.userId);
    const columns = { day: v.day, title: v.title, subject_id: v.subjectId, start_time: v.time, done: v.done };
    const sets = [];
    const values = [];
    for (const [column, value] of Object.entries(columns)) {
      if (value === undefined) continue; // null is allowed: it clears the subject or the time
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    }
    values.push(id, req.userId);
    const upd = await pool.query(`update tasks set ${sets.join(", ")} where id = $${values.length - 1} and user_id = $${values.length}`, values);
    if (!upd.rowCount) throw new HttpError(404, "Task not found");
    res.json({ task: toTask(await one(id, req.userId)) });
  });

  router.delete("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { rowCount } = await pool.query("delete from tasks where id = $1 and user_id = $2", [id, req.userId]);
    if (!rowCount) throw new HttpError(404, "Task not found");
    res.status(204).end();
  });

  return router;
}
