import { softLine } from './visuals';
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
export type BodyMetric = typeof bodyMetrics[number];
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

export function BodyTrend({ records, metric, compact=false }: { records: FitnessRecord[]; metric: BodyMetric; compact?:boolean }) {
  const data = bodySeries(records, metric.key);
  const first = data[0], last = data.at(-1);
  const values = data.map(p => p.value);
  // Reserve space for every exact value, including measurements on the same day.
  const gap = Math.max(76, ...values.map(value => String(value).length * 8 + 24));
  const height = compact ? 190 : 230, top = 34, bottom = 50;
  const axisWidth = Math.max(40, ...values.map(value => number(value, 1).length * 7 + 8));
  const left = axisWidth + gap / 2 + 8, right = Math.max(38, gap / 2 + 8);
  const width = Math.max(300, left + right + Math.max(0, data.length - 1) * gap);
  const padding = Math.max(.5, (Math.max(...values) - Math.min(...values)) * .15);
  const min = data.length ? Math.max(0, Math.min(...values) - padding) : 0;
  const max = data.length ? Math.max(...values) + padding : 1;
  const points = data.map((p, i) => ({ ...p,
    x: data.length > 1 ? left + i * (width - left - right) / (data.length - 1) : (width + left - right) / 2,
    y: top + (max - p.value) / (max - min) * (height - top - bottom),
  }));
  return <section className={`panel body-trend${compact?' is-compact':''}`} aria-label={`${metric.label}变化`}>
    <div className="section-heading"><h3>{metric.label}变化</h3>{compact&&last?<span className="body-latest"><strong>{number(last.value,2)}</strong> {metric.unit}</span>:<span className="muted">{metric.unit}</span>}</div>
    {first && last ? <>
      <p className="body-trend-change">{bodyChange(data, metric)}</p>
      <div className="body-chart-scroll" tabIndex={0} role="group" aria-label={`${metric.label}曲线，可左右滚动查看每次测量数值`}><svg viewBox={`0 0 ${width} ${height}`} style={{minWidth: width, height}} role="img" aria-label={`${metric.label}趋势：${first.record.date} ${first.value} ${metric.unit} 至 ${last.record.date} ${last.value} ${metric.unit}，共 ${data.length} 次测量`}>
        {[0, .5, 1].map(f => <g key={f}>
          <line x1={left} y1={top + f * (height - top - bottom)} x2={width - right} y2={top + f * (height - top - bottom)} stroke="#eee7f3" strokeDasharray="4 5" />
          <text x={axisWidth} y={top + f * (height - top - bottom) + 4} textAnchor="end" fill="#82768d" fontSize="13">{number(max - f * (max - min), 1)}</text>
        </g>)}
        {points.length > 1 && <path d={softLine(points)} stroke="#aa8ec5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" fill="none" />}
        {points.map(p => <g key={p.record.id}>
          <circle cx={p.x} cy={p.y} r="4" fill="#76549c" stroke="white" strokeWidth="2"><title>{`${p.record.date} ${p.record.data.measuredTime || ''} · ${p.value} ${metric.unit}`}</title></circle>
          <text className="body-point-value" x={p.x} y={p.y - 13} textAnchor="middle" fill="#76549c" fontSize="14" fontWeight="600" stroke="white" strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">{String(p.value)}</text>
          <text x={p.x} y={height - 25} textAnchor="middle" fill="#82768d" fontSize="12">{p.record.date.replaceAll('-', '/')}</text>
          {p.record.data.measuredTime && <text x={p.x} y={height - 8} textAnchor="middle" fill="#82768d" fontSize="11">{p.record.data.measuredTime}</text>}
        </g>)}
      </svg></div>
      <p className="body-chart-hint">按测量顺序排列，左右滑动查看数值与日期。</p>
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
export function BodyOverview({records,range,onView,onAdd}:{records:FitnessRecord[];range:DateRange;onView:()=>void;onAdd:()=>void}) {
  const selected=filterDateRange(records,range);
  const metrics=[bodyMetrics[0],bodyMetrics[3],bodyMetrics[1]];
  return <section className="overview-body-data" aria-label="总览身体数据"><div className="section-heading"><div><h2>身体数据</h2><p>{describeDateRange(range)}</p></div><button className="text-button" onClick={onView}>查看全部</button></div><div className="overview-body-charts">{metrics.map(metric=><BodyTrend key={metric.key} records={selected} metric={metric} compact/>)}</div><button className="button secondary full" onClick={onAdd}>记录身体数据</button></section>;
}
