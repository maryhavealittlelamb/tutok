import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import PlantArt, { PLANT_KINDS, PLANT_LABELS } from "./components/PlantArt.jsx";

// A practice page for the plant drawings. Open http://localhost:5173/plant-preview.html while `npm run dev` is running.
// It is not part of the app, so you can delete this file and plant-preview.html whenever you like.
const STATUSES = ["thriving", "thirsty", "wilting", "dead"];

function Preview() {
  const [status, setStatus] = useState("thriving");
  const [dark, setDark] = useState(false);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  return (
    <main style={{ padding: 16, maxWidth: 900, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <h1 style={{ margin: 0 }}>Plant preview</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {STATUSES.map((s) => (
          <button key={s} type="button" className="chipbtn" aria-pressed={status === s} onClick={() => setStatus(s)} style={status === s ? { outline: "2px solid var(--accent)" } : undefined}>
            {s}
          </button>
        ))}
        <button type="button" className="chipbtn" onClick={() => setDark(!dark)}>{dark ? "Light page" : "Dark page"}</button>
      </div>
      {PLANT_KINDS.map((kind) => (
        <section key={kind} className="card">
          <h2 style={{ marginTop: 0 }}>{PLANT_LABELS[kind]}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 8 }}>
            {[0, 1, 2, 3, 4, 5].map((stage) => (
              <figure key={stage} style={{ margin: 0, textAlign: "center" }}>
                <PlantArt kind={kind} stage={stage} status={status} size={110} />
                <figcaption className="hint">Stage {stage}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

createRoot(document.getElementById("root")).render(<Preview />);