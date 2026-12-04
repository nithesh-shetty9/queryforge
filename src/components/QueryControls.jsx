import { Button, Card, InputField } from './index.js';
import { REGIONS, CHANNELS, CATEGORIES } from '../data/demoDataset.js';
import { SCENARIOS } from '../data/scenarios.js';
import { toSql } from '../engine/pipeline.js';

const opts = list => list.map(v => ({ value: v, label: v }));

export default function QueryControls({ draft, setDraft, onScenario, onRun, running, error }) {
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  const thr = Number(draft.threshold);
  const bad = !(thr >= 1.1);
  return (
    <Card className="query-card" title="Query configuration" subtitle="Choose a verified scenario or tune the filter. Every control feeds the estimator, DP optimizer and executor.">
      <div className="grid grid-3">
        <InputField label="Preset scenario" as="select" value={draft.scenario} onChange={e => onScenario(e.target.value)}
          options={Object.entries(SCENARIOS).map(([k, s]) => ({ value: k, label: s.label }))} />
        <InputField label="Dataset" as="select" value="retail" disabled options={[{ value: 'retail', label: 'Retail (seed 42, 4 tables)' }]} />
        <InputField label="Region" as="select" value={draft.region} onChange={e => set({ region: e.target.value, scenario: 'custom' })} options={opts(REGIONS)} />
        <InputField label="Channel" as="select" value={draft.channel} onChange={e => set({ channel: e.target.value, scenario: 'custom' })} options={opts(CHANNELS)} />
        <InputField label="Product category" as="select" value={draft.category} onChange={e => set({ category: e.target.value, scenario: 'custom' })} options={opts(CATEGORIES)} />
        <InputField label="Minimum order value" as="select" value={draft.minValue} onChange={e => set({ minValue: Number(e.target.value), scenario: 'custom' })}
          options={[0, 100, 300, 600].map(v => ({ value: v, label: v ? `≥ ${v}` : 'No filter' }))} />
        <InputField label="Estimation method (used by the optimizer)" as="select" value={draft.method} onChange={e => set({ method: e.target.value, scenario: 'custom' })}
          options={[{ value: 'independence', label: 'Independence assumption' }, { value: 'sketch', label: 'Composite Count-Min Sketch' }]} />
        <InputField label="Statistics freshness" as="select" value={draft.freshness} onChange={e => set({ freshness: e.target.value, scenario: 'custom' })}
          options={[{ value: 'fresh', label: 'Fresh (all rows)' }, { value: 'stale', label: 'Stale (collected at 35% of Orders)' }]} />
        <InputField label="Q-error threshold" type="number" min="1.1" step="0.1" value={draft.threshold} error={bad ? 'Enter a number of at least 1.1' : undefined}
          onChange={e => set({ threshold: e.target.value, scenario: 'custom' })} />
      </div>
       <div className="grid grid-3" style={{ marginTop: '1rem' }}>
         <InputField label="Join algorithm" as="select" value={draft.joinAlgorithm || 'auto'} onChange={e => set({ joinAlgorithm: e.target.value, scenario: 'custom' })}
           options={[{ value: 'auto', label: 'Automatic (cost model)' }, { value: 'HJ', label: 'Force hash join' }, { value: 'NL', label: 'Force nested loop' }]} />
         <label className="toggle"><input type="checkbox" checked={draft.adaptive !== false} onChange={e => set({ adaptive: e.target.checked, scenario: 'custom' })} /> <span>Enable adaptive re-optimization</span></label>
       </div>
       <div className="runbar">
        <Button size="lg" onClick={onRun} disabled={running || bad}>{running ? 'Running…' : 'Run optimization'}</Button>
        <span className="runbar__flow">Estimate <b>→</b> optimize <b>→</b> execute <b>→</b> detect <b>→</b> correct</span>
      </div>
      {error && <p className="field__error" role="alert">Run failed: {error}</p>}
      <h4 className="sub-h">Generated SQL preview (not executed by a database)</h4>
      <pre className="code">{toSql(draft)}</pre>
    </Card>
  );
}
