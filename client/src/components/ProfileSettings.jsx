import { useState } from "react";
import { api } from "../api.js";
import { PALETTE, COLOR_NAMES } from "../colors.js";
import { ACCENTS, MODES, applyTheme } from "../theme.js";
import Avatar, { AVATAR_ICONS } from "./Avatar.jsx";
import Icon from "./Icon.jsx";

const ICON_NAMES = { flame: "Flame", zap: "Bolt", target: "Target", book: "Book", star: "Star", heart: "Heart", leaf: "Leaf", moon: "Moon", sun: "Sun", coffee: "Coffee", rocket: "Rocket", music: "Music" };

// Profile picture and theme. Every choice is saved the moment you tap it.
export default function ProfileSettings({ user, onUserChange }) {
  const [error, setError] = useState("");

  async function save(changes, previewTheme) {
    setError("");
    const before = user;
    // Show the choice right away, then confirm with the server (and undo if it fails).
    onUserChange({ ...user, ...changes.local });
    if (previewTheme) applyTheme(previewTheme.mode, previewTheme.accent);
    try {
      const res = await api.patch("/me", changes.body);
      onUserChange(res.user);
    } catch (err) {
      onUserChange(before);
      applyTheme(before.themeMode, before.themeAccent);
      setError(err.message);
    }
  }

  const setIcon = (icon) => save({ body: { avatarIcon: icon }, local: { avatar: { ...user.avatar, icon } } });
  const setColor = (color) => save({ body: { avatarColor: color }, local: { avatar: { ...user.avatar, color } } });
  const setMode = (mode) => save({ body: { themeMode: mode }, local: { themeMode: mode } }, { mode, accent: user.themeAccent });
  const setAccent = (accent) => save({ body: { themeAccent: accent }, local: { themeAccent: accent } }, { mode: user.themeMode, accent });

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="settings-card" aria-labelledby="profile-h">
        <h3 id="profile-h">Profile picture</h3>
        <div className="profile-preview">
          <Avatar avatar={user.avatar} name={user.username} size={64} />
          <div>
            <strong>{user.username}</strong>
            <p className="hint">Friends and group members see this next to your name.</p>
          </div>
        </div>

        <div role="group" aria-label="Icon" className="pick-grid">
          <button type="button" className="pick" aria-pressed={!user.avatar.icon} aria-label="Initials" title="Initials" onClick={() => setIcon(null)}>
            <span className="pick-letter">{user.username[0].toUpperCase()}</span>
          </button>
          {AVATAR_ICONS.map((name) => (
            <button key={name} type="button" className="pick" aria-pressed={user.avatar.icon === name} aria-label={ICON_NAMES[name]} title={ICON_NAMES[name]} onClick={() => setIcon(name)}>
              <Icon name={name} size={20} />
            </button>
          ))}
        </div>

        <div role="group" aria-label="Color" className="pick-grid">
          {PALETTE.map((c, i) => (
            <button key={c} type="button" className="pick swatch" style={{ "--sw": `var(--${c})`, "--sw-fg": `var(--${c}-fg)` }} aria-pressed={user.avatar.color === c} aria-label={COLOR_NAMES[i]} title={COLOR_NAMES[i]} onClick={() => setColor(c)}>
              {user.avatar.color === c && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card" aria-labelledby="theme-h">
        <h3 id="theme-h">Appearance</h3>

        <div role="group" aria-label="Mode" className="seg">
          {MODES.map(([key, label, icon]) => (
            <button key={key} type="button" aria-pressed={user.themeMode === key} onClick={() => setMode(key)}>
              <Icon name={icon} size={16} /> {label}
            </button>
          ))}
        </div>
        <p className="hint">System follows your phone or computer.</p>

        <div role="group" aria-label="Accent color" className="accent-grid">
          {ACCENTS.map(([key, label, light, dark]) => (
            <button key={key} type="button" className="accent-opt" aria-pressed={user.themeAccent === key} onClick={() => setAccent(key)}>
              <span className="accent-dot" style={{ "--a-light": light, "--a-dark": dark }} aria-hidden="true">
                {user.themeAccent === key && <Icon name="check" size={14} />}
              </span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
