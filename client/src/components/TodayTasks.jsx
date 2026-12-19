import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { todayYmd } from "../planner.js";
import Icon from "./Icon.jsx";
import TaskAdd from "./TaskAdd.jsx";
import TaskList from "./TaskList.jsx";

// Today's planned tasks, on the timer page. The play button picks the task's subject for the timer.
export default function TodayTasks({ subjects, canPick, onPick }) {
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const day = todayYmd();
    try {
      setTasks((await api.get(`/tasks?from=${day}&to=${day}`)).tasks);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
    // Picks up changes made on another device, and a new day if the tab was left open overnight.
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  async function add({ title, subjectId, time }) {
    try {
      const res = await api.post("/tasks", { day: todayYmd(), title, subjectId, time });
      setTasks((list) => [...(list || []), res.task]);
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

  if (tasks === null && !error) return null;
  const list = tasks || [];
  const done = list.filter((t) => t.done).length;

  return (
    <section className="card today" aria-label="Today's tasks">
      <div className="day-head">
        <h3><Icon name="list" size={17} /> Today's tasks</h3>
        {list.length > 0 && <span className="hint">{done} of {list.length} done</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <TaskList idPrefix="today-task" tasks={list} onToggle={toggle} onRemove={remove} onStudy={canPick ? onPick : undefined} empty="Nothing planned for today. Add a task, or plan ahead in the Planner." />
      {adding ? (
        <TaskAdd subjects={subjects} onAdd={add} idPrefix="today" />
      ) : (
        <button type="button" className="chipbtn" onClick={() => setAdding(true)}>
          <Icon name="plus" size={15} /> Add a task
        </button>
      )}
    </section>
  );
}
