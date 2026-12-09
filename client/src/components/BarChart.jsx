import { useEffect, useRef, useState } from "react";
import { short } from "../format.js";

const MARGIN = { top: 14, right: 54, bottom: 26, left: 34 };
const HEIGHT = 220;
const TICK_STEPS_MIN = [15, 30, 60, 120, 180, 240, 360, 480];

// Picks round y-axis steps (15m, 30m, 1h, 2h ...) so there are at most four gridline intervals.
function niceScale(maxMs) {
  const maxMin = maxMs / 60000;
  const step = TICK_STEPS_MIN.find((s) => Math.ceil(maxMin / s) <= 4) || 480;
  const top = Math.ceil(maxMin / step) * step;
  return { stepMs: step * 60000, topMs: top * 60000 };
}

const parseDay = (iso) => new Date(`${iso}T00:00:00`);
const longDate = (iso) => parseDay(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

function axisLabel(iso, index, count) {
  if (index === count - 1) return "Today";
  const d = parseDay(iso);
  return count <= 7 ? d.toLocaleDateString([], { weekday: "short" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// A column of rounded-top bars on a flat baseline.
function barPath(x, y, w, baseline, radius) {
  const r = Math.min(radius, w / 2, baseline - y);
  return `M${x},${baseline} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${baseline} Z`;
}

function useWidth(ref) {
  const [width, setWidth] = useState(340);
  useEffect(() => {
    if (!ref.current) return undefined;
    const update = () => setWidth(Math.max(240, Math.round(ref.current.getBoundingClientRect().width)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

// One series (study time per day), so one color and no legend. A reference line marks the daily goal.
// Hover, touch or the arrow keys show a day's exact numbers.
export default function BarChart({ data, goalMs, summary }) {
  const box = useRef(null);
  const width = useWidth(box);
  const [active, setActive] = useState(null);

  const n = data.length;
  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const baseline = MARGIN.top + innerH;
  const slot = innerW / n;
  const barW = Math.max(2, Math.min(24, slot - 2)); // never wider than 24px, always a 2px gap
  const { stepMs, topMs } = niceScale(Math.max(goalMs, ...data.map((d) => d.totalMs), 1));
  const y = (ms) => MARGIN.top + innerH - (ms / topMs) * innerH;
  const cx = (i) => MARGIN.left + slot * i + slot / 2;

  const ticks = [];
  for (let ms = 0; ms <= topMs; ms += stepMs) ticks.push(ms);
  const every = Math.max(1, Math.ceil(48 / slot)); // keep x labels at least ~48px apart

  function onKeyDown(e) {
    if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? n) - 1));
    else if (e.key === "ArrowRight") setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  }

  const d = active === null ? null : data[active];
  const tipX = d ? Math.min(Math.max(cx(active), 64), width - 64) : 0;
  const tipY = d ? Math.min(y(d.totalMs), baseline) - 8 : 0;

  return (
    <div className="chart" ref={box}>
      <svg
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="group"
        aria-roledescription="bar chart"
        aria-label={summary}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((ms) => (
          <g key={ms}>
            <line className="grid" x1={MARGIN.left} x2={MARGIN.left + innerW} y1={y(ms)} y2={y(ms)} />
            <text x={MARGIN.left - 6} y={y(ms) + 4} textAnchor="end">
              {ms === 0 ? "0" : short(ms)}
            </text>
          </g>
        ))}

        {data.map((day, i) =>
          day.totalMs > 0 ? (
            <path
              key={day.date}
              className="bar"
              d={barPath(cx(i) - barW / 2, y(day.totalMs), barW, baseline, 4)}
              style={{ opacity: active === null || active === i ? 1 : 0.5 }}
            />
          ) : null,
        )}

        <line className="goal" x1={MARGIN.left} x2={MARGIN.left + innerW} y1={y(goalMs)} y2={y(goalMs)} />
        <text className="goal-label" x={MARGIN.left + innerW + 6} y={y(goalMs) + 4}>
          Goal {short(goalMs)}
        </text>

        {data.map((day, i) =>
          (n - 1 - i) % every === 0 ? (
            <text key={day.date} className={i === n - 1 ? "today" : undefined} x={cx(i)} y={HEIGHT - 6} textAnchor="middle">
              {axisLabel(day.date, i, n)}
            </text>
          ) : null,
        )}

        {/* Invisible, slot-wide targets so you never have to aim at a thin bar. */}
        {data.map((day, i) => (
          <rect
            key={day.date}
            x={MARGIN.left + slot * i}
            y={MARGIN.top}
            width={slot}
            height={innerH}
            fill="transparent"
            onPointerEnter={() => setActive(i)}
            onPointerMove={() => setActive(i)}
            onPointerDown={() => setActive(i)}
          />
        ))}
      </svg>

      {d && (
        <div className="tip" role="status" style={{ left: tipX, top: tipY }}>
          <strong>{d.totalMs > 0 ? short(d.totalMs) : "No study"}</strong>
          <span>
            {longDate(d.date)}
            {d.sessions > 0 ? ` · ${d.sessions} ${d.sessions === 1 ? "session" : "sessions"}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}
