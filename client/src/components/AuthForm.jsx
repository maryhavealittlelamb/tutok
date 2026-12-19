import { useEffect, useState } from "react";
import { api } from "../api.js";
import Icon, { Logo } from "./Icon.jsx";
import PasswordInput from "./PasswordInput.jsx";

// Log in, create an account, or ask for a password reset link.
export default function AuthForm({ onAuth }) {
  const [mode, setMode] = useState("login"); // "login", "register" or "forgot"
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canReset, setCanReset] = useState(false);
  const isRegister = mode === "register";
  const isForgot = mode === "forgot";

  useEffect(() => {
    api.get("/auth/options").then((o) => setCanReset(o.passwordReset)).catch(() => {});
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (isForgot) {
        await api.post("/auth/forgot", { email });
        setSent(true);
      } else {
        const body = isRegister ? { username, password, email } : { username, password };
        const res = await api.post(`/auth/${mode}`, body);
        onAuth(res.user);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function go(next) {
    setMode(next);
    setError("");
    setSent(false);
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-mark">
            <Logo size={30} />
          </span>
          <h1 className="brand">Tutok</h1>
          <p className="lead">Study with focus. Keep your time, goals and friends in one place.</p>
        </div>

        {!isForgot && (
          <div className="seg auth-seg" role="tablist" aria-label="Log in or create an account">
            <button type="button" role="tab" aria-selected={!isRegister} aria-pressed={!isRegister} onClick={() => go("login")}>
              Log in
            </button>
            <button type="button" role="tab" aria-selected={isRegister} aria-pressed={isRegister} onClick={() => go("register")}>
              Create account
            </button>
          </div>
        )}

        <form onSubmit={submit}>
          {isForgot && <h2>Reset your password</h2>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          {isForgot && sent ? (
            <p className="notice" role="status">
              If an account uses {email.trim()}, we sent a link to choose a new password. It works for 1 hour. Check your spam folder too.
            </p>
          ) : isForgot ? (
            <>
              <p className="hint">Enter the email you added to your account and we'll send you a link.</p>
              <div className="field">
                <label htmlFor="reset-email">Email</label>
                <div className="input-icon">
                  <span className="field-icon" aria-hidden="true">
                    <Icon name="mail" size={17} />
                  </span>
                  <input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="username">Username</label>
                <div className="input-icon">
                  <span className="field-icon" aria-hidden="true">
                    <Icon name="user" size={17} />
                  </span>
                  <input
                    id="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck="false"
                    required
                  />
                </div>
                {isRegister && <small>3 to 24 letters, numbers or underscores.</small>}
              </div>
              {isRegister && (
                <div className="field">
                  <label htmlFor="email">Email (optional)</label>
                  <div className="input-icon">
                    <span className="field-icon" aria-hidden="true">
                      <Icon name="mail" size={17} />
                    </span>
                    <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                  </div>
                  <small>Only used to reset your password if you forget it. Without one, a forgotten password can't be recovered.</small>
                </div>
              )}
              <div className="field">
                <label htmlFor="password">Password</label>
                <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? "new-password" : "current-password"} />
                {isRegister && <small>At least 8 characters.</small>}
              </div>
            </>
          )}

          {!(isForgot && sent) && (
            <button className="submit" type="submit" disabled={busy}>
              <span>{busy ? "Please wait…" : isForgot ? "Send reset link" : isRegister ? "Create account" : "Log in"}</span>
              {!busy && <Icon name="arrow-right" size={18} />}
            </button>
          )}
          {mode === "login" && canReset && (
            <button className="link" type="button" onClick={() => go("forgot")}>
              Forgot your password?
            </button>
          )}
          {isForgot && (
            <button className="link" type="button" onClick={() => go("login")}>
              <Icon name="arrow-left" size={15} /> Back to log in
            </button>
          )}
        </form>

        <ul className="auth-points" aria-label="What Tutok does">
          <li>
            <Icon name="timer" size={18} />
            <span>A timer that keeps counting, even if you close the tab</span>
          </li>
          <li>
            <Icon name="users" size={18} />
            <span>Friends, study groups and leaderboards</span>
          </li>
          <li>
            <Icon name="chart" size={18} />
            <span>Streaks and stats for every subject</span>
          </li>
        </ul>
      </div>
    </main>
  );
}
