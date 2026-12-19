import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { ago } from "../format.js";
import Avatar from "./Avatar.jsx";
import ConfirmButton from "./ConfirmButton.jsx";
import Icon from "./Icon.jsx";

const CATEGORIES = [
  ["idea", "Idea"],
  ["bug", "Problem"],
  ["other", "Other"],
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
const STATUSES = [
  ["open", "Open"],
  ["planned", "Planned"],
  ["done", "Done"],
  ["declined", "Not planned"],
];
const STATUS_LABEL = Object.fromEntries(STATUSES);
const MAX = 500;

// The idea board: tell us what you want in Tutok, and vote for ideas you would use.
export default function FeedbackPage() {
  const [items, setItems] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [sort, setSort] = useState("top");
  const [category, setCategory] = useState("idea");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/feedback?sort=${sort}`);
      setItems(res.items);
      setAdmin(res.admin);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [sort]);
  useEffect(() => {
    load();
  }, [load]);

  const replace = (item) => setItems((list) => list.map((x) => (x.id === item.id ? item : x)));

  async function post(e) {
    e.preventDefault();
    if (busy || body.trim().length < 3) return;
    setBusy(true);
    try {
      await api.post("/feedback", { category, body });
      setBody("");
      setError("");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function vote(item) {
    try {
      const res = item.voted ? await api.del(`/feedback/${item.id}/vote`) : await api.post(`/feedback/${item.id}/vote`);
      replace(res.item);
    } catch (err) {
      setError(err.message);
    }
  }
  async function change(item, changes) {
    try {
      replace((await api.patch(`/feedback/${item.id}`, changes)).item);
    } catch (err) {
      setError(err.message);
    }
  }
  async function remove(item) {
    try {
      await api.del(`/feedback/${item.id}`);
      setItems((list) => list.filter((x) => x.id !== item.id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="feedback" aria-label="Ideas and feedback">
      <div>
        <h2>Ideas and feedback</h2>
        <p className="hint">What do you want in Tutok? Share an idea or a problem, and vote for the ideas you'd use.</p>
      </div>

      <form className="card fb-form" onSubmit={post}>
        <div role="group" aria-label="Type" className="seg">
          {CATEGORIES.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}>
              {label}
            </button>
          ))}
        </div>
        <label htmlFor="fb-body" className="sr-only">Your {CATEGORY_LABEL[category].toLowerCase()}</label>
        <textarea
          id="fb-body"
          value={body}
          maxLength={MAX}
          rows={3}
          onChange={(e) => setBody(e.target.value)}
          placeholder={category === "bug" ? "What went wrong? What were you doing?" : "I'd love it if Tutok could…"}
        />
        <div className="fb-form-row">
          <small className="hint">{body.length}/{MAX}</small>
          <button className="go" type="submit" disabled={busy || body.trim().length < 3}>
            <Icon name="check" size={17} /> {busy ? "Posting…" : "Post"}
          </button>
        </div>
      </form>

      {error && <p className="error" role="alert">{error}</p>}

      <div role="group" aria-label="Sort" className="seg fb-sort">
        <button type="button" aria-pressed={sort === "top"} onClick={() => setSort("top")}>Most wanted</button>
        <button type="button" aria-pressed={sort === "new"} onClick={() => setSort("new")}>Newest</button>
      </div>

      {items === null ? (
        <p className="hint">Loading…</p>
      ) : items.length === 0 ? (
        <p className="empty">No ideas yet. Be the first to post one.</p>
      ) : (
        <ul className="fb-list">
          {items.map((it) => (
            <li key={it.id} className={`card fb-item${it.hidden ? " is-hidden" : ""}`}>
              <button
                type="button"
                className="fb-vote"
                aria-pressed={it.voted}
                aria-label={`${it.voted ? "Remove your vote" : "Vote"}, ${it.votes} ${it.votes === 1 ? "vote" : "votes"}`}
                onClick={() => vote(it)}
              >
                <Icon name="arrow-up" size={16} />
                <span>{it.votes}</span>
              </button>
              <div className="fb-main">
                <p className="fb-body">{it.body}</p>
                <div className="fb-meta">
                  <span className={`fb-tag ${it.category}`}>{CATEGORY_LABEL[it.category]}</span>
                  {it.status !== "open" && <span className={`fb-tag status-${it.status}`}>{STATUS_LABEL[it.status]}</span>}
                  {it.hidden && <span className="fb-tag">Hidden</span>}
                  <span className="fb-by">
                    <Avatar avatar={it.author.avatar} name={it.author.username} size={18} /> {it.mine ? "you" : it.author.username} · {ago(it.createdAt)}
                  </span>
                </div>
                {(admin || it.mine) && (
                  <div className="fb-actions">
                    {admin && (
                      <>
                        <select aria-label="Status" value={it.status} onChange={(e) => change(it, { status: e.target.value })}>
                          {STATUSES.map(([key, label]) => (
                            <option key={key} value={key}>{label}</option>
                          ))}
                        </select>
                        <button type="button" className="chipbtn" onClick={() => change(it, { hidden: !it.hidden })}>
                          <Icon name={it.hidden ? "eye" : "eye-off"} size={14} /> {it.hidden ? "Show" : "Hide"}
                        </button>
                      </>
                    )}
                    <ConfirmButton ariaLabel="Delete this post" confirmText="Tap again to delete" onConfirm={() => remove(it)}>
                      <Icon name="trash" size={14} /> Delete
                    </ConfirmButton>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
