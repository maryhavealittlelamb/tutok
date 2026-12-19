const pad = (n) => String(n).padStart(2, "0");

// 3725000 -> "01:02:05"
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// 3725000 -> "1h 02m", 1800000 -> "30m", 7200000 -> "2h"
export function short(ms) {
  const m = Math.round(ms / 60000);
  const h = Math.floor(m / 60);
  if (!h) return `${m}m`;
  return m % 60 ? `${h}h ${pad(m % 60)}m` : `${h}h`;
}

// 8000 -> "8s", 130000 -> "2m 10s", 3725000 -> "1h 02m"
export function awayText(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 60)}m`;
  return short(ms);
}

export function timeOfDay(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// Start of the viewer's local day, in milliseconds.
export function dayStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// The date-time range for a leaderboard period, using the viewer's local time zone.
// "today" is midnight to midnight; "week" starts on Monday.
export function periodRange(period) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (period === "week") {
    const sinceMonday = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - sinceMonday);
  }
  const end = new Date(start);
  end.setDate(end.getDate() + (period === "week" ? 7 : 1));
  return { from: start.toISOString(), to: end.toISOString() };
}

// "just now", "5m ago", "3h ago", "2d ago", then a date.
export function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}
