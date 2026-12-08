import { useEffect, useRef, useState } from "react";
import { COLOR_NAMES, PALETTE } from "../colors.js";

// Eight preset colors (which adapt to light and dark mode) plus a custom color picker.
export default function Swatches({ value, onChange }) {
  const isCustom = typeof value === "string" && value.startsWith("#");
  const inputRef = useRef(null);
  const [preview, setPreview] = useState(isCustom ? value : "#888888");

  useEffect(() => {
    if (isCustom) setPreview(value);
  }, [isCustom, value]);

  // The browser's "change" event fires once when the picker closes, so we save a single color
  // instead of one for every pixel the user drags through.
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    const input = inputRef.current;
    const commit = () => latest.current(input.value);
    input.addEventListener("change", commit);
    return () => input.removeEventListener("change", commit);
  }, []);

  return (
    <div className="swatches" role="group" aria-label="Subject color">
      {PALETTE.map((key, i) => (
        <button
          key={key}
          type="button"
          className="sw"
          style={{ background: `var(--${key})` }}
          aria-label={COLOR_NAMES[i]}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        />
      ))}
      <label className={`sw custom${isCustom ? " on" : ""}`} title="Custom color" style={isCustom ? { background: value } : undefined}>
        <input ref={inputRef} type="color" aria-label="Custom color" value={preview} onChange={(e) => setPreview(e.target.value)} />
      </label>
    </div>
  );
}
