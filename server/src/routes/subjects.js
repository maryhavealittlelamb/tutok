import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { toSubject } from "../lib/serialize.js";

const MAX_SUBJECTS = 50;

const name = z.string().trim().min(1, "Give the subject a name").max(30, "Subject names can be up to 30 characters");
// A palette key (c0 to c7) or a custom hex color.
const color = z.string().regex(/^(c[0-7]|#[0-9a-fA-F]{6})$/, "Pick a valid color");

const createSchema = z.object({ name, color: color.default("c0") });
const updateSchema = z
  .object({ name: name.optional(), color: color.optional() })
  .refine((v) => v.name !== undefined || v.color !== undefined, "Nothing to update");

const idSchema = z.coerce.number().int().positive();

export function subjectsRouter({ pool }) {
  const router = Router();

  router.get("/", async (req, res) => {
    const { rows } = await pool.query("select * from subjects where user_id = $1 order by created_at, id", [req.userId]);
    res.json({ subjects: rows.map(toSubject) });
  });

  router.post("/", async (req, res) => {
    const body = parse(createSchema, req.body);
    const { rows: count } = await pool.query("select count(*)::int as n from subjects where user_id = $1", [req.userId]);
    if (count[0].n >= MAX_SUBJECTS) throw new HttpError(400, `You can have up to ${MAX_SUBJECTS} subjects`);
    try {
      const { rows } = await pool.query(
        "insert into subjects (user_id, name, color) values ($1, $2, $3) returning *",
        [req.userId, body.name, body.color],
      );
      res.status(201).json({ subject: toSubject(rows[0]) });
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, "You already have a subject with that name");
      throw err;
    }
  });

  // Renaming or recoloring a subject also updates its past sessions and the open timer, so a typo fix shows everywhere.
  // Sessions of a deleted subject keep the name and color they had.
  router.patch("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const body = parse(updateSchema, req.body);
    const client = await pool.connect();
    try {
      await client.query("begin");
      const { rows } = await client.query(
        `update subjects set name = coalesce($3, name), color = coalesce($4, color)
         where id = $1 and user_id = $2 returning *`,
        [id, req.userId, body.name ?? null, body.color ?? null],
      );
      const subject = rows[0];
      if (!subject) throw new HttpError(404, "Subject not found");
      for (const table of ["sessions", "timers"]) {
        await client.query(
          `update ${table} set subject_name = $1, subject_color = $2 where subject_id = $3 and user_id = $4`,
          [subject.name, subject.color, id, req.userId],
        );
      }
      await client.query("commit");
      res.json({ subject: toSubject(subject) });
    } catch (err) {
      await client.query("rollback").catch(() => {});
      if (err.code === "23505") throw new HttpError(409, "You already have a subject with that name");
      throw err;
    } finally {
      client.release();
    }
  });

  router.delete("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { rowCount } = await pool.query("delete from subjects where id = $1 and user_id = $2", [id, req.userId]);
    if (!rowCount) throw new HttpError(404, "Subject not found");
    res.status(204).end();
  });

  return router;
}
