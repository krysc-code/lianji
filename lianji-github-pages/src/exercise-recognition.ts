import type {OcrLine,OcrResult} from './ocr';

export const movementWords=/下拉|划船|推举|波比|卧推|深蹲|硬拉|弯举|卷腹|飞鸟|侧平举|伸展|引体|俯卧|抬腿|蹬腿|臀桥|臀推|弓步|提踵/;
const compact=(s:string)=>s.replace(/\s/g,'');
const description=(s:string)=>/^(?:一个|每|改|左右|单[侧边](?:分别|进行))|算[一1]|分别进行|发力|感受|需要|注意|不太|无可/.test(s);
const labels=/主训|训练|计划|教练|会员|预告|第.+课|强度|状态|^核心$|^肩$|^背$|^臀$|^腿$|^胸$|^新动作$/;

export function readSetLine(text:string){
 const pairs:string[]=[];
 const normalized=text.replace(/[\uFF01-\uFF5E]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/\s*\.\s*/g,'.');
 const sets=[...normalized.matchAll(/(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*k[gq9]\s*[x×*X]\s*(\d+)/gi)].map(m=>{
  if(m[2])pairs.push(`${m[1]}/${m[2]} kg`);
  return {weight:m[2]?String(Number((Number(m[1])+Number(m[2])).toFixed(6))):m[1],reps:m[3]};
 });
 return {sets,pairs};
}

// Position and type size distinguish a heading from its explanation underneath.
// A damaged heading still creates a new exercise instead of merging its sets.
export function pickExerciseHeading(between:OcrLine[],setLine:OcrLine,width:number,height:number){
 const candidates=between.filter(l=>{
  const s=compact(l.text),gap=setLine.bbox.y0-l.bbox.y1;
  return s.length>0&&s.length<=40&&!labels.test(s)&&!description(s)&&!/^[\d.,:;()（）\-—+/*×_]+$/.test(s)&&gap>=-3&&gap<Math.max(height*.1,(setLine.bbox.y1-setLine.bbox.y0)*4)&&l.bbox.x0<width*.65;
 });
 const named=candidates.filter(l=>/[\u4e00-\u9fff]{2}/.test(compact(l.text)));
 const possible=candidates.filter(l=>l.bbox.y1-l.bbox.y0>=width*.018);
 const options=[...new Set([...named,...possible])];
 return options.sort((a,b)=>{
  const ah=a.bbox.y1-a.bbox.y0,bh=b.bbox.y1-b.bbox.y0;
  if(Math.abs(ah-bh)>Math.max(ah,bh)*.15)return bh-ah;
  return Number(movementWords.test(compact(b.text)))-Number(movementWords.test(compact(a.text)))||b.bbox.y0-a.bbox.y0;
 })[0];
}

export function normalizeExerciseTitle(raw:string,trainingTitle=''){
 const text=compact(raw).replace(/(?:新动作).*$/,'').replace(/(?:民司|车7辣)$/,'');
 // Narrow, reviewable spelling corrections; never infer a missing heading from its weights.
 const replacements:[RegExp,string][]=[[/^酒杯深[足踊踢蹈]$/,'酒杯深蹲'],[/^哑铃[马弓]步[足踊踢蹈]$/,'哑铃弓步蹲']];
 if(text==='臂推'&&/臀|腿|髋/.test(trainingTitle))return {name:'臀推',corrected:true};
 const replacement=replacements.find(([pattern])=>pattern.test(text));
 return {name:replacement?replacement[1]:text,corrected:!!replacement};
}

export function titleRefinementLines(ocr:OcrResult){
 if(/体测报告|体脂率|基本身体成分/.test(ocr.text))return [];
 const selected:OcrLine[]=[];let between:OcrLine[]=[];
 for(const line of [...ocr.lines].sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0)){
  if(!readSetLine(line.text).sets.length){between.push(line);continue;}
  const heading=pickExerciseHeading(between,line,ocr.width,ocr.height);
  if(heading&&!movementWords.test(normalizeExerciseTitle(heading.text).name))selected.push(heading);
  between=[];
 }
 return selected.slice(0,30);
}

export function titleCrop(line:OcrLine,ocrWidth:number,originalWidth:number,originalHeight:number){
 const ratio=originalWidth/ocrWidth,h=line.bbox.y1-line.bbox.y0;
 const left=Math.max(0,Math.floor((line.bbox.x0-h*.3)*ratio)),top=Math.max(0,Math.floor((line.bbox.y0-h*.3)*ratio));
 const right=Math.min(originalWidth,Math.ceil((line.bbox.x1+h*.5)*ratio)),bottom=Math.min(originalHeight,Math.ceil((line.bbox.y1+h*.5)*ratio));
 return {left,top,width:right-left,height:bottom-top};
}

export async function refineExerciseTitles(ocr:OcrResult,recognize:(line:OcrLine)=>Promise<{text:string;confidence:number}>){
 for(const line of titleRefinementLines(ocr)){
  const result=await recognize(line),name=compact(result.text);
  if(!name||name.length>30||!/[\u4e00-\u9fff]{2}/.test(name)||description(name))continue;
  const old=line.text.trim();line.text=name;line.confidence=result.confidence;
  ocr.text+=`\n标题局部复识别：${old} → ${name}`;
  if(result.confidence<80)(ocr.warnings??=[]).push(`动作标题“${name}”局部识别置信度较低，请对照原图核对。`);
 }
 return ocr;
}
