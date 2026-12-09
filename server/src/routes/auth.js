import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import crypto from "node:crypto";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { toUser } from "../lib/serialize.js";
import { COOKIE, setAuthCookie } from "../middleware/auth.js";
import { resetEmail } from "../lib/resetEmail.js";

// An email is optional. It is only used to reset a forgotten password. An empty field means "none".
export const emailField = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().toLowerCase().max(254, "Email is too long").email("Enter a valid email address").optional(),
);

const registerSchema = z.object({
  email: emailField,
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{3,24}$/, "Username must be 3-24 letters, numbers or underscores"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be 72 characters or fewer"),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username").max(100),
  password: z.string().min(1, "Enter your password").max(200),
});

// Compared against when the username doesn't exist, so a missing user and a wrong password take the same time.
const DUMMY_HASH = bcrypt.hashSync("tutok-dummy-password", 10);

const forgotSchema = z.object({ email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address") });
const resetSchema = z.object({
  token: z.string().min(20).max(200),
  password: registerSchema.shape.password,
});

const RESET_MINUTES = 60;
const hashToken = (t) => crypto.createHash("sha256").update(t).digest("hex");

export function authRouter({ pool, config, mailer }) {
  const router = Router();

  if (config.rateLimit) {
    router.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 30,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many attempts. Try again in a few minutes." },
      }),
    );
  }

  // Reset requests are costly to abuse (they send email), so they get their own, tighter limit.
  const resetLimiter = config.rateLimit
    ? rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 8,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many reset requests. Try again in an hour." },
      })
    : (_req, _res, next) => next();

  router.post("/register", async (req, res) => {
    const { username, password, email } = parse(registerSchema, req.body);
    const hash = await bcrypt.hash(password, 10);
    try {
      const { rows } = await pool.query(
        "insert into users (username, password_hash, email) values ($1, $2, $3) returning *",
        [username, hash, email ?? null],
      );
      setAuthCookie(res, rows[0].id, config);
      res.status(201).json({ user: toUser(rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        if (err.constraint === "users_email_lower_idx") throw new HttpError(409, "Another account already uses that email");
        throw new HttpError(409, "That username is taken");
      }
      throw err;
    }
  });

  router.post("/login", async (req, res) => {
    const { username, password } = parse(loginSchema, req.body);
    const { rows } = await pool.query("select * from users where lower(username) = lower($1)", [username]);
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, "Wrong username or password");
    setAuthCookie(res, user.id, config);
    res.json({ user: toUser(user) });
  });

  // Lets the login page decide whether to show "Forgot password?".
  router.get("/options", (_req, res) => res.json({ passwordReset: mailer.enabled }));

  // Always answers the same way, so nobody can use this form to find out which emails have accounts.
  router.post("/forgot", resetLimiter, async (req, res) => {
    if (!mailer.enabled) throw new HttpError(503, "Password reset isn't set up on this server yet");
    const { email } = parse(forgotSchema, req.body);
    const { rows } = await pool.query("select id, username from users where lower(email) = $1", [email]);
    const user = rows[0];
    if (user) {
      // One link per minute per account, so the form can't be used to flood someone's inbox.
      const recent = await pool.query(
        "select 1 from password_resets where user_id = $1 and created_at > now() - interval '1 minute'",
        [user.id],
      );
      if (!recent.rowCount) {
        const token = crypto.randomBytes(32).toString("hex");
        await pool.query("delete from password_resets where user_id = $1", [user.id]);
        await pool.query(
          "insert into password_resets (user_id, token_hash, expires_at) values ($1, $2, now() + make_interval(mins => $3))",
          [user.id, hashToken(token), RESET_MINUTES],
        );
        const mail = resetEmail({ username: user.username, link: `${config.appUrl}/#reset=${token}` });
        try {
          await mailer.send({ to: email, ...mail });
        } catch (err) {
          console.error("Could not send reset email:", err.message);
        }
      }
    }
    res.json({ ok: true });
  });

  router.post("/reset", resetLimiter, async (req, res) => {
    const { token, password } = parse(resetSchema, req.body);
    const hash = await bcrypt.hash(password, 10);
    const client = await pool.connect();
    try {
      await client.query("begin");
      // Deleting the row makes the link work exactly once, even if two requests arrive together.
      const used = await client.query(
        "delete from password_resets where token_hash = $1 and expires_at > now() returning user_id",
        [hashToken(token)],
      );
      if (!used.rowCount) {
        await client.query("rollback");
        throw new HttpError(400, "This reset link is invalid or has expired. Ask for a new one.");
      }
      const userId = used.rows[0].user_id;
      const { rows } = await client.query("update users set password_hash = $1 where id = $2 returning *", [hash, userId]);
      await client.query("delete from password_resets where user_id = $1", [userId]);
      await client.query("commit");
      setAuthCookie(res, userId, config);
      res.json({ user: toUser(rows[0]) });
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  });

  router.post("/logout", (_req, res) => {
    res.clearCookie(COOKIE);
    res.status(204).end();
  });

  return router;
}
