import {sortRecords,totalSets,volume} from './fitness';
import type {Exercise,FitnessRecord} from './fitness';

export const trainingParts=[
  {id:'back',label:'背',color:'#76549c'},
  {id:'chest',label:'胸',color:'#a381be'},
  {id:'shoulders',label:'肩',color:'#c0a6d5'},
  {id:'legs',label:'臀腿',color:'#8b83b6'},
  {id:'cardio',label:'有氧',color:'#81a9a0'},
  {id:'arms',label:'手臂',color:'#c791af'},
  {id:'core',label:'核心',color:'#a3a0c5'},
  {id:'other',label:'其他',color:'#c9c3ce'},
] as const;
export type TrainingPart=typeof trainingParts[number]['id'];
export const partLabel=(id:TrainingPart)=>trainingParts.find(p=>p.id===id)!.label;
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s·・_-]+/g,'');
const ordered=(parts:Iterable<TrainingPart>)=>{const set=new Set(parts);return trainingParts.filter(p=>set.has(p.id)).map(p=>p.id);};

export function namedParts(text:string):TrainingPart[] {
  const s=normalize(text),parts:TrainingPart[]=[];
  if(/背|背阔|斜方|菱形|back|latissimus/.test(s))parts.push('back');
  if(/胸|chest|pectoral/.test(s))parts.push('chest');
  if(/肩|三角肌|shoulder|deltoid/.test(s))parts.push('shoulders');
  if(/臀|腿|下肢|股四|股二|腘绳|髋|glute|leg|hamstring|quadriceps/.test(s))parts.push('legs');
  if(/手臂|肱二|肱三|二头|三头|前臂|biceps|triceps|arms/.test(s))parts.push('arms');
  if(/核心|腹|core|abdominal/.test(s))parts.push('core');
  if(/有氧|心肺|cardio/.test(s))parts.push('cardio');
  if(/其他|other/.test(s))parts.push('other');
  return ordered(parts);
}

export function exerciseParts(exercise:Pick<Exercise,'name'|'note'>):TrainingPart[] {
  // Only an explicit part label is authoritative. Free-form notes may mention pain or the next session.
  const marked=exercise.note?.match(/(?:训练部位|目标肌群|部位)\s*[:：]\s*([^\n;；。]+)/i);
  if(marked){const parts=namedParts(marked[1]);if(parts.length)return parts;}
  const s=normalize(exercise.name),parts=new Set<TrainingPart>();
  const add=(p:TrainingPart)=>parts.add(p);
  if(/下拉|引体|划船|划舟|直臂下压|耸肩|pulldown|pullup|chinup|row|shrug/.test(s))add('back');
  if(/卧推|推胸|夹胸|俯卧撑|蝴蝶机|benchpress|chestpress|pushup|chestfly/.test(s))add('chest');
  if(/面拉|反向飞鸟|反向蝴蝶|肩推|推肩|推举|平举|阿诺德|facepull|reversefly|shoulderpress|overheadpress|lateralraise/.test(s))add('shoulders');
  if(/飞鸟|fly/.test(s)&&!parts.has('shoulders'))add('chest');
  if(/深蹲|硬拉|臀推|臀桥|髋推|蹬腿|腿举|弓步|箭步|提踵|腿弯举|腿屈伸|髋外展|髋内收|哈克|保加利亚|登阶|上台阶|后踢|squat|deadlift|hipthrust|glutebridge|lunge|legpress|legcurl|legextension|calfraise|stepup/.test(s))add('legs');
  if(/弯举|臂屈伸|绳索下压|肱|二头|三头|锤式|curl|triceps|biceps/.test(s)&&!/腿弯举|legcurl/.test(s))add('arms');
  if(/卷腹|举腿|平板|转体|腹肌|死虫|鸟狗|俄罗斯|波比|crunch|plank|situp|deadbug|russiantwist/.test(s))add('core');
  if(/跑步|慢跑|快走|跳绳|单车|骑行|椭圆机|游泳|登山机|rowingmachine|treadmill|cycling|swim|elliptical/.test(s))add('cardio');
  if(parts.size)return ordered(parts);
  const names=namedParts(s);return names.length?names:['other'];
}

export function recordParts(record:FitnessRecord):TrainingPart[] {
  if(record.kind==='body')return [];
  if(record.kind==='cardio')return ['cardio'];
  const parts=ordered(record.data.exercises.flatMap(exerciseParts));
  if(parts.length===1&&parts[0]==='other'){
    const title=namedParts(record.data.title);if(title.length)return title;
  }
  return parts;
}

