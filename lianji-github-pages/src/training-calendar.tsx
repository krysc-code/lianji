import {useState} from 'react';
import type {FitnessRecord} from './lib/fitness';

const weekdays=['一','二','三','四','五','六','日'];
export function monthCells(year:number,month:number): (string|null)[] {
  const count=new Date(Date.UTC(year,month,0)).getUTCDate();
  const start=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
  const cells: (string|null)[] = Array(start).fill(null);
  for(let d=1;d<=count;d++)cells.push(`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`);
  while(cells.length%7)cells.push(null);
  return cells;
}
export function yearDates(year:number): string[] {
  return Array.from({length:12},(_,i)=>monthCells(year,i+1)).flat().filter((date):date is string=>date!==null);
}
export function YearCalendar({year,days,today,selected,onSelect}:{year:number;days:Map<string,FitnessRecord[]>;today:string;selected:string;onSelect:(date:string)=>void}) {
  return <><p className="calendar-year-hint">从 1 月 1 日起逐行排列，点方格查看当天记录。</p><div className="calendar-year-grid" aria-label={`${year}年全年训练日期`}>{yearDates(year).map(date=>{
    const count=days.get(date)?.length||0,label=`${date}，${count?`已训练 ${count} 次`:'未训练'}`;
    return <button key={date} className={`calendar-day${count?' is-trained':''}${date===today?' is-today':''}${selected===date?' is-selected':''}`} aria-label={label} title={label} aria-pressed={selected===date} aria-current={date===today?'date':undefined} onClick={()=>onSelect(date)}/>;
  })}</div><div className="calendar-year-ends" aria-hidden="true"><span>1 月 1 日</span><span>12 月 31 日</span></div></>;
}
export function trainingDays(records:FitnessRecord[]) {
  const days=new Map<string,FitnessRecord[]>();
  for(const record of records)if(record.kind!=='body')days.set(record.date,[...(days.get(record.date)||[]),record]);
  return days;
}
export function TrainingCalendar({records,today,onOpen}:{records:FitnessRecord[];today:string;onOpen:(record:FitnessRecord)=>void}) {
  const [view,setView]=useState<'month'|'year'>('month');
  const [period,setPeriod]=useState(today.slice(0,7));
  const [selected,setSelected]=useState(today);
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
  const state=(date:string)=>`${days.has(date)?' is-trained':''}${date===today?' is-today':''}${date>today&&!days.has(date)?' is-future':''}`;
  const back=()=>{setPeriod(today.slice(0,7));setSelected(today);};
  return <section className="panel training-calendar" aria-label="训练日历">
    <div className="section-heading"><h2>训练日历</h2><div className="calendar-view" role="group" aria-label="日历显示维度"><button aria-pressed={view==='month'} onClick={()=>setView('month')}>月</button><button aria-pressed={view==='year'} onClick={()=>setView('year')}>年</button></div></div>
    <div className="calendar-period"><button className="text-button" aria-label={view==='month'?'上个月':'上一年'} disabled={year===2000&&(view==='year'||month===1)} onClick={()=>shift(-1)}>上一{view==='month'?'月':'年'}</button>{view==='month'?<input aria-label="选择日历月份" type="month" min="2000-01" max="2100-12" value={period} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value>='2000-01'&&e.target.value<='2100-12'){setPeriod(e.target.value);setSelected('');}}}/>:<select aria-label="选择日历年份" value={year} onChange={e=>{setPeriod(`${e.target.value}-${String(month).padStart(2,'0')}`);setSelected('');}}>{Array.from({length:101},(_,i)=><option key={i} value={2000+i}>{2000+i} 年</option>)}</select>}<button className="text-button" aria-label={view==='month'?'下个月':'下一年'} disabled={year===2100&&(view==='year'||month===12)} onClick={()=>shift(1)}>下一{view==='month'?'月':'年'}</button></div>
    <div className="calendar-count"><span>已训练 <strong>{included.length}</strong> 天<span className="calendar-count-times"> / {included.reduce((sum,[,items])=>sum+items.length,0)} 次</span></span><button className="text-button" onClick={back}>回到本{view==='month'?'月':'年'}</button></div>
    {view==='month'?<><div className="calendar-weekdays" aria-hidden="true">{weekdays.map(day=><span key={day}>{day}</span>)}</div><div className="calendar-month-grid" aria-label={`${year}年${month}月训练日期`}>{monthCells(year,month).map((date,i)=>date?<button key={date} className={`calendar-day${state(date)}${selected===date?' is-selected':''}`} aria-pressed={selected===date} aria-current={date===today?'date':undefined} aria-label={`${date}，${days.has(date)?`已训练 ${days.get(date)!.length} 次`:'未训练'}`} onClick={()=>setSelected(date)}>{Number(date.slice(8))}</button>:<span className="calendar-blank" key={`blank-${i}`} aria-hidden="true"/>)}</div></>:<YearCalendar year={year} days={days} today={today} selected={selected} onSelect={setSelected}/>}
    <div className="calendar-legend"><span><i/>未训练</span><span><i className="trained"/>已训练</span><span><i className="today"/>今天</span></div>
    {selected&&selected.startsWith(prefix)&&<div className="calendar-day-detail" aria-live="polite"><h3>{selected.replaceAll('-',' / ')}</h3>{dayRecords.length?dayRecords.map(r=><button key={r.id} onClick={()=>onOpen(r)}><span>{r.kind==='body'?'身体测量':r.data.title}</span><small>{r.kind!=='body'&&(r.data.duration===null?'时长未记录':`${r.data.duration} 分钟`)} · 查看</small></button>):<p>{selected>today?'这一天还没有训练记录。':'这一天没有训练记录。'}</p>}</div>}
  </section>;
}
