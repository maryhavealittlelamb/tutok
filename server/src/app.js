import fs from "node:fs";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { HttpError } from "./lib/http.js";
import { requireAuth } from "./middleware/auth.js";
import { authRouter } from "./routes/auth.js";
import { meRouter } from "./routes/me.js";
import { subjectsRouter } from "./routes/subjects.js";
import { timerRouter } from "./routes/timer.js";
import { sessionsRouter } from "./routes/sessions.js";
import { friendsRouter } from "./routes/friends.js";
import { groupsRouter } from "./routes/groups.js";
import { notificationsRouter } from "./routes/notifications.js";
import { feedbackRouter } from "./routes/feedback.js";
import { tasksRouter } from "./routes/tasks.js";
import { statsRouter } from "./routes/stats.js";
import { createMailer } from "./lib/mailer.js";
import { createPush } from "./lib/push.js";
import { pushRouter } from "./routes/push.js";
import { plantRouter } from "./routes/plant.js";

// Builds the Express app. The pool and config are passed in so tests can use their own.
export function createApp({ pool, config, mailer = createMailer(config), push = createPush(config) }) {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          // Browsers like Safari would try to load http://localhost over https.
          "upgrade-insecure-requests": null,
        },
      },
    }),
  );
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  const ctx = { pool, config, mailer, push };
  const auth = requireAuth(config);

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/auth", authRouter(ctx));
  app.use("/api/me", auth, meRouter(ctx));
  app.use("/api/subjects", auth, subjectsRouter(ctx));
  app.use("/api/timer", auth, timerRouter(ctx));
  app.use("/api/sessions", auth, sessionsRouter(ctx));
  app.use("/api/friends", auth, friendsRouter(ctx));
  app.use("/api/groups", auth, groupsRouter(ctx));
  app.use("/api/notifications", auth, notificationsRouter(ctx));
  app.use("/api/feedback", auth, feedbackRouter(ctx));
  app.use("/api/plant", auth, plantRouter(ctx));
  app.use("/api/tasks", auth, tasksRouter(ctx));
  app.use("/api/stats", auth, statsRouter(ctx));
  app.use("/api/push", auth, pushRouter(ctx));
  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

  // In production, serve the built React app and fall back to index.html for any other page.
  const indexFile = config.clientDist && path.join(config.clientDist, "index.html");
  if (indexFile && fs.existsSync(indexFile)) {
    app.use(express.static(config.clientDist));
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      res.sendFile(indexFile);
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request too large" });
    console.error(err);
    res.status(500).json({ error: "Something went wrong on our side" });
  });

  return app;
}
