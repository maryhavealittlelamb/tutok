// Date helpers for the planner. A "day" is a plain string like "2026-12-20" in the viewer's own calendar,
// the same way the server stores it, so there are no time zone surprises.
const pad = (n) => String(n).padStart(2, "0");

export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayYmd = () => ymd(new Date());
export const fromYmd = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// The 42 days (6 weeks, Monday first) that fill the month grid, including a few days of the neighbouring months.
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i));
}

export const monthTitle = (year, month) => new Date(year, month, 1).toLocaleDateString([], { month: "long", year: "numeric" });
export const dayTitle = (s) => fromYmd(s).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

// "14:30" -> "2:30 PM" in the viewer's format.
export const timeText = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};
