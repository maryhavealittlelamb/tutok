import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { colorVar } from "../colors.js";
import { dayTitle, monthGrid, monthTitle, todayYmd, ymd } from "../planner.js";
import Icon from "./Icon.jsx";
import TaskAdd from "./TaskAdd.jsx";
import TaskList from "./TaskList.jsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// A month calendar. Tap a day to see its tasks and add more.
export default function PlannerPage() {
  const today = todayYmd();
  const now = new Date();
  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(today);
  const [tasks, setTasks] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [error, setError] = useState("");

  const cells = useMemo(() => monthGrid(view.year, view.month), [view]);
  const from = ymd(cells[0]);
  const to = ymd(cells[41]);

  const load = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([api.get(`/tasks?from=${from}&to=${to}`), api.get("/subjects")]);
      setTasks(t.tasks);
      setSubjects(s.subjects);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [from, to]);
  useEffect(() => {
    load();
  }, [load]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const t of tasks) map.set(t.day, [...(map.get(t.day) || []), t]);
    return map;
  }, [tasks]);

  const dayTasks = byDay.get(selected) || [];
  const done = dayTasks.filter((t) => t.done).length;

  function shift(delta) {
    const d = new Date(view.year, view.month + delta, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  }
  function goToday() {
    const d = new Date();
    setView({ year: d.getFullYear(), month: d.getMonth() });
    setSelected(todayYmd());
  }
  function pick(d) {
    setSelected(ymd(d));
    if (d.getMonth() !== view.month) setView({ year: d.getFullYear(), month: d.getMonth() });
  }

  async function add({ title, subjectId, time }) {
    try {
      const res = await api.post("/tasks", { day: selected, title, subjectId, time });
      setTasks((list) => [...list, res.task]);
      setError("");
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }
  async function toggle(t) {
    setTasks((list) => list.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)));
    try {
      await api.patch(`/tasks/${t.id}`, { done: !t.done });
    } catch (err) {
      setTasks((list) => list.map((x) => (x.id === t.id ? t : x)));
      setError(err.message);
    }
  }
  async function remove(t) {
    try {
      await api.del(`/tasks/${t.id}`);
      setTasks((list) => list.filter((x) => x.id !== t.id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="planner" aria-label="Planner">
      <div className="cal card">
        <div className="cal-head">
          <h2 aria-live="polite">{monthTitle(view.year, view.month)}</h2>
          <span className="cal-nav">
            <button type="button" className="chipbtn" onClick={goToday}>Today</button>
            <button type="button" className="iconbtn" aria-label="Previous month" onClick={() => shift(-1)}>
              <Icon name="arrow-left" size={18} />
            </button>
            <button type="button" className="iconbtn" aria-label="Next month" onClick={() => shift(1)}>
              <Icon name="arrow-right" size={18} />
            </button>
          </span>
        </div>

        <div className="cal-grid" role="grid" aria-label={monthTitle(view.year, view.month)}>
          {WEEKDAYS.map((w) => (
            <span key={w} className="cal-dow" role="columnheader">{w}</span>
          ))}
          {cells.map((d) => {
            const key = ymd(d);
            const list = byDay.get(key) || [];
            const doneN = list.filter((t) => t.done).length;
            const label = `${d.toLocaleDateString([], { month: "long", day: "numeric" })}, ${list.length ? `${list.length} ${list.length === 1 ? "task" : "tasks"}, ${doneN} done` : "no tasks"}`;
            return (
              <button
                key={key}
                type="button"
                role="gridcell"
                className={`cal-day${d.getMonth() !== view.month ? " other" : ""}${key === today ? " today" : ""}`}
                aria-pressed={key === selected}
                aria-current={key === today ? "date" : undefined}
                aria-label={label}
                onClick={() => pick(d)}
              >
                <span className="cal-num">{d.getDate()}</span>
                <span className="cal-dots" aria-hidden="true">
                  {list.slice(0, 4).map((t) => (
                    <i key={t.id} className={t.done ? "done" : undefined} style={{ background: t.subject ? colorVar(t.subject.color) : "var(--muted)" }} />
                  ))}
                  {list.length > 4 && <b>+</b>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="day-panel card">
        <div className="day-head">
          <h3>{dayTitle(selected)}{selected === today && <span className="badge">today</span>}</h3>
          {dayTasks.length > 0 && <span className="hint">{done} of {dayTasks.length} done</span>}
        </div>
        <TaskList idPrefix="planner-task" tasks={dayTasks} onToggle={toggle} onRemove={remove} empty="Nothing planned for this day yet." />
        <TaskAdd subjects={subjects} onAdd={add} idPrefix="planner" />
      </div>
    </section>
  );
}
