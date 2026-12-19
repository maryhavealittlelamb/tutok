import { useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import PasswordInput from "./PasswordInput.jsx";
import ProfileSettings from "./ProfileSettings.jsx";

// Account settings: profile picture, theme, and the email used to reset a forgotten password.
export default function AccountPage({ user, onUserChange }) {
  const [email, setEmail] = useState(user.email || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setError("");
    setSaved("");
    setBusy(true);
    try {
      const res = await api.put("/me/email", { email, password });
      onUserChange(res.user);
      setPassword("");
      setSaved(res.user.email ? `Saved. Reset links will go to ${res.user.email}.` : "Email removed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel account" aria-label="Account">
      <h2>Account</h2>
      <p className="hint">Signed in as <strong>{user.username}</strong>.</p>
      <ProfileSettings user={user} onUserChange={onUserChange} />
      <form className="account-form" onSubmit={save}>
        <h3>Recovery email</h3>
        <p className="hint">
          {user.email
            ? "If you forget your password, we send a reset link to this address."
            : "You haven't added an email yet. Without one, a forgotten password can't be recovered."}
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        {saved && <p className="notice" role="status">{saved}</p>}
        <div className="field">
          <label htmlFor="account-email">Email</label>
          <input id="account-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <small>Leave empty to remove it.</small>
        </div>
        <div className="field">
          <label htmlFor="account-password">Your password</label>
          <PasswordInput id="account-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <small>We ask for it because this email can reset your password.</small>
        </div>
        <button className="go" type="submit" disabled={busy}><Icon name="check" size={18} /> {busy ? "Saving…" : "Save email"}</button>
      </form>
    </section>
  );
}
