# QueryPilot — Adaptive SQL Optimization Lab

## Problem
Cost-based query optimizers pick join orders and join methods from row-count estimates. When columns are correlated or data is skewed, the usual independence assumption can be wrong by large factors. One bad estimate can turn a fast hash-join plan into a very slow nested-loop plan. The problem statement asks for a cost-based optimizer with multi-column cardinality estimation, dynamic-programming join ordering and adaptive mid-query plan correction.

## Solution overview
QueryPilot is a browser-only laboratory. It generates a deterministic retail dataset (Customers, Orders, Order_Items, Products), estimates the size of a filtered query, chooses a join order with dynamic programming, **physically executes** the plan in memory, compares observed rows with estimates, and re-optimizes the unexecuted part of the plan when the estimate error exceeds a threshold.

**It is an in-memory simulator, not a database engine.** The SQL shown is a generated preview of the supported query shape; no database executes it.

**Live demo:** [queryforge-beta.vercel.app](https://queryforge-beta.vercel.app/)

## Main features
- Query controls (region, channel, product category, minimum order value, estimation method, statistics freshness, Q-error threshold, adaptive toggle and forced/automatic join method) that drive every calculation.
- Six deterministic presets covering correction, stable execution, stale statistics, skew, high error and fixed-plan execution.
- Estimate comparison: independence vs composite Count-Min Sketch vs actual scan, with Q-error, histograms and a live sketch-counter matrix.
- DP optimizer view: join graph, chosen order, methods, intermediate cardinalities, cumulative cost and the best plan for every subset.
- Execution trace (scan and join level), error detection, statistics update, re-optimization events, final report.

## Technical implementation
All algorithms are plain JavaScript under `src/engine/` and do not depend on React.

### Cardinality estimation
- Categorical histograms (region, channel, category) and an equi-width histogram for the skewed order value.
- Independence estimate: `N × P(region) × P(channel) × P(value ≥ min)`.
- Correlation-aware estimate: a composite Count-Min Sketch over the key `region|channel`; the value predicate still uses the histogram.
- Actual count: an exact scan of the Orders table, used for validation and Q-error.
- `Q-error = max(est/actual, actual/est)`; zero counts are clamped to one row.

### Count-Min Sketch
A real sketch: `depth` rows of `width` counters (default 4 × 64), a seeded FNV-1a plus finalizer hash per row, `add(key)` increments one counter per row, `query(key)` returns the minimum. Colliding keys share counters, so results can be too high but never below the true count. The theoretical bound is error ≤ (e/width)·N with probability ≥ 1 − e^(−depth). It supports equality on the sketched column pair only.

### Dynamic programming join ordering
Subset DP with bitmask states over left-deep plans. For each subset it keeps the cheapest plan; it extends only with tables that have a join edge to the subset; cardinality of an extension is `|left| × |right| × Π selectivity`. Foreign-key join selectivity is `1/|parent table|`. Tests compare the DP result with exhaustive enumeration.

### Adaptive execution
1. Execute the initial plan table by table; every filtered scan and every join runs for real.
2. Record observed rows, compute Q-error against the plan's estimate, check the threshold.
3. On a violation, update statistics (observed base cardinality, observed join selectivity, observed prefix cardinality).
4. Re-run DP for the remaining tables with the **executed prefix fixed and its observed cardinalities as the starting state**.
5. Continue with the corrected plan.

Scans of a build-side table are treated as statistics-collector observations made before the join starts. Joins use the planned method: a real nested-loop path (all pairs) or a real hash-join path (build right, probe left). Tests check both give identical results.

### Cost-model assumptions and limits
Nested loop = `N × M`; hash join = `N + M + output rows`. These are abstract row-touch units, never milliseconds. The model ignores memory limits and spilling, indexes, I/O, parallelism, sort orders and bushy plans. Adaptive correction reacts only to what it has observed, so it can be costlier than the original plan when unobserved skew appears later (the Electronics category shows this).

## Project structure
```
src/engine/    histogram.js  countMinSketch.js  cardinalityEstimator.js  joinOptimizer.js  adaptiveExecutor.js  pipeline.js
src/data/      demoDataset.js (seeded generator)  scenarios.js (verified presets)
src/components/ QueryControls  EstimateComparison  Histogram  ExecutionPlan  AdaptiveTrace  FinalReport  MetricCards + starter components
tests/         engine.test.js (node:test)
```

## Install, run, build, test
```bash
npm ci
npm run dev      # http://localhost:5173
npm run build
npm test         # Node built-in test runner, no extra packages
```
No backend, database, API key or environment variable is needed.

## Limitations
- Supports one fixed query shape (four-table FK chain with the listed filters), not arbitrary SQL.
- Left-deep plans only; simplified abstract cost model; small in-memory dataset (3,000 orders).
- No real latency, CPU or memory measurements.

## Screenshots
No screenshots are included in this repository. The live demo above is the current visual reference; any future screenshots will be captured from the running application and committed as genuine artifacts.

## Existing code, templates and libraries used (disclosure)
- Started from a generic UI starter that was available before the competition (Button, Card, Header, InputField, StatusBadge and Table components, plus the Kobbe theme tokens). Dependencies are unchanged: React 18 and Vite.
- Visual style inspired by public design references (colour and typography notes only).
- The problem-specific QueryPilot implementation (engine, components and tests) was generated with Claude AI assistance. This repository does not claim that any problem-specific logic was prepared before the competition.

## Team
Team ID and names were not supplied for this repository and are intentionally not inferred here.
