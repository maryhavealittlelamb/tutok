import Avatar from "./Avatar.jsx";
import Icon from "./Icon.jsx";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useLeaderboard } from "../hooks.js";
import ConfirmButton from "./ConfirmButton.jsx";
import Leaderboard, { PeriodToggle } from "./Leaderboard.jsx";

export default function FriendsPage() {
  const [data, setData] = useState({ friends: [], incoming: [], outgoing: [] });
  const [loaded, setLoaded] = useState(false);
  const [period, setPeriod] = useState("today");
  const [refreshKey, setRefreshKey] = useState(0);
  const [username, setUsername] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const board = useLeaderboard("/friends/leaderboard", period, refreshKey);

  const load = useCallback(async () => {
    try {
      setData(await api.get("/friends"));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Runs an action, then reloads the lists and the leaderboard.
  async function run(fn) {
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    }
    await load();
    setRefreshKey((k) => k + 1);
  }

  async function sendRequest(e) {
    e.preventDefault();
    const name = username.trim();
    if (!name) return;
    await run(async () => {
      const res = await api.post("/friends/requests", { username: name });
      setNotice(res.status === "accepted" ? `You and ${res.user.username} are now friends.` : `Request sent to ${res.user.username}.`);
      setUsername("");
    });
  }

  const { friends, incoming, outgoing } = data;
  const onlyMe = board.rows && board.rows.length <= 1;

  return (
    <div className="page">
      <section aria-label="Friends leaderboard" className="panel">
        <div className="panel-head">
          <h2>Leaderboard</h2>
          <PeriodToggle value={period} onChange={setPeriod} />
        </div>
        <Leaderboard rows={board.rows} error={board.error} emptyText="No one here yet." />
        {onlyMe && <p className="note">Add a friend below to see how you compare. You can see each other's total time and whether you're studying, nothing else.</p>}
      </section>

      <section aria-label="Add a friend" className="panel">
        <h2>Add a friend</h2>
        <form className="inline-form" onSubmit={sendRequest}>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Their username"
            aria-label="Friend's username"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck="false"
            maxLength={50}
          />
          <button type="submit">
            <Icon name="plus" size={16} /> Send request
          </button>
        </form>
        {notice && <p className="ok" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {incoming.length > 0 && (
        <section aria-label="Requests for you" className="panel">
          <h2>Requests for you</h2>
          <ul className="people">
            {incoming.map((p) => (
              <li key={p.requestId}>
                <span className="who-row"><Avatar avatar={p.avatar} name={p.username} size={28} /><span className="t">{p.username}</span></span>
                <span className="row-actions">
                  <button type="button" className="small primary" onClick={() => run(() => api.post(`/friends/requests/${p.requestId}/accept`))}>
                    <Icon name="check" size={15} /> Accept
                  </button>
                  <button type="button" className="chipbtn" onClick={() => run(() => api.del(`/friends/requests/${p.requestId}`))}>
                    <Icon name="x" size={14} /> Decline
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {outgoing.length > 0 && (
        <section aria-label="Requests you sent" className="panel">
          <h2>Waiting for a reply</h2>
          <ul className="people">
            {outgoing.map((p) => (
              <li key={p.requestId}>
                <span className="who-row"><Avatar avatar={p.avatar} name={p.username} size={28} /><span className="t">{p.username}</span></span>
                <button type="button" className="chipbtn" onClick={() => run(() => api.del(`/friends/requests/${p.requestId}`))}>
                  <Icon name="x" size={14} /> Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Your friends" className="panel">
        <h2>Your friends{loaded ? ` (${friends.length})` : ""}</h2>
        {loaded && friends.length === 0 ? (
          <div className="empty">No friends yet. Send a request using their username.</div>
        ) : (
          <ul className="people">
            {friends.map((p) => (
              <li key={p.id}>
                <span className="who-row"><Avatar avatar={p.avatar} name={p.username} size={28} /><span className="t">{p.username}</span></span>
                <ConfirmButton ariaLabel={`Remove ${p.username}`} confirmText="Tap again to remove" onConfirm={() => run(() => api.del(`/friends/${p.id}`))}>
                  <Icon name="trash" size={14} /> Remove
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
