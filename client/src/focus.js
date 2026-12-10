import { useEffect, useRef } from "react";
import { api } from "./api.js";

const isAway = () => document.visibilityState === "hidden" || !document.hasFocus();

// While `enabled`, tells the server when you leave Tutok (tab hidden or window unfocused) and when you come back.
// The server counts it and may pause the timer. `onReturn` gets the server's answer.
export function useFocusWatch(enabled, onReturn) {
  const callback = useRef(onReturn);
  callback.current = onReturn;

  useEffect(() => {
    if (!enabled) return undefined;
    let away = false;
    let dead = false;

    const check = () => {
      const now = isAway();
      if (now && !away) {
        away = true;
        api.post("/timer/leave", {}, { keepalive: true }).catch(() => {});
      } else if (!now && away) {
        away = false;
        api
          .post("/timer/return")
          .then((res) => !dead && callback.current(res))
          .catch(() => {});
      }
    };
    const events = [
      [document, "visibilitychange"],
      [window, "blur"],
      [window, "focus"],
      [window, "pagehide"],
      [window, "pageshow"],
    ];
    for (const [target, name] of events) target.addEventListener(name, check);
    return () => {
      dead = true;
      for (const [target, name] of events) target.removeEventListener(name, check);
    };
  }, [enabled]);
}

// Asks the browser to confirm before the tab is closed or reloaded while a focus session is running.
export function useLeaveGuard(enabled) {
  useEffect(() => {
    if (!enabled) return undefined;
    const guard = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [enabled]);
}
