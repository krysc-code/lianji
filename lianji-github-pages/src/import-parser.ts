import {DEFAULT_TRAINING_MINUTES} from './defaults';
import type {OcrResult,OcrLine} from './ocr';
import type {FitnessRecord,RecordInput,StrengthData} from './lib/fitness';
import {recordSchema} from './lib/validation';
import {readSetLine,pickExerciseHeading,normalizeExerciseTitle} from './exercise-recognition';
import {readTrainingDuration} from './training-duration';
export const bodyFields=[
 ['weight','体重','kg'],['skeletalMuscle','骨骼肌','kg'],['fatMass','体脂肪','kg'],['bodyFat','体脂率','%'],['bmi','BMI',''],['waterKg','身体水分','kg'],['basalMetabolism','基础代谢','kcal'],['waistHipRatio','腰臀比',''],['bodyAge','身体年龄（报告值）','岁']
] as const;
export type Draft={kind:'body'|'strength';date:string;title:string;duration:string;note:string;metrics:Record<string,string>;exercises:{name:string;note:string;sets:{weight:string;reps:string}[]}[];intensity:string;condition:string;coachNote:string;memberFeeling:string;nextTraining:string;bodyType:string;measuredTime:string;reportedVolume:string;confidence:number;raw:string;warnings:string[]};
const clean=(s:string)=>s.replace(/[\uFF01-\uFF5E]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/\s+/g,' ').trim();
const dense=(s:string)=>clean(s).replace(/\s/g,'');
const numberIn=(s:string)=>s.replace(/\s*\.\s*/g,'.').match(/\d+(?:\.\d+)?/);
export function blankDraft():Draft{return {kind:'strength',date:'',title:'',duration:String(DEFAULT_TRAINING_MINUTES),note:'',metrics:{},exercises:[],intensity:'',condition:'',coachNote:'',memberFeeling:'',nextTraining:'',bodyType:'',measuredTime:'',reportedVolume:'',confidence:0,raw:'',warnings:[]};}
export function parseScreenshot(ocr:OcrResult):Draft{
 const d=blankDraft();d.raw=ocr.text;d.confidence=ocr.confidence;d.warnings.push(...(ocr.warnings||[]));
 const text=clean(ocr.text), compact=dense(text);
 d.kind=/体测报告|体脂率|基本身体成分/.test(compact)?'body':'strength';
 const date=compact.match(/(20\d{2})[年/.-](\d{1,2})[月/.-](\d{1,2})(?!\d)/);
 if(date)d.date=`${date[1]}-${date[2].padStart(2,'0')}-${date[3].padStart(2,'0')}`;
 // Spatial ordering is necessary: OCR reading order can swap adjacent set columns.
 let lines=[...ocr.lines].map(l=>({...l,text:clean(l.text)}));
 if(!lines.length)lines=ocr.text.split(/\n/).filter(s=>s.trim()).map((s,i)=>({text:clean(s),confidence:0,bbox:{x0:0,x1:100,y0:i*30,y1:i*30+20},words:[]}));
 const height=(l:OcrLine)=>l.bbox.y1-l.bbox.y0;
 const ordered:OcrLine[]=[];const pool=[...lines].sort((a,b)=>a.bbox.y0-b.bbox.y0);
 while(pool.length){const first=pool.shift()!;const row=[first];while(pool.length&&pool[0].bbox.y0-first.bbox.y0<Math.max(8,height(first)*.55))row.push(pool.shift()!);ordered.push(...row.sort((a,b)=>a.bbox.x0-b.bbox.x0));}
 const neighbor=(label:RegExp)=>{
  const l=lines.find(l=>label.test(dense(l.text)));if(!l)return '';
  const remainder=dense(l.text).replace(label,'');if(/^[:：]?\d/.test(remainder))return remainder.replace(/^[:：]/,'');
  const center=(l.bbox.x0+l.bbox.x1)/2;
  const below=lines.filter(n=>n!==l&&n.bbox.y0>=l.bbox.y1-2&&n.bbox.y0-l.bbox.y1<ocr.height*.09&&n.bbox.x0>=l.bbox.x0-ocr.width*.06&&n.bbox.x0<l.bbox.x0+ocr.width*.2&&Math.abs((n.bbox.x0+n.bbox.x1)/2-center)<ocr.width*.14&&numberIn(n.text));
  return below.sort((a,b)=>height(b)-height(a))[0]?.text||'';
 };
 if(d.kind==='body'){
  const labels:Record<string,RegExp>={weight:/体重/,bodyFat:/体脂率/,fatMass:/体脂肪/,bmi:/BMI/i,skeletalMuscle:/骨骼肌/,waterKg:/身体水分/,basalMetabolism:/基础代谢/,waistHipRatio:/腰[臀臂]比/,bodyAge:/身体年龄/};
  for(const [key,label]of Object.entries(labels)){
   const val=neighbor(label);d.metrics[key]=numberIn(val)?.[0]||'';
   if(key==='waterKg'&&/%|百分/.test(val)){d.metrics[key]='';d.warnings.push('身体水分的原图单位为百分比，不能作为 kg 保存。');}
  }
  if(date){const after=compact.slice((date.index||0)+date[0].length);d.measuredTime=after.match(/^日?(\d{1,2}:\d{2})/)?.[1]?.padStart(5,'0')||'';}
  d.bodyType=compact.match(/(?:偏胖|偏瘦|标准|肌肉|肥胖)型/)?.[0]||'';
  if(/腰臂比/.test(compact))d.warnings.push('“腰臀比”标签识别不清，请对照原图核对。');
 }else{
  d.title=ordered.filter(l=>l.bbox.y0<ocr.height*.28&&/训练|计划/.test(l.text)&&!/总|重量|容量|部位|教练|动作/.test(l.text)).sort((a,b)=>height(b)-height(a))[0]?.text||'';
  d.reportedVolume=numberIn(neighbor(/训练总重量|总容量|训练容量/))?.[0]||'';
  const duration=readTrainingDuration(ocr);d.duration=String(duration.minutes);d.warnings.push(...duration.warnings);
  for(const [key,label]of [['intensity',/强度/],['condition',/状态/]] as const){const val=neighbor(label);const m=dense(val).match(/^(10|[1-9])(?:\/10)?$/);if(m)d[key]=m[1];else if(val)d.warnings.push(`${key==='intensity'?'强度':'状态'}评分识别不清，已留空，请核对 1–10 分。`);}
  let between:OcrLine[]=[];let current:Draft['exercises'][number]|null=null;
  for(const l of ordered){const {sets:found,pairs}=readSetLine(l.text);if(!found.length){between.push(l);continue;}
   const heading=pickExerciseHeading(between,l,ocr.width,ocr.height);
   if(heading){const result=normalizeExerciseTitle(heading.text,d.title);const readable=/[\u4e00-\u9fff]{2}|[A-Za-z]{3}/.test(result.name);current={name:readable?result.name:'',note:between.filter(n=>n.bbox.y0>heading.bbox.y1&&/[\u4e00-\u9fff]{2}/.test(dense(n.text))&&!/^(?:核心|新动作)$/.test(dense(n.text))).map(n=>n.text).join(' '),sets:[]};d.exercises.push(current);
    if(result.corrected)d.warnings.push(`动作名称“${dense(heading.text)}”已校正为“${result.name}”，请对照原图核对。`);
    if(!readable)d.warnings.push(`第${d.exercises.length}个动作标题识别不清，已单独保留组数，请补填名称。`);
   }
   if(!current){current={name:'',note:'',sets:[]};d.exercises.push(current);}
   for(const pair of new Set(pairs)){const note=`原图 ${pair}，当前按两只重量相加记录，请核对。`;if(!current.note.includes(note))current.note=[current.note,note].filter(Boolean).join(' ');if(!d.warnings.includes(note))d.warnings.push(note);}
   current.sets.push(...found);between=[];
  }
  const rawLines=ordered.map(l=>l.text);
  const section=(start:RegExp,end:RegExp)=>{const i=rawLines.findIndex(s=>start.test(dense(s)));if(i<0)return '';let j=i+1;while(j<rawLines.length&&!end.test(dense(rawLines[j])))j++;return rawLines.slice(i+1,j).join('\n').slice(0,2000);};
  d.coachNote=section(/教练[备各]注/,/会员感受|下节课预告/);
  d.memberFeeling=section(/会员感受/,/下节课预告/);
  const n=rawLines.findIndex(s=>/下节课预告/.test(dense(s)));if(n>=0)d.nextTraining=rawLines[n+1]||'';
 }
 return d;
}
const optional=(s:string|undefined)=>s?.trim()?Number(s):null;
export function draftInput(d:Draft):RecordInput{
 if(d.kind==='body')return {kind:'body',date:d.date,data:{weight:d.metrics.weight?.trim()?Number(d.metrics.weight):NaN,bodyFat:optional(d.metrics.bodyFat),waist:null,note:d.note,...Object.fromEntries(bodyFields.filter(([k])=>!['weight','bodyFat','waist'].includes(k)).map(([k])=>[k,optional(d.metrics[k])])),bodyType:d.bodyType,...(d.measuredTime?{measuredTime:d.measuredTime}:{})}};
 return {kind:'strength',date:d.date,data:{title:d.title,duration:optional(d.duration),note:d.note,intensity:optional(d.intensity),condition:optional(d.condition),coachNote:d.coachNote,memberFeeling:d.memberFeeling,nextTraining:d.nextTraining,exercises:d.exercises.map(e=>({name:e.name,note:e.note,sets:e.sets.map(s=>({weight:s.weight.trim()?Number(s.weight):NaN,reps:s.reps.trim()?Number(s.reps):NaN}))}))}};
}
export function calculatedVolume(d:Draft){return d.exercises.reduce((sum,e)=>sum+e.sets.reduce((n,s)=>n+Number(s.weight)*Number(s.reps),0),0);}
export function volumeCheck(d:Draft):{status:'missing'|'match'|'rounded'|'mismatch';calculated:number;difference:number}{
 const calculated=calculatedVolume(d),reported=Number(d.reportedVolume),difference=calculated-reported;
 if(!d.reportedVolume.trim())return {status:'missing',calculated,difference:0};
 const precision=d.reportedVolume.includes('.')?d.reportedVolume.split('.')[1].length:0;
 const status=Math.abs(difference)<1e-6?'match':Math.round(calculated*10**precision)/10**precision===reported?'rounded':'mismatch';
 return {status,calculated,difference};
}
export function recordSignature(input:RecordInput){return input.kind+':'+input.date+':'+JSON.stringify(input.kind==='body'?[input.data.weight,input.data.bodyFat,input.data.skeletalMuscle??null,input.data.fatMass??null,input.data.measuredTime||'']:input.kind==='strength'?input.data.exercises.map(e=>[dense(e.name),e.sets]):[input.data.title,input.data.duration,input.data.distance]);}
export function checkDraft(d:Draft,records:FitnessRecord[],fingerprint:string,today:string){
 const input=draftInput(d),parsed=recordSchema.safeParse(input);const errors=parsed.success?[]:parsed.error.issues.map(i=>{const key=String(i.path.at(-1));const name=bodyFields.find(f=>f[0]===key)?.[1]||({date:'日期',title:'训练名称',duration:'时长',exercises:'训练动作',name:'动作名称',sets:'组数',weight:'重量',reps:'次数',intensity:'强度',condition:'状态',measuredTime:'测量时间',note:'备注'} as Record<string,string>)[key]||'填写内容';const message=i.code==='invalid_type'?'请填写有效数字':i.code==='too_big'?`数值或长度不能超过 ${i.maximum}`:i.code==='too_small'?`数值或长度不能小于 ${i.minimum}`:i.message;return `${name}：${message}`;});
 if(d.date>today)errors.push('记录日期晚于今天，请核对原图年份。');
 if(d.kind==='strength'&&d.reportedVolume.trim()&&(!Number.isFinite(Number(d.reportedVolume))||Number(d.reportedVolume)<0||Number(d.reportedVolume)>1e8))errors.push('报告总容量须为 0–100000000 kg。');
 const duplicate=records.find(r=>(fingerprint&&r.source?.fingerprint===fingerprint)||recordSignature(r)===recordSignature(input));
 if(duplicate)errors.push(`这份图片或相同内容已于 ${duplicate.date} 录入。请在记录详情中编辑，避免重复。`);
 const warnings=[...d.warnings];if(d.confidence>0&&d.confidence<80)warnings.push('图片部分文字识别不清，请重点核对动作名称、日期和小数点。');
 if(d.kind==='strength'){
  if(!d.duration.trim())warnings.push('原图未识别到时长，将按“未记录”保存，不计入累计分钟数。');
  const v=volumeCheck(d);if(v.status==='missing')warnings.push('未识别到报告总容量，请补填；确实未提供时可留空。');
  if(v.status==='mismatch')warnings.push(`逐组容量与报告相差 ${Math.abs(v.difference).toFixed(2)} kg。请检查漏组、重量和次数；仍有差异时须填写原因。`);
  if(d.exercises.some(e=>/单边|单侧/.test(e.name+' '+e.note)))warnings.push('含单边动作：容量按图片逐组计算，不自动乘以 2。请核对原报告的计算口径。');
 }else if(d.metrics.weight&&d.metrics.bodyFat&&d.metrics.fatMass&&Math.abs(Number(d.metrics.weight)*Number(d.metrics.bodyFat)/100-Number(d.metrics.fatMass))>.6)warnings.push('体重 × 体脂率与体脂肪质量不一致，请重点核对这三个数值。');
 return {errors,warnings:[...new Set(warnings)],input};
}
