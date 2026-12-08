import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { parseRange } from "../lib/range.js";
import { toSession } from "../lib/serialize.js";

const idSchema = z.coerce.number().int().positive();

export function sessionsRouter({ pool }) {
  const router = Router();

  // Sessions that started between `from` (inclusive) and `to` (exclusive).
  // The browser sends its own local day boundaries, so "today" matches the viewer's time zone.
  router.get("/", async (req, res) => {
    const { from, to } = parseRange(req.query, 366);
    const { rows } = await pool.query(
      `select * from sessions where user_id = $1 and started_at >= $2 and started_at < $3
       order by started_at limit 1000`,
      [req.userId, from, to],
    );
    res.json({ sessions: rows.map(toSession) });
  });

  router.delete("/:id", async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { rowCount } = await pool.query("delete from sessions where id = $1 and user_id = $2", [id, req.userId]);
    if (!rowCount) throw new HttpError(404, "Session not found");
    res.status(204).end();
  });

  return router;
}
