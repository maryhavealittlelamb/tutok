import "./PlantArt.css";

// Draws the study plant as SVG: 5 kinds x 6 growth stages, and four moods (thriving, thirsty, wilting, dead).
// Nothing here talks to the server. Give it a kind, a stage (0 to 5) and a status and it draws.
//
// The drawing area is 120 wide and 140 tall. The pot sits at the bottom and the plant grows from (60, 100).

const BASE_X = 60;
const BASE_Y = 100;

// How each mood looks. "sag" bends leaves downward, "lean" tips the whole plant over.
const MOODS = {
  thriving: { leaf: "#3f9f5f", leafDark: "#2f7d49", trunk: "#7a5236", petal: "#f06292", petalAlt: "#ffd54f", centre: "#8d5a2b", sag: 0, lean: 0 },
  thirsty: { leaf: "#7fb85a", leafDark: "#5e9a42", trunk: "#85603f", petal: "#e888a6", petalAlt: "#f3d36b", centre: "#8d5a2b", sag: 14, lean: 4 },
  wilting: { leaf: "#b3a94e", leafDark: "#8d8438", trunk: "#8a6a4c", petal: "#c99aa8", petalAlt: "#d6c27a", centre: "#7a5a35", sag: 38, lean: 12 },
  dead: { leaf: "#97805a", leafDark: "#6f5d41", trunk: "#6b5a47", petal: "#a89a8e", petalAlt: "#a8977a", centre: "#5f4e3a", sag: 60, lean: 22 },
};

// One leaf or petal, pointing along angle (degrees from straight up, positive = to the right).
function Leaf({ x, y, angle, len, w = len * 0.38, fill, stroke }) {
  const d = `M0 0 C ${w} ${-len * 0.3}, ${w} ${-len * 0.8}, 0 ${-len} C ${-w} ${-len * 0.8}, ${-w} ${-len * 0.3}, 0 0 Z`;
  return <path d={d} fill={fill} stroke={stroke} strokeWidth="0.6" transform={`translate(${x} ${y}) rotate(${angle})`} />;
}

// Leaves droop outward and down when the plant is unwell.
const sagged = (angle, sag) => {
  const a = angle + Math.sign(angle || 1) * sag;
  return Math.max(-125, Math.min(125, a));
};

const stemPath = (height, lean) => `M ${BASE_X} ${BASE_Y} Q ${BASE_X} ${BASE_Y - height * 0.6} ${BASE_X + lean} ${BASE_Y - height}`;
// A point along that stem (t from 0 to 1), so leaves sit on it even when it leans.
const onStem = (height, lean, t) => {
  const x = (1 - t) * (1 - t) * BASE_X + 2 * (1 - t) * t * BASE_X + t * t * (BASE_X + lean);
  const y = (1 - t) * (1 - t) * BASE_Y + 2 * (1 - t) * t * (BASE_Y - height * 0.6) + t * t * (BASE_Y - height);
  return [x, y];
};

// ---------- flower and sunflower (same plan, different heads) ----------
const FLOWER_PLAN = [
  null,
  { h: 14, pairs: [[0.9, 50, 9]], head: null },
  { h: 30, pairs: [[0.45, 58, 13], [0.95, 38, 11]], head: null },
  { h: 48, pairs: [[0.3, 62, 15], [0.6, 48, 14], [0.95, 32, 11]], head: "bud-small" },
  { h: 62, pairs: [[0.25, 66, 17], [0.5, 54, 16], [0.75, 42, 14]], head: "bud" },
  { h: 72, pairs: [[0.22, 68, 18], [0.47, 56, 17], [0.72, 44, 15]], head: "bloom" },
];

