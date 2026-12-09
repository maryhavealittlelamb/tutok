import { useEffect, useState } from "react";
import { api } from "../api.js";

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
    <main className="wrap auth">
      <div>
        <h1 className="brand">Tutok</h1>
        <p className="lead">A study timer that keeps your time, subjects and goals in one place.</p>
      </div>

      <form onSubmit={submit}>
        <h2>{isForgot ? "Reset your password" : isRegister ? "Create your account" : "Log in"}</h2>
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
              <input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </div>
          </>
        ) : (
          <>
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
            {isRegister && (
              <div className="field">
                <label htmlFor="email">Email (optional)</label>
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                <small>Only used to reset your password if you forget it. Without one, a forgotten password can't be recovered.</small>
              </div>
            )}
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
          </>
        )}

        {!(isForgot && sent) && (
          <button className="submit" type="submit" disabled={busy}>
            {busy ? "Please wait…" : isForgot ? "Send reset link" : isRegister ? "Create account" : "Log in"}
          </button>
        )}
        {mode === "login" && canReset && (
          <button className="link" type="button" onClick={() => go("forgot")}>
            Forgot your password?
          </button>
        )}
      </form>

      <p className="switch">
        {isForgot ? (
          <button className="link" type="button" onClick={() => go("login")}>
            Back to log in
          </button>
        ) : (
          <>
            {isRegister ? "Already have an account? " : "New here? "}
            <button className="link" type="button" onClick={() => go(isRegister ? "login" : "register")}>
              {isRegister ? "Log in" : "Create an account"}
            </button>
          </>
        )}
      </p>
    </main>
  );
}
