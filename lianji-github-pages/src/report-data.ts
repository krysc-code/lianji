import {bodySeries} from './body-dashboard';
import {bodyFields} from './import-parser';
import {describeDateRange, filterDateRange, type DateRange} from './lib/date-range';
import {monday, number, shiftDate, type FitnessRecord} from './lib/fitness';
import {partLabel, recordParts, uniqueWorkouts, usesAssistanceWeight, workoutSummary} from './lib/training-parts';

type Measurement = Extract<FitnessRecord, {kind:'body'}>;
type Workout = Exclude<FitnessRecord, {kind:'body'}>;
type Point = {date:string; time:string; value:number};
type Change = Point & {change:number};
export type ReportMetric = {
  key:typeof bodyFields[number][0]; label:string; unit:string; extra:boolean;
  points:Point[]; first:Point; last:Point; change:number|null; previous?:Change;
};
export const fmt = (v:number, places=2) => number(v, places);
export const unitText = (unit:string) => unit === '%' ? '%' : unit ? ' '+unit : '';
export const delta = (amount:number, unit:string) =>
  (amount > 0 ? '+' : amount < 0 ? '−' : '') + fmt(Math.abs(amount)) + (unit === '%' ? ' 个百分点' : unitText(unit));
const diff = (a:number,b:number) => Number((a-b).toFixed(2));
const mean = (values:number[]) => values.reduce((sum,v)=>sum+v,0)/values.length;
const short = (date:string) => Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日';
const daysBetween = (a:string,b:string) => (Date.parse(b)-Date.parse(a))/86400000;
const inYear = (r:FitnessRecord, year:string) => r.date.slice(0,4) === year;

export function availableYears(records:FitnessRecord[], today:string) {
  return [...new Set(records.filter(r=>r.date<=today).map(r=>r.date.slice(0,4)))].sort().reverse();
}

export function measurements(records:FitnessRecord[], today:string) {
  // Weight is required for every body record. Share the dashboard's same-day ordering.
  return bodySeries(records.filter(r=>r.date<=today),'weight').map(p=>p.record);
}

function metrics(rows:Measurement[], baseline:Measurement[]=[]):ReportMetric[] {
  const results:ReportMetric[]=[];
  for (const [key, label, unit] of bodyFields) {
    const values = (data:Measurement[]) => data.flatMap(({date, data}) => {
      const value=data[key];
      return typeof value==='number' && Number.isFinite(value) ? [{date,time:data.measuredTime||'',value}] : [];
    });
    const points=values(rows);
    if (!points.length) continue;
    const first=points[0], last=points.at(-1)!, prior=values(baseline).at(-1);
    results.push({key,label:key==='skeletalMuscle'?'骨骼肌量':label,unit,points,first,last,
      extra:!['weight','skeletalMuscle','fatMass','bodyFat'].includes(key),
      change:points.length>1?diff(last.value,first.value):null,
      previous:prior?{...prior,change:diff(last.value,prior.value)}:undefined});
  }
  return results;
}

