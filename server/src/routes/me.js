import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import bcrypt from "bcryptjs";
import { emailField } from "./auth.js";
import { toUser } from "../lib/serialize.js";
import { PAUSE_CHOICES } from "../lib/focus.js";
import { AVATAR_ICONS, AVATAR_COLORS, THEME_MODES, THEME_ACCENTS } from "../lib/appearance.js";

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
    avatarIcon: z.enum(AVATAR_ICONS).nullable().optional(), // null goes back to initials
    avatarColor: z.enum(AVATAR_COLORS).optional(),
    themeMode: z.enum(THEME_MODES).optional(),
    themeAccent: z.enum(THEME_ACCENTS).optional(),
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
    const v = parse(updateSchema, req.body);
    // Each setting is only changed when the request mentions it. avatarIcon can be set to null on purpose.
    const columns = {
      daily_goal_minutes: v.dailyGoalMinutes,
      focus_mode: v.focusMode,
      focus_pause_seconds: v.focusPauseSeconds,
      avatar_icon: v.avatarIcon,
      avatar_color: v.avatarColor,
      theme_mode: v.themeMode,
      theme_accent: v.themeAccent,
    };
    const sets = [];
    const values = [];
    for (const [column, value] of Object.entries(columns)) {
      if (value === undefined) continue;
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    }
    values.push(req.userId);
    const { rows } = await pool.query(`update users set ${sets.join(", ")} where id = $${values.length} returning *`, values);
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
