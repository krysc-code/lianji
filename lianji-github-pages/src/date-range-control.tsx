import {useId,useState} from 'react';
import {Modal} from './dialog';
import type {DateRange} from './lib/date-range';
import {ALL_DATES,describeDateRange,validateDateRange} from './lib/date-range';

export function DateRangeControl({value,onChange,today}:{value:DateRange;onChange:(value:DateRange)=>void;today:string}) {
  const [open,setOpen]=useState(false),[start,setStart]=useState(value.start),[end,setEnd]=useState(value.end);
  const id=useId(),draft={start,end},error=validateDateRange(draft,today);
  const apply=(range:DateRange)=>{onChange(range);setOpen(false);};
  return <><button type="button" className="date-range-trigger" aria-haspopup="dialog" aria-label={`筛选日期，当前${describeDateRange(value)}`} onClick={()=>{setStart(value.start);setEnd(value.end);setOpen(true);}}><span>筛选日期</span><span aria-hidden="true">⌄</span></button>
    {open&&<Modal title="选择统计周期" subtitle={`当前：${describeDateRange(value)}`} onClose={()=>setOpen(false)} className="period-filter-dialog"><form className="period-filter-form" aria-label="自选汇总周期" onSubmit={e=>{e.preventDefault();if(!error)apply(draft);}}>
      <div className="period-filter-fields"><label htmlFor={`${id}-start`}>开始日期<input id={`${id}-start`} type="date" min="2000-01-01" max={today} value={start} aria-describedby={`${id}-hint`} aria-invalid={!!error} onChange={e=>setStart(e.target.value)}/></label><label htmlFor={`${id}-end`}>结束日期<input id={`${id}-end`} type="date" min="2000-01-01" max={today} value={end} aria-describedby={`${id}-hint`} aria-invalid={!!error} onChange={e=>setEnd(e.target.value)}/></label></div>
      <p id={`${id}-hint`} className={`period-filter-hint${error?' invalid':''}`} role={error?'alert':undefined}>{error||'包含起止当天；日期留空表示不限。'}</p>
      <div className="period-filter-actions"><button type="button" className="button secondary" onClick={()=>apply({...ALL_DATES})}>全部记录</button><button type="submit" className="button primary" disabled={!!error}>应用筛选</button></div>
    </form></Modal>}
  </>;
}
