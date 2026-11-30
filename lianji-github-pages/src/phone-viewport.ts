// Keep the editing sheet inside the visible screen when a phone keyboard opens.
export function viewportMetrics(layoutHeight:number,visualHeight:number,offsetTop:number,editing:boolean){
 const height=Math.max(0,Math.round(visualHeight));
 const keyboardOffset=Math.max(0,Math.round(layoutHeight-visualHeight-offsetTop));
 return {height,keyboardOffset,keyboardOpen:editing&&layoutHeight-visualHeight>120};
}
export function installPhoneViewport(){
 const viewport=window.visualViewport,root=document.documentElement;
 let frame=0;
 const update=()=>{
  cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const active=document.activeElement;
   const editing=active instanceof HTMLElement&&(active.matches('input,textarea,select')||active.isContentEditable);
   const metrics=viewportMetrics(window.innerHeight,viewport?.height??window.innerHeight,viewport?.offsetTop??0,editing);
   root.style.setProperty('--phone-visible-height',`${metrics.height}px`);
   root.style.setProperty('--phone-keyboard-offset',`${metrics.keyboardOffset}px`);
   root.toggleAttribute('data-keyboard-open',metrics.keyboardOpen);
  });
 };
 window.addEventListener('resize',update);viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update);update();
 return()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',update);viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update);root.removeAttribute('data-keyboard-open');};
}
