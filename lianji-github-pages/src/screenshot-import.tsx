import {useEffect,useRef,useState} from 'react';
import type {FitnessRecord,RecordInput} from './lib/fitness';
import {number} from './lib/fitness';
import {LocalOcr} from './ocr';
import {blankDraft,bodyFields,checkDraft,parseScreenshot,volumeCheck} from './import-parser';
import type {Draft} from './import-parser';
type Item={id:string;file:File;url:string;status:'queued'|'reading'|'review'|'saved'|'failed';message:string;draft:Draft;fingerprint:string;thumbnail?:string;confirmed:boolean;ack:boolean;reason:string;engine:'tesseract-local-v1'|'manual-text'};
export function ScreenshotImport({profileName,records,today,onSave,onClose}:{profileName:string;records:FitnessRecord[];today:string;onSave:(input:RecordInput)=>Promise<void>;onClose:()=>void}){
 const [items,setItems]=useState<Item[]>([]),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false),[zoom,setZoom]=useState(false);
 const ref=useRef<HTMLDialogElement>(null),engine=useRef<LocalOcr|null>(null),urls=useRef<string[]>([]),alive=useRef(true),run=useRef(0);
 useEffect(()=>{const prev=document.activeElement as HTMLElement;ref.current?.showModal();const before=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{alive.current=false;engine.current?.stop();urls.current.forEach(URL.revokeObjectURL);document.body.style.overflow=before;prev?.focus();};},[]);
 const update=(id:string,patch:Partial<Item>)=>setItems(old=>old.map(i=>i.id===id?{...i,...patch}:i));
 const close=()=>{if(saving)return;if(items.some(i=>i.status!=='saved')&&!window.confirm('尚有未保存的识别草稿，关闭后需要重新上传。确定关闭吗？'))return;onClose();};
 async function add(files:FileList|File[]|null){
  if(!files||busy||saving)return;setError('');const all=Array.from(files);
  if(items.length+all.length>10){setError('一次最多校验 10 张图片，请先完成当前批次。');return;}
  if(all.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>20*1024*1024)){setError('请选择 JPG、PNG 或 WebP 图片，每张不超过 20 MB。');return;}
  const added=all.map((file,i)=>{const url=URL.createObjectURL(file);urls.current.push(url);return {id:`image-${Date.now()}-${i}`,file,url,status:'queued' as const,message:'等待识别',draft:blankDraft(),fingerprint:'',confirmed:false,ack:false,reason:'',engine:'tesseract-local-v1' as const};});
  setItems(old=>[...old,...added]);if(!selected)setSelected(added[0]?.id||'');setBusy(true);const token=++run.current;
  let active='';
  try{
   engine.current?.stop();const worker=new LocalOcr(message=>{if(active&&alive.current&&run.current===token)update(active,{message});});engine.current=worker;
   if(added[0]){active=added[0].id;update(active,{status:'reading',message:'准备本地识别…'});}await worker.init();
   for(const item of added){if(!alive.current||run.current!==token)break;active=item.id;update(active,{status:'reading',message:'读取图片…'});
    try{const result=await worker.recognize(item.file);if(alive.current&&run.current===token)update(item.id,{status:'review',message:'等待人工核对',draft:parseScreenshot(result.ocr),fingerprint:result.fingerprint,thumbnail:result.thumbnail});}
    catch(e){if(alive.current&&run.current===token)update(item.id,{status:'failed',message:e instanceof Error?e.message:'识别失败'});}
   }
  }catch(e){if(alive.current&&run.current===token)setItems(old=>old.map(i=>added.some(a=>a.id===i.id)&&['queued','reading'].includes(i.status)?{...i,status:'failed',message:e instanceof Error?e.message:'本地识别启动失败，可手动填写'}:i));}
  finally{if(run.current===token){engine.current?.stop();engine.current=null;if(alive.current)setBusy(false);}}
 }
 const cancel=()=>{++run.current;engine.current?.stop();engine.current=null;setBusy(false);setItems(old=>old.map(i=>['queued','reading'].includes(i.status)?{...i,status:'failed',message:'识别已取消，可对照图片手动填写'}:i));};
 const item=items.find(i=>i.id===selected),d=item?.draft;
 const change=(patch:Partial<Draft>)=>{if(item&&d){update(item.id,{draft:{...d,...patch},confirmed:false,ack:false});setError('');}};
 const check=d&&item?checkDraft(d,records,item.fingerprint,today):null;
 const v=d?volumeCheck(d):null;
 async function save(){
  if(!item||!d||saving)return;setError('');const latest=checkDraft(d,records,item.fingerprint,today);
  if(latest.errors.length){setError('请先修改校验未通过的字段。');return;}
  if(!item.confirmed||(latest.warnings.length&&!item.ack)){setError('请完成原图核对，并确认提示项。');return;}
  if(d.kind==='strength'&&v?.status==='mismatch'&&!item.reason.trim()){setError('请填写容量差异的原因，或修正组数后再保存。');return;}
  setSaving(true);
  try{const input=latest.input; if(item.reason.trim())input.data.note=[input.data.note,`容量差异说明：${item.reason.trim()}`].filter(Boolean).join('\n');
   input.source={fileName:item.file.name.slice(0,250),fingerprint:item.fingerprint,importedAt:new Date().toISOString(),originalText:d.raw.slice(0,30000),reportedVolume:d.kind==='strength'&&d.reportedVolume.trim()?Number(d.reportedVolume):null,reportedVolumeDecimals:Math.min(4,d.reportedVolume.split('.')[1]?.length||0),reviewStatus:'confirmed',acknowledged:latest.warnings.map(s=>s.slice(0,100)),thumbnail:item.thumbnail,engine:item.engine,confidence:Math.max(0,Math.min(100,d.confidence))};
   await onSave(input);update(item.id,{status:'saved',message:'已确认入库'});
  }catch(e){setError(e instanceof Error?e.message:'保存失败，草稿已保留。');}finally{setSaving(false);}
 }
 const exChange=(i:number,patch:Partial<Draft['exercises'][number]>)=>change({exercises:d!.exercises.map((e,n)=>n===i?{...e,...patch}:e)});
 const input=(label:string,key:keyof Draft,type='text')=><label>{label}<input type={type} value={String(d?.[key]??'')} onChange={e=>change({[key]:e.target.value})} {...(type==='number'?{step:'any'}:{})}/></label>;
 return <dialog ref={ref} className="import-modal" aria-labelledby="import-title" onCancel={e=>{e.preventDefault();close();}}>
  <header className="import-header"><div><span className="import-eyebrow">图片录入</span><h2 id="import-title">把截图变成记录</h2><p>当前用户：{profileName}。核对后，记录将存入此用户。</p></div><button className="icon-button" aria-label="关闭图片录入" onClick={close}>✕</button></header>
  <div className="import-toolbar"><label className={`button primary file-button ${busy?'disabled':''}`}>选择截图<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||saving} onChange={e=>{void add(e.target.files);e.target.value='';}}/></label><span>JPG / PNG / WebP · 每张 ≤20 MB<br/>在本机识别，无需登录，图片不会发送到服务器。</span>{busy&&<button className="text-button" onClick={cancel}>取消识别</button>}</div>
  {!items.length?<div className="import-empty" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void add(e.dataTransfer.files);}}><div className="scan-art" aria-hidden="true"><span>55.4 <small>kg</small></span><i/><span>22.7 <small>kg × 12</small></span></div><h3>拖入体测报告或训练截图</h3><p>支持身体成分卡片、逐组训练明细。每张图片对应一条记录。<br/>请保留完整日期和全部组数；模糊或缺失的内容可手动补充。</p><div className="import-steps"><span>1 上传图片</span><span>2 核对数值</span><span>3 确认入库</span></div></div>:<>
   <div className="image-queue" aria-label="待校验图片">{items.map((i,n)=><button key={i.id} className={i.id===selected?'selected':''} onClick={()=>{setSelected(i.id);setZoom(false);setError('');}}><span>{n+1}. {i.file.name}</span><small>{i.status==='saved'?'✓ 已入库':i.status==='reading'?i.message:i.status==='failed'?'需手动填写':i.status==='queued'?'等待识别':'待核对'}</small></button>)}</div>
   {item&&d&&<div className="review-layout"><section className="image-evidence"><div className="evidence-heading"><h3>原始截图</h3><button className="text-button" onClick={()=>setZoom(!zoom)}>{zoom?'适应宽度':'放大查看'}</button></div><div className={`source-image ${zoom?'zoomed':''}`}><img src={item.url} alt="当前待录入的原始报告"/></div><p>数值以原图为准；涨跌幅不会作为本次测量值。</p></section><section className="review-form" aria-label="识别结果校验">
    {['queued','reading'].includes(item.status)?<div className="ocr-loading" role="status"><span className="scan-spinner"/><h3>{item.message}</h3><p>长图可能需要一些时间。识别结束前不会保存任何记录。</p></div>:item.status==='saved'?<div className="import-success"><strong>✓ 这条记录已入库</strong><p>{d.date} · {d.kind==='body'?'身体测量':d.title}</p><p>可以继续核对其他截图，或关闭窗口查看记录。</p></div>:<>
    {item.status==='failed'&&<div className="form-error" role="alert">{item.message}。你仍可对照原图手动填写。</div>}
    <div className="review-heading"><h3>核对识别结果</h3><span>全部字段可修改</span></div><p className="form-hint">OCR 可能误读小数点、名称或漏掉一组。请逐项与原图核对。</p>
    <fieldset disabled={saving}><div className="review-grid"><label>记录类型<select value={d.kind} onChange={e=>change({kind:e.target.value as Draft['kind']})}><option value="strength">力量训练</option><option value="body">身体数据</option></select></label><label>日期 · 必填<input type="date" min="2000-01-01" max={today} value={d.date} onChange={e=>change({date:e.target.value})}/></label></div>
    <label className="review-note record-note-field">本次备注 <span>选填</span><textarea aria-label="本次备注" rows={3} maxLength={700} placeholder="记录今天的状态、训练感受，或下次想调整的地方" value={d.note} onChange={e=>change({note:e.target.value})}/></label>
    {d.kind==='body'?<><div className="review-grid body-field-grid">{bodyFields.map(([key,label,unit])=><label key={key}>{label} {unit&&<span>/ {unit}</span>}<input type="number" step="any" placeholder={key==='weight'?'必填':'未识别 / 未提供'} value={d.metrics[key]||''} onChange={e=>change({metrics:{...d.metrics,[key]:e.target.value}})}/></label>)}</div><div className="review-grid">{input('测量时间（选填）','measuredTime','time')}{input('报告体型标签（原文）','bodyType')}</div><p className="form-hint">体脂肪、骨骼肌与身体水分按 kg 保存，体脂率按 % 保存。“身体年龄”为设备报告值。</p></>:<>
    <div className="review-grid">{input('训练名称 · 必填','title')}{input('时长 / 分钟（默认 60）','duration','number')}{input('报告总容量 / kg（可留空）','reportedVolume','number')}{input('强度 / 10（可留空）','intensity','number')}{input('状态 / 10（可留空）','condition','number')}</div>
    <div className={`volume-check ${v?.status==='mismatch'?'warning':''}`}><span>逐组计算容量</span><strong>{number(v?.calculated||0,2)} <small>kg</small></strong><p>{v?.status==='match'?'✓ 与报告一致':v?.status==='rounded'?`✓ 按报告精度取整后相符（原始差额 ${number(Math.abs(v.difference),2)} kg）`:v?.status==='missing'?'报告容量尚未填写':'与报告不一致，请检查每一组数据。'}</p></div>
    <div className="review-heading"><h3>动作与组数</h3><span>{d.exercises.length} 个动作 · {d.exercises.reduce((s,e)=>s+e.sets.length,0)} 组</span></div>
    {d.exercises.map((ex,i)=><div className="review-exercise" key={i}><div className="review-exercise-title"><input aria-label={`动作 ${i+1} 名称`} placeholder="动作名称" maxLength={80} value={ex.name} onChange={e=>exChange(i,{name:e.target.value})}/><button className="text-button danger" onClick={()=>change({exercises:d.exercises.filter((_,n)=>n!==i)})}>移除</button></div><label className="exercise-note-field">动作备注 <span>选填</span><textarea aria-label={`动作 ${i+1} 备注`} rows={2} placeholder="例如：单侧分别进行、一个深蹲加一个弓步蹲算一次" maxLength={500} value={ex.note} onChange={e=>exChange(i,{note:e.target.value})}/></label><div className="review-set-label"><span>组</span><span>重量 / kg</span><span>次数</span><span/></div>{ex.sets.map((s,j)=><div className="review-set" key={j}><span>{j+1}</span><input aria-label={`动作 ${i+1} 第 ${j+1} 组重量`} type="number" min="0" step="any" value={s.weight} onChange={e=>exChange(i,{sets:ex.sets.map((v,n)=>n===j?{...v,weight:e.target.value}:v)})}/><input aria-label={`动作 ${i+1} 第 ${j+1} 组次数`} type="number" min="1" step="1" value={s.reps} onChange={e=>exChange(i,{sets:ex.sets.map((v,n)=>n===j?{...v,reps:e.target.value}:v)})}/><button className="icon-button" aria-label={`删除动作 ${i+1} 第 ${j+1} 组`} onClick={()=>exChange(i,{sets:ex.sets.filter((_,n)=>n!==j)})}>×</button></div>)}<button className="text-button" disabled={ex.sets.length>=50} onClick={()=>exChange(i,{sets:[...ex.sets,{weight:'',reps:''}]})}>＋ 添加一组</button></div>)}<button className="button secondary full" disabled={d.exercises.length>=30} onClick={()=>change({exercises:[...d.exercises,{name:'',note:'',sets:[{weight:'',reps:''}]}]})}>＋ 添加动作</button>
    <details className="review-texts" open><summary>教练备注与训练感受</summary>{(['coachNote','memberFeeling','nextTraining'] as const).map((key,i)=><label key={key}>{['教练备注（原文）','会员感受（原文）','下节课预告'][i]}<textarea rows={3} maxLength={key==='nextTraining'?1000:2000} value={d[key]} onChange={e=>change({[key]:e.target.value})}/></label>)}<p className="form-hint">按原图保留，不把教练判断转换成系统结论。</p></details></>}

    <details className="ocr-evidence"><summary>查看 / 修正识别原文</summary><p>直接修改上方字段即可。重新解析原文会覆盖上方尚未保存的修改。</p><textarea aria-label="识别原文" rows={9} maxLength={30000} value={d.raw} onChange={e=>change({raw:e.target.value})}/><button className="button secondary" onClick={()=>{if(window.confirm('重新解析会覆盖当前字段修改，继续吗？')){change(parseScreenshot({text:d.raw,confidence:0,lines:[],width:100,height:Math.max(100,d.raw.split('\n').length*30)}));update(item.id,{engine:'manual-text'});}}}>重新解析文字</button></details>
    {check?.errors.length? <div className="form-error review-errors" role="alert"><strong>尚不能保存</strong><ul>{check.errors.slice(0,8).map((msg,i)=><li key={i}>{msg}</li>)}</ul></div>:<div className="validation-ok">✓ 日期与字段格式校验通过</div>}
    {!!check?.warnings.length&&<div className="review-warnings"><strong>需要你核对</strong><ul>{check.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>{d.kind==='strength'&&v?.status==='mismatch'&&<label>容量差异说明 · 必填<textarea rows={2} maxLength={200} value={item.reason} onChange={e=>update(item.id,{reason:e.target.value,confirmed:false})} placeholder="例如：原报告计算包含了未列出的热身组；以当前逐组数据入库。"/></label>}<label className="check-label"><input type="checkbox" checked={item.ack} onChange={e=>update(item.id,{ack:e.target.checked})}/><span>我已核对以上提示，保留当前填写内容。</span></label></div>}
    <label className="check-label final-check"><input type="checkbox" checked={item.confirmed} onChange={e=>update(item.id,{confirmed:e.target.checked})}/><span>我已对照原图核对日期、数值和全部组数，确认录入。</span></label>
    <button className="button primary full" disabled={saving||!item.confirmed||!!check?.errors.length||(!!check?.warnings.length&&!item.ack)||(d.kind==='strength'&&v?.status==='mismatch'&&!item.reason.trim())} onClick={()=>void save()}>{saving?'保存中…':'确认并保存这条记录'}</button></fieldset></>}
   </section></div>}
  </>}
  {error&&<div className="form-error import-error" role="alert">{error}</div>}
  <footer className="import-footer"><span>{items.filter(i=>i.status==='saved').length} / {items.length} 条已确认入库</span><button className="button secondary" disabled={saving} onClick={close}>完成并关闭</button></footer>
 </dialog>;
}