// Only paginate the detail table. Every trend and comparison uses the complete selection.
export const BODY_ROWS_PER_IMAGE=120;
export function bodyReport(records:FitnessRecord[], scope:string, range:DateRange, now:string, demo=false, detailPage=0) {
  const rows=measurements(records,now);
  let selected=rows, baseline:Measurement[]=[], label='全部体测', comparison='';
  if (scope==='page') {
    selected=filterDateRange(rows,range);
    label=describeDateRange(range);
    if (range.start && range.end) {
      const end=shiftDate(range.start,-1);
      const start=shiftDate(end,-daysBetween(range.start,range.end));
      baseline=filterDateRange(rows,{start,end});
      comparison=describeDateRange({start,end});
    } else if (range.start) {
      baseline=rows.filter(row=>row.date<range.start);
      comparison='此前最近一次实测';
    }
  } else if (scope.startsWith('record:')) {
    const index=rows.findIndex(row=>row.id===scope.slice(7));
    selected=index<0?[]:[rows[index]];
    baseline=index<0?[]:rows.slice(0,index);
    label='单次体测';
    comparison='此前最近一次实测';
  } else if (scope!=='all') {
    selected=rows.filter(row=>inYear(row,scope));
    baseline=rows.filter(row=>inYear(row,String(Number(scope)-1)));
    label=scope+' 年';
    comparison=(Number(scope)-1)+' 年';
  }
  const stamp=(r:Measurement)=>r.date+(r.data.measuredTime?' '+r.data.measuredTime:'');
  const pageCount=Math.max(1,Math.ceil(selected.length/BODY_ROWS_PER_IMAGE));
  const page=Math.max(0,Math.min(detailPage,pageCount-1)), start=page*BODY_ROWS_PER_IMAGE;
  return {type:'body' as const, scope, now, demo, label, count:selected.length, page, pageCount,
    first:selected.length?stamp(selected[0]):'', last:selected.length?stamp(selected.at(-1)!):'',
    readings:selected.slice(start,start+BODY_ROWS_PER_IMAGE).map(({date,data})=>({date,time:data.measuredTime||'',
      values:[data.weight,data.skeletalMuscle,data.fatMass,data.bodyFat]})),
    comparison, metrics:metrics(selected,baseline)};
}

type Gain = {name:string; reps:number; assisted:boolean; start:string; from:number; end:string; to:number; gain:number};
function progress(workouts:Workout[]) {
  // Workouts are in chronological order. Compare daily bests at equal reps, never sets from the same session.
  const series=new Map<string, {name:string; assisted:boolean; byReps:Map<number,Map<string,number>>}>();
  for (const {kind,data,date} of workouts) {
    if (kind!=='strength') continue;
    for (const exercise of data.exercises) {
      const {name,note}=exercise, assisted=usesAssistanceWeight(exercise);
      const key=(assisted?'assist:':'load:')+name.normalize('NFKC').toLowerCase().replace(/[\s·・_-]+/g,'');
      if (/热身|warm[\s-]*up/i.test(name) || /(?:^|[；;\n]|阶段[：:])\s*(热身|warm[\s-]*up)/i.test(note||'')) continue;
      if (!series.has(key)) series.set(key,{name,assisted,byReps:new Map()});
      const {byReps}=series.get(key)!;
      for (const {weight,reps} of exercise.sets) {
        if (reps<=0 || (!assisted && weight<=0)) continue;
        if (!byReps.has(reps)) byReps.set(reps,new Map());
        const daily=byReps.get(reps)!, prev=daily.get(date)??weight;
        daily.set(date,assisted?Math.min(prev,weight):Math.max(prev,weight));
      }
    }
  }
  const gains:Gain[]=[];
  for (const {name,assisted,byReps} of series.values()) {
    let best:Gain|undefined;
    for (const [reps,daily] of byReps) {
      const [[start,from],...later]=daily;
      for (const [end,to] of later) {
        const gain=assisted?diff(from,to):diff(to,from);
        if (gain>0 && (!best || gain>best.gain || (gain===best.gain && reps>best.reps)))
          best={name,reps,assisted,start,from,end,to,gain};
      }
    }
    if (best) gains.push(best);
  }
  return {exercises:series.size,gains:gains.sort((a,b)=>b.gain-a.gain)};
}

function distribution(workouts:Workout[]) {
  const counts:Record<string,number>={'肩':0,'胸':0,'核心':0,'臀腿':0,'背':0,'手臂':0,'有氧':0,'全身':0,'其他':0};
  for (const r of workouts) {
    const parts=new Set<string>(recordParts(r).map(partLabel));
    if (r.kind==='strength' && /全身|full[\s-]*body/i.test(r.data.title)) {
      if (parts.size===1 && parts.has('其他')) parts.clear();
      parts.add('全身');
    }
    for (const part of parts) counts[part]++;
  }
  return counts;
}

