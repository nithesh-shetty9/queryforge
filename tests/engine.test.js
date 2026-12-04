import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDataset, mulberry32 } from '../src/data/demoDataset.js';
import { buildCategoricalHistogram, buildEquiWidthHistogram, estimateAtLeast } from '../src/engine/histogram.js';
import { CountMinSketch } from '../src/engine/countMinSketch.js';
import { buildStatistics, estimateCardinality, countActualOrders, qError } from '../src/engine/cardinalityEstimator.js';
import { optimizeJoinOrder, exhaustiveBest, joinCost } from '../src/engine/joinOptimizer.js';
import { runAdaptiveSimulation, nestedLoopJoin, hashJoin } from '../src/engine/adaptiveExecutor.js';
import { runPipeline, JOINS } from '../src/engine/pipeline.js';
import { SCENARIOS } from '../src/data/scenarios.js';

const ds = generateDataset();
const run = s => runPipeline(ds, s.query, s.options);

test('dataset is deterministic and foreign keys are valid', () => {
  assert.deepEqual(generateDataset().orders.slice(0, 50), ds.orders.slice(0, 50));
  const cust = new Set(ds.customers.map(c => c.id)), ord = new Set(ds.orders.map(o => o.id)), prod = new Set(ds.products.map(p => p.id));
  assert.ok(ds.orders.every(o => cust.has(o.customer_id)));
  assert.ok(ds.order_items.every(i => ord.has(i.order_id) && prod.has(i.product_id)));
});

test('categorical and equi-width histogram counts match a direct scan', () => {
  const h = buildCategoricalHistogram(ds.orders.map(o => o.region));
  for (const r of Object.keys(h.counts)) assert.equal(h.counts[r], ds.orders.filter(o => o.region === r).length);
  const nh = buildEquiWidthHistogram(ds.orders.map(o => o.order_value), 12);
  assert.equal(nh.buckets.reduce((s, b) => s + b.count, 0), ds.orders.length);
  assert.equal(estimateAtLeast(nh, 0), ds.orders.length);
  const actual = ds.orders.filter(o => o.order_value >= 300).length;
  assert.ok(Math.abs(estimateAtLeast(nh, 300) - actual) / actual < 0.25);
});

test('Count-Min Sketch never underestimates and overestimates under collisions', () => {
  const tiny = new CountMinSketch(4, 1), truth = {};
  for (let i = 0; i < 200; i++) { const k = `key${i % 37}`; tiny.add(k); truth[k] = (truth[k] || 0) + 1; }
  let over = 0;
  for (const k of Object.keys(truth)) { assert.ok(tiny.query(k) >= truth[k]); if (tiny.query(k) > truth[k]) over++; }
  assert.ok(over > 0, 'width-4 sketch with 37 keys must collide');
  const wide = new CountMinSketch(512, 4); wide.add('South|Mobile', 5);
  assert.equal(wide.query('South|Mobile'), 5);
  assert.equal(wide.query('never-added') <= 5, true);
});

test('independence underestimates correlated South|Mobile; sketch is exact-or-over and close', () => {
  const stats = buildStatistics(ds), q = { region: 'South', channel: 'Mobile', minValue: 0 };
  const e = estimateCardinality(q, stats, ds);
  assert.equal(e.actual, countActualOrders(ds, q));
  assert.equal(e.actual, ds.orders.filter(o => o.region === 'South' && o.channel === 'Mobile').length);
  assert.ok(e.independence < e.actual / 2, 'independence should be off by more than 2x');
  assert.ok(e.sketch >= e.actual && e.qErrorSketch < 1.2);
  assert.ok(Math.abs(e.independence - stats.rowCounts.orders * e.pRegion * e.pChannel) < 1e-9);
  assert.ok(e.qErrorIndependence > e.qErrorSketch);
});

test('qError is symmetric and safe for zero cardinalities', () => {
  assert.equal(qError(800, 3200), 4); assert.equal(qError(3200, 800), 4);
  assert.equal(qError(0, 0), 1); assert.ok(Number.isFinite(qError(0, 50)));
});

const randomFixture = seed => {
  const r = mulberry32(seed), names = ['A', 'B', 'C', 'D', 'E'].slice(0, 4 + (seed % 2));
  const tables = Object.fromEntries(names.map(n => [n, 1 + Math.floor(r() * 5000)]));
  const edges = names.slice(1).map((n, i) => ({ a: names[Math.floor(r() * (i + 1))], b: n, sel: 1 / (1 + Math.floor(r() * 2000)) }));
  if (seed % 3 === 0) edges.push({ a: names[0], b: names[names.length - 1], sel: 1 / 50 }); // cycle
  return { tables, edges };
};

test('DP cost equals exhaustive enumeration on random connected fixtures', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const f = randomFixture(seed), dp = optimizeJoinOrder(f), ex = exhaustiveBest(f);
    assert.ok(Math.abs(dp.totalCost - ex.cost) <= 1e-6 * Math.max(1, ex.cost), `seed ${seed}`);
  }
});

test('DP plan is connected, covers all tables, and reports subset states', () => {
  const f = { tables: { customers: 400, orders: 300, order_items: 7494, products: 12 }, edges: JOINS.map(j => ({ ...j, sel: 0.01 })) };
  const p = optimizeJoinOrder(f);
  assert.equal(new Set(p.order).size, 4);
  p.order.slice(1).forEach((t, i) => assert.ok(f.edges.some(e => (e.a === t && p.order.slice(0, i + 1).includes(e.b)) || (e.b === t && p.order.slice(0, i + 1).includes(e.a)))));
  assert.equal(p.cards.length, 4); assert.equal(p.steps.length, 3);
  assert.ok(Math.abs(p.steps.at(-1).cumulativeCost - p.totalCost) < 1e-9);
  assert.ok(p.subsets.length >= 3 && p.evaluated > 0);
  assert.equal(joinCost(10, 5, 1000).method, 'NL'); assert.equal(joinCost(1000, 1000, 10).method, 'HJ');
});

