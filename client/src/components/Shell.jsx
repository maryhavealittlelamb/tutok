import { useEffect, useState } from "react";
import Dashboard from "./Dashboard.jsx";
import FriendsPage from "./FriendsPage.jsx";
import GroupsPage from "./GroupsPage.jsx";
import StatsPage from "./StatsPage.jsx";
import PlannerPage from "./PlannerPage.jsx";
import FeedbackPage from "./FeedbackPage.jsx";
import AccountPage from "./AccountPage.jsx";
import Icon, { Logo } from "./Icon.jsx";
import NotificationBell from "./NotificationBell.jsx";
import Avatar from "./Avatar.jsx";

const TABS = [
  ["timer", "Timer", "timer"],
  ["planner", "Planner", "calendar"],
  ["friends", "Friends", "users"],
  ["groups", "Groups", "groups"],
  ["stats", "Stats", "chart"],
];

const fromHash = () => {
  const h = window.location.hash.replace("#", "");
  return TABS.some(([key]) => key === h) || h === "account" || h === "feedback" ? h : "timer";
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

  // Chrome and Edge offer an install prompt; we show our own button for it. (On iPhone: Share, then Add to Home Screen.)
  const [installEvent, setInstallEvent] = useState(null);
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  }

  function go(key) {
    window.location.hash = key === "timer" ? "" : key;
    setTab(key);
  }

  return (
    <div className="wrap">
      <header className="topbar">
        <h1 className="brand">
          <Logo size={26} />
          <span>Tutok</span>
        </h1>
        <span className="top-actions">
          {installEvent && (
            <button className="tbtn" type="button" onClick={install}>
              <Icon name="download" size={16} />
              <span className="tbtn-text">Install</span>
            </button>
          )}
          <NotificationBell onGo={go} />
          <button className="tbtn" type="button" onClick={() => go("feedback")} aria-current={tab === "feedback" ? "page" : undefined} aria-label="Ideas and feedback" title="Ideas and feedback">
            <Icon name="message" size={16} />
          </button>
          <button className="tbtn" type="button" onClick={() => go("account")} aria-current={tab === "account" ? "page" : undefined} aria-label={`Account: ${user.username}`}>
            <Avatar avatar={user.avatar} name={user.username} size={22} />
            <span className="tbtn-text tbtn-user">{user.username}</span>
          </button>
          <button className="tbtn" type="button" onClick={onLogout} aria-label="Log out">
            <Icon name="log-out" size={16} />
            <span className="tbtn-text">Log out</span>
          </button>
        </span>
      </header>

      <nav className="tabs" aria-label="Pages">
        {TABS.map(([key, label, icon]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => go(key)}>
            <Icon name={icon} size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div hidden={tab !== "timer"}>
        <Dashboard user={user} onUserChange={onUserChange} onLogout={onLogout} />
      </div>
      {tab === "planner" && <PlannerPage />}
      {tab === "friends" && <FriendsPage />}
      {tab === "groups" && <GroupsPage />}
      {tab === "stats" && <StatsPage user={user} />}
      {tab === "feedback" && <FeedbackPage />}
      {tab === "account" && <AccountPage user={user} onUserChange={onUserChange} />}
    </div>
  );
}
