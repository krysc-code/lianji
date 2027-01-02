import {useEffect,useMemo,useState} from 'react';
import {Modal} from './dialog';
import {ImageSaveActions,type PngImage} from './image-save';
import {DateRangeControl} from './date-range-control';
import {BodyTrend,bodyMetrics} from './body-dashboard';
import {describeDateRange,filterDateRange} from './lib/date-range';
import type {DateRange} from './lib/date-range';
import {number} from './lib/fitness';
import type {FitnessRecord} from './lib/fitness';
import {bestPerformances,partDistribution,partLabel,trainingParts,workoutSummary} from './lib/training-parts';
import type {TrainingPart} from './lib/training-parts';
import {createTrendPng,trendSnapshot} from './trend-export';

export function PartFilters({value,onChange,label='筛选训练部位',multiple=true}:{value:TrainingPart[];onChange:(value:TrainingPart[])=>void;label?:string;multiple?:boolean}) {
  return <div className="part-filter" role="group" aria-label={label}><button type="button" aria-pressed={!value.length} onClick={()=>onChange([])}>全部</button>{trainingParts.map(part=><button type="button" key={part.id} aria-pressed={value.includes(part.id)} onClick={()=>onChange(multiple?(value.includes(part.id)?value.filter(p=>p!==part.id):[...value,part.id]):[part.id])}>{part.label}</button>)}</div>;
}

export function Distribution({records}:{records:FitnessRecord[]}) {
  const data=partDistribution(records);let at=0;
  return <section className="panel part-distribution"><div className="section-heading"><div><h2>训练分布</h2><p>按力量动作的训练组数统计</p></div></div>
    <div className="part-distribution-content"><svg className="part-donut" viewBox="0 0 160 160" role="img" aria-label={data.total?data.items.map(p=>`${p.label} ${number(p.sets,1)} 组，${number(p.percent,1)}%`).join('；'):'尚无力量训练组数'}><circle cx="80" cy="80" r="60" fill="none" stroke="#eee9f2" strokeWidth="18"/>{data.items.map(p=>{const offset=at;at+=p.percent;return <circle key={p.id} cx="80" cy="80" r="60" fill="none" stroke={p.color} strokeWidth="18" pathLength="100" strokeDasharray={`${p.percent} ${100-p.percent}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)"/>;})}<text x="80" y="79" textAnchor="middle" fill="#352c41" fontSize="25" fontWeight="600">{number(data.total)}</text><text x="80" y="101" textAnchor="middle" fill="#776b82" fontSize="12">组力量训练</text></svg>
      <div className="part-legend">{data.items.length?data.items.map(p=><div key={p.id}><i style={{background:p.color}}/><span>{p.label}</span><strong>{number(p.percent,1)}%</strong><small>{number(p.sets,1)} 组</small></div>):<p className="muted">记录动作后显示部位占比</p>}</div></div>
    <p className="insight-note">多部位动作均分组数，总组数不重复。未识别动作归入其他，可在动作备注填写“训练部位：背”等进行调整。</p>
    <p className="cardio-distribution">有氧 <strong>{data.cardioCount}</strong> 次 · <strong>{number(data.cardioMinutes)}</strong> 分钟<span>单独统计，不混入力量组数</span></p>
  </section>;
}

export function ProgressDashboard({records,today,range,onRange,onRecord,profileName}:{records:FitnessRecord[];today:string;range:DateRange;onRange:(range:DateRange)=>void;onRecord:()=>void;profileName:string}) {
  const [parts,setParts]=useState<TrainingPart[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[image,setImage]=useState<(PngImage & {filename:string})|null>(null);
  const alt=profileName+'的进步趋势长图';
  const filtered=useMemo(()=>filterDateRange(records,range),[records,range]),summary=workoutSummary(filtered);
  const best=useMemo(()=>bestPerformances(records),[records]),shown=best.filter(item=>!parts.length||item.parts.some(p=>parts.includes(p)));
  useEffect(()=>()=>{if(image)URL.revokeObjectURL(image.url);},[image]);
  async function exportImage(){
    if(busy)return;setBusy(true);setError('');
    try {const snapshot=trendSnapshot(records,range,parts,profileName,today);const blob=await createTrendPng(snapshot);setImage({blob,url:URL.createObjectURL(blob),filename:`练记-${profileName.replace(/[\\/:*?"<>|]/g,'_')}-进步趋势-${today}.png`});}
    catch(error){setError(error instanceof Error?error.message:'长图生成失败，请重试。');}finally{setBusy(false);}
  }
  return <div className="progress-content"><div className="section-heading range-heading progress-heading"><div><h2>这段时间的积累</h2><p>{describeDateRange(range)}</p></div><DateRangeControl value={range} onChange={onRange} today={today}/></div>
    <div className="trend-export-action"><button className="button secondary" disabled={busy} onClick={()=>void exportImage()}>{busy?'正在生成长图…':'保存趋势长图'}</button><span>包含本页全部模块</span></div>{error&&<p className="form-error" role="alert">{error}</p>}
    <div className="metrics-grid body-metrics">{[['训练天数',number(summary.days),'天'],['完成组数',number(summary.sets),'组'],['有氧里程',number(summary.distance,2),'km']].map(([label,value,unit])=><div className="metric" key={label}><div className="metric-top">{label}</div><div className="metric-value"><strong>{value}</strong><span>{unit}</span></div></div>)}</div>
    <div className="progress-grid"><Distribution records={filtered}/><BodyTrend records={filtered} metric={bodyMetrics[1]}/></div>
    <section className="panel pr-panel"><div className="section-heading"><div><h2>动作最佳表现</h2><p>全部历史 · 按部位筛选，可多选</p></div></div><PartFilters value={parts} onChange={setParts} label="筛选最佳表现部位"/>
      <p className="insight-note">力量看最大负重，辅助动作看最小辅助重量；同重取最多次数。有氧看最远距离，同距取更短用时；无里程项目看最长时长。</p>
      {shown.length?<div className="best-list">{shown.map(item=><article className="best-item" key={item.key}><div><h3>{item.name}</h3><p>{item.parts.map(partLabel).join(' / ')} · {item.date}</p></div><strong>{item.kind==='strength'?<>{item.assisted&&<small>辅助 </small>}{number(item.weight,2)}<small> kg × {item.reps}</small></>:<>{number(item.distance||item.duration,2)}<small> {item.distance?'km':'分钟'}{item.distance?` · ${number(item.duration,2)} 分钟`:''}</small></>}</strong></article>)}</div>:<div className="best-empty"><p>{best.length?'这个分类还没有记录':'记录训练后，这里会展示你的最佳表现。'}</p><button className="text-button" onClick={best.length?()=>setParts([]):onRecord}>{best.length?'查看全部':'记录训练'}</button></div>}
    </section>
    {image&&<Modal title="趋势长图已生成" subtitle="包含当前周期统计、完整骨骼肌量曲线和已筛选的最佳表现。" className="trend-image-dialog" onClose={()=>setImage(null)}>
      <div className="trend-image-preview"><img src={image.url} alt={alt}/></div>
      <ImageSaveActions image={image} filename={image.filename} alt={alt} downloadLabel="下载 PNG 长图"/>
    </Modal>}
  </div>;
}
