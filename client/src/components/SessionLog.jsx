import { colorVar } from "../colors.js";
import { awayText, short, timeOfDay } from "../format.js";
import Icon from "./Icon.jsx";

export default function SessionLog({ sessions, onRemove }) {
  return (
    <section className="log" aria-label="Sessions">
      <h2>
        <Icon name="list" size={18} /> Today's sessions
      </h2>
      {sessions.length === 0 ? (
        <div className="empty">No finished sessions yet today. Each time you press Finish, it shows up here.</div>
      ) : (
        <ul>
          {[...sessions].reverse().map((s) => (
            <li key={s.id}>
              <span className="who">
                <span className="sdot" style={{ background: colorVar(s.subjectColor) }} />
                <span className="t">{s.subjectName}</span>
              </span>
              <span className="len">{short(s.durationMs)}</span>
              <span className="range">
                {timeOfDay(s.startedAt)} to {timeOfDay(s.endedAt)}
              </span>
              {s.leaves > 0 && (
                <span className="focus-note">
                  Left Tutok {s.leaves} {s.leaves === 1 ? "time" : "times"}, {awayText(s.awayMs)} away
                </span>
              )}
              <button className="iconbtn remove" type="button" title="Remove this session" aria-label={`Remove ${s.subjectName} session at ${timeOfDay(s.startedAt)}`} onClick={() => onRemove(s.id)}>
                <Icon name="trash" size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
