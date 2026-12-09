import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';

const dir=await mkdtemp(join(tmpdir(),'lianji-insights-'));let api;
try {
  await build({stdin:{contents:`export * from './src/lib/training-parts';export {trendSnapshot,renderTrendSvg} from './src/trend-export';export {validateDateRange} from './src/lib/date-range';import {BodyOverview} from './src/body-dashboard';import {ProgressDashboard} from './src/training-insights';import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';export const overviewHtml=props=>renderToStaticMarkup(createElement(BodyOverview,props));export const progressHtml=props=>renderToStaticMarkup(createElement(ProgressDashboard,props));`,resolveDir:new URL('..',import.meta.url).pathname,loader:'tsx'},bundle:true,platform:'node',format:'cjs',jsx:'automatic',outfile:join(dir,'check.cjs')});
  api=createRequire(import.meta.url)(join(dir,'check.cjs'));
}finally{await rm(dir,{recursive:true,force:true});}
const {usesAssistanceWeight,progressHtml,exerciseParts,recordParts,selectWorkouts,workoutSummary,partDistribution,bestPerformances,trendSnapshot,renderTrendSvg,overviewHtml,validateDateRange}=api;
const common={createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z'};
const ex=(name,sets=2,note)=>({name,note,sets:Array.from({length:sets},()=>({weight:20,reps:12}))});
const workout=(id,date,exercises,duration=60)=>({...common,id,date,kind:'strength',data:{title:'训练',note:'',duration,exercises}});
const cardio=(id,date,distance,duration=60)=>({...common,id,date,kind:'cardio',data:{title:'跑步',note:'',distance,duration}});
const body=(id,date,data)=>({...common,id,date,kind:'body',data:{weight:55,bodyFat:null,waist:null,note:'',...data}});
const mixed=workout('mixed','2026-12-01',[ex('杠铃卧推'),ex('高位下拉')]);

test('exercise classification honors explicit parts and ignores incidental free-form notes',()=>{
  assert.deepEqual(exerciseParts(ex('臀推')),['legs']);
  assert.deepEqual(exerciseParts(ex('酒杯深蹲')),['legs']);
  assert.deepEqual(exerciseParts(ex('罗马尼亚硬拉')),['legs']);
  assert.deepEqual(exerciseParts(ex('反向飞鸟')),['shoulders']);
  assert.deepEqual(exerciseParts(ex('站姿钢线面拉')),['shoulders']);
  assert.deepEqual(exerciseParts(ex('炮筒前弓步蹲推举')),['shoulders','legs']);
  assert.deepEqual(exerciseParts(ex('未知动作',2,'训练部位：背、胸；新重量')),['back','chest']);
  assert.deepEqual(exerciseParts(ex('高位下拉',2,'腿部酸痛，下节课练胸')),['back']);
  assert.deepEqual(exerciseParts(ex('未知动作')),['other']);
  assert.deepEqual(recordParts({...mixed,data:{...mixed.data,title:'胸背训练'}}),['back','chest']);
});
test('multi-part logs use an OR union with unique sessions, duration and volume',()=>{
  const legs=workout('legs','2026-12-02',[ex('臀推')]);const records=[mixed,legs,mixed,cardio('run','2026-12-03',5),body('body','2026-12-01',{})];
  assert.deepEqual(selectWorkouts(records,{parts:['back']}).map(r=>r.id),['mixed']);
  assert.deepEqual(selectWorkouts(records,{parts:['chest']}).map(r=>r.id),['mixed']);
  const union=selectWorkouts(records,{parts:['back','chest']});assert.equal(union.length,1);
  assert.deepEqual(workoutSummary(union),{count:1,days:1,minutes:60,missing:0,capacity:960,sets:4,distance:0});
  assert.equal(selectWorkouts(records,{parts:['cardio','legs']}).length,2);
  assert.equal(selectWorkouts(records,{parts:['back'],query:'卧推',month:'2026-12'}).length,1);
  assert.equal(selectWorkouts(records,{parts:['back'],month:'2026-11'}).length,0);
});
test('distribution partitions actual exercise sets once, including multi-part and unknown actions',()=>{
  const compound=workout('compound','2026-12-02',[ex('未知动作',3,'训练部位：背、胸'),ex('另一个未知动作',1)]);
  const data=partDistribution([mixed,compound,mixed,cardio('run','2026-12-03',5,45)]);
  assert.equal(data.total,8);assert.equal(data.items.reduce((sum,p)=>sum+p.sets,0),8);
  assert.equal(data.items.reduce((sum,p)=>sum+p.percent,0),100);
  assert.equal(data.items.find(p=>p.id==='back').sets,3.5);assert.equal(data.items.find(p=>p.id==='chest').sets,3.5);
  assert.equal(data.items.find(p=>p.id==='other').sets,1);
  assert.equal(data.cardioCount,1);assert.equal(data.cardioMinutes,45);
  const empty=partDistribution([]);assert.equal(empty.total,0);assert.deepEqual(empty.items,[]);
});
test('best performance ranks weight then reps and cardio distance then time without duplicating names',()=>{
  const older=workout('older','2026-11-01',[{name:'杠铃 卧推',sets:[{weight:40,reps:15},{weight:50,reps:8}]}]);
  const newer=workout('newer','2026-12-01',[{name:'杠铃卧推',sets:[{weight:50,reps:10}]}]);
  const best=bestPerformances([older,newer,cardio('r1','2026-12-01',5,40),cardio('r2','2026-12-02',5,35),cardio('r3','2026-12-03',3,20)]);
  assert.equal(best.length,2);assert.equal(best[0].weight,50);assert.equal(best[0].reps,10);assert.deepEqual(best[0].parts,['chest']);
  assert.equal(best[1].distance,5);assert.equal(best[1].duration,35);assert.equal(best[1].date,'2026-12-02');
  assert.equal(bestPerformances([cardio('a','2026-12-01',0,30),cardio('b','2026-12-02',0,45)])[0].duration,45);
});
test('report uses only skeletal-muscle measurements, respects filters, and escapes untrusted names',()=>{
  const records=[mixed,cardio('old','2026-11-01',10,60),...Array.from({length:15},(_,i)=>body('b'+i,`2026-12-${String(i+1).padStart(2,'0')}`,{weight:55+i*.1,skeletalMuscle:21+i*.1})),body('weight-only','2026-12-16',{weight:80})];
  const range={start:'2026-12-01',end:'2026-12-31'},snapshot=trendSnapshot(records,range,['cardio'],'<小岑 & "我">','2026-12-09');
  assert.equal(snapshot.summary.count,1);assert.equal(snapshot.best.length,1);assert.equal(snapshot.best[0].distance,10);assert.equal(snapshot.measurements.length,15);assert.equal(snapshot.measurements[0].value,21);
  const result=renderTrendSvg(snapshot);assert.equal(result.width,750);assert.ok(result.height>1000);
  assert.ok(result.svg.includes('&lt;小岑 &amp; &quot;我&quot;&gt;'));assert.ok(!result.svg.includes('<小岑'));
  assert.ok(result.svg.includes('骨骼肌变化 · 3/3'));assert.ok(result.svg.includes('12/15'));assert.ok(result.svg.includes('22.4'));
  assert.ok(!result.svg.includes('体重'));assert.ok(!result.svg.includes('12/16'));assert.ok(!/NaN|Infinity/.test(result.svg));
  const empty=renderTrendSvg(trendSnapshot([],{start:'',end:''},[],'我','2026-12-09'));assert.ok(empty.svg.includes('尚无力量训练'));assert.ok(!/NaN|Infinity/.test(empty.svg));
});
test('overview renders independent weight, body-fat and muscle series without treating missing data as zero',()=>{
  const html=overviewHtml({records:[body('a','2026-12-01',{weight:55.4,bodyFat:28.9,skeletalMuscle:21.2}),body('b','2026-12-02',{weight:55.1,bodyFat:null})],range:{start:'',end:''},onView:()=>{},onAdd:()=>{}});
  for(const label of ['体重变化','体脂率变化','骨骼肌变化'])assert.ok(html.includes(`aria-label="${label}"`));
  assert.ok(html.includes('>28.9</text>'));assert.ok(html.includes('>21.2</text>'));assert.ok(!html.includes('体脂肪变化'));
  assert.ok(html.includes('共 1 次测量'));assert.ok(html.includes('共 2 次测量'));
});
test('date-range validation accepts open bounds and rejects reverse or future dates',()=>{
  assert.equal(validateDateRange({start:'',end:''},'2026-12-09'),'');
  assert.ok(validateDateRange({start:'2026-12-09',end:'2026-12-01'},'2026-12-09'));
  assert.ok(validateDateRange({start:'2026-12-10',end:''},'2026-12-09'));
});
test('assistance weight recognizes existing names without reversing weighted or unrelated actions',()=>{
  for(const name of ['引体向上辅助','辅助引体向上','引体向上（助力）','双杠臂屈伸','辅助双杠臂屈伸','Assisted pull-up','Assisted dip'])
    assert.equal(usesAssistanceWeight({name}),true,name);
  for(const name of ['负重引体向上','负重双杠臂屈伸','双杠臂屈伸（自重）','Weighted dips','Unassisted pull-up','杠铃卧推','哑铃臂屈伸'])
    assert.equal(usesAssistanceWeight({name}),false,name);
  assert.equal(usesAssistanceWeight({name:'双杠臂屈伸',note:'重量类型：负重'}),false);
  assert.equal(usesAssistanceWeight({name:'引体向上',note:'计重方式：辅助'}),true);
  assert.equal(usesAssistanceWeight({name:'引体向上辅助',note:'下次尝试负重引体'}),true);
});
test('assisted bests choose the least assistance, then most reps, including zero assistance',()=>{
  const records=[
    workout('earlier','2026-12-01',[
      {name:'引体向上辅助',sets:[{weight:40,reps:15},{weight:30,reps:8}]},
      {name:'双杠臂屈伸',sets:[{weight:45,reps:15},{weight:25,reps:8}]},
    ]),
    workout('later','2026-12-02',[
      {name:'引体向上辅助',sets:[{weight:30,reps:10},{weight:50,reps:20}]},
      {name:'双杠臂屈伸',sets:[{weight:25,reps:12},{weight:40,reps:20}]},
    ]),
  ];
  const best=bestPerformances(records),pull=best.find(p=>p.name==='引体向上辅助'),dip=best.find(p=>p.name==='双杠臂屈伸');
  assert.deepEqual([pull.weight,pull.reps,pull.assisted],[30,10,true]);
  assert.deepEqual([dip.weight,dip.reps,dip.assisted],[25,12,true]);
  const zero=bestPerformances([...records,workout('zero','2026-12-03',[{name:'引体向上辅助',sets:[{weight:0,reps:2},{weight:0,reps:3}]}])]).find(p=>p.name==='引体向上辅助');
  assert.equal(zero.weight,0);assert.equal(zero.reps,3);
});
test('assistance and external load stay separate and are labeled consistently in the page and PNG',()=>{
  const records=[workout('mixed-load','2026-12-01',[
    {name:'双杠臂屈伸',sets:[{weight:40,reps:12},{weight:20,reps:10}]},
    {name:'双杠臂屈伸',note:'重量类型：负重',sets:[{weight:5,reps:12},{weight:10,reps:8}]},
    {name:'负重引体向上',sets:[{weight:5,reps:12},{weight:15,reps:6}]},
  ])];
  const best=bestPerformances(records),dips=best.filter(p=>p.name==='双杠臂屈伸');
  assert.equal(dips.length,2);assert.equal(new Set(dips.map(p=>p.key)).size,2);
  assert.equal(dips.find(p=>p.assisted).weight,20);assert.equal(dips.find(p=>!p.assisted).weight,10);
  assert.equal(best.find(p=>p.name==='负重引体向上').weight,15);
  const report=renderTrendSvg(trendSnapshot(records,{start:'',end:''},[],'示例','2026-12-09'));
  assert.ok(report.svg.includes('辅助 20 kg × 10'));assert.ok(report.svg.includes('最小辅助重量'));assert.ok(report.svg.includes('10 kg × 8'));
  const html=progressHtml({records,today:'2026-12-09',range:{start:'',end:''},onRange:()=>{},onRecord:()=>{},profileName:'示例'});
  assert.ok(html.includes('<small>辅助 </small>20'));assert.ok(html.includes('辅助动作看最小辅助重量'));
});
