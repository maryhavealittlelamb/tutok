import { useState } from "react";
import { colorVar, nextColor } from "../colors.js";
import Swatches from "./Swatches.jsx";

function Dot({ color }) {
  return <span className="sdot" style={{ background: colorVar(color) }} />;
}

export default function SubjectPicker({ subjects, selectedId, locked, onSelect, onAdd, onRecolor, onRemove }) {
  const [editMode, setEditMode] = useState(false);
  const [colorFor, setColorFor] = useState(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [newColor, setNewColor] = useState(null);
  const [error, setError] = useState("");

  // With no subjects yet, the add form is open from the start.
  const showForm = !locked && (adding || subjects.length === 0);
  const pickedColor = newColor ?? nextColor(subjects);
  const target = subjects.find((s) => s.id === colorFor);

  async function submit(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError("");
    try {
      await onAdd(trimmed, pickedColor);
      setName("");
      setNewColor(null);
      setAdding(false);
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleEdit() {
    setEditMode((v) => !v);
    setColorFor(null);
  }

  return (
    <div className="subjects">
      <div className="subj-head">
        <span id="subj-label">{locked ? "Studying" : "What are you studying?"}</span>
        {!locked && subjects.length > 0 && (
          <button className="link" type="button" onClick={toggleEdit}>
            {editMode ? "Done" : "Edit"}
          </button>
        )}
      </div>

      <div className="chips" role="radiogroup" aria-labelledby="subj-label">
        {subjects.map((s) => (
          <span className="chip-wrap" key={s.id}>
            <button
              type="button"
              role="radio"
              aria-checked={s.id === selectedId}
              className="chip"
              disabled={locked}
              onClick={() => onSelect(s.id)}
            >
              <Dot color={s.color} />
              <span className="name">{s.name}</span>
            </button>
            {editMode && !locked && (
              <>
                <button
                  type="button"
                  className="chip-btn chip-col"
                  aria-label={`Change color of ${s.name}`}
                  aria-expanded={colorFor === s.id}
                  onClick={() => setColorFor(colorFor === s.id ? null : s.id)}
                >
                  <i style={{ background: colorVar(s.color) }} />
                </button>
                <button type="button" className="chip-btn" aria-label={`Remove ${s.name}`} onClick={() => onRemove(s.id)}>
                  ×
                </button>
              </>
            )}
          </span>
        ))}
        {!locked && subjects.length > 0 && (
          <button type="button" className="chip add" onClick={() => setAdding((v) => !v)}>
            + Add subject
          </button>
        )}
      </div>

      {editMode && !locked && target && (
        <div className="color-panel">
          <span>Color for {target.name}</span>
          <Swatches value={target.color} onChange={(c) => onRecolor(target.id, c)} />
        </div>
      )}

      {showForm && (
        <form className="add-form" onSubmit={submit}>
          <div className="add-row">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={30}
              placeholder="Subject name, e.g. Database Systems"
              aria-label="New subject name"
              autoComplete="off"
            />
            <button type="submit">Add</button>
          </div>
          <Swatches value={pickedColor} onChange={setNewColor} />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
