import {useEffect,useMemo,useRef,useState} from 'react';
import type {CSSProperties,KeyboardEvent} from 'react';
import {number,volume} from './lib/fitness';
import type {FitnessRecord} from './lib/fitness';

export type CalendarView='week'|'month'|'year'|'all';
type Workout=Exclude<FitnessRecord,{kind:'body'}>;
export type PeriodBucket={key:string;start:string;end:string;label:string;tick:string;records:Workout[];minutes:number;missing:number;count:number;capacity:number};
const views=[['week','周'],['month','月'],['year','年'],['all','总']] as const;
const pad=(n:number)=>String(n).padStart(2,'0');
const dateString=(date:Date)=>date.toISOString().slice(0,10);
const utcDate=(date:string)=>new Date(`${date}T12:00:00Z`);
const addDays=(date:string,n:number)=>{const d=utcDate(date);d.setUTCDate(d.getUTCDate()+n);return dateString(d);};
const rounded=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export function monthDates(year:number,month:number):string[] {
  const count=new Date(Date.UTC(year,month,0)).getUTCDate();
  return Array.from({length:count},(_,i)=>`${year}-${pad(month)}-${pad(i+1)}`);
}
export function dateLabel(date:string,year=true):string {
  const [y,m,d]=date.split('-').map(Number);
  return `${year?`${y}年`:''}${m}月${d}日`;
}
export function periodRange(view:CalendarView,anchor:string,records:FitnessRecord[]=[]) {
  const year=Number(anchor.slice(0,4)),month=Number(anchor.slice(5,7));
  if(view==='all') {
    const dates=records.filter(r=>r.kind!=='body').map(r=>r.date).sort();
    return {start:dates[0]||anchor,end:dates.at(-1)||anchor};
  }
  if(view==='year')return {start:`${year}-01-01`,end:`${year}-12-31`};
  if(view==='month'){const days=monthDates(year,month);return {start:days[0],end:days[days.length-1]};}
  const start=addDays(anchor,-((utcDate(anchor).getUTCDay()+6)%7));
  return {start,end:addDays(start,6)};
}
export function shiftPeriod(view:CalendarView,anchor:string,direction:number):string {
  if(view==='week')return addDays(anchor,direction*7);
  const year=Number(anchor.slice(0,4)),month=Number(anchor.slice(5,7));
  if(view==='month')return dateString(new Date(Date.UTC(year,month-1+direction,1)));
  if(view==='year')return `${year+direction}-${pad(month)}-01`;
  return anchor;
}
export function periodStats(records:FitnessRecord[],view:CalendarView,anchor:string) {
  const {start,end}=periodRange(view,anchor,records);
  const buckets:PeriodBucket[]=[];
  const bucket=(key:string,from:string,to:string,label:string,tick:string):PeriodBucket=>({key,start:from,end:to,label,tick,records:[],minutes:0,missing:0,count:0,capacity:0});
  if(view==='all')for(let year=Number(start.slice(0,4));year<=Number(end.slice(0,4));year++)buckets.push(bucket(String(year),`${year}-01-01`,`${year}-12-31`,`${year}年`,String(year)));
  else if(view==='year')for(let month=1;month<=12;month++){
    const year=Number(start.slice(0,4)),days=monthDates(year,month);
    buckets.push(bucket(`${year}-${pad(month)}`,days[0],days[days.length-1],`${year}年${month}月`,`${month}月`));
  } else {
    const days=view==='week'?Array.from({length:7},(_,i)=>addDays(start,i)):monthDates(Number(start.slice(0,4)),Number(start.slice(5,7)));
    days.forEach((date,i)=>buckets.push(bucket(date,date,date,dateLabel(date),view==='week'?`周${'一二三四五六日'[i]}`:`${Number(date.slice(5,7))}/${Number(date.slice(8))}`)));
  }
  const grouped=new Map(buckets.map(b=>[b.key,b]));
  for(const record of records) {
    if(record.kind==='body'||record.date<start||record.date>end)continue;
    const key=view==='all'?record.date.slice(0,4):view==='year'?record.date.slice(0,7):record.date;
    const target=grouped.get(key);
    if(target){target.records.push(record);target.count++;target.minutes+=record.data.duration??0;target.missing+=Number(record.data.duration===null);target.capacity+=volume(record);}
  }
  const totals=buckets.reduce((sum,b)=>({minutes:sum.minutes+b.minutes,count:sum.count+b.count,capacity:sum.capacity+b.capacity,missing:sum.missing+b.missing}),{minutes:0,count:0,capacity:0,missing:0});
  for(const b of buckets){b.minutes=rounded(b.minutes);b.capacity=rounded(b.capacity);b.records.sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt));}
  totals.minutes=rounded(totals.minutes);totals.capacity=rounded(totals.capacity);
  return {start,end,buckets,totals};
}
export function durationCeiling(max:number):number {
  if(max<=0)return 60;
  const power=10**Math.floor(Math.log10(max/4)),step=[1,2,2.5,5,10].find(n=>n*power>=max/4)||10;
  return step*power*4;
}
const durationText=(b:{count:number;missing:number;minutes:number})=>b.count>0&&b.missing===b.count?'—':number(b.minutes,2);
const bucketDescription=(b:PeriodBucket)=>`${b.label}，${b.count>0&&b.missing===b.count?'时长未填写':`${number(b.minutes,2)} 分钟`}，${b.count} 次训练${b.missing?`，${b.missing} 次未填写时长`:''}`;

