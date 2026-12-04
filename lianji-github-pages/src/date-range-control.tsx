import {useEffect,useId,useRef,useState} from 'react';
import type {DateRange} from './lib/date-range';
import {ALL_DATES,describeDateRange,validateDateRange} from './lib/date-range';
export function DateRangeControl({value,onChange,today}:{value:DateRange;onChange:(value:DateRange)=>void;today:string}){
 const details=useRef<HTMLDetailsElement>(null);
 const apply=(range:DateRange)=>{onChange(range);if(details.current){details.current.open=false;details.current.querySelector('summary')?.focus();}};
 useEffect(()=>{
  const outside=(event:PointerEvent)=>{if(details.current?.open&&event.target instanceof Node&&!details.current.contains(event.target))details.current.open=false;};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&details.current?.open){details.current.open=false;details.current.querySelector('summary')?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[]);
 const id=useId();const [start,setStart]=useState(value.start),[end,setEnd]=useState(value.end);
 useEffect(()=>{setStart(value.start);setEnd(value.end);},[value.start,value.end]);
 const draft={start,end},error=validateDateRange(draft,today),changed=start!==value.start||end!==value.end;
 return <details ref={details} className="date-range-picker"><summary><span>汇总周期</span><strong title={describeDateRange(value)}>{describeDateRange(value)}</strong><span className="range-picker-chevron" aria-hidden="true">⌄</span></summary><form className="date-range-control" aria-label="自选汇总周期" onSubmit={e=>{e.preventDefault();if(!error)apply(draft);}}>
  <div className="date-range-fields"><label htmlFor={`${id}-start`}>开始日期<input id={`${id}-start`} type="date" min="2000-01-01" max={today} value={start} aria-describedby={`${id}-hint`} aria-invalid={!!error} onChange={e=>setStart(e.target.value)}/></label><label htmlFor={`${id}-end`}>结束日期<input id={`${id}-end`} type="date" min="2000-01-01" max={today} value={end} aria-describedby={`${id}-hint`} aria-invalid={!!error} onChange={e=>setEnd(e.target.value)}/></label><div className="date-range-actions"><button className="button primary" type="submit" disabled={!!error||!changed}>应用</button><button className="button secondary" type="button" onClick={()=>{setStart('');setEnd('');apply({...ALL_DATES});}}>全部记录</button></div></div>
  <p id={`${id}-hint`} className={`date-range-hint ${error?'invalid':''}`} role={error?'alert':undefined}>{error||`当前：${describeDateRange(value)}${value.start||value.end?'（包含起止当天）':''}。日期留空表示不限。`}{!error&&changed&&<span> 修改后点击应用。</span>}</p>
 </form></details>;
}
