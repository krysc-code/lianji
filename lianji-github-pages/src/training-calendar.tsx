import {useState} from 'react';
import type {FitnessRecord} from './lib/fitness';

export function monthDates(year:number,month:number): string[] {
  const count=new Date(Date.UTC(year,month,0)).getUTCDate();
  return Array.from({length:count},(_,i)=>`${year}-${String(month).padStart(2,'0')}-${String(i+1).padStart(2,'0')}`);
}
export function yearDates(year:number): string[] {
  return Array.from({length:12},(_,i)=>monthDates(year,i+1)).flat();
}
type DayGridProps={days:Map<string,FitnessRecord[]>;today:string;selected:string;onSelect:(date:string)=>void};
function DayGrid({dates,label,mode,days,today,selected,onSelect}:DayGridProps&{dates:string[];label:string;mode:'month'|'year'}) {
  return <div className={`calendar-day-grid calendar-${mode}-grid`} aria-label={label}>{dates.map(date=>{
    const count=days.get(date)?.length||0,label=`${date}，${count?`已训练 ${count} 次`:'未训练'}`;
    return <button type="button" key={date} className={`calendar-day${count?' is-trained':''}${date===today?' is-today':''}${selected===date?' is-selected':''}`} aria-label={label} title={label} aria-pressed={selected===date} aria-current={date===today?'date':undefined} onClick={()=>onSelect(date)}/>;
  })}</div>;
}
export function MonthCalendar({year,month,...props}:DayGridProps&{year:number;month:number}) {
  return <div className="calendar-month-row"><div className="calendar-period-label"><strong>{month} 月</strong><span>{year} 年</span></div><DayGrid {...props} dates={monthDates(year,month)} mode="month" label={`${year}年${month}月训练日期`}/></div>;
}
export function YearCalendar({year,...props}:DayGridProps&{year:number}) {
  return <><DayGrid {...props} dates={yearDates(year)} mode="year" label={`${year}年全年训练日期`}/><div className="calendar-year-ends" aria-hidden="true"><span>1 月 1 日</span><span>12 月 31 日</span></div></>;
}
export function trainingDays(records:FitnessRecord[]) {
  const days=new Map<string,FitnessRecord[]>();
  for(const record of records)if(record.kind!=='body')days.set(record.date,[...(days.get(record.date)||[]),record]);
  return days;
}
export function TrainingCalendar({records,today,onOpen}:{records:FitnessRecord[];today:string;onOpen:(record:FitnessRecord)=>void}) {
  const [view,setView]=useState<'month'|'year'>('month');
  const [period,setPeriod]=useState(today.slice(0,7));
  const [selected,setSelected]=useState('');
  const year=Number(period.slice(0,4)),month=Number(period.slice(5,7));
  const days=trainingDays(records);
  const prefix=view==='year'?String(year):period;
  const included=[...days.entries()].filter(([date])=>date.startsWith(prefix));
  const dayRecords=days.get(selected)||[];
  const shift=(direction:number)=>{
    if(view==='year')setPeriod(`${year+direction}-${String(month).padStart(2,'0')}`);
    else {const d=new Date(Date.UTC(year,month-1+direction,1));setPeriod(`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`);}
    setSelected('');
  };
  const back=()=>{setPeriod(today.slice(0,7));setSelected(today);};
  return <section className="panel training-calendar" aria-label="训练日历">
    <div className="section-heading"><h2>训练日历</h2><div className="calendar-view" role="group" aria-label="日历显示维度"><button aria-pressed={view==='month'} onClick={()=>setView('month')}>月</button><button aria-pressed={view==='year'} onClick={()=>setView('year')}>年</button></div></div>
    <div className="calendar-period"><button className="calendar-arrow" aria-label={view==='month'?'上个月':'上一年'} disabled={year===2000&&(view==='year'||month===1)} onClick={()=>shift(-1)}><span aria-hidden="true">‹</span></button>{view==='month'?<input aria-label="选择日历月份" type="month" min="2000-01" max="2100-12" value={period} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value>='2000-01'&&e.target.value<='2100-12'){setPeriod(e.target.value);setSelected('');}}}/>:<select aria-label="选择日历年份" value={year} onChange={e=>{setPeriod(`${e.target.value}-${String(month).padStart(2,'0')}`);setSelected('');}}>{Array.from({length:101},(_,i)=><option key={i} value={2000+i}>{2000+i} 年</option>)}</select>}<button className="calendar-arrow" aria-label={view==='month'?'下个月':'下一年'} disabled={year===2100&&(view==='year'||month===12)} onClick={()=>shift(1)}><span aria-hidden="true">›</span></button><button className="text-button calendar-reset" aria-label={`回到本${view==='month'?'月':'年'}`} onClick={back}>本{view==='month'?'月':'年'}</button></div>
    <div className="calendar-count"><span>已训练 <strong>{included.length}</strong> 天<span className="calendar-count-times"> / {included.reduce((sum,[,items])=>sum+items.length,0)} 次</span></span><span>逐行排列 · 点格子查看</span></div>
    {view==='month'?<MonthCalendar year={year} month={month} days={days} today={today} selected={selected} onSelect={setSelected}/>:<YearCalendar year={year} days={days} today={today} selected={selected} onSelect={setSelected}/>}
    <div className="calendar-legend"><span><i/>未训练</span><span><i className="trained"/>已训练</span><span><i className="today"/>今天</span></div>
    {selected&&selected.startsWith(prefix)&&<div className="calendar-day-detail" aria-live="polite"><h3>{selected.replaceAll('-',' / ')}</h3>{dayRecords.length?dayRecords.map(r=><button key={r.id} onClick={()=>onOpen(r)}><span>{r.kind==='body'?'身体测量':r.data.title}</span><small>{r.kind!=='body'&&(r.data.duration===null?'时长未记录':`${r.data.duration} 分钟`)} · 查看</small></button>):<p>{selected>today?'这一天还没有训练记录。':'这一天没有训练记录。'}</p>}</div>}
  </section>;
}
