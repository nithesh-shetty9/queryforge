import { Card } from './index.js';
import { TABLES } from '../engine/pipeline.js';
import { fmt } from '../utils/formatters.js';

/** Left-deep plan as a chain of operators (EXPLAIN-style). */
export function PlanChain({ order, methods, cards, highlightFrom = null }) {
  return (
    <ol className="plan">
      {order.map((t, i) => (
        <li key={t} className={highlightFrom != null && i >= highlightFrom ? 'fixed-no' : ''}>
          {i > 0 && <span className={`op op--${methods[i - 1]}`}>{methods[i - 1] === 'HJ' ? 'Hash Join' : 'Nested Loop'}</span>}
          <span className="node"><b>{TABLES[t]}</b><small>{i === 0 ? 'scan' : 'join'} → {fmt(cards[i])} rows</small></span>
        </li>
      ))}
    </ol>
  );
}

export default function ExecutionPlan({ plan }) {
  const cols = ['Join', 'Method', 'Left rows', 'Right rows', 'Out rows', 'NL cost', 'HJ cost', 'Cumulative'];
  return (
    <Card className="plan-card" title="2 · Dynamic-programming join optimization" subtitle={`Left-deep DP explored ${plan.evaluated} connected extensions and retained the lowest-cost state for each subset. Costs are abstract units, not milliseconds.`}>
      <div className="plan-card__intro"><span className="eyebrow">Selected execution sequence</span><strong>Lowest estimated cost: <span>{fmt(plan.totalCost)}</span></strong></div>
      <div className="join-graph" aria-label="Join graph"><span className="graph-node">Customers</span><span className="graph-edge">customer_id ↔ id</span><span className="graph-node">Orders</span><span className="graph-edge">order_id ↔ id</span><span className="graph-node">Order_Items</span><span className="graph-edge">product_id ↔ id</span><span className="graph-node">Products</span></div>
      <PlanChain order={plan.order} methods={plan.methods} cards={plan.cards} />
      <div className="plan-card__legend"><span><i className="op op--HJ">HJ</i> hash join</span><span><i className="op op--NL">NL</i> nested loop</span><span>rows shown after each operation</span></div>
      <div className="table-wrap"><table className="table"><thead><tr>{cols.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{plan.steps.map(s => (
          <tr key={s.table}><td>⋈ {TABLES[s.table]}</td><td>{s.method === 'HJ' ? 'Hash' : 'Nested loop'}</td><td className="num">{fmt(s.leftRows)}</td><td className="num">{fmt(s.rightRows)}</td><td className="num">{fmt(s.outRows)}</td><td className="num">{fmt(s.nestedLoopCost)}</td><td className="num">{fmt(s.hashJoinCost)}</td><td className="num">{fmt(s.cumulativeCost)}</td></tr>
        ))}</tbody></table></div>
      <h4 className="sub-h">DP state ledger · best partial plan per subset</h4>
      <div className="table-wrap"><table className="table"><thead><tr><th>Subset</th><th>Cheapest left-deep order</th><th>Est. rows</th><th>Est. cost</th></tr></thead>
        <tbody>{plan.subsets.map(s => (
          <tr key={s.mask}><td>{`{${s.tables.map(t => TABLES[t]).join(', ')}}`}</td><td>{s.order.map(t => TABLES[t]).join(' ⋈ ')}</td><td className="num">{fmt(s.estRows)}</td><td className="num">{fmt(s.cost)}</td></tr>
        ))}</tbody></table></div>
      <p className="muted small">Cost model: nested loop = N × M, hash join = N + M + output rows. It ignores memory limits, indexes, I/O, parallelism and data layout, so it ranks plans only roughly.</p>
    </Card>
  );
}
