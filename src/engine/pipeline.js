import { optimizeJoinOrder } from './joinOptimizer.js';
import { runAdaptiveSimulation } from './adaptiveExecutor.js';
import { estimateCardinality, buildStatistics } from './cardinalityEstimator.js';

export const TABLES = { customers: 'Customers', orders: 'Orders', order_items: 'Order_Items', products: 'Products' };
export const JOINS = [
  { a: 'customers', ka: 'id', b: 'orders', kb: 'customer_id' },
  { a: 'orders', ka: 'id', b: 'order_items', kb: 'order_id' },
  { a: 'order_items', ka: 'product_id', b: 'products', kb: 'id' }
];

/** Plain-language SQL preview of the supported query shape (never executed by a database). */
export function toSql(q) {
  return `SELECT *\nFROM Customers c\nJOIN Orders o       ON c.id = o.customer_id\nJOIN Order_Items i  ON o.id = i.order_id\nJOIN Products p     ON i.product_id = p.id\nWHERE o.region = '${q.region}'\n  AND o.channel = '${q.channel}'${q.minValue ? `\n  AND o.order_value >= ${q.minValue}` : ''}\n  AND p.category = '${q.category}';`;
}

/**
 * Full workflow: estimate -> DP plan -> execute baseline and adaptive runs on the same data.
 * q: { region, channel, category, minValue }   opts: { method:'independence'|'sketch', freshness, threshold }
 */
export function runPipeline(dataset, q, { method = 'independence', freshness = 'fresh', threshold = 2, adaptive = true, joinAlgorithm = 'auto', stats } = {}) {
  const st = stats || buildStatistics(dataset, { freshness });
  const est = estimateCardinality(q, st, dataset);
  const filteredOrders = dataset.orders.filter(o => o.region === q.region && o.channel === q.channel && o.order_value >= (q.minValue || 0));
  const data = { customers: dataset.customers, orders: filteredOrders, order_items: dataset.order_items, products: dataset.products.filter(p => p.category === q.category) };
  const rc = st.rowCounts;
  const baseCards = {
    customers: rc.customers, order_items: rc.order_items,
    products: st.histograms.category.counts[q.category] || 0,
    orders: Math.max(1, Math.round(method === 'sketch' ? est.sketch : est.independence))
  };
  // FK joins: selectivity 1 / |parent table| from (possibly stale) row counts
  const edges = JOINS.map(j => ({ ...j, sel: 1 / Math.max(j.a === 'customers' ? rc.customers : j.a === 'orders' ? rc.orders : j.b === 'products' ? rc.products : 1, 1) }));
  const initialPlan = optimizeJoinOrder({ tables: baseCards, edges });
  if (joinAlgorithm !== 'auto') {
    initialPlan.methods = initialPlan.methods.map(() => joinAlgorithm);
    let cumulative = 0;
    initialPlan.steps = initialPlan.steps.map(step => {
      const cost = joinAlgorithm === 'NL' ? step.nestedLoopCost : step.hashJoinCost;
      cumulative += cost;
      return { ...step, method: joinAlgorithm, cost, cumulativeCost: cumulative };
    });
    initialPlan.totalCost = cumulative;
  }
  const run = adaptiveEnabled => runAdaptiveSimulation({ data, edges, baseCards, initialPlan, threshold, adaptive: adaptiveEnabled, forcedMethod: joinAlgorithm });
  const baseline = run(false), adaptiveRun = adaptive ? run(true) : run(false);
  return { query: q, stats: st, estimates: est, baseCards, edges, initialPlan, baseline, adaptive: adaptiveRun, data, options: { method, freshness, threshold, adaptive, joinAlgorithm } };
}