export function uniqueWorkouts(records:FitnessRecord[]) {
  const seen=new Set<string>();
  return sortRecords(records).filter((r):r is Exclude<FitnessRecord,{kind:'body'}>=>{
    if(r.kind==='body'||seen.has(r.id))return false;seen.add(r.id);return true;
  });
}
export function selectWorkouts(records:FitnessRecord[],filters:{parts?:TrainingPart[];month?:string;query?:string}={}) {
  const query=normalize(filters.query||'');
  return uniqueWorkouts(records).filter(r=>(!filters.parts?.length||recordParts(r).some(p=>filters.parts!.includes(p)))
    &&(!filters.month||r.date.startsWith(filters.month))
    &&(!query||normalize(`${r.data.title} ${r.data.note} ${r.kind==='strength'?r.data.exercises.map(e=>e.name).join(' '):''}`).includes(query)));
}
export function workoutSummary(records:FitnessRecord[]) {
  const workouts=uniqueWorkouts(records);
  return {count:workouts.length,days:new Set(workouts.map(r=>r.date)).size,
    minutes:workouts.reduce((sum,r)=>sum+(r.data.duration??0),0),missing:workouts.filter(r=>r.data.duration===null).length,
    capacity:workouts.reduce((sum,r)=>sum+volume(r),0),sets:workouts.reduce((sum,r)=>sum+totalSets(r),0),
    distance:workouts.reduce((sum,r)=>sum+(r.kind==='cardio'?r.data.distance:0),0)};
}
export function partDistribution(records:FitnessRecord[]) {
  const counts=new Map<TrainingPart,number>();let total=0,cardioMinutes=0,cardioCount=0;
  for(const record of uniqueWorkouts(records)){
    if(record.kind==='cardio'){cardioMinutes+=record.data.duration;cardioCount++;continue;}
    for(const exercise of record.data.exercises){
      const parts=exerciseParts(exercise),sets=exercise.sets.length;total+=sets;
      for(const part of parts)counts.set(part,(counts.get(part)||0)+sets/parts.length);
    }
  }
  return {total,cardioMinutes,cardioCount,items:trainingParts.flatMap(p=>{
    const sets=counts.get(p.id)||0;return sets?[{...p,sets,percent:total?sets/total*100:0}]:[];
  })};
}
export function usesAssistanceWeight(exercise:Pick<Exercise,'name'|'note'>):boolean {
  const name=normalize(exercise.name);
  const pull=/引体(?:向上)?|pullup|chinup/.test(name);
  const dip=/双杠.*(?:臂[屈曲]伸|[屈曲]臂撑|撑)|(?:parallelbar)?dips?/.test(name);
  if(!pull&&!dip)return false;
  // Explicit weight labels override the name; incidental coaching notes do not.
  const mode=exercise.note?.match(/(?:重量类型|计重方式)\s*[:：]\s*(辅助|助力|负重|自重|assisted|weighted|bodyweight)/i)?.[1];
  if(mode)return /辅助|助力|^assisted$/i.test(mode);
  if(/负重|加重|无辅助|不辅助|非辅助|自重|weighted|unassisted|bodyweight/.test(name))return false;
  if(/辅助|助力|反重力|assisted/.test(name))return true;
  // This user's existing unqualified dip records contain machine assistance weights.
  return dip;
}
export type BestPerformance={key:string;name:string;kind:'strength'|'cardio';parts:TrainingPart[];date:string;weight:number;reps:number;distance:number;duration:number;assisted:boolean};
export function bestPerformances(records:FitnessRecord[]):BestPerformance[] {
  const best=new Map<string,BestPerformance>();
  for(const record of uniqueWorkouts(records)){
    if(record.kind==='cardio'){
      const key=`cardio:${normalize(record.data.title)}`,old=best.get(key),{distance,duration}=record.data;
      if(!old||distance>old.distance||(distance===old.distance&&(distance>0?duration<old.duration:duration>old.duration)))
        best.set(key,{key,name:record.data.title,kind:'cardio',parts:['cardio'],date:record.date,weight:0,reps:0,distance,duration,assisted:false});
    }else for(const exercise of record.data.exercises){
      const assisted=usesAssistanceWeight(exercise);
      const key=`${assisted?'assistance':'strength'}:${normalize(exercise.name)}`,parts=exerciseParts(exercise);
      for(const set of exercise.sets){
        const old=best.get(key);
        if(!old||(assisted?set.weight<old.weight:set.weight>old.weight)||(set.weight===old.weight&&set.reps>old.reps))
          best.set(key,{key,name:exercise.name,kind:'strength',parts:ordered([...(old?.parts||[]),...parts]),date:record.date,...set,distance:0,duration:record.data.duration??0,assisted});
        else old.parts=ordered([...old.parts,...parts]);
      }
    }
  }
  return [...best.values()].sort((a,b)=>{
    if(a.kind!==b.kind)return a.kind==='strength'?-1:1;
    if(a.kind==='cardio')return b.distance-a.distance;
    if(a.assisted!==b.assisted)return a.assisted?1:-1;
    return a.assisted?a.weight-b.weight:b.weight-a.weight;
  });
}
