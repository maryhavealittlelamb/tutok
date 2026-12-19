import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { ago } from "../format.js";
import Avatar from "./Avatar.jsx";
import Icon from "./Icon.jsx";

// The bell in the top bar: a number for what you haven't seen, and a list of friend requests,
// accepted requests and group joins. Opening the list marks everything as read.
export default function NotificationBell({ onGo }) {
  const [data, setData] = useState({ unread: 0, notifications: [] });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const wrap = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/notifications");
      setData(res);
      setError("");
      return res;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }, []);

  // Check now, then every 30 seconds while the tab is visible and whenever you come back to it.
  useEffect(() => {
    load();
    const tick = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  // Close with Escape or a tap outside.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onDown = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    const res = await load();
    // The list keeps showing what was new; the badge goes away.
    if (res && res.unread > 0) {
      try {
        await api.post("/notifications/read");
        setData((d) => ({ ...d, unread: 0 }));
      } catch {
        // it will count as unread until the next time
      }
    }
  }

  async function clear() {
    try {
      await api.del("/notifications");
      setData({ unread: 0, notifications: [] });
    } catch (err) {
      setError(err.message);
    }
  }

  const label = data.unread > 0 ? `Notifications, ${data.unread} unread` : "Notifications";

  return (
    <span className="bell-wrap" ref={wrap}>
      <button type="button" className="tbtn bell-btn" onClick={toggle} aria-label={label} aria-expanded={open} aria-haspopup="true">
        <Icon name="bell" size={17} />
        {data.unread > 0 && <span className="bell-badge" aria-hidden="true">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="region" aria-label="Notifications">
          <div className="bell-head">
            <h2>Notifications</h2>
            {data.notifications.length > 0 && (
              <button type="button" className="chipbtn" onClick={clear}>
                <Icon name="trash" size={14} /> Clear all
              </button>
            )}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {data.notifications.length === 0 ? (
            <p className="bell-empty">Nothing yet. Friend requests, accepted requests and people joining your groups show up here.</p>
          ) : (
            <ul className="bell-list">
              {data.notifications.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`bell-item${n.read ? "" : " unread"}`}
                    onClick={() => {
                      setOpen(false);
                      onGo(n.page);
                    }}
                  >
                    <Avatar avatar={n.actor.avatar} name={n.actor.username} size={34} />
                    <span className="bell-text">
                      <span>{n.text}</span>
                      <small>{ago(n.createdAt)}</small>
                    </span>
                    {!n.read && <span className="bell-dot" aria-label="New" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </span>
  );
}
