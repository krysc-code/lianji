import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as XLSX from 'xlsx';

const dir = await mkdtemp(join(tmpdir(), 'lianji-excel-'));
let api;
try {
  await build({entryPoints:[new URL('../src/excel-parser.ts', import.meta.url).pathname], bundle:true, platform:'node', format:'esm', outfile:join(dir,'parser.mjs')});
  api = await import(pathToFileURL(join(dir,'parser.mjs')).href);
} finally { await rm(dir, {recursive:true,force:true}); }
const {parseExcel, workbookRows, analyzeExcel, saveExcelImport, actionKey} = api;
const TODAY = '2026-12-02';
const columns = ['日期','课程名称','动作名称','训练部位','总组数','组次','重量(kg)','次数','握法/备注'];
const detail = (group = 1, extra = {}) => ['2026–08–08','测试课程','站姿钢线面拉','肩',4,group,13.5,12,'新重量'].map((v,i) => i in extra ? extra[i] : v);
const book = (...sheets) => {const b = XLSX.utils.book_new(); sheets.forEach((rows,i) => XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), `训练${i+1}`));return b;};
const bytes = (b, type = 'xlsx') => {const data = XLSX.write(b,{type:'array',bookType:type});return data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);};
const analyze = (rows, existing=[]) => analyzeExcel(rows,existing,'训练.xlsx',TODAY);
const normal = () => parseExcel(bytes(book([columns,...[1,2,3,4].map(n=>detail(n))])),'训练.xlsx');
const record = (input, id='record-one') => ({...input,id,createdAt:'2026-09-01T00:00:00Z',updatedAt:'2026-09-01T00:00:00Z'});

