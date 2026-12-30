import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { KINDS, computePlant } from "../lib/plant.js";

const name = z.string().trim().min(1, "Give your plant a name").max(30, "Names can be up to 30 characters");
const createSchema = z.object({ kind: z.enum(KINDS), name });
const updateSchema = z
  .object({ kind: z.enum(KINDS).optional(), name: name.optional() })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

export function plantRouter({ pool }) {
  const router = Router();

  const current = async (userId) => (await pool.query("select * from plants where user_id = $1 and ended_at is null", [userId])).rows[0];

  // Finished sessions since planting, plus the timer that is running right now (so the plant reacts live).
  async function sessionsFor(plant) {
    const { rows } = await pool.query(
      "select duration_ms, leaves, away_ms, ended_at from sessions where user_id = $1 and started_at >= $2 order by started_at, id",
      [plant.user_id, plant.planted_at],
    );
    const live = (
      await pool.query(
        `select (accumulated_ms + coalesce(extract(epoch from (now() - running_since)) * 1000, 0))::float8 as duration_ms, leaves, away_ms
         from timers where user_id = $1`,
        [plant.user_id],
      )
    ).rows[0];
    if (live && (live.duration_ms > 0 || live.leaves > 0)) rows.push({ duration_ms: live.duration_ms, leaves: live.leaves, away_ms: live.away_ms, ended_at: null });
    return rows;
  }
  const view = async (plant) => computePlant(plant, await sessionsFor(plant));

  router.get("/", async (req, res) => {
    const plant = await current(req.userId);
    res.json({ kinds: KINDS, plant: plant ? await view(plant) : null });
  });

  // Plant your first plant, or a new one after the last one died.
  router.post("/", async (req, res) => {
    const { kind, name: plantName } = parse(createSchema, req.body);
    const old = await current(req.userId);
    if (old && !(await view(old)).dead) throw new HttpError(409, "You already have a plant growing. Look after it first.");
    if (old) await pool.query("update plants set ended_at = now() where id = $1", [old.id]);
    const { rows } = await pool.query("insert into plants (user_id, kind, name) values ($1, $2, $3) returning *", [req.userId, kind, plantName]);
    res.status(201).json({ plant: await view(rows[0]) });
  });

  // Rename it or swap its look any time. Growth and health stay as they are.
  router.patch("/", async (req, res) => {
    const v = parse(updateSchema, req.body);
    const plant = await current(req.userId);
    if (!plant) throw new HttpError(404, "You don't have a plant yet");
    const { rows } = await pool.query("update plants set kind = coalesce($1, kind), name = coalesce($2, name) where id = $3 returning *", [v.kind ?? null, v.name ?? null, plant.id]);
    res.json({ plant: await view(rows[0]) });
  });

  return router;
}