import {useEffect,useMemo,useState} from 'react';
import {Modal} from './dialog';
import type {FitnessRecord} from './lib/fitness';
import type {DateRange} from './lib/date-range';
import {describeDateRange} from './lib/date-range';
import {annualReport,availableYears,bodyReport,BODY_ROWS_PER_IMAGE,measurements,type Report} from './report-data';
import {renderPoster,type ReportSettings} from './report-poster';

declare const __BODY_ART__:string;
let artwork:Promise<HTMLImageElement|null>|undefined;
function bodyArtwork() {
  if (!artwork) {
    const img=new Image();
    img.src=__BODY_ART__;
    artwork=img.decode().then(()=>img).catch(()=>null);
  }
  return artwork;
}

type Input={report:Report; settings:ReportSettings};
type Result={input:Input; url:string; alt:string; error?:string};

function usePreview(input:Input, empty:boolean) {
  const [result,setResult]=useState<Result|null>(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(empty) return;
    let cancelled=false, url='';
    async function draw() {
      const {report,settings}=input;
      try {
        const [img]=await Promise.all([report.type==='body'?bodyArtwork():null,document.fonts?.ready]);
        if(cancelled)return;
        const {canvas,alt}=renderPoster(report,settings,img);
        const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
        // Free the large backing buffer on mobile instead of waiting for garbage collection.
        canvas.width=canvas.height=1;
        if(cancelled)return;
        if(!blob)throw new Error('图片生成失败，请重新生成或缩小报告范围。');
        url=URL.createObjectURL(blob);
        setResult({input,url,alt});
      }catch(err){
        if(!cancelled)setResult({input,url:'',alt:'',error:err instanceof Error?err.message:'生成图片失败，请重试。'});
      }
    }
    const timer=window.setTimeout(draw,160);
    return ()=>{cancelled=true;window.clearTimeout(timer);if(url)URL.revokeObjectURL(url);};
  },[input,empty,attempt]);
  return {image:!empty && result?.input===input?result:null,
    regenerate:()=>{setResult(null);retry(n=>n+1);}};
}

export type ReportKind='year'|'body';
type Props={kind:ReportKind;records:FitnessRecord[];profileName:string;today:string;
  range:DateRange;demo:boolean;onClose:()=>void;onAdd:()=>void};