function FlowerLike({ stage, m, sun }) {
  const plan = FLOWER_PLAN[stage];
  const lean = m.lean;
  const [tx, ty] = onStem(plan.h, lean, 1);
  const headTilt = lean * 2.2;
  const big = sun ? 1.25 : 1;
  return (
    <g>
      <path d={stemPath(plan.h, lean)} fill="none" stroke={m.leafDark} strokeWidth={sun ? 4 : 3} strokeLinecap="round" />
      {plan.pairs.map(([t, ang, len], i) => {
        const [x, y] = onStem(plan.h, lean, t);
        return (
          <g key={i}>
            <Leaf x={x} y={y} angle={sagged(-ang, m.sag)} len={len * big} fill={m.leaf} stroke={m.leafDark} />
            <Leaf x={x} y={y} angle={sagged(ang, m.sag)} len={len * big} fill={m.leaf} stroke={m.leafDark} />
          </g>
        );
      })}
      {plan.head && (
        <g transform={`translate(${tx} ${ty}) rotate(${headTilt})`}>
          {plan.head === "bud-small" && <ellipse cx="0" cy="-4" rx="4" ry="5.5" fill={m.leaf} stroke={m.leafDark} strokeWidth="0.6" />}
          {plan.head === "bud" &&
            (sun ? (
              <g>
                <ellipse cx="0" cy="-7" rx="8" ry="8" fill={m.leaf} stroke={m.leafDark} strokeWidth="0.6" />
                <Leaf x={0} y={-3} angle={-35} len={11} w={4} fill={m.petalAlt} />
                <Leaf x={0} y={-3} angle={35} len={11} w={4} fill={m.petalAlt} />
              </g>
            ) : (
              <g>
                <ellipse cx="0" cy="-8" rx="6.5" ry="9" fill={m.petal} stroke={m.leafDark} strokeWidth="0.5" />
                <path d="M -6 -3 Q 0 -1 6 -3 L 4 2 Q 0 4 -4 2 Z" fill={m.leaf} />
              </g>
            ))}
          {plan.head === "bloom" &&
            (sun ? (
              <g transform="translate(0 -14)">
                {Array.from({ length: 14 }, (_, i) => (
                  <Leaf key={i} x={0} y={0} angle={(i * 360) / 14} len={19} w={4.2} fill={m.petalAlt} stroke={m.leafDark} />
                ))}
                <circle r="9" fill={m.centre} stroke={m.leafDark} strokeWidth="0.6" />
                <circle r="4.5" fill="none" stroke={m.leafDark} strokeWidth="0.5" opacity="0.5" />
              </g>
            ) : (
              <g transform="translate(0 -10)">
                {Array.from({ length: 8 }, (_, i) => (
                  <Leaf key={i} x={0} y={0} angle={(i * 360) / 8} len={13} w={5.2} fill={m.petal} stroke={m.leafDark} />
                ))}
                <circle r="4.6" fill={m.petalAlt} stroke={m.leafDark} strokeWidth="0.5" />
              </g>
            ))}
        </g>
      )}
    </g>
  );
}

// ---------- bonsai ----------
const BONSAI_PLAN = [
  null,
  { h: 16, w: 2, clouds: [], twigLeaves: true },
  { h: 28, w: 3, clouds: [[0, -4, 12]] },
  { h: 40, w: 4, clouds: [[0, -4, 14], [-14, 10, 10]] },
  { h: 48, w: 5, clouds: [[0, -4, 15], [-16, 10, 11], [15, 12, 11]] },
  { h: 54, w: 6, clouds: [[0, -6, 16], [-18, 8, 12], [17, 10, 12], [-6, 20, 10], [8, 22, 9]], blossoms: true },
];

function Bonsai({ stage, m }) {
  const plan = BONSAI_PLAN[stage];
  const lean = m.lean;
  const [tx, ty] = onStem(plan.h, lean, 1);
  const drop = m.sag * 0.22;
  // The trunk curves like an S: one control point to each side.
  const trunk = `M ${BASE_X - plan.w * 0.4} ${BASE_Y} C ${BASE_X - 10} ${BASE_Y - plan.h * 0.35}, ${BASE_X + 9 + lean * 0.4} ${BASE_Y - plan.h * 0.6}, ${tx} ${ty}`;
  return (
    <g>
      <path d={trunk} fill="none" stroke={m.trunk} strokeWidth={plan.w} strokeLinecap="round" />
      {stage >= 5 && <path d={`M ${BASE_X + 3} ${BASE_Y - 22} q 12 -4 20 -14`} fill="none" stroke={m.trunk} strokeWidth="2.5" strokeLinecap="round" />}
      {plan.twigLeaves && (
        <g>
          <Leaf x={tx} y={ty} angle={sagged(-45, m.sag)} len={9} fill={m.leaf} stroke={m.leafDark} />
          <Leaf x={tx} y={ty} angle={sagged(45, m.sag)} len={9} fill={m.leaf} stroke={m.leafDark} />
        </g>
      )}
      {plan.clouds.map(([dx, dy, r], i) => (
        <g key={i}>
          <circle cx={tx + dx} cy={ty + dy + drop} r={r} fill={m.leaf} stroke={m.leafDark} strokeWidth="0.7" />
          <circle cx={tx + dx - r * 0.25} cy={ty + dy + drop - r * 0.25} r={r * 0.55} fill={m.leafDark} opacity="0.18" />
        </g>
      ))}
      {plan.blossoms &&
        m.sag < 40 &&
        [[-12, -8], [6, -14], [20, 8], [-22, 8], [0, 18]].map(([dx, dy], i) => <circle key={i} cx={tx + dx} cy={ty + dy + drop} r="2.2" fill={m.petal} />)}
    </g>
  );
}

