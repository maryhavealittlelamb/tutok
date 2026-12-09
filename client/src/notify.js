import { short } from "./format.js";
import { pushFlagOn } from "./push.js";

const PREF_KEY = "tutok.notifyGoal";
const DONE_KEY = "tutok.goalNotifiedOn";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

function store(fn, fallback) {
  try {
    return fn(window.localStorage);
  } catch {
    return fallback; // storage can be blocked (private mode)
  }
}

export const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

// The setting is kept per device: it only counts if the browser has also granted permission.
export function readNotifyPref() {
  return notificationsSupported() && Notification.permission === "granted" && store((s) => s.getItem(PREF_KEY) === "1", false);
}

export async function enableNotify() {
  if (!notificationsSupported()) return "unsupported";
  const result = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (result === "granted") store((s) => s.setItem(PREF_KEY, "1"));
  return result;
}

export function disableNotify() {
  store((s) => s.setItem(PREF_KEY, "0"));
}

// Shows "daily goal reached" once per day. Uses the service worker when there is one (works for installed apps),
// otherwise a plain notification.
export async function notifyGoalReached(goalMs) {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  if (pushFlagOn()) return; // the server sends this one, even with the app closed
  if (store((s) => s.getItem(DONE_KEY) === today(), false)) return;
  store((s) => s.setItem(DONE_KEY, today()));

  const title = "Daily goal reached";
  const options = { body: `You've studied ${short(goalMs)} today. Nice work.`, icon: "/icon-192.png", tag: "tutok-goal" };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    // fall through to the plain notification
  }
  try {
    new Notification(title, options);
  } catch {
    // some mobile browsers only allow service worker notifications
  }
}
