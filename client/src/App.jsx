import { useEffect, useState } from "react";
import { api } from "./api.js";
import AuthForm from "./components/AuthForm.jsx";
import Shell from "./components/Shell.jsx";

export default function App() {
  // undefined = still checking, null = logged out, object = logged in
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api
      .get("/me")
      .then((res) => setUser(res.user))
      .catch(() => setUser(null));
  }, []);

  async function logout() {
    try {
      await api.post("/auth/logout");
    } catch {
      // already logged out
    }
    setUser(null);
  }

  if (user === undefined) return <div className="boot">Loading…</div>;
  if (!user) return <AuthForm onAuth={setUser} />;
  return <Shell user={user} onUserChange={setUser} onLogout={logout} />;
}