export function TrainingCalendar({records,today,onOpen}:{records:FitnessRecord[];today:string;onOpen:(record:FitnessRecord)=>void}) {
  const [view,setView]=useState<CalendarView>('month'),[anchor,setAnchor]=useState(today),[selected,setSelected]=useState('');
  const stats=useMemo(()=>periodStats(records,view,anchor),[records,view,anchor]);
  let fallback=stats.buckets.findIndex(b=>anchor>=b.start&&anchor<=b.end);
  stats.buckets.forEach((b,i)=>{if(b.count)fallback=i;});
  const chosen=stats.buckets.findIndex(b=>b.key===selected),index=chosen<0?Math.max(0,fallback):chosen,b=stats.buckets[index];
  const ceiling=durationCeiling(Math.max(...stats.buckets.map(b=>b.minutes)));
  const lastDate=records.reduce((last,r)=>r.kind!=='body'&&r.date>last?r.date:last,today);
  const periodName=view==='week'?'周':view==='month'?'月':'年';
  const changeAnchor=(date:string)=>{setAnchor(date);setSelected('');};
  const select=(i:number)=>setSelected(stats.buckets[Math.max(0,Math.min(i,stats.buckets.length-1))].key);
  const keySelect=(e:KeyboardEvent<HTMLButtonElement>,i:number)=>{
    const next=e.key==='ArrowLeft'?i-1:e.key==='ArrowRight'?i+1:e.key==='Home'?0:e.key==='End'?stats.buckets.length-1:null;
    if(next===null)return;e.preventDefault();const at=Math.max(0,Math.min(next,stats.buckets.length-1));select(at);
    (e.currentTarget.parentElement?.children[at] as HTMLButtonElement|undefined)?.focus();
  };
  const scroll=useRef<HTMLDivElement>(null);
  useEffect(()=>{const el=scroll.current;if(el&&view==='all'&&stats.buckets.length>8)el.scrollLeft=(index+.5)/stats.buckets.length*el.scrollWidth-el.clientWidth/2;},[view,index,stats.buckets.length]);
  const tickIndices=new Set(view==='week'||stats.buckets.length<=8?stats.buckets.map((_,i)=>i):[0,Math.floor((stats.buckets.length-1)/3),Math.floor((stats.buckets.length-1)*2/3),stats.buckets.length-1]);
  return <section className="panel training-calendar training-stats" aria-label="训练日历">
    <header className="stats-heading"><h2>训练日历</h2>{view!=='all'&&<button type="button" className="text-button" onClick={()=>changeAnchor(today)}>回到本{periodName}</button>}</header>
    <div className="stats-tabs" role="group" aria-label="训练日历统计周期">{views.map(([id,label])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>{setView(id);setSelected('');}}>{label}</button>)}</div>
    <div className="stats-period">
      {view!=='all'&&<button type="button" className="stats-arrow" aria-label={`上一${periodName}`} disabled={stats.start<='2000-01-01'} onClick={()=>changeAnchor(shiftPeriod(view,anchor,-1))}>‹</button>}
      <label className={`stats-period-picker${view==='all'?' is-all':''}`}><span className="stats-range-label"><span>{dateLabel(stats.start)}</span><span>至</span><span>{dateLabel(stats.end,stats.start.slice(0,4)!==stats.end.slice(0,4))}</span></span>{view==='week'?<input aria-label="选择训练周中的日期" type="date" min="2000-01-01" max={lastDate} value={anchor} onChange={e=>{const value=e.target.value;if(/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='2000-01-01'&&value<=lastDate)changeAnchor(value);}}/>:view==='month'?<input aria-label="选择训练月份" type="month" min="2000-01" max={lastDate.slice(0,7)} value={anchor.slice(0,7)} onChange={e=>{const value=e.target.value;if(/^\d{4}-\d{2}$/.test(value)&&value>='2000-01'&&value<=lastDate.slice(0,7))changeAnchor(`${value}-01`);}}/>:view==='year'?<select aria-label="选择训练年份" value={anchor.slice(0,4)} onChange={e=>changeAnchor(`${e.target.value}-01-01`)}>{Array.from({length:Number(lastDate.slice(0,4))-1999},(_,i)=><option key={i} value={2000+i}>{2000+i}年</option>)}</select>:null}</label>
      {view!=='all'&&<button type="button" className="stats-arrow" aria-label={`下一${periodName}`} disabled={periodRange(view,shiftPeriod(view,anchor,1)).start>lastDate} onClick={()=>changeAnchor(shiftPeriod(view,anchor,1))}>›</button>}
    </div>
    <div className="stats-selection" aria-live="polite"><p>{b.label}</p><div><strong>{durationText(b)}</strong><span>分钟</span></div></div>
    <div className="stats-chart-wrap">
      <div className="stats-chart-scroll" ref={scroll}><div className="stats-chart" style={{'--bar-count':stats.buckets.length,minWidth:view==='all'&&stats.buckets.length>8?`${stats.buckets.length*40}px`:undefined} as CSSProperties}>
        <div className="stats-gridlines" aria-hidden="true">{[0,1,2,3,4].map(i=><i key={i} style={{top:`${i*25}%`}}/>)}</div>
        <div className="stats-bars" role="group" aria-label="训练时长条形图">{stats.buckets.map((item,i)=><button type="button" key={item.key} className={`stats-bar${i===index?' is-selected':''}`} aria-label={bucketDescription(item)} aria-pressed={i===index} tabIndex={i===index?0:-1} onClick={()=>select(i)} onKeyDown={e=>keySelect(e,i)}><span className="stats-bar-fill" style={{height:`${item.minutes/ceiling*100}%`}}/><span className="stats-bar-mark"/></button>)}</div>
        <div className="stats-xaxis" aria-hidden="true">{stats.buckets.map((item,i)=>tickIndices.has(i)?<span key={item.key} className={i===0?'is-first':i===stats.buckets.length-1?'is-last':''} style={{left:`${(i+.5)/stats.buckets.length*100}%`}}>{item.tick}</span>:null)}</div>
      </div></div>
      <div className="stats-yaxis" aria-hidden="true">{[4,3,2,1,0].map(i=><span key={i}>{ceiling*i/4>=10000?`${number(ceiling*i/40000,1)}万`:number(ceiling*i/4,2)}</span>)}</div>
    </div>
    <div className="stats-slider"><input type="range" min="0" max={stats.buckets.length-1} step="1" value={index} disabled={stats.buckets.length===1} aria-label="选择图表柱子" aria-valuetext={bucketDescription(b)} onChange={e=>select(Number(e.target.value))}/><p>{view==='all'&&stats.buckets.length>8?'左右滑动查看年份 · ':''}点选柱子或拖动滑块查看{view==='year'?'每月':view==='all'?'每年':'每天'}时长</p></div>
    {b.records.length?<details className="stats-records" key={`${view}-${b.key}`}><summary>查看{view==='week'||view==='month'?'当天':'本期'}训练<span>{b.count} 次</span></summary><div>{b.records.map(r=><button type="button" key={r.id} onClick={()=>onOpen(r)}><span><strong>{r.data.title}</strong><small>{r.date} · {r.kind==='strength'?'力量训练':'有氧运动'}</small></span><span>{r.data.duration===null?'时长未填写':`${number(r.data.duration,2)} 分钟`}<i aria-hidden="true">›</i></span></button>)}</div></details>:<p className="stats-empty">{stats.totals.count?'所选日期没有训练记录':'这个周期还没有训练记录'}</p>}
    <footer className="stats-summary" aria-label="周期训练汇总"><p>训练总时长</p><div className="stats-total"><strong>{durationText(stats.totals)}</strong><span>分钟</span></div><div className="stats-summary-bottom"><div><p>训练次数</p><strong>{number(stats.totals.count)}<small>次</small></strong></div><div><p>总容量</p><strong>{number(stats.totals.capacity,2)}<small>kg</small></strong></div></div><p className="stats-summary-note">容量按每组重量 × 次数累计{stats.totals.missing>0&&<><br/>{stats.totals.missing} 次训练未填写时长，未计入时长统计</>}</p></footer>
  </section>;
}
