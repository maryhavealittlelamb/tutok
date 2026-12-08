import { useEffect, useState } from "react";
import Dashboard from "./Dashboard.jsx";
import FriendsPage from "./FriendsPage.jsx";
import GroupsPage from "./GroupsPage.jsx";

const TABS = [
  ["timer", "Timer"],
  ["friends", "Friends"],
  ["groups", "Groups"],
];

const fromHash = () => {
  const h = window.location.hash.replace("#", "");
  return TABS.some(([key]) => key === h) ? h : "timer";
};

// The logged-in app: a top bar with tabs, and the page for the selected tab.
// The timer page stays mounted so its clock and tab title keep updating while you look at friends.
export default function Shell({ user, onUserChange, onLogout }) {
  const [tab, setTab] = useState(fromHash);

  useEffect(() => {
    const onHash = () => setTab(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function go(key) {
    window.location.hash = key === "timer" ? "" : key;
    setTab(key);
  }

  return (
    <div className="wrap">
      <header className="topbar">
        <h1 className="brand">Tutok</h1>
        <button className="link" type="button" onClick={onLogout}>
          {user.username} · Log out
        </button>
      </header>

      <nav className="tabs" aria-label="Pages">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => go(key)}>
            {label}
          </button>
        ))}
      </nav>

      <div hidden={tab !== "timer"}>
        <Dashboard user={user} onUserChange={onUserChange} onLogout={onLogout} />
      </div>
      {tab === "friends" && <FriendsPage />}
      {tab === "groups" && <GroupsPage />}
    </div>
  );
}
