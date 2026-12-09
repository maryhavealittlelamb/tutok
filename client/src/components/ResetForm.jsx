import { useState } from "react";
import { api } from "../api.js";

// Opened from the link in the reset email (https://.../#reset=TOKEN). The token stays in the URL fragment,
// so it is never sent to the server in a page request or written to server logs.
export default function ResetForm({ token, onDone, onCancel }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password !== again) return setError("The two passwords don't match");
    setBusy(true);
    try {
      const res = await api.post("/auth/reset", { token, password });
      onDone(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="wrap auth">
      <div>
        <h1 className="brand">Tutok</h1>
        <p className="lead">Choose a new password for your account.</p>
      </div>
      <form onSubmit={submit}>
        <h2>New password</h2>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="new-password">New password</label>
          <input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
          <small>At least 8 characters.</small>
        </div>
        <div className="field">
          <label htmlFor="new-password-again">Type it again</label>
          <input id="new-password-again" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required />
        </div>
        <button className="submit" type="submit" disabled={busy}>
          {busy ? "Please wait…" : "Save password and log in"}
        </button>
      </form>
      <p className="switch">
        <button className="link" type="button" onClick={onCancel}>
          Back to log in
        </button>
      </p>
    </main>
  );
}
