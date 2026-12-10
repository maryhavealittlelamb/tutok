import { useEffect, useState } from "react";
import { api } from "../api.js";
import { colorVar } from "../colors.js";
import { awayText, short } from "../format.js";
import BarChart from "./BarChart.jsx";

const RANGES = [
  [7, "7 days"],
  [30, "30 days"],
  [90, "90 days"],
];

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const dayName = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

export default function StatsPage({ user }) {
  const [days, setDays] = useState(7);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      try {
        const res = await api.get(`/stats?${new URLSearchParams({ days, tz })}`);
        if (alive) {
          setStats(res);
          setError("");
        }
      } catch (err) {
        if (alive) setError(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [days]);

  if (!stats) {
    return error ? <p className="error" role="alert">{error}</p> : <div className="boot">Loading…</div>;
  }

  const { streak, totals, daily, bySubject } = stats;
  const goalMs = user.dailyGoalMinutes * 60000;
  const maxSubject = bySubject[0]?.totalMs || 1;
  const summary = `Time studied per day over the last ${days} days. ${short(totals.totalMs)} in total${
    totals.bestDay ? `, best day ${dayName(totals.bestDay.date)} with ${short(totals.bestDay.totalMs)}` : ""
  }. Use the left and right arrow keys to read each day.`;

  let streakNote;
  if (streak.todayCounts) streakNote = `Today counts: you've studied ${short(streak.todayMs)}.`;
  else if (streak.current > 0) streakNote = `Study ${streak.minMinutes} minutes today to keep it going. You've done ${short(streak.todayMs)} so far.`;
  else streakNote = `Study ${streak.minMinutes} minutes today to start a streak.`;

  return (
    <div className={`page${loading ? " refetching" : ""}`}>
      <section className="panel streak" aria-label="Study streak">
        <div className="streak-main">
          <span className="hero">{streak.current}</span>
          <span className="hero-label">{streak.current === 1 ? "day streak" : "day streak"}</span>
        </div>
        <p className="note">{streakNote}</p>
        <p className="note">
          Longest streak: {streak.longest} {streak.longest === 1 ? "day" : "days"}. A day counts when you study at least {streak.minMinutes} minutes.
        </p>
      </section>

      <div className="panel-head">
        <h2>Your numbers</h2>
        <div className="seg" role="group" aria-label="Time range">
          {RANGES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <dl className="stats stats4" aria-label={`Last ${days} days`}>
        <div className="stat">
          <dt>Total</dt>
          <dd>{short(totals.totalMs)}</dd>
        </div>
        <div className="stat">
          <dt>Average per day</dt>
          <dd>{short(totals.averagePerDayMs)}</dd>
        </div>
        <div className="stat">
          <dt>Best day</dt>
          <dd>{totals.bestDay ? short(totals.bestDay.totalMs) : "None yet"}</dd>
          {totals.bestDay && <small>{dayName(totals.bestDay.date)}</small>}
        </div>
        <div className="stat">
          <dt>Days studied</dt>
          <dd>
            {totals.activeDays} of {days}
          </dd>
          <small>{totals.sessions} {totals.sessions === 1 ? "session" : "sessions"}</small>
        </div>
      </dl>
      {totals.leaves > 0 && (
        <p className="hint focus-total">
          Focus mode: you left Tutok {totals.leaves} {totals.leaves === 1 ? "time" : "times"} in these {days} days, {awayText(totals.awayMs)} away in total.
        </p>
      )}

      <section className="panel" aria-label="Time per day">
        <h2>Time per day</h2>
        <BarChart data={daily} goalMs={goalMs} summary={summary} />
        <p className="note">The line is your daily goal. Only finished sessions are counted; the session you have open is added when you press Finish.</p>
        <details className="table-view">
          <summary>Show as a table</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Time</th>
                  <th scope="col">Sessions</th>
                </tr>
              </thead>
              <tbody>
                {[...daily].reverse().map((d) => (
                  <tr key={d.date}>
                    <th scope="row">{dayName(d.date)}</th>
                    <td>{d.totalMs > 0 ? short(d.totalMs) : "0"}</td>
                    <td>{d.sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="by panel" aria-label="Time by subject">
        <h2>By subject</h2>
        {bySubject.length === 0 ? (
          <div className="empty">Nothing tracked in this period yet.</div>
        ) : (
          <div>
            {bySubject.map((r) => (
              <div className="by-row" key={r.name}>
                <span className="by-name">
                  <span className="sdot" style={{ background: colorVar(r.color) }} />
                  <span className="t">{r.name}</span>
                </span>
                <span className="by-len">{short(r.totalMs)}</span>
                <div className="by-bar">
                  <i style={{ width: `${Math.max(2, Math.round((r.totalMs / maxSubject) * 100))}%`, background: colorVar(r.color) }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
