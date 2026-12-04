import { Card, StatusBadge } from './index.js';
import MetricCards from './MetricCards.jsx';
import { TABLES } from '../engine/pipeline.js';
import { fmt, pct } from '../utils/formatters.js';

const chain = (o, m) => o.map((t, i) => (i ? ` ${m[i - 1] === 'HJ' ? '⋈ᴴ' : '⋈ᴺ'} ` : '') + TABLES[t]).join('');

export default function FinalReport({ result }) {
  const { baseline: b, adaptive: a } = result, diff = b.totalCost - a.totalCost, changed = a.order.join() !== b.order.join();
  const status = a.events.length === 0 ? ['success', 'Completed with the original plan'] : changed ? ['info', 'Completed with a corrected plan'] : ['neutral', 'Statistics corrected; join order unchanged'];
  return (
    <Card className="report-card" title="4 · Final report" subtitle="Both runs use the same data and the same abstract cost model, recomputed from observed row counts.">
      <div className="report-card__status"><StatusBadge tone={status[0]}>{status[1]}</StatusBadge><span>Final result: <b>{fmt(a.resultRows)} rows</b></span><span>Corrections: <b>{a.events.length}</b></span></div>
      <MetricCards items={[
        { label: 'Original plan cost (observed rows)', value: fmt(b.totalCost), note: 'abstract units, not milliseconds' },
        { label: 'Adaptive plan cost (observed rows)', value: fmt(a.totalCost), note: 'abstract units' },
        { label: 'Cost difference', value: `${diff > 0 ? '−' : diff < 0 ? '+' : ''}${pct(diff, b.totalCost)}`, tone: diff > 0 ? 'good' : diff < 0 ? 'warn' : '', note: diff > 0 ? 'adaptive plan was cheaper' : diff < 0 ? 'adaptive plan was costlier here' : 'identical' }
      ]} />
      <div className="table-wrap" style={{ marginTop: '1rem' }}><table className="table"><thead><tr><th></th><th>Original plan</th><th>Adaptive plan</th></tr></thead><tbody>
        <tr><td>Join order (ᴴ hash, ᴺ nested loop)</td><td>{chain(b.order, b.methods)}</td><td>{chain(a.order, a.methods)}</td></tr>
        <tr><td>Re-optimizations</td><td>0 (disabled)</td><td>{a.events.length}</td></tr>
        <tr><td>Result rows</td><td className="num">{fmt(b.resultRows)}</td><td className="num">{fmt(a.resultRows)}</td></tr>
        <tr><td>Physical row comparisons / probes</td><td className="num">{fmt(b.comparisons)}</td><td className="num">{fmt(a.comparisons)}</td></tr>
      </tbody></table></div>
      <p className="report-card__integrity">{b.resultRows === a.resultRows ? 'Result integrity confirmed: both plans return the same rows.' : 'Result mismatch'}</p>
      <p className="muted small">Adaptive correction reacts to observed row counts; it cannot see future skew, so it is not guaranteed to be cheaper in every scenario. Costs are model units, and no latency, CPU or memory was measured.</p>
    </Card>
  );
}
