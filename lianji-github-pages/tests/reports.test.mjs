import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const dir=await mkdtemp(join(tmpdir(),'lianji-reports-'));
let api;
try {
  const outfile=join(dir,'report.cjs');
  await build({entryPoints:['src/report-data.ts'],bundle:true,platform:'node',format:'cjs',jsx:'automatic',outfile});
  api=createRequire(import.meta.url)(outfile);
} finally { await rm(dir,{recursive:true,force:true}); }
const {annualReport,bodyReport,availableYears,delta,BODY_ROWS_PER_IMAGE}=api;
const today='2024-03-10', all={start:'',end:''};
const entry=(id,date,kind,data)=>({id,date,kind,createdAt:date+'T12:00:00Z',updatedAt:date+'T12:00:00Z',data:{note:'',...data}});
const body=(id,date,weight,fields={})=>entry(id,date,'body',{weight,bodyFat:null,...fields});
const workout=(id,date,exercises,fields={})=>entry(id,date,'strength',{title:'力量训练',duration:60,exercises,...fields});
const ex=(name,weight,reps=10,note='')=>({name,note,sets:[{weight,reps}]});
const measure=(report,key)=>report.metrics.find(m=>m.key===key);

test('annual calendar deduplicates sessions, counts dates separately, and handles leap years and cutoff',()=>{
  const mixed=workout('a','2024-02-29',[ex('坐姿划船',20),ex('高位下拉',25),ex('平板卧推',30)],{condition:8,intensity:9});
  const rows=[mixed,entry('b','2024-02-29','cardio',{title:'跑步',distance:4,duration:25}),mixed,
    workout('c','2024-03-05',[ex('臀推',40)],{duration:null}),workout('d','2024-02-20',[ex('酒杯深蹲',15)]),
    workout('future','2024-03-11',[]),workout('old','2023-12-22',[]),workout('later','2025-02-10',[])];
  const r=annualReport(rows,'2024',today);
  assert.deepEqual(availableYears(rows,today),['2024','2023']);
  assert.deepEqual([r.start,r.end,r.months,r.days,r.count,r.oldCount],['2024-02-20','2024-03-05',2,3,4,1]);
  assert.deepEqual([r.weeks,r.activeWeeks,r.streak,r.sets,r.volume,r.distance,r.minutes,r.recorded],[3,3,3,5,1300,4,145,3]);
  assert.deepEqual([r.counts['背'],r.counts['胸'],r.counts['有氧'],r.counts['臀腿']],[1,1,1,2]);
  assert.deepEqual([r.rpes,r.states],[[9],[8]]);
  assert.equal(r.calendar.length,12);
  assert.equal(r.calendar[1].count,2);
  assert.deepEqual(r.calendar[1].cells.slice(28),[true,null,null]);
  assert.deepEqual(r.calendar[2].cells.slice(9,11),[false,null]);
  assert.equal(annualReport(rows,'2023',today).calendar[1].cells[28],null);
  assert.ok(!annualReport(rows,'2024',today,'').recap.some(([k])=>k==='跨年对比'));
});

test('annual gains compare daily bests at equal reps and keep assistance separate from added load',()=>{
  const r=annualReport([
    workout('late','2024-02-09',[ex('引体向上辅助',0),ex('双杠臂屈伸',12),ex('负重双杠臂屈伸',18),ex('深蹲',70,6),ex('卧推',20)]),
    workout('early','2024-01-04',[ex('引体向上辅助',30),ex('引体向上辅助',20),ex('双杠臂屈伸',17),ex('负重双杠臂屈伸',10),ex('深蹲',60,8),ex('卧推',5,10,'阶段：热身'),ex('卧推',22),ex('卧推',26)])
  ],'2024',today);
  assert.equal(r.streak,1);
  assert.deepEqual(r.gains.map(g=>[g.name,g.from,g.to,g.assisted]),[
    ['引体向上辅助',20,0,true],['负重双杠臂屈伸',10,18,false],['双杠臂屈伸',17,12,true]
  ]);
  assert.match(r.heading,/2 个动作需要的助力减少了/);
});

const rows=[
  body('evening','2024-03-01',61.2,{measuredTime:'18:30',skeletalMuscle:25,bodyFat:22.3}),
  body('morning','2024-03-01',61.5,{measuredTime:'07:30',skeletalMuscle:24.8}),
  body('prior','2024-02-29',62,{bodyFat:23,fatMass:14.26}),
  body('lastYear','2023-12-25',63,{bodyFat:24}),
  body('future','2024-03-12',61)
];

test('single measurement uses the latest earlier reading of each available metric, including same-day readings',()=>{
  const r=bodyReport(rows,'record:evening',all,today);
  assert.equal(r.first,'2024-03-01 18:30');
  assert.equal(r.count,1);
  assert.equal(measure(r,'weight').previous.time,'07:30');
  assert.equal(measure(r,'weight').previous.change,-0.3);
  assert.equal(measure(r,'bodyFat').previous.date,'2024-02-29');
  assert.equal(delta(measure(r,'bodyFat').previous.change,'%'),'−0.7 个百分点');
  assert.equal(measure(r,'skeletalMuscle').previous.change,0.2);
  assert.equal(measure(r,'fatMass'),undefined);
  assert.equal(bodyReport(rows,'record:removed',all,today).count,0);
});

test('range and year reports compare inclusive windows, preserve missing values and support body-only years',()=>{
  const r=bodyReport(rows,'page',{start:'2024-03-01',end:'2024-03-02'},today);
  assert.equal(r.comparison,'2024-02-28 至 2024-02-29');
  assert.equal(r.count,2);
  assert.equal(measure(r,'weight').change,-0.3);
  assert.equal(measure(r,'weight').previous.value,62);
  assert.equal(measure(r,'bodyFat').change,null);
  assert.equal(measure(r,'skeletalMuscle').previous,undefined);
  assert.equal(bodyReport(rows,'page',{start:'',end:'2024-02-29'},today).count,2);
  assert.equal(bodyReport(rows,'page',{start:'2024-03-01',end:''},today).count,2);
  const yr=bodyReport(rows,'2024',all,today);
  assert.equal(measure(yr,'weight').previous.value,63);
  assert.equal(measure(yr,'weight').change,-0.8);
  assert.deepEqual(yr.readings.map(x=>x.values[0]),[62,61.5,61.2]);
  const a=annualReport(rows,'2024',today);
  assert.equal(a.count,0);
  assert.equal(a.measureCount,3);
  assert.equal(measure(a,'bodyFat').change,-0.7);
  assert.equal(a.metrics.some(m=>m.key==='waist'),false);
  assert.equal(annualReport([],'2024',today).highlights.length,0);
});

test('large body reports paginate all detail rows without changing the summary or losing the final row',()=>{
  const data=Array.from({length:BODY_ROWS_PER_IMAGE*2+1},(_,i)=>body(String(i),new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10),60+i/100));
  const pages=[0,1,2].map(i=>bodyReport(data,'all',all,today,false,i));
  assert.deepEqual(pages.map(p=>p.readings.length),[BODY_ROWS_PER_IMAGE,BODY_ROWS_PER_IMAGE,1]);
  assert.deepEqual(pages.flatMap(p=>p.readings.map(row=>row.values[0])),data.map(row=>row.data.weight));
  for(const p of pages) {
    assert.equal(p.pageCount,3);
    assert.equal(measure(p,'weight').points.length,data.length);
    assert.equal(measure(p,'weight').last.value,data.at(-1).data.weight);
  }
});
