import {DEFAULT_TRAINING_MINUTES} from './defaults';
import type {OcrLine,OcrResult} from './ocr';

const compact=(s:string)=>s.replace(/[\uFF01-\uFF5E]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/\s/g,'');
const label=/^(?:训练|运动)?时长[:：]?/;
const minuteValue=(value:string)=>{
 // A rating (10/10), weight, repetition count, or clock time is never minutes.
 const m=compact(value).match(/^(\d{1,4})(?:min(?:ute)?s?|分钟|分)?$/i);
 const n=m?Number(m[1]):0;return n>=1&&n<=1440?n:null;
};
const centerX=(l:OcrLine)=>(l.bbox.x0+l.bbox.x1)/2;

export function readTrainingDuration(ocr:OcrResult){
 const warnings:string[]=[];
 const metadata=ocr.text.split(/教练[备各]注|会员感受|下节课预告|主训/)[0];
 let labeled:number|null=null;
 const heading=ocr.lines.find(l=>label.test(compact(l.text)));
 if(heading){
  labeled=minuteValue(compact(heading.text).replace(label,''));
  if(labeled===null){
   const x=centerX(heading),h=heading.bbox.y1-heading.bbox.y0;
   const sameRow=ocr.lines.filter(l=>l!==heading&&/总容量|总重量|强度|状态|时长/.test(l.text)&&Math.abs(l.bbox.y0-heading.bbox.y0)<Math.max(10,h));
   const left=sameRow.filter(l=>centerX(l)<x).sort((a,b)=>centerX(b)-centerX(a))[0];
   const right=sameRow.filter(l=>centerX(l)>x).sort((a,b)=>centerX(a)-centerX(b))[0];
   const minX=left?(centerX(left)+x)/2:x-ocr.width*.12,maxX=right?(centerX(right)+x)/2:x+ocr.width*.12;
   const candidates=ocr.lines.filter(l=>l!==heading&&l.bbox.y0>=heading.bbox.y1-2&&l.bbox.y0-heading.bbox.y1<ocr.height*.09&&centerX(l)>minX&&centerX(l)<maxX&&minuteValue(l.text)!==null);
   candidates.sort((a,b)=>(b.bbox.y1-b.bbox.y0)-(a.bbox.y1-a.bbox.y0)||Math.abs(centerX(a)-x)-Math.abs(centerX(b)-x));
   if(candidates[0])labeled=minuteValue(candidates[0].text);
  }
 }else if(!ocr.lines.length){
  const lines=metadata.split(/\n/).map(compact).filter(Boolean),i=lines.findIndex(s=>label.test(s));
  if(i>=0)labeled=minuteValue(lines[i].replace(label,''))??minuteValue(lines[i+1]||'');
 }
 let withUnit:number|null=null;
 const dense=compact(metadata);
 for(const m of dense.matchAll(/(\d{1,4})(?:min(?:ute)?s?|分钟)/gi)){
  // Do not match the trailing half of a score, decimal, or clock value.
  if(m.index&&/[\d/.:]/.test(dense[m.index-1]))continue;
  withUnit=minuteValue(m[0]);if(withUnit!==null)break;
 }
 let fromClock:number|null=null;
 const clock=metadata.match(/(\d{1,2})[:：](\d{2})\s*[-–—~～至到]\s*(\d{1,2})[:：](\d{2})/);
 if(clock&&+clock[1]<24&&+clock[3]<24&&+clock[2]<60&&+clock[4]<60){
  const start=+clock[1]*60+(+clock[2]),end=+clock[3]*60+(+clock[4]);
  const diff=(end-start+1440)%1440;if(diff>0)fromClock=diff;
 }
 const explicit=labeled??withUnit;
 if(fromClock!==null&&explicit!==null&&fromClock!==explicit)warnings.push(`时长数值${explicit}分钟与起止时间相差${fromClock}分钟不一致，暂按起止时间填写，请核对。`);
 return {minutes:fromClock??explicit??DEFAULT_TRAINING_MINUTES,warnings};
}
