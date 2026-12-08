import jwt from "jsonwebtoken";
import { HttpError } from "../lib/http.js";

export const COOKIE = "tutok_token";

export function setAuthCookie(res, userId, config) {
  const token = jwt.sign({}, config.jwtSecret, {
    subject: String(userId),
    expiresIn: `${config.tokenDays}d`,
  });
  res.cookie(COOKIE, token, {
    httpOnly: true, // JavaScript in the page can't read it
    sameSite: "lax", // not sent on cross-site POSTs
    secure: config.isProd,
    maxAge: config.tokenDays * 24 * 60 * 60 * 1000,
  });
}

export function requireAuth(config) {
  return (req, _res, next) => {
    const token = req.cookies?.[COOKIE];
    if (!token) return next(new HttpError(401, "Please log in"));
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      req.userId = Number(payload.sub);
      next();
    } catch {
      next(new HttpError(401, "Please log in"));
    }
  };
}
