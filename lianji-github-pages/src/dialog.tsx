import {useEffect,useId,useRef,useState} from 'react';
import type {ReactNode,RefObject} from 'react';

let dialogCount=0;
let pageOverflow='';
export function useDialog(ref:RefObject<HTMLDialogElement|null>) {
  useEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const previous=document.activeElement as HTMLElement|null;
    el.showModal();
    if(dialogCount++===0)pageOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{
      el.close();
      dialogCount=Math.max(0,dialogCount-1);
      if(dialogCount===0)document.body.style.overflow=pageOverflow;
      if(previous?.isConnected)previous.focus();
    };
  },[ref]);
}
export function CloseButton({onClose,disabled=false}:{onClose:()=>void;disabled?:boolean}) {
  return <button type="button" className="icon-button dialog-close" aria-label="关闭窗口" disabled={disabled} onClick={onClose}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button>;
}
export function Modal({title,subtitle,children,onClose,busy=false,className=''}:{title:string;subtitle?:string;children:ReactNode;onClose:()=>void;busy?:boolean;className?:string}) {
  const ref=useRef<HTMLDialogElement>(null),titleId=useId();
  useDialog(ref);
  return <dialog className={`modal ${className}`} ref={ref} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><div className="modal-heading"><div><h2 id={titleId}>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><CloseButton onClose={onClose} disabled={busy}/></div>{children}</dialog>;
}
type Prompt={message:string;action:string;title:string};
export function useConfirmDialog() {
  const [prompt,setPrompt]=useState<Prompt|null>(null);
  const resolve=useRef<((accepted:boolean)=>void)|null>(null);
  useEffect(()=>()=>{resolve.current?.(false);resolve.current=null;},[]);
  const settle=(accepted:boolean)=>{const done=resolve.current;resolve.current=null;setPrompt(null);done?.(accepted);};
  const confirm=(message:string,action='放弃并关闭',title='还有未保存的内容')=>{
    if(resolve.current)return Promise.resolve(false);
    return new Promise<boolean>(done=>{resolve.current=done;setPrompt({message,action,title});});
  };
  const confirmation=prompt?<Modal title={prompt.title} className="confirm-dialog" onClose={()=>settle(false)}><div className="confirm-content"><p>{prompt.message}</p></div><div className="modal-footer"><button type="button" className="button secondary" autoFocus onClick={()=>settle(false)}>取消</button><button type="button" className="button danger" onClick={()=>settle(true)}>{prompt.action}</button></div></Modal>:null;
  return {confirm,confirmation};
}