export function ReportDialog({kind,records,profileName,today,range,demo,onClose,onAdd}:Props) {
  const annual=kind==='year', title=annual?'年度总结':'身体数据';
  const readings=useMemo(()=>measurements(records,today),[records,today]);
  const years=useMemo(()=>availableYears(annual?records:readings,today),[annual,records,readings,today]);
  const currentYear=today.slice(0,4);
  const [scope,setScope]=useState(()=>annual?years[0]||currentYear:range.start||range.end?'page':'all');
  const [compare,setCompare]=useState('previous');
  const [detailPage,setDetailPage]=useState(0);
  const [name,setName]=useState(demo?'我':profileName);
  const [coach,setCoach]=useState(''),[message,setMessage]=useState('');
  const oldYear=compare==='previous'?String(Number(scope)-1):compare;
  const report=useMemo(()=>annual?annualReport(records,scope,today,oldYear,demo):
    bodyReport(records,scope,range,today,demo,detailPage),[annual,records,scope,today,range,oldYear,demo,detailPage]);
  const empty=report.type==='year'?!report.count && !report.measureCount:!report.count;
  const input=useMemo(()=>({report,settings:{name,message,coach}}),[report,name,message,coach]);
  const {image,regenerate}=usePreview(input,empty);
  const period=report.type==='year'?report.year:report.first===report.last?report.first:
    report.first.slice(0,10)+'至'+report.last.slice(0,10);
  const multi=report.type==='body' && report.pageCount>1;
  const suffix=multi?'-第'+(report.page+1)+'张':'';
  const filename=['练记',demo?'示例':name.trim()||'我',title,period+suffix].join('-').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_')+'.png';
  const options=[...readings].reverse();
  const selectedIndex=scope.startsWith('record:')?readings.findIndex(r=>r.id===scope.slice(7)):-1;
  const selected=readings[selectedIndex];
  const stats=report.type==='year'?report.count+' 次训练 · '+report.days+' 天 · '+report.measureCount+' 次体测':
    report.count+' 次体测';
  const hasData=annual?years.length>0:readings.length>0;
  const annualOptions=years.includes(currentYear)?years:[currentYear,...years];
  return <Modal title={annual?title:'身体数据图片'} className="report-dialog" onClose={onClose}>
    <div className="report-scroll">
      <div className="report-controls">
        <div className="report-fields">
          <label>{annual?'报告年份':'体测范围'}
            <select aria-label={annual?'报告年份':'体测范围'} value={scope} onChange={e=>{setScope(e.target.value);setCompare('previous');setDetailPage(0);}}>
              {annual?annualOptions.map(year=><option key={year} value={year}>{year} 年</option>):<>
                <option value="all">全部体测</option>
                <option value="page">当前筛选范围</option>
                {!!years.length&&<optgroup label="按年份">{years.map(year=><option key={year} value={year}>{year} 年</option>)}</optgroup>}
                {!!options.length&&<optgroup label="单次体测">{options.map((row,i)=>{
                  const sameDay=options[i-1]?.date===row.date || options[i+1]?.date===row.date;
                  return <option key={row.id} value={'record:'+row.id}>{row.date}{sameDay?' #'+(options.length-i):''}</option>;
                })}</optgroup>}
              </>}
            </select>
          </label>
          <label>报告称呼<input aria-label="报告称呼" maxLength={30} autoComplete="off" value={name} placeholder="我" onChange={e=>setName(e.target.value)}/></label>
        </div>
        {!annual&&scope==='page'&&<p className="report-range">{describeDateRange(range)}</p>}
        {selected&&<p className="report-range">第 {selectedIndex+1} 次体测 · {selected.data.measuredTime&&selected.data.measuredTime+' · '}{selected.data.weight} kg</p>}
        {multi&&<label className="report-pages">共 {report.pageCount} 张图片，请逐张下载
          <select aria-label="选择下载图片" value={report.page} onChange={e=>setDetailPage(Number(e.target.value))}>
            {Array.from({length:report.pageCount},(_,i)=><option key={i} value={i}>
              第 {i+1} 张 · {i===0?'趋势与':''}第 {i*BODY_ROWS_PER_IMAGE+1}–{Math.min((i+1)*BODY_ROWS_PER_IMAGE,report.count)} 次体测
            </option>)}
          </select>
        </label>}
        {annual&&!empty&&<details className="report-more">
          <summary>对比年份与教练寄语</summary>
          <label>对比年份<select value={compare} aria-label="对比年份" onChange={e=>setCompare(e.target.value)}>
            <option value="previous">上一年（{Number(scope)-1} 年）</option>
            {years.filter(y=>y<scope && Number(y)!==Number(scope)-1).map(y=><option key={y} value={y}>{y} 年</option>)}
            <option value="">不对比</option>
          </select></label>
          <label>教练寄语<textarea maxLength={450} rows={3} value={message} onChange={e=>setMessage(e.target.value)} placeholder="留空时，练记会根据这一年的记录生成寄语"/></label>
          <label>署名<input value={coach} onChange={e=>setCoach(e.target.value)} maxLength={20} placeholder="选填，随教练寄语显示"/></label>
        </details>}
      </div>
      {empty?<div className="report-placeholder">
        <h3>{annual?scope+' 年暂无记录':'所选范围内暂无体测'}</h3>
        <p>{hasData?'选择其他'+(annual?'年份':'范围')+'即可生成图片。':annual?'记录训练或体测后，就可以回顾这一年。':'添加一次体测，就可以生成身体数据图片。'}</p>
        {hasData?<button className="button secondary" onClick={()=>setScope(annual?years[0]:'all')}>{annual?'查看 '+years[0]+' 年':'查看全部体测'}</button>:
          <button className="button primary" onClick={onAdd}>{annual?'记录训练':'记录身体数据'}</button>}
      </div>:image?.error?<div className="report-placeholder" role="alert">
        <p>{image.error}</p><button className="button secondary" onClick={regenerate}>重新生成</button>
      </div>:<div className="report-preview" aria-busy={!image}>
        <p className="report-stats" role="status">{demo?'示例数据 · ':''}{stats}</p>
        {image?<img src={image.url} alt={(name.trim()||'我')+'的'+title+'长图'} aria-describedby="report-description"/>:
          <div className="report-pending" role="status">正在生成预览…</div>}
        <span className="sr-only" id="report-description">{image?.alt}</span>
      </div>}
    </div>
    {!empty&&<div className="modal-footer report-actions">
      <span>也可长按图片保存</span>
      {image?.url?<a className="button primary" href={image.url} download={filename}>下载{title}图片</a>:
        <button type="button" className="button primary" disabled>下载{title}图片</button>}
    </div>}
  </Modal>;
}
