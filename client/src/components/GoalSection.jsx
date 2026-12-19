import { useState } from "react";
import { short } from "../format.js";
import Icon from "./Icon.jsx";

export default function GoalSection({ totalMs, goalMinutes, onSave }) {
  const [editing, setEditing] = useState(false);
  const [hours, setHours] = useState(String(goalMinutes / 60));
  const [error, setError] = useState("");

  const goalMs = goalMinutes * 60000;
  const pct = Math.min(100, Math.round((totalMs / goalMs) * 100));
  const reached = totalMs >= goalMs;

  function open() {
    setHours(String(goalMinutes / 60));
    setError("");
    setEditing((v) => !v);
  }

  async function submit(e) {
    e.preventDefault();
    const h = parseFloat(hours);
    if (!(h >= 0.5 && h <= 16)) {
      setError("Choose between 0.5 and 16 hours.");
      return;
    }
    try {
      await onSave(Math.round(h * 2) * 30); // whole half-hours, in minutes
      setEditing(false);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="goal" aria-label="Daily goal">
      <div className="goal-top">
        <h2>
          <Icon name="target" size={18} /> Daily goal
        </h2>
        <span className="nums">
          {short(totalMs)} of {short(goalMs)}
        </span>
      </div>
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progress toward daily goal">
        <div className="fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="goal-foot">
        <span>{reached ? "Goal reached. Anything more is a bonus." : `${short(goalMs - totalMs)} to go (${pct}%).`}</span>
        <button className="chipbtn" type="button" onClick={open}>
          <Icon name="pencil" size={14} /> Change goal
        </button>
      </div>
      {editing && (
        <form className="goal-edit" onSubmit={submit}>
          <label htmlFor="goal-input">Hours per day</label>
          <input
            id="goal-input"
            type="number"
            min="0.5"
            max="16"
            step="0.5"
            inputMode="decimal"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            autoFocus
          />
          <button type="submit">
            <Icon name="check" size={16} /> Save
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
