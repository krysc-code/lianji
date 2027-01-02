import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {Modal} from './dialog';

export type PngImage={blob:Blob;url:string};
type ImageProps={image:PngImage;filename:string;alt:string};
type Sharing=Pick<Navigator,'share'|'canShare'>;
type PhotoShare=()=>Promise<'handed-off'|'cancelled'|'fallback'>;

// Only send the PNG. Text or a URL alongside it can change the actions offered by the OS.
export function preparePhotoShare(blob:Blob,filename:string,nav:Sharing):PhotoShare|null {
  if(typeof nav.share!=='function'||typeof nav.canShare!=='function'||typeof File!=='function')return null;
  try {
    const data={files:[new File([blob],filename,{type:'image/png'})]};
    if(!nav.canShare(data))return null;
    return async()=>{
      try {
        // Must run in the original tap, before any asynchronous work.
        await nav.share(data);
        return 'handed-off';
      } catch(error) {
        return (error as {name?:string}|null)?.name==='AbortError'?'cancelled':'fallback';
      }
    };
  } catch {return null;}
}

const touchQuery='(pointer: coarse), (max-width: 760px)';
function mobileScreen() {
  return window.matchMedia?.(touchQuery)?.matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Macintosh/i.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
}
function subscribeScreen(update:()=>void) {
  const screen=window.matchMedia?.(touchQuery);
  screen?.addEventListener?.('change',update);
  return ()=>screen?.removeEventListener?.('change',update);
}

function OriginalImage({image,filename,alt,hint,onClose}:ImageProps & {hint:string;onClose:()=>void}) {
  const [src,setSrc]=useState('');
  useEffect(()=>{
    // Embedded browsers can lose access to blob URLs in their long-press menus.
    // Only make a self-contained copy on demand, and release it when this view closes.
    const reader=new FileReader();
    reader.onload=()=>setSrc(typeof reader.result==='string'?reader.result:image.url);
    reader.onerror=()=>setSrc(image.url);
    reader.readAsDataURL(image.blob);
    return ()=>reader.abort();
  },[image]);
  return <Modal title="长按图片保存到相册" subtitle={hint} className="photo-original" onClose={onClose}>
    <div className="photo-scroll">
      {src?<img src={src} alt={alt+'原图'} onError={()=>setSrc(image.url)}/>:<p role="status">正在准备原图…</p>}
    </div>
    <div className="modal-footer photo-actions">
      <a className="text-button photo-file" href={image.url} download={filename}>另存为文件</a>
      <button type="button" className="button secondary" onClick={onClose}>返回预览</button>
    </div>
  </Modal>;
}

function PhoneSave({image,filename,alt}:ImageProps) {
  const share=useMemo(()=>preparePhotoShare(image.blob,filename,navigator),[image.blob,filename]);
  const [original,setOriginal]=useState(false);
  const [busy,setBusy]=useState(false);
  const inFlight=useRef(false);
  const wechat=/MicroMessenger/i.test(navigator.userAgent);
  const ios=/iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);
  const hint=wechat?'长按图片，在微信菜单中选择「保存图片」。':
    ios?'长按图片，选择「存储到照片」或「存储图像」。':'长按图片，选择「保存图片」或「保存到相册」。';
  async function save() {
    if(!share){setOriginal(true);return;}
    if(inFlight.current)return;
    inFlight.current=true;
    setBusy(true);
    const result=await share();
    inFlight.current=false;
    setBusy(false);
    // Closing the share sheet is not an error. Never auto-download or claim a save.
    if(result==='fallback')setOriginal(true);
  }
  return <>
    <div className="modal-footer photo-actions">
      <p>{share?(ios?'在系统菜单中选「存储图像」，也可长按原图保存。':'在系统菜单中选择相册，或长按原图保存。'):hint}</p>
      {share&&<button type="button" className="button secondary" onClick={()=>setOriginal(true)}>查看原图</button>}
      <button type="button" className="button primary" onClick={save} disabled={busy}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.7"/><path d="m3 17 5-4 3 2 5-5 5 5"/>
        </svg>
        {busy?'正在打开菜单…':'保存到相册'}
      </button>
    </div>
    {original&&<OriginalImage image={image} filename={filename} alt={alt} hint={hint} onClose={()=>setOriginal(false)}/>}
  </>;
}

type Props=Omit<ImageProps,'image'> & {image:PngImage|null;downloadLabel:string};
export function ImageSaveActions({image,filename,alt,downloadLabel}:Props) {
  const mobile=useSyncExternalStore(subscribeScreen,mobileScreen,()=>false);
  if(mobile&&image)return <PhoneSave key={image.url} image={image} filename={filename} alt={alt}/>;
  return <div className="modal-footer photo-actions">
    {image?<a className="button primary" href={image.url} download={filename}>{downloadLabel}</a>:
      <button type="button" className="button primary" disabled>{mobile?'保存到相册':downloadLabel}</button>}
  </div>;
}
