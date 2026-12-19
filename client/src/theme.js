// Theme = a mode (system, light or dark) plus an accent palette. Both are set as attributes on <html>
// and styles.css does the rest. The choice is saved on the account and also cached in this browser,
// so the login screen and the first paint already look right.
export const MODES = [
  ["system", "System", "sliders"],
  ["light", "Light", "sun"],
  ["dark", "Dark", "moon"],
];

// Preview colors are for the picker buttons only: [light accent, dark accent].
export const ACCENTS = [
  ["tutok", "Tutok teal", "#0d6b5c", "#3fc3a8"],
  ["ocean", "Ocean blue", "#1d4ed8", "#6ea0ff"],
  ["grape", "Grape violet", "#6d28d9", "#a78bfa"],
  ["sakura", "Sakura rose", "#be185d", "#f472b6"],
  ["sunset", "Sunset amber", "#b45309", "#f0b04a"],
  ["graphite", "Graphite", "#334155", "#cbd5e1"],
];

const KEY = "tutok.theme";
const modeOk = (m) => MODES.some(([k]) => k === m);
const accentOk = (a) => ACCENTS.some(([k]) => k === a);

export function applyTheme(mode, accent) {
  const m = modeOk(mode) ? mode : "system";
  const a = accentOk(accent) ? accent : "tutok";
  const root = document.documentElement;
  if (m === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", m);
  if (a === "tutok") root.removeAttribute("data-accent");
  else root.setAttribute("data-accent", a);
  try {
    localStorage.setItem(KEY, JSON.stringify({ mode: m, accent: a }));
  } catch {
    // private mode: the account setting still applies after login
  }
  // The browser bar on phones follows the accent.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", getComputedStyle(root).getPropertyValue("--accent").trim() || "#0d6b5c");
}

export function applySavedTheme() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    applyTheme(saved.mode, saved.accent);
  } catch {
    applyTheme("system", "tutok");
  }
}
