import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';

const dir=await mkdtemp(join(tmpdir(),'lianji-calendar-'));
let api;
try {
  await build({stdin:{contents:`export {monthDates,periodRange,periodStats,shiftPeriod,durationCeiling} from './src/training-calendar'; export {softLine} from './src/visuals'; export {bodySeries} from './src/body-dashboard'; import {TrainingCalendar} from './src/training-calendar'; import {BodyTrend,bodyMetrics} from './src/body-dashboard'; import {createElement} from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; export const calendarHtml=props=>renderToStaticMarkup(createElement(TrainingCalendar,props)); export const trendHtml=records=>renderToStaticMarkup(createElement(BodyTrend,{records,metric:bodyMetrics[0]}));`,resolveDir:new URL('..',import.meta.url).pathname,loader:'tsx'},bundle:true,platform:'node',format:'cjs',jsx:'automatic',outfile:join(dir,'check.cjs')});
  api=createRequire(import.meta.url)(join(dir,'check.cjs'));
} finally {await rm(dir,{recursive:true,force:true});}
const {monthDates,periodRange,periodStats,shiftPeriod,durationCeiling,softLine,bodySeries,calendarHtml,trendHtml}=api;
const common={createdAt:'2024-01-01T00:00:00Z',updatedAt:'2024-01-01T00:00:00Z'};
const workout=(id,date,duration=60)=>({...common,id,date,kind:'cardio',data:{title:'测试训练',duration,distance:3,note:''}});
const strength=(id,date,duration=60,weight=22.7,reps=12)=>({...common,id,date,kind:'strength',data:{title:'力量训练',duration,note:'',exercises:[{name:'高位下拉',sets:[{weight,reps},{weight,reps}]}]}});
const body=(id,date,extra={})=>({...common,id,date,kind:'body',data:{weight:60,bodyFat:null,waist:null,note:'',...extra}});

