import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import bcrypt from "bcryptjs";
import { emailField } from "./auth.js";
import { toUser } from "../lib/serialize.js";
import { PAUSE_CHOICES } from "../lib/focus.js";

const updateSchema = z
  .object({
    dailyGoalMinutes: z
      .number()
      .int("Goal must be a whole number of minutes")
      .min(30, "Goal must be at least 30 minutes")
      .max(960, "Goal can't be more than 16 hours")
      .optional(),
    focusMode: z.boolean().optional(),
    focusPauseSeconds: z
      .number()
      .int()
      .refine((n) => PAUSE_CHOICES.includes(n), "Choose one of the listed times")
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

const emailSchema = z.object({
  email: emailField, // leave empty to remove it
  password: z.string().min(1, "Enter your password to change your email").max(200),
});

export function meRouter({ pool }) {
  const router = Router();

  router.get("/", async (req, res) => {
    const { rows } = await pool.query("select * from users where id = $1", [req.userId]);
    if (!rows[0]) throw new HttpError(401, "Please log in");
    res.json({ user: toUser(rows[0]) });
  });

  router.patch("/", async (req, res) => {
    const { dailyGoalMinutes, focusMode, focusPauseSeconds } = parse(updateSchema, req.body);
    // coalesce keeps a setting as it is when the request doesn't mention it.
    const { rows } = await pool.query(
      `update users set daily_goal_minutes = coalesce($1, daily_goal_minutes),
                        focus_mode = coalesce($2, focus_mode),
                        focus_pause_seconds = coalesce($3, focus_pause_seconds)
       where id = $4 returning *`,
      [dailyGoalMinutes ?? null, focusMode ?? null, focusPauseSeconds ?? null, req.userId],
    );
    res.json({ user: toUser(rows[0]) });
  });

  // The email decides who can reset the password, so changing it needs the current password.
  router.put("/email", async (req, res) => {
    const { email, password } = parse(emailSchema, req.body);
    const { rows } = await pool.query("select * from users where id = $1", [req.userId]);
    if (!rows[0]) throw new HttpError(401, "Please log in");
    if (!(await bcrypt.compare(password, rows[0].password_hash))) throw new HttpError(403, "That password isn't right");
    try {
      const updated = await pool.query("update users set email = $1 where id = $2 returning *", [email ?? null, req.userId]);
      res.json({ user: toUser(updated.rows[0]) });
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, "Another account already uses that email");
      throw err;
    }
  });

  return router;
}
