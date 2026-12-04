const Node = ({ x, y, label, value, tone = '' }) => (
  <g className={`hero-graph__node ${tone}`} transform={`translate(${x} ${y})`}>
    <rect width="116" height="48" rx="6" />
    <text x="12" y="19">{label}</text>
    <text className="hero-graph__value" x="12" y="36">{value}</text>
  </g>
);

export default function HeroGraph() {
  return (
    <div className="hero-graph" aria-label="Query plan illustration showing an estimate corrected by observed rows">
      <div className="hero-graph__meta"><span>LIVE PLAN ANALYSIS</span><b>Q-error detected</b></div>
      <svg viewBox="0 0 520 280" role="img" aria-label="A query path changes after a cardinality estimate is corrected">
        <path className="hero-graph__link" d="M122 65H190V126H244M122 212H190V154H244M360 140H406" />
        <path className="hero-graph__link hero-graph__link--changed" d="M302 140H360" />
        <path className="hero-graph__pulse" d="M302 140H360" />
        <Node x="6" y="41" label="Orders" value="est. 291 rows" />
        <Node x="6" y="188" label="Items" value="7,494 rows" />
        <Node x="244" y="116" label="Observed" value="737 rows" tone="alert" />
        <Node x="406" y="116" label="DP re-plan" value="Products first" tone="success" />
      </svg>
      <div className="hero-graph__footer"><span className="legend-dot legend-dot--estimate" /> Estimate <span className="legend-dot legend-dot--actual" /> Observation <span className="legend-dot legend-dot--plan" /> Corrected path</div>
    </div>
  );
}