test('month charts contain exactly the actual days including leap February',()=>{
  for(const [year,month,count] of [[2024,2,29],[2025,2,28],[2026,4,30],[2026,12,31]]){
    const anchor=`${year}-${String(month).padStart(2,'0')}-15`,dates=monthDates(year,month),stats=periodStats([],'month',anchor);
    assert.equal(dates.length,count);assert.equal(stats.buckets.length,count);
    assert.equal(stats.start,anchor.slice(0,8)+'01');assert.equal(stats.end,anchor.slice(0,8)+count);
    assert.equal(new Set(dates).size,count);
    for(let i=1;i<dates.length;i++)assert.equal(Date.parse(dates[i])-Date.parse(dates[i-1]),86400000);
  }
});
test('weeks start on Monday across year boundaries and merge same-day sessions',()=>{
  const records=[workout('a','2025-12-29',30.5),strength('b','2025-12-29'),workout('c','2026-01-04',20),workout('before','2025-12-28'),workout('after','2026-01-05'),body('body','2025-12-29')];
  const stats=periodStats(records,'week','2026-01-04');
  assert.deepEqual(periodRange('week','2026-01-04'),{start:'2025-12-29',end:'2026-01-04'});
  assert.equal(stats.buckets.length,7);assert.equal(stats.buckets[0].count,2);assert.equal(stats.buckets[0].minutes,90.5);
  assert.deepEqual(stats.totals,{minutes:110.5,count:3,capacity:544.8,missing:0});
  assert.equal(stats.buckets[1].minutes,0);assert.equal(stats.buckets[6].count,1);
});
test('year view has twelve monthly buckets and counts leap day without neighboring years',()=>{
  const records=[strength('a','2024-02-29'),workout('b','2024-02-29',25),workout('c','2024-12-31',10),workout('before','2023-12-31'),workout('after','2025-01-01'),body('body','2024-02-20')];
  const stats=periodStats(records,'year','2024-07-16');
  assert.equal(stats.buckets.length,12);assert.equal(stats.buckets[1].end,'2024-02-29');
  assert.equal(stats.buckets[1].minutes,85);assert.equal(stats.buckets[1].count,2);assert.equal(stats.buckets[0].minutes,0);
  assert.equal(stats.totals.count,3);assert.equal(stats.totals.minutes,95);assert.equal(stats.totals.capacity,544.8);
});
test('all-time view includes every training year and zero years, excluding body measurements',()=>{
  const records=[workout('a','2023-06-01'),strength('b','2026-12-09'),body('old-body','2001-01-01'),body('new-body','2027-01-01')];
  const stats=periodStats(records,'all','2026-12-09');
  assert.deepEqual([stats.start,stats.end],['2023-06-01','2026-12-09']);
  assert.deepEqual(stats.buckets.map(b=>b.key),['2023','2024','2025','2026']);
  assert.deepEqual(stats.buckets.map(b=>b.count),[1,0,0,1]);assert.equal(stats.totals.count,2);assert.equal(stats.totals.minutes,120);
  assert.equal(periodStats([records[0]],'all','2026-12-09').totals.count,1);
});
test('missing durations stay unknown while count and actual strength volume remain included',()=>{
  const records=[strength('unknown','2026-12-01',null),workout('known','2026-12-01',45.25),body('body','2026-12-01')];
  const stats=periodStats(records,'month','2026-12-09');
  assert.deepEqual(stats.totals,{minutes:45.25,count:2,capacity:544.8,missing:1});
  const html=calendarHtml({records:[records[0]],today:'2026-12-09',onOpen:()=>{}});
  assert.ok(html.includes('时长未填写'));assert.ok(html.includes('未计入时长统计'));assert.ok(html.includes('>—</strong>'));
});
test('empty periods keep a zero scale and never render non-finite bars or invented sessions',()=>{
  for(const view of ['week','month','year','all']){
    const stats=periodStats([body('body','2024-01-01')],view,'2026-12-09');
    assert.deepEqual(stats.totals,{minutes:0,count:0,capacity:0,missing:0});assert.ok(stats.buckets.length>0);
    assert.equal(durationCeiling(Math.max(...stats.buckets.map(b=>b.minutes))),60);
  }
  const html=calendarHtml({records:[],today:'2026-12-09',onOpen:()=>{}});
  assert.ok(html.includes('这个周期还没有训练记录'));assert.ok(!/NaN|Infinity/.test(html));
});
test('navigation handles month ends, leap years, year rollover and DST-independent days',()=>{
  assert.equal(shiftPeriod('month','2024-01-31',1),'2024-02-01');
  assert.equal(shiftPeriod('month','2026-01-01',-1),'2025-12-01');
  assert.equal(shiftPeriod('year','2024-02-29',1),'2025-02-01');
  assert.equal(shiftPeriod('week','2026-03-08',1),'2026-03-15');
  assert.equal(shiftPeriod('week','2026-12-28',1),'2027-01-04');
  assert.equal(shiftPeriod('all','2026-12-09',1),'2026-12-09');
});
test('summary rounds the full sum only once instead of accumulating rounded bucket values',()=>{
  const stats=periodStats([workout('a','2026-12-01',0.004),workout('b','2026-12-02',0.004)],'month','2026-12-09');
  assert.equal(stats.totals.minutes,0.01);
  for(const max of [0.01,0.5,1,45,82.92,160,1440,525600])assert.ok(durationCeiling(max)>=max);
});
test('calendar exposes all four periods, precise selection, actual daily totals and requested footer',()=>{
  const html=calendarHtml({records:[workout('a','2024-02-29'),strength('b','2024-02-29')],today:'2024-02-29',onOpen:()=>{}});
  assert.ok(html.includes('<h2>训练日历</h2>'));
  for(const label of ['周','月','年','总'])assert.ok(new RegExp(`>${label}</button>`).test(html));
  assert.equal((html.match(/class="stats-bar(?: is-selected)?"/g)||[]).length,29);
  assert.ok(html.includes('2024年2月29日，120 分钟，2 次训练'));
  assert.ok(!html.includes('type="range"'));assert.ok(!html.includes('滑块'));assert.ok(html.includes('训练总时长'));assert.ok(html.includes('训练次数'));assert.ok(html.includes('总容量'));
  assert.ok(!html.includes('热量'));assert.ok(!html.includes('calendar-day-grid'));
});
test('latest body values independently skip missing fields and respect measurement time',()=>{
  const records=[body('a','2024-01-01',{bodyFat:20,skeletalMuscle:25}),body('b','2024-01-02',{skeletalMuscle:26,measuredTime:'08:00'}),body('c','2024-01-02',{skeletalMuscle:27,measuredTime:'18:00'})];
  assert.equal(bodySeries(records,'bodyFat').at(-1).value,20);assert.equal(bodySeries(records,'skeletalMuscle').at(-1).value,27);
  assert.equal(bodySeries([records[1]],'bodyFat').length,0);
});
test('soft line retains endpoints, handles empty/single/repeated x and bounds control points',()=>{
  assert.equal(softLine([]),'');assert.equal(softLine([{x:3,y:4}]),'M 3 4');
  assert.equal(softLine([{x:3,y:4},{x:3,y:8}]),'M 3 4 L 3 8');
  const path=softLine([{x:0,y:20},{x:30,y:5},{x:60,y:15}]);
  assert.equal(path,'M 0 20 C 10 20, 20 5, 30 5 C 40 5, 50 15, 60 15');
  for(let t=0;t<=1;t+=.05){const y=(1-t)**3*20+3*(1-t)**2*t*20+3*(1-t)*t*t*5+t**3*5;assert.ok(y>=5&&y<=20);}
});
test('body trend retains exact visible values with the softened connection',()=>{
  const html=trendHtml([body('a','2024-01-01',{weight:60.25}),body('b','2024-01-02',{weight:60.75})]);
  assert.ok(html.includes('>60.25</text>'));assert.ok(html.includes('>60.75</text>'));
  assert.ok(html.includes('<path d="M '));assert.ok(!html.includes('<polyline'));
});
