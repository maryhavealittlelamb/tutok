import { colorVar } from "../colors.js";
import { short } from "../format.js";
import Icon from "./Icon.jsx";

// Today's three headline numbers, then time per subject as bars.
export default function Stats({ totalMs, count, longestMs, perSubject }) {
  const max = perSubject[0]?.ms || 1;
  return (
    <>
      <dl className="stats" aria-label="Today">
        <div className="stat">
          <dt>
            <Icon name="clock" size={14} /> Today
          </dt>
          <dd>{short(totalMs)}</dd>
        </div>
        <div className="stat">
          <dt>
            <Icon name="list" size={14} /> Sessions
          </dt>
          <dd>{count}</dd>
        </div>
        <div className="stat">
          <dt>
            <Icon name="zap" size={14} /> Longest
          </dt>
          <dd>{short(longestMs)}</dd>
        </div>
      </dl>

      <section className="by" aria-label="Time by subject">
        <h2>
          <Icon name="chart" size={18} /> By subject today
        </h2>
        <div>
          {perSubject.length === 0 ? (
            <div className="empty">Nothing tracked yet today. Your time per subject will show up here.</div>
          ) : (
            perSubject.map((r) => (
              <div className="by-row" key={r.name}>
                <span className="by-name">
                  <span className="sdot" style={{ background: colorVar(r.color) }} />
                  <span className="t">{r.name}</span>
                </span>
                <span className="by-len">{short(r.ms)}</span>
                <div className="by-bar">
                  <i style={{ width: `${Math.max(2, Math.round((r.ms / max) * 100))}%`, background: colorVar(r.color) }} />
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}
