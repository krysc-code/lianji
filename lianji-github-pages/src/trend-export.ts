import {bodySeries} from './body-dashboard';
import {softLine} from './visuals';
import {describeDateRange,filterDateRange} from './lib/date-range';
import type {DateRange} from './lib/date-range';
import {number} from './lib/fitness';
import type {FitnessRecord} from './lib/fitness';
import {bestPerformances,partDistribution,partLabel,workoutSummary} from './lib/training-parts';
import type {TrainingPart} from './lib/training-parts';

export function trendSnapshot(records:FitnessRecord[],range:DateRange,parts:TrainingPart[],profileName:string,today:string) {
  const filtered=filterDateRange(records,range);
  return {profileName,today,rangeLabel:describeDateRange(range),partLabel:parts.length?parts.map(partLabel).join('、'):'全部',
    summary:workoutSummary(filtered),distribution:partDistribution(filtered),
    measurements:bodySeries(filtered,'skeletalMuscle').map(p=>({date:p.record.date,time:p.record.data.measuredTime||'',value:p.value})),
    best:bestPerformances(records).filter(item=>!parts.length||item.parts.some(p=>parts.includes(p)))};
}
type Snapshot=ReturnType<typeof trendSnapshot>;
const escape=(s:unknown)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const wrap=(text:string,count:number)=>{const chars=Array.from(text),lines:string[]=[];for(let i=0;i<chars.length;i+=count)lines.push(chars.slice(i,i+count).join(''));return lines.length?lines:[''];};

