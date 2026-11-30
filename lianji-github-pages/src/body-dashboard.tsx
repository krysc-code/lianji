import { DateRangeControl } from './date-range-control';
import { describeDateRange, filterDateRange } from './lib/date-range';
import type { DateRange } from './lib/date-range';
import { number } from './lib/fitness';
import type { BodyData, FitnessRecord } from './lib/fitness';

export const bodyMetrics = [
  { key: 'weight', label: '体重', unit: 'kg', changeUnit: 'kg' },
  { key: 'skeletalMuscle', label: '骨骼肌', unit: 'kg', changeUnit: 'kg' },
  { key: 'fatMass', label: '体脂肪', unit: 'kg', changeUnit: 'kg' },
  { key: 'bodyFat', label: '体脂率', unit: '%', changeUnit: '个百分点' },
] as const;
type BodyMetric = typeof bodyMetrics[number];
type BodyRecord = Extract<FitnessRecord, { kind: 'body' }>;
export function metricValue(data: BodyData, key: BodyMetric['key']): number | null {
  const value = data[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export function bodySeries(records: FitnessRecord[], key: BodyMetric['key']) {
  return records.filter((r): r is BodyRecord => r.kind === 'body')
    .flatMap(record => {
      const value = metricValue(record.data, key);
      return value === null ? [] : [{ record, value }];
    })
    .sort((a, b) => a.record.date.localeCompare(b.record.date)
      || (a.record.data.measuredTime || '12:00').localeCompare(b.record.data.measuredTime || '12:00')
      || a.record.createdAt.localeCompare(b.record.createdAt));
}
export function bodyChange(data: ReturnType<typeof bodySeries>, metric: BodyMetric) {
  if (data.length < 2) return data.length ? '再记录一次后显示变化' : '等待测量';
  const difference = Math.round((data.at(-1)!.value - data[0].value) * 100) / 100;
  return `较期初 ${difference > 0 ? '+' : ''}${number(difference, 2)} ${metric.changeUnit}`;
}
const display = (data: BodyData, key: BodyMetric['key']) => {
  const value = metricValue(data, key);
  return value === null ? '—' : number(value, 2);
};

export function BodyValues({ data }: { data: BodyData }) {
  return <div className="detail-stat-big body-detail-values">{bodyMetrics.map(m =>
    <div key={m.key}><strong>{display(data, m.key)}</strong><span>{m.unit} {m.label}</span></div>
  )}</div>;
}

export function BodyTrend({ records, metric }: { records: FitnessRecord[]; metric: BodyMetric }) {
  const data = bodySeries(records, metric.key);
  const first = data[0], last = data.at(-1);
  const width = 360, height = 205, left = 46, right = 16, top = 18, bottom = 34;
  const values = data.map(p => p.value);
  const padding = Math.max(.5, (Math.max(...values) - Math.min(...values)) * .15);
  const min = data.length ? Math.max(0, Math.min(...values) - padding) : 0;
  const max = data.length ? Math.max(...values) + padding : 1;
  const times = data.map(p => new Date(`${p.record.date}T${p.record.data.measuredTime || '12:00'}:00`).getTime());
  const firstTime = data.length ? Math.min(...times) : 0;
  const span = data.length ? Math.max(...times) - firstTime : 0;
  const points = data.map((p, i) => ({ ...p,
    x: span ? left + (times[i] - firstTime) / span * (width - left - right) : (width + left - right) / 2,
    y: top + (max - p.value) / (max - min) * (height - top - bottom),
  }));
  return <section className="panel body-trend" aria-label={`${metric.label}变化`}>
    <div className="section-heading"><h3>{metric.label}变化</h3><span className="muted">{metric.unit}</span></div>
    {first && last ? <>
      <p className="body-trend-change">{bodyChange(data, metric)}</p>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${metric.label}趋势：${first.record.date} ${first.value} ${metric.unit} 至 ${last.record.date} ${last.value} ${metric.unit}，共 ${data.length} 次测量`}>
        {[0, .5, 1].map(f => <g key={f}>
          <line x1={left} y1={top + f * (height - top - bottom)} x2={width - right} y2={top + f * (height - top - bottom)} stroke="#e8edf4" strokeDasharray="4 5" />
          <text x={left - 9} y={top + f * (height - top - bottom) + 4} textAnchor="end" fill="#748095" fontSize="13">{number(max - f * (max - min), 1)}</text>
        </g>)}
        {points.length > 1 && <polyline points={points.map(p => `${p.x},${p.y}`).join(' ')} stroke="#2459e0" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none" />}
        {points.map(p => <circle key={p.record.id} cx={p.x} cy={p.y} r="4" fill="#2459e0" stroke="white" strokeWidth="2"><title>{`${p.record.date} ${p.record.data.measuredTime || ''} · ${p.value} ${metric.unit}`}</title></circle>)}
        <text x={left} y={height - 7} fill="#748095" fontSize="13">{first.record.date.slice(5).replace('-', '/')}</text>
        {last.record.date !== first.record.date && <text x={width - right} y={height - 7} textAnchor="end" fill="#748095" fontSize="13">{last.record.date.slice(5).replace('-', '/')}</text>}
      </svg>
      <p className="body-trend-caption">{data.length} 次测量 · {first.value} → {last.value} {metric.unit}</p>
    </> : <div className="body-trend-empty"><p>这段时间还没有{metric.label}记录</p><small>添加测量，或调整日期范围。</small></div>}
  </section>;
}

export function BodyDashboard({ records, range, today, onRange, onOpen, onAdd }: {
  records: BodyRecord[]; range: DateRange; today: string;
  onRange: (range: DateRange) => void; onOpen: (record: BodyRecord) => void; onAdd: () => void;
}) {
  const filtered = filterDateRange(records, range);
  const history = bodySeries(records, 'weight').map(p => p.record).reverse();
  return <>
    <div className="metrics-grid body-metrics body-four-metrics">{bodyMetrics.map(m => {
      const latest = bodySeries(records, m.key).at(-1);
      return <div className="metric" key={m.key}><div className="metric-top">最新{m.label}</div>
        <div className="metric-value"><strong>{latest ? number(latest.value, 2) : '—'}</strong><span>{m.unit}</span></div>
        <p>{latest ? latest.record.date : '尚未记录'}</p>
      </div>;
    })}</div>
    <div className="section-heading range-heading body-trends-heading"><div><h2>身体变化</h2><p>{describeDateRange(range)} · 四项指标共用此范围</p></div><DateRangeControl value={range} onChange={onRange} today={today}/></div>
    <div className="body-trends-grid">{bodyMetrics.map(metric => <BodyTrend key={metric.key} records={filtered} metric={metric}/>)}</div>
    <section className="panel body-history"><div className="section-heading"><h2>测量记录</h2><span className="muted">共 {records.length} 条</span></div>
      {history.length ? <>
        <div className="mobile-body-records">{history.map(r => <button key={r.id} className="body-record-card" onClick={() => onOpen(r)}>
          <span className="body-record-card-heading"><strong>{r.date}{r.data.measuredTime ? ` ${r.data.measuredTime}` : ''}</strong><span>查看详情 ›</span></span>
          <span className="body-record-card-metrics">{bodyMetrics.map(m => <span key={m.key}>{m.label}<strong>{display(r.data, m.key)}<small> {m.unit}</small></strong></span>)}</span>
          {r.data.note && <span className="body-record-card-note">{r.data.note}</span>}
        </button>)}</div>
        <div className="table-scroll desktop-body-records"><table><thead><tr><th>日期</th>{bodyMetrics.map(m => <th key={m.key}>{m.label} / {m.unit}</th>)}<th>备注</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{history.map(r => <tr key={r.id}><td>{r.date}</td>{bodyMetrics.map(m => <td key={m.key}>{display(r.data, m.key)}</td>)}<td className="table-note">{r.data.note || '—'}</td><td><button className="text-button" aria-label={`查看 ${r.date} 的身体记录`} onClick={() => onOpen(r)}>查看</button></td></tr>)}</tbody></table></div>
      </> : <div className="empty-state"><h3>记录第一次身体测量</h3><p>填写体重、骨骼肌、体脂肪和体脂率，逐次查看变化。</p><button className="button primary" onClick={onAdd}>添加第一次测量</button></div>}
    </section>
  </>;
}
