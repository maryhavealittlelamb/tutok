import { api } from "./api.js";

const FLAG = "tutok.pushOn";

function store(fn, fallback) {
  try {
    return fn(window.localStorage);
  } catch {
    return fallback;
  }
}

// True when this browser can receive pushes. (iPhone only after Add to Home Screen.)
export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// True on this device when push is switched on, so the in-page notification stays quiet and you never get two.
export const pushFlagOn = () => store((s) => s.getItem(FLAG) === "1", false);
const setFlag = (on) => store((s) => s.setItem(FLAG, on ? "1" : "0"));

const toKey = (b64) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

async function registration() {
  // The service worker is only registered in the built app, so this never hangs in development.
  const reg = await navigator.serviceWorker.getRegistration();
  return reg || null;
}

export async function loadPushOptions() {
  if (!pushSupported()) return { available: false };
  const reg = await registration();
  if (!reg) return { available: false };
  const o = await api.get("/push/options");
  return { available: o.enabled, publicKey: o.publicKey };
}

// Is this device subscribed right now? Also repairs the flag if the browser dropped the subscription.
export async function currentSubscription() {
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  const on = !!sub && Notification.permission === "granted";
  setFlag(on);
  return on ? sub : null;
}

export async function enablePush(publicKey) {
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return "blocked";
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
  await api.post("/push/subscribe", { subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  setFlag(true);
  return "granted";
}

export async function disablePush() {
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  setFlag(false);
  if (!sub) return;
  try {
    await api.post("/push/unsubscribe", { endpoint: sub.endpoint });
  } finally {
    await sub.unsubscribe();
  }
}

export async function sendTest() {
  const sub = await currentSubscription();
  if (!sub) throw new Error("This device isn't subscribed yet");
  await api.post("/push/test", { endpoint: sub.endpoint });
}
