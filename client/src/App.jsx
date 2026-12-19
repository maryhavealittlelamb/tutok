import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import AuthForm from "./components/AuthForm.jsx";
import ResetForm from "./components/ResetForm.jsx";
import Shell from "./components/Shell.jsx";
import { applyTheme } from "./theme.js";

const resetToken = () => (window.location.hash.match(/^#reset=([0-9a-f]{20,200})$/) || [])[1] || null;

export default function App() {
  // undefined = still checking, null = logged out, object = logged in
  const [user, setUser] = useState(undefined);
  const [offline, setOffline] = useState(false);
  const [token, setToken] = useState(resetToken);

  const check = useCallback(() => {
    setOffline(false);
    api
      .get("/me")
      .then((res) => setUser(res.user))
      .catch((err) => {
        if (err.offline) setOffline(true);
        else setUser(null);
      });
  }, []);

  useEffect(check, [check]);

  // The saved theme of whoever is logged in. (Logged out, the browser's cached theme stays.)
  useEffect(() => {
    if (user) applyTheme(user.themeMode, user.themeAccent);
  }, [user?.themeMode, user?.themeAccent]);

  async function logout() {
    try {
      await api.post("/auth/logout");
    } catch {
      // already logged out
    }
    setUser(null);
  }

  function leaveReset() {
    window.history.replaceState(null, "", window.location.pathname);
    setToken(null);
  }

  if (token) {
    return (
      <ResetForm
        token={token}
        onCancel={leaveReset}
        onDone={(u) => {
          leaveReset();
          setUser(u);
        }}
      />
    );
  }
  if (offline) {
    return (
      <div className="boot">
        <p>Can't reach Tutok. Check your internet connection.</p>
        <button type="button" className="go" onClick={check}>
          Try again
        </button>
      </div>
    );
  }
  if (user === undefined) return <div className="boot">Loading…</div>;
  if (!user) return <AuthForm onAuth={setUser} />;
  return <Shell user={user} onUserChange={setUser} onLogout={logout} />;
}