function annualStats(records:FitnessRecord[], year:string, now:string, oldYear:string, demo:boolean) {
  const cutoff=year+'-12-31'<now?year+'-12-31':now;
  const current=records.filter(r=>inYear(r,year) && r.date<=cutoff);
  const workouts=uniqueWorkouts(current).reverse(), summary=workoutSummary(workouts);
  const days=new Set(workouts.map(r=>r.date)), start=workouts[0]?.date, end=workouts.at(-1)?.date;
  const calendar=Array.from({length:12},(_,i)=>{
    const prefix=year+'-'+String(i+1).padStart(2,'0')+'-';
    const last=new Date(Date.UTC(Number(year),i+1,0)).getUTCDate();
    const cells=Array.from({length:31},(_,j)=>{
      const date=prefix+String(j+1).padStart(2,'0');
      return j>=last || date>cutoff ? null : days.has(date);
    });
    return {label:(i+1)+'月',cells,count:cells.filter(Boolean).length};
  });
  const weeks=[...new Set([...days].map(monday))];
  let run=0, streak=0;
  weeks.forEach((week,i)=>{
    run=i && shiftDate(weeks[i-1],7)===week ? run+1 : 1;
    streak=Math.max(streak,run);
  });
  const measures=measurements(current,now);
  const ratings=(key:'intensity'|'condition')=>workouts.flatMap(r=>
    r.kind==='strength' && r.data[key]!=null ? [r.data[key]] : []);
  const old=workoutSummary(records.filter(r=>oldYear<year && inYear(r,oldYear) && r.date<=now));
  return {type:'year' as const, year, now, demo, cutoff, start, end, calendar, streak, activeWeeks:weeks.length,
    weeks:weeks.length?1+daysBetween(weeks[0],weeks.at(-1)!)/7:0,
    months:calendar.filter(m=>m.count).length, counts:distribution(workouts),
    metrics:metrics(measures), measureCount:measures.length,
    count:summary.count, days:summary.days, minutes:summary.minutes, recorded:summary.count-summary.missing,
    sets:summary.sets, volume:summary.capacity, distance:summary.distance,
    cardio:workouts.filter(r=>r.kind==='cardio').length, rpes:ratings('intensity'), states:ratings('condition'),
    oldYear, oldCount:old.count, oldDays:old.days, ...progress(workouts)};
}

