import { optimizeJoinOrder, joinCost, DEFAULT_COST_MODEL } from './joinOptimizer.js';
import { qError } from './cardinalityEstimator.js';

/** Physical operators. Rows of intermediate results are objects keyed by table name. */
export function nestedLoopJoin(leftRows, rightRows, leftTable, leftKey, rightTable, rightKey) {
  const out = []; let comparisons = 0;
  for (const l of leftRows) for (const r of rightRows) { comparisons++; if (l[leftTable][leftKey] === r[rightKey]) out.push({ ...l, [rightTable]: r }); }
  return { rows: out, comparisons };
}
export function hashJoin(leftRows, rightRows, leftTable, leftKey, rightTable, rightKey) {
  const map = new Map();
  for (const r of rightRows) { const b = map.get(r[rightKey]); if (b) b.push(r); else map.set(r[rightKey], [r]); }
  const out = []; let probes = 0;
  for (const l of leftRows) { probes++; const b = map.get(l[leftTable][leftKey]); if (b) for (const r of b) out.push({ ...l, [rightTable]: r }); }
  return { rows: out, comparisons: rightRows.length + probes };
}

const link = (edges, t, prefix) => edges.filter(e => (e.a === t && prefix.includes(e.b)) || (e.b === t && prefix.includes(e.a)));
const keysFor = (e, t) => (e.a === t ? { other: e.b, otherKey: e.kb, key: e.ka } : { other: e.a, otherKey: e.ka, key: e.kb });

/** Execute a join step physically with the chosen method. Extra edges (cycles) are applied as filters. */
function physicalJoin(method, leftRows, data, edges, t, prefix) {
  const es = link(edges, t, prefix), first = keysFor(es[0], t);
  const fn = method === 'NL' ? nestedLoopJoin : hashJoin;
  let res = fn(leftRows, data[t], first.other, first.otherKey, t, first.key);
  for (const e of es.slice(1)) { const k = keysFor(e, t); res = { ...res, rows: res.rows.filter(r => r[k.other][k.otherKey] === r[t][k.key]) }; }
  return res;
}

/**
 * Run a plan against the in-memory data, optionally correcting it mid-query.
 * data: { table: filteredRows }   edges: [{a,ka,b,kb,sel}]   baseCards: estimated filtered rows per table
 * Adaptive loop: observe each scan and join output, compute Q-error, and when it exceeds `threshold`
 * update statistics (observed base cardinality / observed join selectivity / observed prefix cardinality)
 * and re-run DP for the unexecuted tables with the executed prefix fixed.
 */
export function runAdaptiveSimulation({ data, edges, baseCards, initialPlan, threshold = 2, adaptive = true, forcedMethod = 'auto', costModel = DEFAULT_COST_MODEL }) {
  const names = Object.keys(baseCards), n = names.length;
  let plan = initialPlan;
  const base = { ...baseCards }, curEdges = edges.map(e => ({ ...e }));
  const trace = [], events = [], obsCards = [], methods = [], seen = new Set();
  let rows = [], cost = 0, comparisons = 0, k = 0, guard = 0;

  const reoptimize = (prefix, atOp, q) => {
    const before = plan.order.slice();
    const seed = { order: prefix, methods: methods.slice(), cards: obsCards.slice(), cost };
    const next = optimizeJoinOrder({ tables: base, edges: curEdges, seed, costModel });
    events.push({ afterOp: atOp, q, prefix: prefix.slice(), before, after: next.order, changed: before.join() !== next.order.join(), remainingBefore: before.slice(prefix.length), remainingAfter: next.order.slice(prefix.length), estCostBefore: plan.totalCost, estCostAfter: next.totalCost });
    plan = next;
  };

  while (k < n) {
    const t = plan.order[k], prefix = plan.order.slice(0, k);
    // 1. observe the filtered base scan
    const firstLook = !seen.has(t); seen.add(t);
    const scanEst = base[t], scanAct = data[t].length, qs = firstLook ? qError(scanEst, scanAct) : 1;
    const scanTrig = firstLook && adaptive && qs > threshold && guard < 3;
    if (firstLook) trace.push({ id: trace.length, op: `Scan ${t}`, kind: 'scan', est: scanEst, act: scanAct, q: qs, exceeded: qs > threshold, method: 'Seq scan', cost: 0, action: scanTrig ? 'Update base stats, re-optimize' : (qs > threshold ? 'Above threshold (adaptive off)' : 'Within threshold') });
    base[t] = scanAct;
    if (scanTrig && (k === 0 ? n > 1 : true)) {
      guard++;
      if (k === 0) { obsCards[0] = scanAct; reoptimize([t], trace.length - 1, qs); }
      else { const old = plan.order.join(); reoptimize(prefix, trace.length - 1, qs); if (plan.order.join() !== old && plan.order[k] !== t) continue; }
    }
    if (k === 0) { rows = data[t].map(r => ({ [t]: r })); obsCards[0] = rows.length; k++; guard = 0; continue; }
    // 2. execute the join with the planned method
    const method = forcedMethod !== 'auto' ? forcedMethod : plan.methods[k - 1], L = rows.length, Rr = data[t].length;
    const res = physicalJoin(method, rows, data, edges, t, prefix);
    comparisons += res.comparisons;
    const out = res.rows.length, est = plan.cards[k], q = qError(est, out), c = joinCost(L, Rr, out, costModel);
    const stepCost = method === 'NL' ? c.nestedLoopCost : c.hashJoinCost;
    cost += stepCost; rows = res.rows; obsCards[k] = out; methods.push(method);
    const trig = adaptive && q > threshold && k < n - 1;
    // statistics feedback: learned selectivity for the edge(s) just used
    const es = link(curEdges, t, prefix), estProd = es.reduce((a, e) => a * e.sel, L * Rr), learned = out / Math.max(L * Rr, 1);
    trace.push({ id: trace.length, op: `Join ${t}`, kind: 'join', left: L, right: Rr, est, act: out, q, exceeded: q > threshold, method, physical: method === 'NL' ? 'nested-loop (all pairs)' : 'hash (build right, probe left)', comparisons: res.comparisons, cost: stepCost, action: trig ? 'Update stats, re-optimize remaining' : (q > threshold ? (adaptive ? 'Above threshold (nothing left to reorder)' : 'Above threshold (adaptive off)') : 'Within threshold') });
    if (trig) {
      for (const e of es) e.sel = e.sel * Math.pow(learned / Math.max(estProd / (L * Rr), 1e-12), 1 / es.length);
      reoptimize(plan.order.slice(0, k + 1), trace.length - 1, q);
    }
    k++; guard = 0;
  }
  return { trace, events, order: plan.order, methods: plan.methods, plan, totalCost: cost, comparisons, resultRows: rows.length, rows, adaptive, finalBase: base };
}
