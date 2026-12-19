import { useState } from "react";
import Icon from "./Icon.jsx";

// Add a task: what to study, plus an optional subject and start time.
export default function TaskAdd({ subjects, onAdd, idPrefix = "task" }) {
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const text = title.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await onAdd({ title: text, subjectId: subjectId ? Number(subjectId) : null, time: time || null });
      setTitle("");
      setTime("");
    } catch {
      // the parent shows the error
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="task-add" onSubmit={submit}>
      <input id={`${idPrefix}-title`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task, e.g. Subnetting drills" aria-label="New task" maxLength={120} autoComplete="off" />
      <div className="task-add-row">
        <select id={`${idPrefix}-subject`} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject (optional)">
          <option value="">No subject</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <input id={`${idPrefix}-time`} type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Start time (optional)" />
        <button className="go" type="submit" disabled={busy || !title.trim()}>
          <Icon name="plus" size={17} /> Add
        </button>
      </div>
    </form>
  );
}
