import { useEffect, useMemo, useState } from 'react';
import { Header, HeroGraph, StatusBadge, Button } from './components';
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
  const launch = () => document.getElementById('workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <>
      <Header brand="QueryPilot" description="Adaptive SQL Optimization Lab" right={<StatusBadge tone="info">In-memory lab · 4 tables · deterministic data</StatusBadge>} />
      <main className="container page stack">
        <section className="hero" aria-labelledby="page-title">
          <div className="hero__copy">
            <p className="eyebrow">Interactive database optimization lab</p>
            <h1 id="page-title">See what your query optimizer missed.</h1>
            <p>Explore cardinality estimation, discover better join orders and watch adaptive optimization correct bad execution plans.</p>
            <div className="hero__actions"><Button size="lg" onClick={launch}>Launch QueryPilot <span aria-hidden="true">→</span></Button><button className="text-button" onClick={launch}>Explore the workflow ↓</button></div>
          </div>
          <HeroGraph />
        </section>
        <section className="workspace-heading" id="workspace"><div><p className="eyebrow">Optimization workspace</p><h2>Analyze a query plan</h2></div><span>All results use deterministic, in-memory retail data.</span></section>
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
