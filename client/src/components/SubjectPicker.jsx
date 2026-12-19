import Icon from "./Icon.jsx";
import { useState } from "react";
import { colorVar, nextColor } from "../colors.js";
import Swatches from "./Swatches.jsx";

function Dot({ color }) {
  return <span className="sdot" style={{ background: colorVar(color) }} />;
}

export default function SubjectPicker({ subjects, selectedId, locked, onSelect, onAdd, onRecolor, onRename, onRemove }) {
  const [editMode, setEditMode] = useState(false);
  const [colorFor, setColorFor] = useState(null);
  const [renameFor, setRenameFor] = useState(null);
  const [renameText, setRenameText] = useState("");
  const [renameError, setRenameError] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [newColor, setNewColor] = useState(null);
  const [error, setError] = useState("");

  // With no subjects yet, the add form is open from the start.
  const showForm = !locked && (adding || subjects.length === 0);
  const pickedColor = newColor ?? nextColor(subjects);
  const target = subjects.find((s) => s.id === colorFor);
  const renaming = subjects.find((s) => s.id === renameFor);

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
    setRenameFor(null);
  }

  function openRename(s) {
    setColorFor(null);
    setRenameError("");
    if (renameFor === s.id) return setRenameFor(null);
    setRenameText(s.name);
    setRenameFor(s.id);
  }

  async function submitRename(e) {
    e.preventDefault();
    const trimmed = renameText.trim();
    if (!trimmed) return;
    if (trimmed === renaming.name) return setRenameFor(null);
    setRenameError("");
    try {
      await onRename(renaming.id, trimmed);
      setRenameFor(null);
    } catch (err) {
      setRenameError(err.message);
    }
  }

  return (
    <div className="subjects">
      <div className="subj-head">
        <span id="subj-label">{locked ? "Subject" : "What are you studying?"}</span>
        {!locked && subjects.length > 0 && (
          <button className="chipbtn" type="button" onClick={toggleEdit}>
            <Icon name={editMode ? "check" : "pencil"} size={14} /> {editMode ? "Done" : "Edit"}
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
                  className="chip-btn chip-edit"
                  aria-label={`Rename ${s.name}`}
                  aria-expanded={renameFor === s.id}
                  onClick={() => openRename(s)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="chip-btn chip-col"
                  aria-label={`Change color of ${s.name}`}
                  aria-expanded={colorFor === s.id}
                  onClick={() => {
                    setRenameFor(null);
                    setColorFor(colorFor === s.id ? null : s.id);
                  }}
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
            <Icon name="plus" size={14} /> Add subject
          </button>
        )}
      </div>

      {editMode && !locked && target && (
        <div className="color-panel">
          <span>Color for {target.name}</span>
          <Swatches value={target.color} onChange={(c) => onRecolor(target.id, c)} />
        </div>
      )}

      {editMode && !locked && renaming && (
        <form className="add-form" onSubmit={submitRename}>
          <div className="add-row">
            <input
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              maxLength={30}
              aria-label={`New name for ${renaming.name}`}
              autoComplete="off"
              autoFocus
            />
            <button type="submit">Save</button>
          </div>
          <p className="note">Past sessions with this subject get the new name too.</p>
          {renameError && (
            <p className="error" role="alert">
              {renameError}
            </p>
          )}
        </form>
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
