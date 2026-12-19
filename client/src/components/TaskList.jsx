import { colorVar } from "../colors.js";
import { timeText } from "../planner.js";
import Icon from "./Icon.jsx";

// Tasks with a tick box, the subject, the time, and a remove button.
// onStudy (optional) shows a small play button that picks the task's subject on the timer.
export default function TaskList({ idPrefix = "task", tasks, onToggle, onRemove, onStudy, empty }) {
  if (!tasks.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="tasks">
      {tasks.map((t) => (
        <li key={t.id} className={t.done ? "done" : undefined}>
          <input
            type="checkbox"
            id={`${idPrefix}-${t.id}`}
            checked={t.done}
            onChange={() => onToggle(t)}
          />
          <label htmlFor={`${idPrefix}-${t.id}`} className="task-main">
            <span className="task-title">{t.title}</span>
            <span className="task-meta">
              {t.time && <span>{timeText(t.time)}</span>}
              {t.subject && (
                <span className="task-subj">
                  <span className="sdot" style={{ background: colorVar(t.subject.color) }} /> {t.subject.name}
                </span>
              )}
            </span>
          </label>
          {onStudy && t.subject && !t.done && (
            <button type="button" className="iconbtn" aria-label={`Study ${t.subject.name}`} title={`Study ${t.subject.name}`} onClick={() => onStudy(t.subject.id)}>
              <Icon name="play" size={16} />
            </button>
          )}
          <button type="button" className="iconbtn remove" aria-label={`Remove task: ${t.title}`} onClick={() => onRemove(t)}>
            <Icon name="trash" size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}
