import { Card, StatusBadge } from './index.js';
import MetricCards from './MetricCards.jsx';
import Histogram from './Histogram.jsx';
import SketchMatrix from './SketchMatrix.jsx';
import { fmt, fmtQ } from '../utils/formatters.js';

export default function EstimateComparison({ result }) {
  const { estimates: e, stats, query, baseCards } = result, sk = stats.sketch.errorBound();
  const max = Math.max(e.independence, e.sketch, e.actual, 1);
  const bars = [['Independence', e.independence], ['Composite sketch', e.sketch], ['Actual scan', e.actual]];
  const lift = e.actual / Math.max(e.independence, 1e-9);
  return (
    <Card className="estimation-card" title="1 · Cardinality estimation" subtitle={`Orders after filter · region = ${query.region}, channel = ${query.channel}${query.minValue ? `, order_value ≥ ${query.minValue}` : ''}`}>
      <div className="estimation-summary">
        <div><span className="eyebrow">Estimator comparison</span><strong>{result.options.method === 'sketch' ? 'Composite sketch drives the initial plan' : 'Independence estimate drives the initial plan'}</strong></div>
        <StatusBadge tone={e.qErrorIndependence > 2 ? 'warning' : 'success'}>Independence Q-error {fmtQ(e.qErrorIndependence)}</StatusBadge>
      </div>
      <MetricCards items={[
        { label: 'Independence estimate', value: fmt(e.independence), note: `N × P(region) × P(channel)${query.minValue ? ' × P(value)' : ''}`, tone: 'warn' },
        { label: 'Composite Count-Min Sketch', value: fmt(e.sketch), note: `key "${query.region}|${query.channel}" → ${fmt(e.sketchPair)} from the sketch` },
        { label: 'Actual dataset count', value: fmt(e.actual), note: 'exact scan of Orders' },
        { label: 'Q-error: independence', value: fmtQ(e.qErrorIndependence), note: 'max(est/actual, actual/est)', tone: e.qErrorIndependence > 2 ? 'warn' : '' },
        { label: 'Q-error: sketch', value: fmtQ(e.qErrorSketch) },
        { label: 'Estimate given to the optimizer', value: fmt(baseCards.orders), note: result.options.method === 'sketch' ? 'from the sketch' : 'from independence' }
      ]} />
      <div className="cmpbars" aria-label="Cardinality estimate comparison">
        {bars.map(([l, v]) => (
          <div className={`hrow wide estimate-row ${l === 'Actual scan' ? 'estimate-row--actual' : ''}`} key={l}><span>{l}</span><div className="hbar"><i style={{ width: `${(v / max) * 100}%` }} /></div><span className="num">{fmt(v)}</span></div>
        ))}
      </div>
      <p className="muted">
        Correlation: the real South|Mobile count is {lift.toFixed(2)}× what independence predicts. Region and channel are correlated, so multiplying their marginal frequencies misjudges the pair.
        {result.stats.freshness === 'stale' && ' Statistics are stale (built from an early snapshot of Orders), so every count is also too low.'}
      </p>
      <p className="muted small">
        Sketch: {stats.sketch.depth} hash rows × {stats.sketch.width} counters, {fmt(stats.sketch.total)} updates. A query returns the minimum of its {stats.sketch.depth} counters. Hash collisions add other keys' counts, so it can overestimate but never underestimate;
        the theoretical bound is error ≤ {sk.epsilon.toFixed(3)}·N = {sk.maxError.toFixed(0)} rows with probability ≥ {(1 - sk.delta).toFixed(3)}. Only equality on the sketched pair is supported; the value range predicate falls back to a histogram.
        {' '}<StatusBadge tone="info">equi-width + categorical histograms</StatusBadge>
      </p>
      <Histogram stats={stats} query={query} />
      <SketchMatrix sketch={stats.sketch} query={query} />
    </Card>
  );
}
