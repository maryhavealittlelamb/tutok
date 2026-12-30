import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { colorFg, colorVar } from "../colors.js";
import { awayText, clock, dayStart } from "../format.js";
import { useFocusWatch, useLeaveGuard } from "../focus.js";
import { notificationsSupported, notifyGoalReached, readNotifyPref } from "../notify.js";
import FocusSection from "./FocusSection.jsx";
import GoalSection from "./GoalSection.jsx";
import TodayTasks from "./TodayTasks.jsx";
import PlantCard from "./PlantCard.jsx";
import Icon from "./Icon.jsx";
import NotifyToggle from "./NotifyToggle.jsx";
import SessionLog from "./SessionLog.jsx";
import Stats from "./Stats.jsx";
import SubjectPicker from "./SubjectPicker.jsx";

export default function Dashboard({ user, onUserChange, onLogout }) {
  const [subjects, setSubjects] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [timer, setTimer] = useState(null); // the open session, or null
  const [offset, setOffset] = useState(0); // server clock minus this device's clock, in ms
  const [sessions, setSessions] = useState([]); // finished sessions that started today
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [awayNotice, setAwayNotice] = useState(null); // what happened while you were away, shown once

  const active = timer !== null;
  const running = Boolean(timer?.runningSince);

  // Keep the latest onLogout in a ref so the effects below don't re-run every time the parent re-renders.
  const logoutRef = useRef(onLogout);
  logoutRef.current = onLogout;

  // ----- loading -----
  const applyTimer = useCallback((res) => {
    setTimer(res.timer);
    setOffset(Date.parse(res.serverNow) - Date.now());
  }, []);

  const loadSessions = useCallback(async () => {
    const from = dayStart();
    const q = new URLSearchParams({
      from: new Date(from).toISOString(),
      to: new Date(from + 24 * 3600 * 1000).toISOString(),
    });
    const res = await api.get(`/sessions?${q}`);
    setSessions(res.sessions);
  }, []);

  // Pulls the latest from the server. Also runs when the tab becomes visible again,
  // so a timer started on another device shows up here.
  const refresh = useCallback(async () => {
    try {
      const [subs, tim] = await Promise.all([api.get("/subjects"), api.get("/timer"), loadSessions()]);
      setSubjects(subs.subjects);
      applyTimer(tim);
    } catch (err) {
      if (err.status === 401) logoutRef.current();
      else setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [applyTimer, loadSessions]);

  useEffect(() => {
    refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  // Redraw four times a second while the timer runs. The time itself comes from timestamps, not from counting ticks.
  useEffect(() => {
    if (!running) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  const elapsed = timer
    ? Math.max(0, timer.accumulatedMs + (timer.runningSince ? now + offset - Date.parse(timer.runningSince) : 0))
    : 0;

  useEffect(() => {
    document.title = running ? `${clock(elapsed)} · Tutok` : active ? `Paused ${clock(elapsed)} · Tutok` : "Tutok";
  }, [running, active, elapsed]);

  // ----- focus mode -----
  // The watch stays on while a session is open, even if the server pauses it while you are away,
  // so that coming back still reports what happened.
  useFocusWatch(user.focusMode && active, (res) => {
    applyTimer(res);
    if (res.away) setAwayNotice(res.away);
    refresh(); // other things may have changed while you were gone; this also settles any overlapping refresh
  });
  useLeaveGuard(user.focusMode && running);
  async function saveFocus(patch) {
    const res = await api.patch("/me", patch);
    onUserChange(res.user);
  }

  // ----- timer actions -----
  async function act(fn) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      if (err.status === 401) return logoutRef.current();
      setError(err.message);
      if (err.status === 409 || err.status === 404) refresh(); // another device changed things
    } finally {
      setBusy(false);
    }
  }

  const effectiveId = subjects.some((s) => s.id === selectedId) ? selectedId : (subjects[0]?.id ?? null);
  const picked = subjects.find((s) => s.id === effectiveId) || null;

  const start = () =>
    act(async () => {
      setAwayNotice(null);
      applyTimer(await api.post("/timer/start", { subjectId: effectiveId }));
    });
  const pause = () => act(async () => applyTimer(await api.post("/timer/pause")));
  const finish = () =>
    act(async () => {
      await api.post("/timer/finish");
      setTimer(null);
      await loadSessions();
    });

  // ----- subjects -----
  async function addSubject(name, color) {
    const res = await api.post("/subjects", { name, color });
    setSubjects((list) => [...list, res.subject]);
    setSelectedId(res.subject.id);
  }
  // Recoloring or renaming also updates old sessions and the open timer, so reload everything.
  const recolorSubject = (id, color) =>
    act(async () => {
      await api.patch(`/subjects/${id}`, { color });
      await refresh();
    });
  // Errors (like a duplicate name) are thrown to the picker, which shows them next to the field.
  async function renameSubject(id, name) {
    await api.patch(`/subjects/${id}`, { name });
    await refresh();
  }
  const removeSubject = (id) =>
    act(async () => {
      await api.del(`/subjects/${id}`);
      setSubjects((list) => list.filter((s) => s.id !== id));
    });

  // ----- goal and log -----
  async function saveGoal(minutes) {
    const res = await api.patch("/me", { dailyGoalMinutes: minutes });
    onUserChange(res.user);
  }
  const removeSession = (id) =>
    act(async () => {
      await api.del(`/sessions/${id}`);
      setSessions((list) => list.filter((s) => s.id !== id));
    });

  // ----- today's numbers -----
  let totalMs = 0;
  let longestMs = 0;
  const per = new Map();
  const addTo = (name, color, ms) => {
    const row = per.get(name) || { name, color, ms: 0 };
    row.ms += ms;
    per.set(name, row);
  };
  for (const s of sessions) {
    totalMs += s.durationMs;
    longestMs = Math.max(longestMs, s.durationMs);
    addTo(s.subjectName, s.subjectColor, s.durationMs);
  }
  if (active) {
    totalMs += elapsed;
    longestMs = Math.max(longestMs, elapsed);
    addTo(timer.subjectName, timer.subjectColor, elapsed);
  }
  const perSubject = [...per.values()].sort((a, b) => b.ms - a.ms);

  // Tell the user once a day when the goal is crossed while the app is open (opt-in, this device only).
  const goalMs = user.dailyGoalMinutes * 60000;
  const [notifyOn, setNotifyOn] = useState(readNotifyPref);
  const prevTotal = useRef(null);
  useEffect(() => {
    if (loading) return;
    const prev = prevTotal.current;
    prevTotal.current = totalMs;
    if (notifyOn && prev !== null && prev < goalMs && totalMs >= goalMs) notifyGoalReached(goalMs);
  }, [totalMs, goalMs, loading, notifyOn]);

  if (loading) return <div className="boot">Loading…</div>;

  const state = running ? "running" : active ? "paused" : "idle";
  const hint = running
    ? `${timer.subjectName}. Safe to close this tab; the time keeps counting.`
    : active
      ? "Paused. Resume to keep going, or finish to save this session."
      : picked
        ? `Ready for ${picked.name}.`
        : subjects.length
          ? "Pick a subject, or just start."
          : "Add a subject, or just press start.";

  // The clock, ring and main button wear the color of the subject you are studying (or about to study).
  const subjectColor = active ? timer.subjectColor : picked?.color;
  const subjectStyle = subjectColor ? { "--subj": colorVar(subjectColor), "--subj-fg": colorFg(subjectColor) } : undefined;
  const subjectName = active ? timer.subjectName : picked?.name;
  const goalPct = Math.min(1, totalMs / goalMs);
  const RING = 2 * Math.PI * 128;

  return (
    <div className={`page ${state}`} style={subjectStyle}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {awayNotice && (
        <div className="notice away-notice" role="status">
          <p>
            You were away for <strong>{awayText(awayNotice.ms)}</strong>.{" "}
            {awayNotice.autoPaused
              ? `Your timer paused after ${awayNotice.pauseSeconds} seconds away. Resume when you're ready.`
              : "That counts as one time leaving."}
          </p>
          <div className="away-actions">
            {awayNotice.autoPaused && (
              <button className="go" type="button" disabled={busy} onClick={start}>
                <Icon name="play" size={18} /> Resume
              </button>
            )}
            <button className="link" type="button" onClick={() => setAwayNotice(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <section className="clock card" aria-label="Timer">
        <div className="ring">
          <svg viewBox="0 0 300 300" aria-hidden="true" focusable="false">
            <circle className="ring-track" cx="150" cy="150" r="128" />
            <circle
              className="ring-fill"
              cx="150"
              cy="150"
              r="128"
              strokeDasharray={RING}
              strokeDashoffset={RING * (1 - goalPct)}
              transform="rotate(-90 150 150)"
            />
          </svg>
          <div className="ring-inner">
            <span className="status">
              <span className="dot" />
              <span>{running ? "Studying" : active ? "Paused" : "Idle"}</span>
            </span>
            <p className="time" role="timer" aria-live="off">
              {clock(elapsed)}
            </p>
            <span className="ring-sub" title="Progress toward your daily goal">
              {subjectName ? <span className="sdot" /> : null}
              <span className="ring-name">{subjectName || "No subject yet"}</span>
            </span>
            <span className="ring-goal">{Math.round(goalPct * 100)}% of today's goal</span>
          </div>
        </div>

        <SubjectPicker
          subjects={subjects}
          selectedId={effectiveId}
          locked={active}
          onSelect={setSelectedId}
          onAdd={addSubject}
          onRecolor={recolorSubject}
          onRename={renameSubject}
          onRemove={removeSubject}
        />

        <div className="actions">
          <button className="go" type="button" disabled={busy} onClick={running ? pause : start}>
            <Icon name={running ? "pause" : "play"} size={19} />
            {running ? "Pause" : active ? "Resume" : "Start studying"}
          </button>
          {active && (
            <button className="ghost" type="button" disabled={busy} onClick={finish}>
              <Icon name="check" size={19} />
              Finish
            </button>
          )}
        </div>
        <p className="hint">{hint}</p>
        {active && user.focusMode && (
          <p className="focus-line">
            {timer.leaves === 0
              ? "Focus mode: no breaks from Tutok this session."
              : `Focus mode: left Tutok ${timer.leaves} ${timer.leaves === 1 ? "time" : "times"}, ${awayText(timer.awayMs)} away.`}
          </p>
        )}
      </section>

      <TodayTasks subjects={subjects} canPick={!active} onPick={setSelectedId} />
      <PlantCard user={user} onUserChange={onUserChange} refreshKey={`${sessions.length}:${active}`} />

      <div className="goal-block card">
        <GoalSection totalMs={totalMs} goalMinutes={user.dailyGoalMinutes} onSave={saveGoal} />
      </div>
      <Stats totalMs={totalMs} count={sessions.length + (active ? 1 : 0)} longestMs={longestMs} perSubject={perSubject} />
      <SessionLog sessions={sessions} onRemove={removeSession} />

      <details className="card settings">
        <summary>
          <Icon name="sliders" size={17} /> Timer settings
        </summary>
        <div className="settings-body">
          {notificationsSupported() && <NotifyToggle enabled={notifyOn} onChange={setNotifyOn} />}
          <FocusSection user={user} onSave={saveFocus} />
        </div>
      </details>

      <details>
        <summary>How the timer works</summary>
        <p>
          The timer lives on the server as timestamps. Elapsed time is <code>accumulated + (now - runningSince)</code>, so closing the
          tab, locking your phone or switching devices never loses time. If you delete a subject, its past sessions keep the name and color
          they had. Renaming or recoloring a subject updates its history too.
        </p>
      </details>
    </div>
  );
}
