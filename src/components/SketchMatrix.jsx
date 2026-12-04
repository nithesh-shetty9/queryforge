import { fmt } from '../utils/formatters.js';

export default function SketchMatrix({ sketch, query }) {
  const key = `${query.region}|${query.channel}`;
  const cols = Math.min(sketch.width, 16);
  return <div className="sketch-wrap">
    <div className="row between"><h4 className="sub-h">Count-Min Sketch counters</h4><span className="muted small">showing first {cols} of {sketch.width} columns</span></div>
    <div className="sketch-matrix" role="table" aria-label="Count-Min Sketch counter matrix">
      {sketch.rows.map((row, r) => <div className="sketch-row" role="row" key={r}><span className="sketch-label">h{r + 1}</span>{Array.from(row.slice(0, cols), (value, c) => <span className={c === sketch.hash(key, r) ? 'sketch-cell hit' : 'sketch-cell'} role="cell" key={c}>{fmt(value)}</span>)}</div>)}
    </div>
    <p className="muted small">Highlighted cells are the counters consulted for <code>{key}</code>. The query returns the minimum across rows: {fmt(sketch.query(key))}.</p>
  </div>;
}
