import {Buffer} from 'buffer/';
globalThis.Buffer=Buffer;
/* Tesseract runs inside a local Blob worker. Models are bundled with the page. */
import engine from 'tesseract.js/src/worker-script/index.js';
import gunzip from 'tesseract.js/src/worker-script/browser/gunzip.js';
const languages = __OCR_LANGUAGES__;
engine.setAdapter({getCore: async () => options => globalThis.TesseractCore({...options,wasmBinary:Uint8Array.from(atob(__OCR_WASM__),c=>c.charCodeAt(0))}), gunzip,
  fetch:()=>{throw new Error('本地识别不允许联网');},
  readCache:async()=>{throw new Error('No cache');}, writeCache:async()=>{}, deleteCache:async()=>{}});
globalThis.addEventListener('message', ({data})=>{
  if(data.action==='loadLanguage') data.payload.langs=['chi_sim','eng'].map(code=>({code,data:Uint8Array.from(atob(languages[code]),c=>c.charCodeAt(0))}));
  engine.dispatchHandlers(data, message=>globalThis.postMessage(message));
});
