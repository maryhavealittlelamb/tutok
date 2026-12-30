import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import PlantArt, { PLANT_KINDS, PLANT_LABELS } from "./PlantArt.jsx";

const STAGE_NAMES = ["Seed", "Sprout", "Seedling", "Young plant", "Mature plant", "In bloom"];
const STAGE_MINUTES = [0, 20, 60, 180, 480, 1200]; // keep in sync with server/src/lib/plant.js

const MOOD_TEXT = {
  thriving: "Looking happy. Keep studying to help it grow.",
  thirsty: "A little thirsty. Leaving Tutok while you study hurts it. A 25 minute session helps it recover.",
  wilting: "It's wilting! Stay in Tutok and finish a 25 minute session to help it recover.",
};

const minutesText = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);

// Pick a type and a name. Used to plant the first plant, a new one after one died, and to change an existing one.
function KindPicker({ kind, onKind, stage = 3 }) {
  return (
    <div role="radiogroup" aria-label="Plant type" className="plant-kinds">
      {PLANT_KINDS.map((k) => (
        <button key={k} type="button" role="radio" aria-checked={kind === k} className="plant-kind" onClick={() => onKind(k)}>
          <PlantArt kind={k} stage={stage} size={64} label="" />
          <span>{PLANT_LABELS[k]}</span>
        </button>
      ))}
    </div>
  );
}

function PlantForm({ initialKind = "flower", submitLabel, onSubmit }) {
  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      await onSubmit({ kind, name });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="plant-form" onSubmit={submit}>
      <KindPicker kind={kind} onKind={setKind} />
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name your plant" aria-label="Plant name" maxLength={30} autoComplete="off" />
      <button className="go" type="submit" disabled={busy || !name.trim()}>
        <Icon name="plus" size={17} /> {submitLabel}
      </button>
    </form>
  );
}

// The study plant. It grows while you study and wilts if you keep leaving Tutok during a focus-mode session.
export default function PlantCard({ user, onUserChange, refreshKey }) {
  const [plant, setPlant] = useState(undefined); // undefined = loading, null = no plant yet
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState("");

  const load = useCallback(async () => {
    try {
      setPlant((await api.get("/plant")).plant);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);

  // Load now, when you finish or start a session, every 20 seconds while the tab is visible (the plant reacts
  // while a timer runs), and when you come back to the tab.
  useEffect(() => {
    load();
    const tick = setInterval(() => document.visibilityState === "visible" && load(), 20000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, refreshKey]);

  async function save(request, keepEditing = false) {
    try {
      const res = await request();
      setPlant(res.plant);
      setError("");
      if (!keepEditing) setEditing(false);
    } catch (err) {
      setError(err.message);
    }
  }
  const plantNew = ({ kind, name }) => save(() => api.post("/plant", { kind, name }));
  // Changing the type keeps the Customize panel open so you can rename right after.
  const change = (changes, keepEditing) => save(() => api.patch("/plant", changes), keepEditing);

  async function turnOnFocus() {
    try {
      const res = await api.patch("/me", { focusMode: true });
      onUserChange(res.user);
    } catch (err) {
      setError(err.message);
    }
  }

  if (plant === undefined && !error) return null;

  return (
    <section className="card plant-card" aria-label="Your study plant">
      <div className="day-head">
        <h3><Icon name="leaf" size={17} /> Study plant</h3>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      {plant === null && (
        <>
          <p className="hint">Plant something that grows while you study. If you keep leaving Tutok during a session, it wilts.</p>
          <PlantForm submitLabel="Plant it" onSubmit={plantNew} />
        </>
      )}

      {plant && (
        <>
          <div className="plant-view">
            <PlantArt kind={plant.kind} stage={plant.stage} status={plant.status} size={150} label={`${plant.name}, a ${PLANT_LABELS[plant.kind].toLowerCase()}, ${STAGE_NAMES[plant.stage].toLowerCase()}, ${plant.status}`} />
            <div className="plant-info">
              <strong className="plant-name">{plant.name}</strong>
              <span className="hint">{plant.dead ? "Didn't make it" : STAGE_NAMES[plant.stage]} · {PLANT_LABELS[plant.kind]}</span>

              <div className="plant-meter">
                <span>Health</span>
                <div className={`bar ${plant.status}`} role="progressbar" aria-label="Plant health" aria-valuemin={0} aria-valuemax={100} aria-valuenow={plant.health}>
                  <i style={{ width: `${plant.health}%` }} />
                </div>
              </div>

              {!plant.dead && (
                <div className="plant-meter">
                  <span>Growth</span>
                  {plant.nextStageMinutes ? (
                    <>
                      <div
                        className="bar growth"
                        role="progressbar"
                        aria-label="Growth to the next stage"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(((plant.growthMinutes - STAGE_MINUTES[plant.stage]) / (plant.nextStageMinutes - STAGE_MINUTES[plant.stage])) * 100)}
                      >
                        <i style={{ width: `${Math.min(100, ((plant.growthMinutes - STAGE_MINUTES[plant.stage]) / (plant.nextStageMinutes - STAGE_MINUTES[plant.stage])) * 100)}%` }} />
                      </div>
                      <small className="hint">{minutesText(plant.growthMinutes)} of {minutesText(plant.nextStageMinutes)} for the next stage</small>
                    </>
                  ) : (
                    <small className="hint">Fully grown after {minutesText(plant.growthMinutes)} of study</small>
                  )}
                </div>
              )}
            </div>
          </div>

          {plant.dead ? (
            <>
              <p className="plant-mood">{plant.name} wilted away after {minutesText(plant.growthMinutes)} of study. Plant a new one and try again.</p>
              <PlantForm submitLabel="Plant a new one" onSubmit={plantNew} />
            </>
          ) : (
            <>
              <p className="plant-mood">{MOOD_TEXT[plant.status]}</p>
              {!user.focusMode && (
                <div className="plant-nudge">
                  <span>Focus mode is off, so leaving Tutok won't wilt your plant. Turn it on to make it count.</span>
                  <button type="button" className="chipbtn" onClick={turnOnFocus}>Turn on focus mode</button>
                </div>
              )}
              {editing ? (
                <div className="plant-edit">
                  <KindPicker kind={plant.kind} onKind={(k) => change({ kind: k }, true)} stage={plant.stage} />
                  <form
                    className="plant-rename"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (newName.trim()) change({ name: newName });
                    }}
                  >
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={plant.name} aria-label="New name" maxLength={30} autoComplete="off" />
                    <button className="chipbtn" type="submit" disabled={!newName.trim()}>Rename</button>
                    <button className="chipbtn" type="button" onClick={() => setEditing(false)}>Done</button>
                  </form>
                </div>
              ) : (
                <button type="button" className="chipbtn plant-customize" onClick={() => { setNewName(""); setEditing(true); }}>
                  <Icon name="pencil" size={14} /> Customize
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}