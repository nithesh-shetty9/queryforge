import { useEffect, useMemo, useState } from 'react';
import { Header, StatusBadge } from './components';
import QueryControls from './components/QueryControls.jsx';
import EstimateComparison from './components/EstimateComparison.jsx';
import ExecutionPlan from './components/ExecutionPlan.jsx';
import AdaptiveTrace from './components/AdaptiveTrace.jsx';
import FinalReport from './components/FinalReport.jsx';
import { generateDataset } from './data/demoDataset.js';
import { SCENARIOS } from './data/scenarios.js';
import { runPipeline } from './engine/pipeline.js';

const fromScenario = key => ({ scenario: key, ...SCENARIOS[key].query, ...SCENARIOS[key].options });
const toRun = d => ({ query: { region: d.region, channel: d.channel, category: d.category, minValue: Number(d.minValue) }, options: { method: d.method, freshness: d.freshness, threshold: Number(d.threshold), adaptive: d.adaptive !== false, joinAlgorithm: d.joinAlgorithm || 'auto' } });

export default function App() {
  useEffect(() => { document.documentElement.dataset.theme = 'kobbe'; }, []);
  const dataset = useMemo(() => generateDataset(), []);
  const [draft, setDraft] = useState(() => fromScenario('planChange'));
  const [applied, setApplied] = useState(() => toRun(fromScenario('planChange')));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const run = params => {
    setRunning(true); setError('');
    setTimeout(() => {
      try { setResult({ ...runPipeline(dataset, params.query, params.options), options: params.options }); }
      catch (e) { setError(e.message); setResult(null); }
      setRunning(false);
    }, 0);
  };
  useEffect(() => { run(applied); }, []); // default demo on load
  const onRun = () => { const p = toRun(draft); setApplied(p); run(p); };
  const onScenario = key => { if (key === 'custom') setDraft(d => ({ ...d, scenario: 'custom' })); else { const d = fromScenario(key); setDraft(d); const p = toRun(d); setApplied(p); run(p); } };

  return (
    <>
      <Header brand="QueryPilot" right={<StatusBadge tone="info">In-memory simulation · no live database</StatusBadge>} />
      <main className="container page stack">
        <section className="hero">
          <h1>Adaptive SQL Optimization Lab</h1>
          <p>See how a cost-based optimizer estimates row counts, orders joins with dynamic programming, and corrects its plan when real execution contradicts its estimates.</p>
        </section>
        <QueryControls draft={draft} setDraft={setDraft} onScenario={onScenario} onRun={onRun} running={running} error={error} />
        {result && <section className="grid grid-4" aria-label="Dataset overview">
          <div className="metric"><span className="muted">Dataset</span><div className="stat">Retail</div><span className="muted small">seed 42 · deterministic</span></div>
          <div className="metric"><span className="muted">Tables</span><div className="stat">4</div><span className="muted small">Customers · Orders · Items · Products</span></div>
          <div className="metric"><span className="muted">Records</span><div className="stat">{(result.data.customers.length + result.data.orders.length + result.data.order_items.length + result.data.products.length).toLocaleString()}</div><span className="muted small">rows in the generated dataset</span></div>
          <div className="metric"><span className="muted">Execution</span><div className="stat">{result.options.adaptive === false ? 'Fixed plan' : result.adaptive.events.length ? 'Corrected' : 'Stable'}</div><span className="muted small">{result.adaptive.events.length} re-optimization event(s)</span></div>
        </section>}
        {!result && !error && <div className="card empty">Running the default demo…</div>}
        {result && (<>
          <EstimateComparison result={result} />
          <ExecutionPlan plan={result.initialPlan} />
          <AdaptiveTrace result={result} threshold={applied.options.threshold} />
          <FinalReport result={result} />
        </>)}
        <footer className="muted small">Generated SQL is a preview of the supported query shape. QueryPilot interprets the controls, estimates, optimizes and simulates execution in JavaScript. It is not a database engine, and costs are abstract units.</footer>
      </main>
    </>
  );
}
