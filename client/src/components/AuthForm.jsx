import { useState } from "react";
import { api } from "../api.js";

export default function AuthForm({ onAuth }) {
  const [mode, setMode] = useState("login"); // "login" or "register"
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isRegister = mode === "register";

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await api.post(`/auth/${mode}`, { username, password });
      onAuth(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setMode(isRegister ? "login" : "register");
    setError("");
  }

  return (
    <main className="wrap auth">
      <div>
        <h1 className="brand">Tutok</h1>
        <p className="lead">A study timer that keeps your time, subjects and goals in one place.</p>
      </div>

      <form onSubmit={submit}>
        <h2>{isRegister ? "Create your account" : "Log in"}</h2>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck="false"
            required
          />
          {isRegister && <small>3 to 24 letters, numbers or underscores.</small>}
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isRegister ? "new-password" : "current-password"}
            required
          />
          {isRegister && <small>At least 8 characters.</small>}
        </div>
        <button className="submit" type="submit" disabled={busy}>
          {busy ? "Please wait…" : isRegister ? "Create account" : "Log in"}
        </button>
      </form>

      <p className="switch">
        {isRegister ? "Already have an account? " : "New here? "}
        <button className="link" type="button" onClick={switchMode}>
          {isRegister ? "Log in" : "Create an account"}
        </button>
      </p>
    </main>
  );
}