// ---------- cactus ----------
const CACTUS_PLAN = [null, { w: 14, h: 14 }, { w: 18, h: 28 }, { w: 22, h: 42 }, { w: 24, h: 54, arms: 1 }, { w: 26, h: 62, arms: 2, flower: true }];

function Cactus({ stage, m }) {
  const { w, h, arms = 0, flower } = CACTUS_PLAN[stage];
  const body = m.sag > 40 ? "#a39a5a" : m.sag > 10 ? "#7fae62" : "#4ea06a";
  const ridge = m.sag > 40 ? "#857d45" : "#3a8554";
  const x = BASE_X - w / 2;
  const arm = (side) => {
    const ax = side === "left" ? BASE_X - w / 2 : BASE_X + w / 2;
    const dir = side === "left" ? -1 : 1;
    const y = BASE_Y - h * (side === "left" ? 0.42 : 0.55);
    return (
      <path
        key={side}
        d={`M ${ax} ${y} h ${dir * 12} v ${-14} a 5 5 0 0 ${dir > 0 ? 0 : 1} ${dir * -10} 0 v 8`}
        fill="none"
        stroke={body}
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };
  return (
    <g>
      {arms >= 1 && arm("right")}
      {arms >= 2 && arm("left")}
      <rect x={x} y={BASE_Y - h} width={w} height={h + 2} rx={w / 2} fill={body} stroke={ridge} strokeWidth="0.8" />
      <path d={`M ${BASE_X} ${BASE_Y - h + 4} V ${BASE_Y}`} stroke={ridge} strokeWidth="0.8" opacity="0.6" />
      <path d={`M ${BASE_X - w / 4} ${BASE_Y - h + 6} V ${BASE_Y}`} stroke={ridge} strokeWidth="0.6" opacity="0.4" />
      <path d={`M ${BASE_X + w / 4} ${BASE_Y - h + 6} V ${BASE_Y}`} stroke={ridge} strokeWidth="0.6" opacity="0.4" />
      {stage >= 2 &&
        [0.3, 0.55, 0.8].map((t) => (
          <g key={t} stroke="#f4efd6" strokeWidth="0.7" opacity="0.85">
            <path d={`M ${BASE_X - w / 4 - 2} ${BASE_Y - h * t} l -2 -1.5 M ${BASE_X + w / 4 + 2} ${BASE_Y - h * t + 4} l 2 -1.5`} />
          </g>
        ))}
      {flower && (
        <g transform={`translate(${BASE_X} ${BASE_Y - h - 1})`}>
          {Array.from({ length: 6 }, (_, i) => (
            <Leaf key={i} x={0} y={0} angle={(i * 360) / 6} len={8} w={3.4} fill={m.petal} stroke={m.leafDark} />
          ))}
          <circle r="2.6" fill={m.petalAlt} />
        </g>
      )}
    </g>
  );
}

// ---------- fern ----------
const FERN_PLAN = [null, { fronds: [[0, 22]] }, { fronds: [[-28, 28], [28, 28]] }, { fronds: [[-45, 32], [0, 40], [45, 32]] }, { fronds: [[-60, 34], [-25, 44], [25, 44], [60, 34]] }, { fronds: [[-72, 34], [-48, 42], [-18, 52], [18, 52], [48, 42], [72, 34]] }];

function Frond({ angle, len, m }) {
  const sag = m.sag;
  const a = ((angle + Math.sign(angle || 1) * sag * 0.6) * Math.PI) / 180;
  // The frond arches: it starts upward, then bends over toward its side.
  const side = Math.sign(angle || 1);
  const x0 = BASE_X, y0 = BASE_Y;
  const x2 = x0 + Math.sin(a) * len;
  const y2 = y0 - Math.cos(a) * len * (1 - sag / 120);
  const cx = x0 + Math.sin(a) * len * 0.2 + side * len * 0.12;
  const cy = y0 - len * 0.85 * (1 - sag / 140);
  const pt = (t) => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y2];
  const tangent = (t) => {
    const dx = 2 * (1 - t) * (cx - x0) + 2 * t * (x2 - cx);
    const dy = 2 * (1 - t) * (cy - y0) + 2 * t * (y2 - cy);
    return (Math.atan2(dy, dx) * 180) / Math.PI;
  };
  const leaflets = [];
  for (let i = 1; i <= 9; i++) {
    const t = 0.15 + i * 0.09;
    const [px, py] = pt(t);
    const ang = tangent(t);
    const size = 9 * (1 - t * 0.55) + 2;
    for (const s of [-1, 1]) {
      leaflets.push(<ellipse key={`${i}${s}`} cx={0} cy={0} rx={size * 0.5} ry={size * 0.2} fill={m.leaf} stroke={m.leafDark} strokeWidth="0.4" transform={`translate(${px} ${py}) rotate(${ang + s * 55}) translate(${size * 0.5} 0)`} />);
    }
  }
  return (
    <g>
      <path d={`M ${x0} ${y0} Q ${cx} ${cy} ${x2} ${y2}`} fill="none" stroke={m.leafDark} strokeWidth="1.8" strokeLinecap="round" />
      {leaflets}
    </g>
  );
}

