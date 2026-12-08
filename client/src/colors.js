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
