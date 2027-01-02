import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const dir=await mkdtemp(join(tmpdir(),'lianji-photos-'));
let api;
try {
  const outfile=join(dir,'save.cjs');
  await build({stdin:{contents:[
    "import {createElement} from 'react';",
    "import {renderToStaticMarkup} from 'react-dom/server';",
    "import {ImageSaveActions} from './src/image-save';",
    "export {preparePhotoShare} from './src/image-save';",
    "export const render=props=>renderToStaticMarkup(createElement(ImageSaveActions,props));"
  ].join('\n'),resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'cjs',jsx:'automatic',outfile});
  api=createRequire(import.meta.url)(outfile);
} finally {await rm(dir,{recursive:true,force:true});}

const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const blob=new Blob([bytes],{type:'image/png'});
const filename='练记-示例-身体数据-第2张.png';

test('photo action passes exactly one untampered PNG file to the native sheet during the tap',async()=>{
  for(const label of ['年度总结','身体数据-第2张','进步趋势']) {
    let probed,shared;
    const name='练记-示例-'+label+'.png';
    const save=api.preparePhotoShare(blob,name,{
      canShare(data){probed=data;return true;},
      share(data){shared=data;return Promise.resolve();}
    });
    assert.equal(shared,undefined);
    const outcome=save();
    // An await before the native call could lose the user gesture on mobile.
    assert.equal(shared,probed);
    assert.deepEqual(Object.keys(shared),['files']);
    assert.equal(shared.files.length,1);
    const file=shared.files[0];
    assert.ok(file instanceof File);
    assert.equal(file.name,name);
    assert.equal(file.type,'image/png');
    assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
    assert.equal(await outcome,'handed-off');
  }
});

test('browsers without file sharing use the original image instead of invoking text sharing',()=>{
  let calls=0;
  const share=()=>{calls++;};
  for(const nav of [{},{share},{canShare:()=>true},{share,canShare:()=>false},{share,canShare:()=>{throw new TypeError();}}]){
    assert.equal(api.preparePhotoShare(blob,filename,nav),null);
  }
  assert.equal(calls,0);
});

test('cancelling stays in preview while blocked sharing offers manual photo saving',async()=>{
  for(const [name,expected] of [['AbortError','cancelled'],['NotAllowedError','fallback'],['DataError','fallback']]){
    const save=api.preparePhotoShare(blob,filename,{canShare:()=>true,share:()=>Promise.reject(new DOMException('test',name))});
    assert.equal(await save(),expected);
  }
  const syncError=api.preparePhotoShare(blob,filename,{canShare:()=>true,share:()=>{throw new TypeError();}});
  assert.equal(await syncError(),'fallback');
});

test('file download keeps the original filename on desktop and is disabled until the preview is ready',()=>{
  const props={filename,alt:'体测长图',downloadLabel:'下载身体数据图片'};
  const pending=api.render({...props,image:null});
  assert.match(pending,/disabled/);
  assert.doesNotMatch(pending,/href=/);
  const html=api.render({...props,image:{url:'blob:preview',blob}});
  assert.ok(html.includes('download="'+filename+'"'));
  assert.match(html,/href="blob:preview"/);
});