test('nested-loop and hash join produce identical results', () => {
  const left = ds.orders.slice(0, 300).map(o => ({ orders: o })), right = ds.order_items.slice(0, 800);
  const a = nestedLoopJoin(left, right, 'orders', 'id', 'order_items', 'order_id'), b = hashJoin(left, right, 'orders', 'id', 'order_items', 'order_id');
  const key = r => `${r.orders.id}-${r.order_items.id}`;
  assert.deepEqual(a.rows.map(key).sort(), b.rows.map(key).sort());
  assert.ok(a.comparisons > b.comparisons);
});

test('adaptive scenario: correction changes the remaining order, preserves the executed prefix, and reduces cost', () => {
  const r = run(SCENARIOS.planChange), ev = r.adaptive.events.find(e => e.changed);
  assert.ok(ev, 'expected a changed plan');
  assert.deepEqual(ev.after.slice(0, ev.prefix.length), ev.prefix);
  assert.notDeepEqual(ev.remainingAfter, ev.remainingBefore);
  assert.ok(ev.q > 2);
  assert.notDeepEqual(r.adaptive.order, r.initialPlan.order);
  assert.deepEqual(r.baseline.order, r.initialPlan.order);
  assert.equal(r.adaptive.resultRows, r.baseline.resultRows);
  assert.ok(r.adaptive.totalCost < r.baseline.totalCost);
});

test('re-optimization equals constrained exhaustive search using observed statistics', () => {
  const r = run(SCENARIOS.planChange), ev = r.adaptive.events[0];
  const tables = { ...r.baseCards, orders: r.data.orders.length };
  const cards = ev.prefix.length === 1 ? [r.data[ev.prefix[0]].length] : null;
  assert.ok(cards);
  const f = { tables, edges: r.edges, seed: { order: ev.prefix, methods: [], cards, cost: 0 } };
  const dp = optimizeJoinOrder(f), ex = exhaustiveBest(f);
  assert.ok(Math.abs(dp.totalCost - ex.cost) < 1e-6);
  assert.deepEqual(dp.order.slice(0, ev.prefix.length), ev.prefix);
});

test('within-threshold scenario does not re-optimize', () => {
  const r = run(SCENARIOS.noCorrection);
  assert.equal(r.adaptive.events.length, 0);
  assert.deepEqual(r.adaptive.order, r.initialPlan.order);
  assert.ok(r.adaptive.trace.every(t => !t.exceeded));
  assert.equal(r.adaptive.totalCost, r.baseline.totalCost);
});

test('threshold controls detection and adaptive=false never re-optimizes', () => {
  const s = SCENARIOS.planChange, strict = runPipeline(ds, s.query, { ...s.options, threshold: 1.2 }), lax = runPipeline(ds, s.query, { ...s.options, threshold: 50 });
  assert.ok(strict.adaptive.events.length >= 1); assert.equal(lax.adaptive.events.length, 0);
  assert.equal(run(s).baseline.events.length, 0);
});

test('stale statistics are detected as stale and trigger corrections', () => {
  const r = run(SCENARIOS.stale);
  assert.ok(r.stats.rowCounts.orders < ds.orders.length);
  assert.ok(r.adaptive.events.length >= 1);
  assert.equal(r.adaptive.resultRows, r.baseline.resultRows);
});

test('all query controls change the computed result', () => {
  const base = runPipeline(ds, { region: 'South', channel: 'Mobile', category: 'Home', minValue: 0 }, { method: 'sketch' });
  const variants = [{ region: 'North' }, { channel: 'Desktop' }, { category: 'Toys' }, { minValue: 300 }];
  for (const v of variants) {
    const r = runPipeline(ds, { ...base.query, ...v }, { method: 'sketch' });
    assert.notEqual(`${r.estimates.actual}|${r.baseCards.products}|${r.adaptive.resultRows}`, `${base.estimates.actual}|${base.baseCards.products}|${base.adaptive.resultRows}`);
  }
});

test('physical NL/hash simulation: forcing the same join order by either method gives the same row count', () => {
  const r = run(SCENARIOS.planChange);
  const nl = runAdaptiveSimulation({ data: r.data, edges: r.edges, baseCards: r.baseCards, initialPlan: { ...r.initialPlan, methods: ['NL', 'NL', 'NL'] }, adaptive: false });
  assert.equal(nl.resultRows, r.baseline.resultRows);
});

test('pipeline options can disable feedback and force a physical join method', () => {
  const fixed = runPipeline(ds, SCENARIOS.planChange.query, { method: 'independence', adaptive: false, joinAlgorithm: 'HJ' });
  assert.equal(fixed.options.adaptive, false);
  assert.equal(fixed.adaptive.events.length, 0);
  assert.ok(fixed.adaptive.methods.every(method => method === 'HJ'));
  assert.equal(fixed.adaptive.resultRows, fixed.baseline.resultRows);
  const nested = runPipeline(ds, SCENARIOS.planChange.query, { method: 'independence', adaptive: false, joinAlgorithm: 'NL' });
  assert.ok(nested.adaptive.methods.every(method => method === 'NL'));
  assert.equal(nested.adaptive.resultRows, fixed.adaptive.resultRows);
});
