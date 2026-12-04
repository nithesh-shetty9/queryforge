/** Deterministic demo presets. Verified by tests/adaptive.test.js against the real engine. */
export const SCENARIOS = {
  custom: { label: 'Custom (use the controls)' },
  planChange: {
    label: 'Independence statistics: correction changes the join order',
    query: { region: 'South', channel: 'Mobile', category: 'Grocery', minValue: 0 },
    options: { method: 'independence', freshness: 'fresh', threshold: 2 }
  },
  noCorrection: {
    label: 'Sketch statistics: no correction needed',
    query: { region: 'South', channel: 'Mobile', category: 'Home', minValue: 0 },
    options: { method: 'sketch', freshness: 'fresh', threshold: 2 }
  },
  stale: {
    label: 'Stale statistics (35% snapshot): multiple corrections',
    query: { region: 'North', channel: 'Desktop', category: 'Fashion', minValue: 0 },
    options: { method: 'independence', freshness: 'stale', threshold: 2 }
  },
  skew: {
    label: 'Highly skewed product distribution',
    query: { region: 'South', channel: 'Mobile', category: 'Electronics', minValue: 0 },
    options: { method: 'sketch', freshness: 'fresh', threshold: 2 }
  },
  highError: {
    label: 'High-error range predicate',
    query: { region: 'South', channel: 'Mobile', category: 'Toys', minValue: 600 },
    options: { method: 'independence', freshness: 'fresh', threshold: 1.5 }
  },
  fixedPlan: {
    label: 'Adaptive execution disabled',
    query: { region: 'North', channel: 'Desktop', category: 'Fashion', minValue: 0 },
    options: { method: 'independence', freshness: 'fresh', threshold: 2, adaptive: false }
  }
};
