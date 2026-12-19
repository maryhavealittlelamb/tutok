import Avatar from "./Avatar.jsx";
import Icon from "./Icon.jsx";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useLeaderboard } from "../hooks.js";
import ConfirmButton from "./ConfirmButton.jsx";
import Leaderboard, { PeriodToggle } from "./Leaderboard.jsx";

export default function GroupsPage() {
  const [groups, setGroups] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setGroups((await api.get("/groups")).groups);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function create(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setError("");
    try {
      const { group } = await api.post("/groups", { name });
      setName("");
      await load();
      setOpenId(group.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function join(e) {
    e.preventDefault();
    if (!code.trim()) return;
    setError("");
    try {
      const { group } = await api.post("/groups/join", { code });
      setCode("");
      await load();
      setOpenId(group.id);
    } catch (err) {
      setError(err.message);
    }
  }

  if (openId !== null) {
    return (
      <GroupDetail
        id={openId}
        onBack={() => {
          setOpenId(null);
          load();
        }}
      />
    );
  }

  return (
    <div className="page">
      <section aria-label="Your groups" className="panel">
        <h2>Your groups</h2>
        {loaded && groups.length === 0 ? (
          <div className="empty">You aren't in a group yet. Create one, or join with an invite code.</div>
        ) : (
          <ul className="people">
            {groups.map((g) => (
              <li key={g.id}>
                <button type="button" className="group-link" onClick={() => setOpenId(g.id)}>
                  <span className="t">{g.name}</span>
                  <span className="meta">
                    {g.memberCount} {g.memberCount === 1 ? "member" : "members"}
                    {g.isOwner ? " · you own it" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Create a group" className="panel">
        <h2>Create a group</h2>
        <form className="inline-form" onSubmit={create}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name, e.g. Finals crew" aria-label="Group name" maxLength={40} autoComplete="off" />
          <button type="submit">
            <Icon name="plus" size={16} /> Create
          </button>
        </form>
      </section>

      <section aria-label="Join a group" className="panel">
        <h2>Join with a code</h2>
        <form className="inline-form" onSubmit={join}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" aria-label="Invite code" maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck="false" />
          <button type="submit">
            <Icon name="arrow-right" size={16} /> Join
          </button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

function GroupDetail({ id, onBack }) {
  const [info, setInfo] = useState(null); // { group, members }
  const [period, setPeriod] = useState("today");
  const [refreshKey, setRefreshKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const board = useLeaderboard(`/groups/${id}/leaderboard`, period, refreshKey);

  const load = useCallback(async () => {
    try {
      setInfo(await api.get(`/groups/${id}`));
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(fn, leave = false) {
    setError("");
    try {
      await fn();
      if (leave) return onBack();
    } catch (err) {
      setError(err.message);
    }
    await load();
    setRefreshKey((k) => k + 1);
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(info.group.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Select the code and copy it yourself.");
    }
  }

  if (!info) {
    return (
      <div className="page">
        <button type="button" className="chipbtn back" onClick={onBack}>
          <Icon name="arrow-left" size={14} /> All groups
        </button>
        {error ? <p className="error" role="alert">{error}</p> : <div className="boot">Loading…</div>}
      </div>
    );
  }

  const { group, members } = info;
  return (
    <div className="page">
      <button type="button" className="chipbtn back" onClick={onBack}>
        <Icon name="arrow-left" size={14} /> All groups
      </button>
      <div>
        <h2 className="group-title">{group.name}</h2>
        <p className="note">
          {group.memberCount} {group.memberCount === 1 ? "member" : "members"}
        </p>
      </div>

      <section aria-label="Invite code" className="panel">
        <h2>Invite code</h2>
        <div className="code-row">
          <code className="code" aria-label="Invite code">{group.inviteCode}</code>
          <button type="button" className="small" onClick={copyCode}>
            <Icon name={copied ? "check" : "copy"} size={15} /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="note">Share this code. Anyone who has it can join.</p>
        {group.isOwner && (
          <ConfirmButton confirmText="Tap again: the old code will stop working" onConfirm={() => run(() => api.post(`/groups/${id}/invite-code`))}>
            <Icon name="refresh" size={14} /> Get a new code
          </ConfirmButton>
        )}
      </section>

      <section aria-label="Group leaderboard" className="panel">
        <div className="panel-head">
          <h2>Leaderboard</h2>
          <PeriodToggle value={period} onChange={setPeriod} />
        </div>
        <Leaderboard rows={board.rows} error={board.error} emptyText="No members yet." />
      </section>

      <section aria-label="Members" className="panel">
        <h2>Members</h2>
        <ul className="people">
          {members.map((m) => (
            <li key={m.id}>
              <span className="t who-row">
                <Avatar avatar={m.avatar} name={m.username} size={28} />
                {m.username}
                {m.isOwner && <span className="badge">owner</span>}
              </span>
              {group.isOwner && !m.isOwner && (
                <ConfirmButton ariaLabel={`Remove ${m.username} from the group`} confirmText="Tap again to remove" onConfirm={() => run(() => api.del(`/groups/${id}/members/${m.id}`))}>
                  <Icon name="trash" size={14} /> Remove
                </ConfirmButton>
              )}
            </li>
          ))}
        </ul>
      </section>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="danger-zone">
        {group.isOwner ? (
          <ConfirmButton confirmText="Tap again to delete the group" onConfirm={() => run(() => api.del(`/groups/${id}`), true)}>
            <Icon name="trash" size={14} /> Delete group
          </ConfirmButton>
        ) : (
          <ConfirmButton confirmText="Tap again to leave" onConfirm={() => run(() => api.post(`/groups/${id}/leave`), true)}>
            <Icon name="log-out" size={14} /> Leave group
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
