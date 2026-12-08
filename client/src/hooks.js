import { useEffect, useState } from "react";
import { api } from "./api.js";
import { periodRange } from "./format.js";

// Loads a leaderboard and refreshes it every 30 seconds while the tab is visible,
// so friends' "studying now" status and totals stay fairly fresh.
// Change `refreshKey` to force an immediate reload.
export function useLeaderboard(path, period, refreshKey = 0) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await api.get(`${path}?${new URLSearchParams(periodRange(period))}`);
        if (alive) {
          setRows(res.leaderboard);
          setError("");
        }
      } catch (err) {
        if (alive) setError(err.message);
      }
    }
    load();
    const tick = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [path, period, refreshKey]);

  return { rows, error };
}
