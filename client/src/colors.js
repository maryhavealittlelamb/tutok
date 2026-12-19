// Subject colors are either a palette key ("c0".."c7", defined as CSS variables so they work in light and dark)
// or a custom hex color like "#1a2b3c".
export const COLOR_NAMES = ["Teal", "Amber", "Blue", "Pink", "Violet", "Olive", "Red", "Slate"];
export const PALETTE = COLOR_NAMES.map((_, i) => `c${i}`);

export function colorVar(color) {
  if (typeof color !== "string") return "var(--muted)";
  if (/^c[0-7]$/.test(color)) return `var(--${color})`;
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return "var(--muted)";
}

// The first palette color no subject uses yet.
export function nextColor(subjects) {
  const used = new Set(subjects.map((s) => s.color));
  return PALETTE.find((c) => !used.has(c)) || PALETTE[subjects.length % PALETTE.length];
}

// A readable text color to put on top of a subject color (button labels on the Start button).
export function colorFg(color) {
  if (typeof color === "string" && /^c[0-7]$/.test(color)) return `var(--${color}-fg)`;
  if (typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color)) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#10201c" : "#ffffff";
  }
  return "var(--accent-fg)";
}