test('XLSX groups actual rows once, preserves decimal weights and remarks, defaults to 60 minutes', () => {
  const a = analyze(normal().rows);
  assert.deepEqual(a.errors,[]); assert.deepEqual(a.warnings,[]);
  assert.equal(a.inputs.length,1);assert.equal(a.actions,1);assert.equal(a.sets,4);
  assert.equal(a.inputs[0].date,'2026-08-08');assert.equal(a.inputs[0].data.duration,60);
  assert.equal(a.inputs[0].data.exercises[0].sets[0].weight,13.5);
  assert.match(a.inputs[0].data.exercises[0].note,/肩/);assert.match(a.inputs[0].data.exercises[0].note,/新重量/);
});
test('legacy XLS and UTF-8/UTF-16 CSV preserve Chinese names and date fields', () => {
  const rows=[columns,detail(1,{4:1,2:'臀推'})];
  for (const type of ['xlsx','xls']) assert.equal(analyze(parseExcel(bytes(book(rows),type),`file.${type}`).rows).inputs[0].data.exercises[0].name,'臀推');
  const csv='\uFEFF'+rows.map(r=>r.join(',')).join('\r\n');
  for (const encoding of ['utf8','utf16le']) {const data=Buffer.from(csv,encoding);assert.equal(analyze(parseExcel(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'file.csv').rows).sets,1);}
});
test('merged metadata and Excel serial dates are expanded only for metadata fields', () => {
  const b=book([columns,detail(1,{0:46242}),[null,null,null,null,null,2,13.5,12,''],[null,null,null,null,null,3,13.5,12,''],[null,null,null,null,null,4,13.5,12,'']]);
  const ws=b.Sheets['训练1'];ws['!merges']=[0,1,2,3,4].map(c=>({s:{r:1,c},e:{r:4,c}}));ws.A3={t:'z'};
  const rows=workbookRows(b).rows;const a=analyze(rows);
  assert.deepEqual(a.errors,[]);assert.equal(a.sets,4);assert.equal(new Set(rows.map(r=>r.date)).size,1);
  const b1904=book([columns,detail(1,{0:44780,4:1})]);b1904.Workbook={WBProps:{date1904:true}};
  assert.equal(workbookRows(b1904).rows[0].date,rows[0].date);
  ws.F3={t:'z'};assert.match(analyze(workbookRows(b).rows).errors[0].message,/数字/);
});
test('reordered header aliases, title lines, repeated headers and visible worksheets', () => {
  const header=['动作','训练日期','每组次数','负重（kg）','课程','组号','备注'];
  const b=book([['训练数据'],header,['酒杯深蹲','2026年8月8日',10,12,'测试课',1,'慢速'],header], [['说明页']], [columns,detail(1,{4:1})]);
  b.Workbook={Sheets:[{name:'训练1'},{name:'训练2'},{name:'训练3',Hidden:1}]};
  const table=workbookRows(b);assert.equal(table.rows.length,1);assert.equal(table.notices.length,2);
  assert.equal(analyze(table.rows).inputs[0].data.exercises[0].name,'酒杯深蹲');
});
test('duplicate rows and repeated sheets never double the sets', () => {
  const data=[columns,...[1,2,3,4].map(n=>detail(n))];
  const a=analyze(parseExcel(bytes(book(data,data)),'a.xlsx').rows);
  assert.deepEqual(a.errors,[]);assert.equal(a.duplicateRows,4);assert.equal(a.actions,1);assert.equal(a.sets,4);
});
test('same-day action across courses merges, but different dates and grip variants stay separate', () => {
  const rows=normal().rows;
  rows[1].title='另一课程';
  const a=analyze([...rows,{...rows[0],id:'day2',date:'2026-08-09',total:'1'},{...rows[0],id:'variant',name:'站姿钢线面拉（宽握）',total:'1'}]);
  assert.equal(a.actions,3);assert.equal(a.sets,6);assert.equal(a.inputs.length,2);assert.match(a.warnings[0].message,/多个课程/);
  assert.equal(actionKey('2026-08-08','臀 推'),'2026-08-08\0臀推');
});
test('existing same-day actions are skipped regardless of course; other dates are allowed', () => {
  const rows=normal().rows;const existing=analyze(rows).inputs[0];existing.data.title='其他课程';
  let a=analyze([...rows,{...rows[0],id:'new-day',date:'2026-08-09',total:'1'}],[record(existing)]);
  assert.equal(a.existingActions.length,1);assert.equal(a.inputs.length,1);assert.equal(a.inputs[0].date,'2026-08-09');
  a=analyze(rows,[]);assert.equal(a.sets,4);
});
test('conflicting same set blocks save until edited or excluded; zero weight remains valid', () => {
  const rows=normal().rows;rows.push({...rows[0],id:'conflict',weight:'14',line:9});
  let a=analyze(rows);assert.match(a.errors[0].message,/冲突/);
  rows[4].excluded=true;a=analyze(rows);assert.equal(a.errors.length,0);assert.equal(a.excludedRows,1);
  rows[0].weight='0';assert.equal(analyze(rows).errors.length,0);
  rows[0].weight='';assert.match(analyze(rows).errors[0].message,/空重量/);
});
test('missing groups, total mismatch, invalid calendar dates and invalid reps are reported', () => {
  const rows=normal().rows.slice(0,2);rows[1].group='4';
  assert.equal(analyze(rows).warnings.length,2);assert.equal(analyze(rows).sets,2);
  for(const date of ['2026-02-30','2026-12-03','2026-13-01']) assert.match(analyze([{...rows[0],date}]).errors[0].message,/日期/);
  for(const reps of ['1.2','0','12x','']) assert.match(analyze([{...rows[0],reps}]).errors[0].message,/数字/);
});
test('formula cached values carry a notice; missing/error formula results block import', () => {
  const b=book([columns,detail(1,{4:1})]);const ws=b.Sheets['训练1'];ws.G2={t:'n',f:'10+3.5',v:13.5};
  let table=workbookRows(b);assert.equal(table.notices.length,1);assert.equal(analyze(table.rows).errors.length,0);
  ws.G2={t:'n',f:'10+3.5'};table=workbookRows(b);assert.equal(analyze(table.rows).errors.length,1);
  ws.G2={t:'e',v:15};assert.equal(analyze(workbookRows(b).rows).errors.length,1);
});
test('malformed, unsupported, oversized and missing-column files do not import silently', () => {
  assert.throws(()=>parseExcel(new ArrayBuffer(0),'a.pdf'),/请选择/);
  assert.throws(()=>parseExcel(new ArrayBuffer(10*1024*1024+1),'a.xlsx'),/10 MB/);
  assert.throws(()=>parseExcel(new Uint8Array([1,2,3]).buffer,'a.xlsx'));
  assert.throws(()=>workbookRows(book([['日期','课程名称'],['2026-08-08','测试']])),/必需列/);
  const b=book([columns,detail()]);b.Sheets['训练1']['!fullref']='A1:I10053';assert.throws(()=>workbookRows(b),/范围过大/);
});
test('save rechecks this profile, writes once, remains idempotent and preserves data on failure', () => {
  const map=new Map();let writes=0,fail=false;
  globalThis.localStorage={getItem:key=>map.get(key)??null,setItem:(key,value)=>{if(fail)throw new Error('quota');writes++;map.set(key,value);}};
  const rows=normal().rows;
  const first=saveExcelImport(rows,'user-alpha','a.xlsx',TODAY);assert.equal(first.added,1);assert.equal(writes,1);
  const before=new Map(map);const again=saveExcelImport(rows,'user-alpha','a.xlsx',TODAY);assert.equal(again.added,0);assert.equal(again.skipped,1);assert.equal(writes,1);assert.deepEqual(map,before);
  assert.equal(saveExcelImport(rows,'user-beta','a.xlsx',TODAY).added,1);assert.equal(writes,2);
  const invalid=[...rows,{...rows[0],id:'bad',weight:'999'}];assert.throws(()=>saveExcelImport(invalid,'user-gamma','a.xlsx',TODAY),/冲突/);assert.equal(writes,2);
  const snapshot=new Map(map);fail=true;assert.throws(()=>saveExcelImport(rows,'user-gamma','a.xlsx',TODAY),/保存失败/);assert.deepEqual(map,snapshot);
  fail=false;assert.equal(saveExcelImport(rows,'user-gamma','a.xlsx',TODAY).added,1);assert.equal(writes,3);
});

test('partial import appends new actions to the same course without adding duration or replacing notes', () => {
  const map=new Map();globalThis.localStorage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
  const rows=normal().rows;saveExcelImport(rows,'user-partial','a.xlsx',TODAY);
  const newRows=[...rows,{...rows[0],id:'new-action',name:'酒杯深蹲',total:'1',weight:'12',note:'慢速下放'}];
  const result=saveExcelImport(newRows,'user-partial','b.xlsx',TODAY);
  assert.equal(result.added,0);assert.equal(result.updated,1);assert.equal(result.skipped,1);
  assert.equal(result.records.length,1);assert.equal(result.records[0].data.duration,60);
  assert.equal(result.records[0].data.exercises.length,2);assert.match(result.records[0].data.exercises[1].note,/慢速下放/);
  assert.equal(result.records[0].data.note,'表格导入：a.xlsx');
});
