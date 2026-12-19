export type ChartType = 'bar' | 'column' | 'line';
export type ChartPoint = { label: string; value: number };

const INK = '#1a73e8';
const nf = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const short = (n: number) => { const a = Math.abs(n); return a >= 1e9 ? nf(n / 1e9) + ' mlrd' : a >= 1e6 ? nf(n / 1e6) + ' mln' : a >= 1e4 ? nf(n / 1e3) + ' ming' : nf(n); };

/** Bitta qatorli diagramma: gorizontal ustunlar (qiymatlar jadvali bilan), vertikal ustunlar yoki chiziq */
export default function ChartView({ data, type }: { data: ChartPoint[]; type: ChartType }) {
  if (!data.length) return <div className="chart-empty">Ko'rsatish uchun son yo'q (qatorlar filtrlangan yoki o'chirilgan bo'lishi mumkin)</div>;
  if (type === 'bar') {
    const max = Math.max(...data.map(d => Math.abs(d.value)), 1);
    return (
      <div className="chart-rows">{data.map((d, i) => (
        <div className="chart-row" key={i}><span className="chart-label" title={d.label}>{d.label}</span>
          <span className="chart-track"><span className="chart-bar" style={{ width: Math.max(1, Math.abs(d.value) / max * 100) + '%' }} /></span>
          <span className="chart-val">{nf(d.value)}</span></div>))}</div>
    );
  }
  const W = 720, H = 320, L = 64, R = 12, T = 12, B = 56;
  const lo = Math.min(0, ...data.map(d => d.value)), hi = Math.max(0, ...data.map(d => d.value));
  const span = hi - lo || 1;
  const y = (v: number) => T + (hi - v) / span * (H - T - B);
  const step = (W - L - R) / data.length;
  const cx = (i: number) => L + step * (i + 0.5);
  const ticks = [0, 1, 2, 3, 4].map(i => lo + span * i / 4);
  const every = Math.max(1, Math.ceil(data.length / 12));
  const cut = (s: string) => s.length > 12 ? s.slice(0, 11) + '…' : s;
  const bw = Math.max(2, Math.min(48, step - 2));
  return (
    <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Diagramma">
      {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={Math.abs(t) < span * 1e-9 ? '#9aa0a6' : '#e8eaed'} strokeWidth="1" />
        <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#5f6368">{short(t)}</text></g>)}
      {type === 'column' && data.map((d, i) => {
        const y0 = y(0), y1 = y(d.value); const top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0)); const r = Math.min(4, bw / 2, h);
        const path = d.value >= 0
          ? `M${cx(i) - bw / 2},${top + h} V${top + r} Q${cx(i) - bw / 2},${top} ${cx(i) - bw / 2 + r},${top} H${cx(i) + bw / 2 - r} Q${cx(i) + bw / 2},${top} ${cx(i) + bw / 2},${top + r} V${top + h} Z`
          : `M${cx(i) - bw / 2},${top} V${top + h - r} Q${cx(i) - bw / 2},${top + h} ${cx(i) - bw / 2 + r},${top + h} H${cx(i) + bw / 2 - r} Q${cx(i) + bw / 2},${top + h} ${cx(i) + bw / 2},${top + h - r} V${top} Z`;
        return <path key={i} className="chart-mark" d={path} fill={INK}><title>{d.label + ': ' + nf(d.value)}</title></path>;
      })}
      {type === 'line' && <>
        <polyline fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={data.map((d, i) => cx(i) + ',' + y(d.value)).join(' ')} />
        {data.map((d, i) => <circle key={i} className="chart-mark" cx={cx(i)} cy={y(d.value)} r="4" fill={INK} stroke="#fff" strokeWidth="2"><title>{d.label + ': ' + nf(d.value)}</title></circle>)}
      </>}
      {data.map((d, i) => i % every === 0 && <text key={i} x={cx(i)} y={H - B + 14} textAnchor="end" fontSize="11" fill="#5f6368" transform={`rotate(-35 ${cx(i)} ${H - B + 14})`}>{cut(d.label)}</text>)}
    </svg>
  );
}
