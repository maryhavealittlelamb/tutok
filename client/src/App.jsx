import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import AuthForm from "./components/AuthForm.jsx";
import Shell from "./components/Shell.jsx";

export default function App() {
  // undefined = still checking, null = logged out, object = logged in
  const [user, setUser] = useState(undefined);
  const [offline, setOffline] = useState(false);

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

  async function logout() {
    try {
      await api.post("/auth/logout");
    } catch {
      // already logged out
    }
    setUser(null);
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
