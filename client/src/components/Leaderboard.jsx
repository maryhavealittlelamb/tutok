import Avatar from "./Avatar.jsx";
import { short } from "../format.js";

const STATUS_TEXT = { studying: "Studying now", paused: "On a break", idle: "" };

export function PeriodToggle({ value, onChange }) {
  return (
    <div className="seg" role="group" aria-label="Time period">
      {[
        ["today", "Today"],
        ["week", "This week"],
      ].map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// rows come from the API, already sorted and ranked.
export default function Leaderboard({ rows, error, emptyText }) {
  if (error && !rows) return <p className="error" role="alert">{error}</p>;
  if (!rows) return <div className="empty">Loading…</div>;
  if (rows.length === 0) return <div className="empty">{emptyText}</div>;
  return (
    <ol className="board">
      {rows.map((r) => (
        <li key={r.userId} className={r.isMe ? "me" : undefined}>
          <span className="rank" aria-label={`Rank ${r.rank}`}>
            {r.rank}
          </span>
          <span className="board-name">
            <Avatar avatar={r.avatar} name={r.username} size={26} />
            <span className="t">{r.username}</span>
            {r.isMe && <span className="badge">you</span>}
            {STATUS_TEXT[r.status] && (
              <span className={`live ${r.status}`}>
                <span className="dot" />
                {STATUS_TEXT[r.status]}
              </span>
            )}
          </span>
          <span className="total">{short(r.totalMs)}</span>
        </li>
      ))}
    </ol>
  );
}