function Fern({ stage, m }) {
  return (
    <g>
      {FERN_PLAN[stage].fronds.map(([angle, len], i) => (
        <Frond key={i} angle={angle} len={len} m={m} />
      ))}
    </g>
  );
}

// ---------- the seed (stage 0, every kind) ----------
function Seed({ dead }) {
  return (
    <g>
      <path d={`M ${BASE_X - 14} ${BASE_Y + 1} Q ${BASE_X} ${BASE_Y - 9} ${BASE_X + 14} ${BASE_Y + 1} Z`} fill="#5b3f2c" />
      <ellipse cx={BASE_X} cy={BASE_Y - 4} rx="4.2" ry="2.8" fill={dead ? "#7c6c58" : "#c9a45c"} stroke="#8a6b34" strokeWidth="0.6" transform={`rotate(-20 ${BASE_X} ${BASE_Y - 4})`} />
    </g>
  );
}

const KINDS = { flower: FlowerLike, sunflower: (p) => <FlowerLike {...p} sun />, bonsai: Bonsai, cactus: Cactus, fern: Fern };

export const PLANT_KINDS = ["flower", "sunflower", "bonsai", "cactus", "fern"];
export const PLANT_LABELS = { flower: "Flower", sunflower: "Sunflower", bonsai: "Bonsai", cactus: "Cactus", fern: "Fern" };

export default function PlantArt({ kind = "flower", stage = 0, status = "thriving", size = 160, label }) {
  const m = MOODS[status] || MOODS.thriving;
  const Body = KINDS[kind] || KINDS.flower;
  const s = Math.max(0, Math.min(5, Math.round(stage)));
  const dead = status === "dead";
  const tilt = s === 0 ? 0 : m.lean * 0.5;
  return (
    <svg
      className={`plant-art ${status}`}
      viewBox="0 0 120 140"
      width={size}
      height={(size * 140) / 120}
      role="img"
      aria-label={label || `${PLANT_LABELS[kind] || "Plant"}, stage ${s + 1} of 6, ${status}`}
    >
      <ellipse cx="60" cy="137" rx="30" ry="3" fill="#000" opacity="0.12" />
      {/* The plant sways gently when it is healthy. The pot stays still. */}
      <g className="plant-sway">
        <g transform={`rotate(${tilt} ${BASE_X} ${BASE_Y})`}>{s === 0 ? <Seed dead={dead} /> : <Body stage={s} m={m} />}</g>
      </g>
      {/* Pot */}
      <path d="M 40 108 L 80 108 L 74 136 L 46 136 Z" fill="#c8754a" stroke="#9c5532" strokeWidth="1" />
      <rect x="35" y="100" width="50" height="10" rx="3" fill="#d98a5c" stroke="#9c5532" strokeWidth="1" />
      <ellipse cx="60" cy="101" rx="22" ry="2.6" fill="#4a3426" />
    </svg>
  );
}