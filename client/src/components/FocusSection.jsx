import { useState } from "react";

const CHOICES = [
  [0, "Never"],
  [15, "15 seconds"],
  [30, "30 seconds"],
  [60, "1 minute"],
  [120, "2 minutes"],
  [300, "5 minutes"],
];

// Focus mode: counts the times you leave Tutok while studying, and can pause the timer for you.
export default function FocusSection({ user, onSave }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function change(patch) {
    setError("");
    setBusy(true);
    try {
      await onSave(patch);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="focus-settings">
      <label className="focus-switch">
        <input type="checkbox" checked={user.focusMode} disabled={busy} onChange={(e) => change({ focusMode: e.target.checked })} />
        <span>Focus mode: count it when I leave Tutok</span>
      </label>
      {user.focusMode && (
        <div className="focus-options">
          <label htmlFor="focus-pause">Pause my timer after being away for</label>
          <select id="focus-pause" value={user.focusPauseSeconds} disabled={busy} onChange={(e) => change({ focusPauseSeconds: Number(e.target.value) })}>
            {CHOICES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="hint">
            Tutok can't block other tabs, but it notices when you leave while the timer runs. Trips under 3 seconds are ignored. If you stay
            away past this limit, the timer pauses as of that moment, even if you close the browser. It also asks before you close this tab.
          </p>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