function story(r:ReturnType<typeof annualStats>) {
  const sorted=Object.entries(r.counts).filter(([k,v])=>v && k!=='其他').sort((a,b)=>b[1]-a[1]);
  const leaders=sorted.filter(([,v])=>v===sorted[0][1]).map(([k])=>k);
  const peak=Math.max(...r.calendar.map(m=>m.count));
  const busiest=r.calendar.filter(m=>m.count===peak).map(m=>m.label);
  const body=r.metrics.filter(m=>!m.extra && m.change!=null);
  const loads=r.gains.filter(g=>!g.assisted).length, aids=r.gains.length-loads;
  const increased=[loads?loads+' 个动作的负重提高了':'',aids?aids+' 个动作需要的助力减少了':''].filter(Boolean).join('，');
  const heading=r.count ?
    (leaders.length ? '这一年，你练得最多的是'+leaders.join('、')+'，'+(leaders.length>1?'各':'共')+' '+sorted[0][1]+' 次。' :
      '这一年，你完成了 '+r.count+' 次训练。')+
    (r.streak>=2?'你最长连续打卡 '+r.streak+' 周，每周至少训练一次。':'')+
    (r.gains.length?'在每组次数相同的情况下，'+increased+'。':r.exercises?'你练过 '+r.exercises+' 种力量动作。':'') :
    '这一年留下了 '+r.measureCount+' 条体测记录，尚无训练记录。';
  const recap:[string,string][]=[], highlights:[string,string][]=[];
  if (r.count && r.end) {
    const rhythm=(r.weeks===1?'这一周，你在 '+r.days+' 天里完成了 '+r.count+' 次训练。':
      '从'+short(r.start)+'到'+short(r.end)+'，按这段时间覆盖的 '+r.weeks+' 个自然周计算，你平均每周训练 '+fmt(r.days/r.weeks,1)+' 天。')+
      (r.months>1 ? busiest.join('、')+'训练天数最多，'+(busiest.length>1?'各':'共')+peak+' 天。' : '');
    recap.push(['训练节奏',rhythm]);
    if (r.oldYear) recap.push(['跨年对比',r.oldCount?
      r.oldYear+' 年共训练 '+r.oldCount+' 次，分布在 '+r.oldDays+' 天。'+r.year+' 年截至 '+short(r.cutoff)+'，共训练 '+r.count+' 次，分布在 '+r.days+' 天。':
      r.oldYear+' 年没有训练记录，暂时无法对比。']);
    if (r.sets) {
      const detail='你完成了 '+fmt(r.sets)+' 组力量训练，累计训练容量 '+fmt(r.volume)+' kg。';
      recap.push(['力量与训练表现',detail+(r.gains.length?
        '同样的动作和次数下，'+r.gains.slice(0,2).map(g=>g.name).join('、')+'有了新纪录。':
        '暂时没有可确认的同次数负重提升或助力减少。')]);
    }
    if (r.cardio) recap.push(['有氧训练','你完成了 '+r.cardio+' 次有氧训练'+(r.distance?'，记录了 '+fmt(r.distance)+' 公里':'')+'。']);
  }
  if (body.length) recap.push(['身体成分','对比年内首次和末次实测，'+body.map(m=>
    m.label+(m.change===0?'持平':(m.change!>0?'增加 ':'下降 ')+fmt(Math.abs(m.change!))+
    (m.unit==='%'?' 个百分点':unitText(m.unit)))).join('，')+'。']);
  if (r.rpes.length || r.states.length) {
    const intensity=r.rpes.length?'在 '+r.rpes.length+' 次标记强度的训练中，平均强度为 '+fmt(mean(r.rpes),1)+'/10，其中 '+r.rpes.filter(n=>n>=9).length+' 次达到 9 分及以上。':'';
    const mood=r.states.length?'有 '+r.states.length+' 次记录了当日状态，平均为 '+fmt(mean(r.states),1)+'/10。':'';
    recap.push(['训练强度与状态',intensity+mood]);
  }
  if (r.streak>=2) highlights.push(['连续 '+r.streak+' 周打卡','从首次到末次训练的 '+r.weeks+' 个自然周里，有 '+r.activeWeeks+' 周留下了训练记录。']);
  for (const g of r.gains.slice(0,4)) {
    highlights.push([g.name+(g.assisted?' · 助力减少':' · 负重提升'),
      '同样完成 '+g.reps+' 次，'+(g.assisted?'所需助力':'单组负重')+'从'+short(g.start)+'的 '+fmt(g.from)+' kg '+
      (g.assisted?'降到':'提高到')+short(g.end)+'的 '+fmt(g.to)+' kg。']);
  }
  if (r.count && !highlights.length) highlights.push(['第一次打卡',short(r.start)+'，你完成了这一年有记录的第一次训练。']);
  const g=r.gains[0];
  const letter=r.count?'翻开这一年的日历，你为训练留出了 '+r.days+' 天。'+
    (g?'还记得第一次练'+g.name+'吗？后来，同样做 '+g.reps+' 次，你'+(g.assisted?'少用了 ':'多举起了 ')+fmt(g.gain)+' kg'+(g.assisted?' 的助力':'')+'。':
      '每个亮起的方格，都是你为自己留出的时间。')+
    '\n新的一年，挑一个喜欢的动作，记下每一次练习的感受。给进步一点时间，也给自己留出休息的日子。':
    '从这 '+r.measureCount+' 次体测出发，新的一年也为自己的变化留一份记录。';
  return {heading,recap,highlights,letter};
}

export function annualReport(records:FitnessRecord[],year:string,now:string,oldYear=String(Number(year)-1),demo=false) {
  const stats=annualStats(records,year,now,oldYear,demo);
  return {...stats,...story(stats)};
}
export type AnnualReport=ReturnType<typeof annualReport>;
export type BodyReport=ReturnType<typeof bodyReport>;
export type Report=AnnualReport|BodyReport;
