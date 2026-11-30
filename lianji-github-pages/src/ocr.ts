import {preparePixels,prepareTitlePixels} from './image-processing.mjs';
import {refineExerciseTitles,titleCrop,titleRefinementLines} from './exercise-recognition';
export type Box={x0:number;y0:number;x1:number;y1:number};
export type OcrWord={text:string;confidence:number;bbox:Box};
export type OcrLine=OcrWord & {words:OcrWord[]};
export type OcrResult={text:string;confidence:number;lines:OcrLine[];width:number;height:number;warnings?:string[]};
declare const __OCR_WORKER__:string;
export class LocalOcr {
  worker:Worker; url:string; next=0; stopped=false;
  pending=new Map<string,{resolve:(data:any)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
  constructor(private progress:(text:string)=>void){
    this.url=URL.createObjectURL(new Blob([__OCR_WORKER__],{type:'text/javascript'}));
    this.worker=new Worker(this.url);
    this.worker.onmessage=({data})=>{
      if(this.stopped)return;
      if(data.status==='progress'){
        const label=data.data.status==='recognizing text'?'识别文字':'准备本地识别';
        this.progress(`${label} · ${Math.round((data.data.progress||0)*100)}%`);return;
      }
      const p=this.pending.get(data.jobId);if(!p)return;
      clearTimeout(p.timer);this.pending.delete(data.jobId);
      if(data.status==='resolve')p.resolve(data.data);else p.reject(new Error('图片识别失败，请使用清晰原图或手动填写。'));
    };
    this.worker.onerror=()=>this.stop(new Error('无法启动本地识别，请用最新版 Chrome、Edge 或 Safari 打开，或手动填写。'));
  }
  job(action:string,payload:any):Promise<any>{
    if(this.stopped)return Promise.reject(new Error('识别已取消'));
    const jobId=String(++this.next);
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>this.stop(new Error('识别超时，请换一张较小的清晰图片或手动填写。')),180000);this.pending.set(jobId,{resolve,reject,timer});this.worker.postMessage({workerId:'local',jobId,action,payload});});
  }
  async init(){
    await this.job('load',{options:{lstmOnly:true,logging:false}});
    await this.job('loadLanguage',{langs:'chi_sim+eng',options:{cacheMethod:'none',gzip:true,lstmOnly:true}});
    await this.job('initialize',{langs:'chi_sim+eng',oem:1,config:{}});
    await this.job('setParameters',{params:{tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'}});
  }
  async recognize(file:File):Promise<{ocr:OcrResult;thumbnail:string;fingerprint:string}>{
    const raw=await file.arrayBuffer();
    if(!crypto.subtle)throw new Error('此浏览器不支持本地文件校验，请使用最新版浏览器打开。');
    const digest=await crypto.subtle.digest('SHA-256',raw);
    const fingerprint=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
    const bitmap=await createImageBitmap(file);
    try{
      if(bitmap.width*bitmap.height>25e6)throw new Error('图片超过 2500 万像素，请先裁剪。');
      const width=Math.max(1200,Math.min(1600,bitmap.width)),height=Math.round(bitmap.height*width/bitmap.width);
      if(width*height>15e6)throw new Error('长图过长，请按一份报告一张图分开上传。');
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(bitmap,0,0,width,height);
      const pixels=ctx.getImageData(0,0,width,height);preparePixels(pixels.data,width,height);ctx.putImageData(pixels,0,0);
      const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('图片读取失败')),'image/png'));
      const result=await this.job('recognize',{image:new Uint8Array(await png.arrayBuffer()),options:{},output:{text:true,blocks:true}});
      // Small low-contrast dates at the bottom often need a separate pass.
      if(!/20\d{2}[年/.\-]\d{1,2}[月/.\-]\d{1,2}(?!\d)/.test(result.text.replace(/\s/g,''))){
        const crop=document.createElement('canvas');crop.width=width;const offset=Math.floor(height*.94);crop.height=height-offset;
        const c=crop.getContext('2d',{willReadFrequently:true})!;c.drawImage(canvas,0,offset,width,crop.height,0,0,width,crop.height);
        const image=c.getImageData(0,0,width,crop.height),hist=new Array(256).fill(0);for(let i=0;i<image.data.length;i+=4)hist[image.data[i]]++;
        const count=width*crop.height;let accum=0,low=0,high=255;for(let i=0;i<256;i++){accum+=hist[i];if(accum<count*.01)low=i;if(accum<count*.99)high=i;}
        if(high>low)for(let i=0;i<image.data.length;i+=4){const v=Math.max(0,Math.min(255,(image.data[i]-low)*255/(high-low)));image.data[i]=image.data[i+1]=image.data[i+2]=v;}c.putImageData(image,0,0);
        const bytes=await new Promise<Blob>((resolve,reject)=>crop.toBlob(b=>b?resolve(b):reject(new Error('图片读取失败')),'image/png'));
        const footer=await this.job('recognize',{image:new Uint8Array(await bytes.arrayBuffer()),options:{},output:{text:true,blocks:true}});
        result.text+='\n'+footer.text;
        // Append only text: footer coordinates are not used as training data.
      }
      const ratio=Math.min(1,300/bitmap.width,1200/bitmap.height);canvas.width=Math.round(bitmap.width*ratio);canvas.height=Math.round(bitmap.height*ratio);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const thumbnail=canvas.toDataURL('image/jpeg',.65);
      const lines=(result.blocks||[]).flatMap((b:any)=>b.paragraphs||[]).flatMap((p:any)=>p.lines||[]).map((l:any)=>({text:l.text,confidence:l.confidence,bbox:l.bbox,words:l.words.map((w:any)=>({text:w.text,confidence:w.confidence,bbox:w.bbox}))}));
      const ocr:OcrResult={text:result.text,confidence:result.confidence,lines,width,height};
      if(titleRefinementLines(ocr).length){
        this.progress('复核动作标题…');
        await this.job('setParameters',{params:{tessedit_pageseg_mode:'7'}});
        try{await refineExerciseTitles(ocr,async line=>{
          const region=titleCrop(line,width,bitmap.width,bitmap.height);
          const crop=document.createElement('canvas');crop.width=region.width;crop.height=region.height;
          const c=crop.getContext('2d',{willReadFrequently:true})!;c.drawImage(bitmap,region.left,region.top,region.width,region.height,0,0,region.width,region.height);
          const pixels=c.getImageData(0,0,region.width,region.height);prepareTitlePixels(pixels.data,region.width,region.height);c.putImageData(pixels,0,0);
          const enlarged=document.createElement('canvas');enlarged.width=region.width*4;enlarged.height=region.height*4;
          const e=enlarged.getContext('2d')!;e.imageSmoothingQuality='high';e.drawImage(crop,0,0,enlarged.width,enlarged.height);
          const blob=await new Promise<Blob>((resolve,reject)=>enlarged.toBlob(b=>b?resolve(b):reject(new Error('标题图片读取失败')),'image/png'));
          return this.job('recognize',{image:new Uint8Array(await blob.arrayBuffer()),options:{},output:{text:true,blocks:true}});
        });}finally{await this.job('setParameters',{params:{tessedit_pageseg_mode:'11'}});}
      }
      return {ocr,thumbnail,fingerprint};
    }finally{bitmap.close();}
  }
  stop(error=new Error('识别已取消')){this.stopped=true;this.worker.terminate();URL.revokeObjectURL(this.url);for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}this.pending.clear();}
}
