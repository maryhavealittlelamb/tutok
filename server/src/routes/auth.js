import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { toUser } from "../lib/serialize.js";
import { COOKIE, setAuthCookie } from "../middleware/auth.js";

const registerSchema = z.object({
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

export function authRouter({ pool, config }) {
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

  router.post("/register", async (req, res) => {
    const { username, password } = parse(registerSchema, req.body);
    const hash = await bcrypt.hash(password, 10);
    try {
      const { rows } = await pool.query(
        "insert into users (username, password_hash) values ($1, $2) returning *",
        [username, hash],
      );
      setAuthCookie(res, rows[0].id, config);
      res.status(201).json({ user: toUser(rows[0]) });
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, "That username is taken");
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

  router.post("/logout", (_req, res) => {
    res.clearCookie(COOKIE);
    res.status(204).end();
  });

  return router;
}