export function renderTrendSvg(data:Snapshot) {
  const width=750,pad=32,cardWidth=width-pad*2;let y=36;const out:string[]=[];
  const text=(value:unknown,x:number,at:number,size=22,color='#352c41',weight=400,anchor='start')=>out.push(`<text x="${x}" y="${at}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${escape(value)}</text>`);
  const card=(at:number,height:number)=>out.push(`<rect x="${pad}" y="${at}" width="${cardWidth}" height="${height}" rx="18" fill="#fff" stroke="#eee7f3"/>`);
  text('练记 · 进步趋势',pad,y+34,36,'#76549c',600);y+=74;
  for(const line of wrap(`${data.profileName} · ${data.rangeLabel}`,29)){text(line,pad,y,22,'#776b82');y+=30;}
  text(`生成于 ${data.today}`,pad,y+3,18,'#776b82');y+=30;
  card(y,136);
  const metrics=[['训练天数',number(data.summary.days),'天'],['完成组数',number(data.summary.sets),'组'],['有氧里程',number(data.summary.distance,2),'km']];
  metrics.forEach(([label,value,unit],i)=>{const x=pad+cardWidth*(i+.5)/3;text(label,x,y+35,20,'#776b82',400,'middle');text(`${value} ${unit}`,x,y+89,32,'#352c41',600,'middle');});y+=158;

  const distributionHeight=Math.max(352,142+data.distribution.items.length*33);
  card(y,distributionHeight);text('训练分布',pad+24,y+39,26,'#352c41',600);text('按力量动作组数 · 多部位均分，总组数不重复',pad+24,y+69,18,'#776b82');
  const cx=pad+132,cy=y+183,r=77;let angle=-Math.PI/2;
  out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#eee9f2" stroke-width="24"/>`);
  for(const part of data.distribution.items){const delta=part.percent/100*Math.PI*2;
    if(part.percent>99.999)out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${part.color}" stroke-width="24"/>`);
    else {const x1=cx+r*Math.cos(angle),y1=cy+r*Math.sin(angle),x2=cx+r*Math.cos(angle+delta),y2=cy+r*Math.sin(angle+delta);out.push(`<path d="M${x1} ${y1} A${r} ${r} 0 ${delta>Math.PI?1:0} 1 ${x2} ${y2}" fill="none" stroke="${part.color}" stroke-width="24"/>`);}angle+=delta;
  }
  text(number(data.distribution.total),cx,cy+3,37,'#352c41',600,'middle');text('组力量训练',cx,cy+30,18,'#776b82',400,'middle');
  if(!data.distribution.items.length)text('尚无力量训练',pad+280,y+160,22,'#776b82');
  data.distribution.items.forEach((part,i)=>{const row=y+111+i*33;out.push(`<circle cx="${pad+278}" cy="${row-7}" r="5" fill="${part.color}"/>`);text(part.label,pad+294,row,21);text(`${number(part.percent,1)}% · ${number(part.sets,1)} 组`,width-pad-24,row,19,'#776b82',400,'end');});
  text(`有氧单独统计：${data.distribution.cardioCount} 次 · ${number(data.distribution.cardioMinutes)} 分钟`,pad+24,y+distributionHeight-25,20,'#776b82');y+=distributionHeight+22;

  const series=data.measurements;
  const chunks=Array.from({length:Math.max(1,Math.ceil(series.length/7))},(_,i)=>series.slice(i*7,(i+1)*7));
  chunks.forEach((chunk,index)=>{
    const h=chunk.length?322:166;card(y,h);text(`骨骼肌变化${chunks.length>1?` · ${index+1}/${chunks.length}`:''}`,pad+24,y+38,26,'#352c41',600);
    text(`${series.length} 次测量 · ${data.rangeLabel}`,pad+24,y+67,18,'#776b82');
    if(!chunk.length){text('这段时间还没有骨骼肌记录',pad+24,y+118,22,'#776b82');y+=h+22;return;}
    const values=series.map(p=>p.value),margin=Math.max(.5,(Math.max(...values)-Math.min(...values))*.15),min=Math.max(0,Math.min(...values)-margin),max=Math.max(...values)+margin;
    const left=pad+104,right=width-pad-40,top=y+114,bottom=y+246;
    for(const f of [0,.5,1]){const at=top+f*(bottom-top);out.push(`<line x1="${left}" y1="${at}" x2="${right}" y2="${at}" stroke="#eee7f3" stroke-dasharray="4 5"/>`);text(number(max-f*(max-min),1),left-44,at+6,16,'#82768d',400,'end');}
    const points=chunk.map((p,i)=>({...p,x:chunk.length>1?left+i*(right-left)/(chunk.length-1):(left+right)/2,y:top+(max-p.value)/(max-min)*(bottom-top)}));
    if(points.length>1)out.push(`<path d="${softLine(points)}" stroke="#aa8ec5" stroke-width="3" fill="none"/>`);
    for(const p of points){out.push(`<circle cx="${p.x}" cy="${p.y}" r="5" fill="#76549c" stroke="#fff" stroke-width="2"/>`);text(number(p.value,2),p.x,p.y-15,20,'#76549c',600,'middle');text(p.date.slice(5).replace('-','/'),p.x,y+280,17,'#82768d',400,'middle');if(p.time)text(p.time,p.x,y+303,15,'#82768d',400,'middle');}
    y+=h+22;
  });

  const heights=data.best.map(item=>Math.max(86,54+wrap(item.name,19).length*27)),bestHeight=152+heights.reduce((a,b)=>a+b,0)+(data.best.length?0:50);
  card(y,bestHeight);text('动作最佳表现',pad+24,y+38,26,'#352c41',600);
  text(`全部历史 · 筛选：${data.partLabel}`,pad+24,y+68,18,'#776b82');
  text('力量：最大负重 / 最小辅助重量；同重取最多次数',pad+24,y+98,17,'#776b82');
  text('有氧：最远距离；同距取更短用时；无里程取最长时长',pad+24,y+124,17,'#776b82');
  let rowY=y+150;
  if(!data.best.length)text('这个分类还没有记录',pad+24,rowY+22,22,'#776b82');
  data.best.forEach((item,index)=>{
    const lines=wrap(item.name,19);lines.forEach((line,i)=>text(line,pad+24,rowY+23+i*27,23));
    text(`${item.parts.map(partLabel).join('/')} · ${item.date}`,pad+24,rowY+27*lines.length+21,17,'#776b82');
    const value=item.kind==='strength'?`${item.assisted?'辅助 ':''}${number(item.weight,2)} kg × ${item.reps}`:item.distance?`${number(item.distance,2)} km`:`${number(item.duration,2)} 分钟`;
    text(value,width-pad-24,rowY+25,23,'#76549c',600,'end');
    if(item.kind==='cardio'&&item.distance)text(`${number(item.duration,2)} 分钟`,width-pad-24,rowY+53,17,'#776b82',400,'end');
    rowY+=heights[index];if(index<data.best.length-1)out.push(`<line x1="${pad+24}" y1="${rowY-8}" x2="${width-pad-24}" y2="${rowY-8}" stroke="#eee7f3"/>`);
  });
  y+=bestHeight+38;text('每一次，都算数。',width/2,y,19,'#776b82',400,'middle');y+=32;
  return {width,height:y,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y}" viewBox="0 0 ${width} ${y}"><rect width="100%" height="100%" fill="#faf8fc"/><g font-family="Avenir Next,PingFang SC,Microsoft YaHei,sans-serif">${out.join('')}</g></svg>`};
}

export async function createTrendPng(data:Snapshot):Promise<Blob> {
  const {svg,width,height}=renderTrendSvg(data);
  const scale=Math.min(2,Math.sqrt(12000000/(width*height)),16000/height);
  if(scale<.6)throw new Error('数据较多，请缩小日期范围或减少最佳表现分类后重新生成长图。');
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  try {
    await document.fonts?.ready;
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('长图绘制失败，请重试。'));image.src=url;});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    const context=canvas.getContext('2d');if(!context)throw new Error('当前浏览器暂不支持生成长图，请用 Safari 或 Chrome 打开。');
    context.scale(scale,scale);context.drawImage(image,0,0,width,height);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('长图生成失败，请缩小日期范围后重试。')),'image/png'));
  }finally{URL.revokeObjectURL(url);}
}
