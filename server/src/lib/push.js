import * as webpush from "web-push";

// Sends Web Push messages. Without VAPID keys it is switched off and the app falls back to
// notifications that only work while Tutok is open.
export function createPush(config) {
  if (!config.push) return { enabled: false, publicKey: null, send: async () => {} };
  const { publicKey, privateKey, subject } = config.push;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return {
    enabled: true,
    publicKey,
    // subscription: { endpoint, p256dh, auth }. Throws an error with statusCode 404 or 410 when it is gone for good.
    send: (sub, payload) =>
      webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
        TTL: 60 * 60,
        urgency: "normal",
      }),
  };
}
