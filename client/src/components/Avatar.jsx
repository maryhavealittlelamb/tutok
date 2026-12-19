import Icon from "./Icon.jsx";

// Icons people can pick for their avatar. Keep in sync with server/src/lib/appearance.js.
export const AVATAR_ICONS = ["flame", "zap", "target", "book", "star", "heart", "leaf", "moon", "sun", "coffee", "rocket", "music"];

// A round avatar: a built-in icon on a palette color, or the first letter of the username.
// It is decoration next to the name, so screen readers skip it.
export default function Avatar({ avatar, name = "", size = 32 }) {
  const color = /^c[0-7]$/.test(avatar?.color) ? avatar.color : "c0";
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{ width: size, height: size, background: `var(--${color})`, color: `var(--${color}-fg)`, fontSize: size * 0.44 }}
    >
      {avatar?.icon ? <Icon name={avatar.icon} size={Math.round(size * 0.55)} /> : (name.trim()[0] || "?").toUpperCase()}
    </span>
  );
}
