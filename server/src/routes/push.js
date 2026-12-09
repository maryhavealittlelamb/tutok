import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../lib/http.js";
import { sendToUser } from "../lib/goalNotifier.js";

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(1000).startsWith("https://", "Push endpoint must use https"),
    keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
  }),
  tz: z.string().min(1).max(64).default("UTC"),
});
const endpointSchema = z.object({ endpoint: z.string().url().max(1000) });

const MAX_DEVICES = 10;

export function pushRouter({ pool, push }) {
  const router = Router();
  const lastTest = new Map(); // userId -> time of the last test message

  router.get("/options", (_req, res) => res.json({ enabled: push.enabled, publicKey: push.publicKey }));

  router.post("/subscribe", async (req, res) => {
    if (!push.enabled) throw new HttpError(503, "Push notifications aren't set up on this server");
    const { subscription, tz } = parse(subscribeSchema, req.body);
    try {
      await pool.query("select now() at time zone $1", [tz]);
    } catch (err) {
      if (err.code === "22023") throw new HttpError(400, "Unknown time zone");
      throw err;
    }
    // The same browser can switch accounts, so the endpoint moves to whoever subscribed last.
    await pool.query(
      `insert into push_subscriptions (user_id, endpoint, p256dh, auth, tz) values ($1, $2, $3, $4, $5)
       on conflict (endpoint) do update set user_id = $1, p256dh = $3, auth = $4, tz = $5`,
      [req.userId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth, tz],
    );
    await pool.query(
      `delete from push_subscriptions where user_id = $1 and id not in
         (select id from push_subscriptions where user_id = $1 order by id desc limit $2)`,
      [req.userId, MAX_DEVICES],
    );
    res.status(201).json({ ok: true });
  });

  router.post("/unsubscribe", async (req, res) => {
    const { endpoint } = parse(endpointSchema, req.body);
    await pool.query("delete from push_subscriptions where endpoint = $1 and user_id = $2", [endpoint, req.userId]);
    res.status(204).end();
  });

  // Lets a person check that notifications reach this device.
  router.post("/test", async (req, res) => {
    if (!push.enabled) throw new HttpError(503, "Push notifications aren't set up on this server");
    const { endpoint } = parse(endpointSchema, req.body);
    const now = Date.now();
    if (now - (lastTest.get(req.userId) || 0) < 10000) throw new HttpError(429, "Wait a few seconds before sending another test");
    lastTest.set(req.userId, now);
    const own = await pool.query("select 1 from push_subscriptions where endpoint = $1 and user_id = $2", [endpoint, req.userId]);
    if (!own.rowCount) throw new HttpError(404, "This device isn't subscribed");
    const delivered = await sendToUser(pool, push, req.userId, {
      title: "Tutok test",
      body: "Notifications work on this device.",
      url: "/",
    });
    if (!delivered) throw new HttpError(502, "The push service didn't accept the message. Turn notifications off and on again, then retry.");
    res.json({ ok: true });
  });

  return router;
}
