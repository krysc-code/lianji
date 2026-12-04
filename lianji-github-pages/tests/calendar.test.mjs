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
  await build({stdin:{contents:`export {monthDates,yearDates,trainingDays} from './src/training-calendar'; export {softLine} from './src/visuals'; export {bodySeries} from './src/body-dashboard'; import {TrainingCalendar,YearCalendar,MonthCalendar} from './src/training-calendar'; import {BodyTrend,bodyMetrics} from './src/body-dashboard'; import {createElement} from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; export const calendarHtml=props=>renderToStaticMarkup(createElement(TrainingCalendar,props)); export const monthHtml=props=>renderToStaticMarkup(createElement(MonthCalendar,props)); export const yearHtml=props=>renderToStaticMarkup(createElement(YearCalendar,props)); export const trendHtml=records=>renderToStaticMarkup(createElement(BodyTrend,{records,metric:bodyMetrics[0]}));`,resolveDir:new URL('..',import.meta.url).pathname,loader:'tsx'},bundle:true,platform:'node',format:'cjs',jsx:'automatic',outfile:join(dir,'check.cjs')});
  api=createRequire(import.meta.url)(join(dir,'check.cjs'));
} finally {await rm(dir,{recursive:true,force:true});}
const {monthDates,monthHtml,yearDates,yearHtml,trainingDays,softLine,bodySeries,calendarHtml,trendHtml}=api;
const common={createdAt:'2024-01-01T00:00:00Z',updatedAt:'2024-01-01T00:00:00Z'};
const workout=(id,date)=>({...common,id,date,kind:'cardio',data:{title:'测试训练',duration:60,distance:3,note:''}});
const body=(id,date,extra={})=>({...common,id,date,kind:'body',data:{weight:60,bodyFat:null,waist:null,note:'',...extra}});

test('month dates contain exactly the actual days without weekday padding',()=>{
  for(const [year,month,count] of [[2024,2,29],[2025,2,28],[2026,4,30],[2026,12,31]]){
    const dates=monthDates(year,month),prefix=`${year}-${String(month).padStart(2,'0')}`;
    assert.equal(dates.length,count);assert.equal(dates[0],`${prefix}-01`);assert.equal(dates.at(-1),`${prefix}-${count}`);
    assert.equal(new Set(dates).size,count);
    for(let i=1;i<dates.length;i++)assert.equal(Date.parse(dates[i])-Date.parse(dates[i-1]),86400000);
  }
});
test('year grids contain exactly 365 or 366 unique days',()=>{
  for(const [year,count] of [[2024,366],[2025,365]]){
    const dates=yearDates(year);
    assert.equal(dates[0],`${year}-01-01`);assert.equal(dates.at(-1),`${year}-12-31`);
    for(let i=1;i<dates.length;i++)assert.equal(Date.parse(dates[i])-Date.parse(dates[i-1]),86400000);
    assert.equal(new Set(dates).size,count);assert.equal(dates.length,count);
  }
});
test('calendar counts training days once and excludes measurement-only days',()=>{
  const days=trainingDays([workout('a','2024-02-01'),workout('b','2024-02-01'),body('c','2024-02-02')]);
  assert.equal(days.size,1);assert.equal(days.get('2024-02-01').length,2);
});
test('month calendar keeps date selection controls and starts with collapsed day details',()=>{
  const html=calendarHtml({records:[workout('a','2024-02-01')],today:'2024-02-01',onOpen:()=>{}});
  assert.ok(html.includes('2024-02-01，已训练 1 次'));
  assert.ok(html.includes('日历显示维度'));assert.ok(html.includes('选择日历月份'));assert.ok(html.includes('回到本月'));
  assert.equal((html.match(/class="calendar-day(?: |")/g)||[]).length,29);
  assert.ok(!html.includes('calendar-day-detail'));assert.ok(!html.includes('calendar-weekdays'));assert.ok(!html.includes('calendar-blank'));
});
test('month grids share blank day buttons, exact counts and explicit month labels',()=>{
  for(const [year,month,count] of [[2024,2,29],[2025,2,28],[2026,4,30],[2026,12,31]]){
    const date=`${year}-${String(month).padStart(2,'0')}-01`,days=trainingDays([workout('a',date),workout('b',date),body('c',date.slice(0,8)+'02')]);
    const html=monthHtml({year,month,days,today:date,selected:date,onSelect:()=>{}});
    assert.equal((html.match(/<button /g)||[]).length,count);
    assert.equal((html.match(/><\/button>/g)||[]).length,count);
    assert.ok(html.includes(`${month} 月</strong>`));assert.ok(html.includes(`${year} 年</span>`));
    assert.ok(html.includes(`${date}，已训练 2 次`));assert.ok(html.includes('is-trained is-today is-selected'));
    assert.equal((html.match(/is-trained/g)||[]).length,1);
  }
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

test('year view renders one continuous grid with a button for every day',()=>{
  for(const [year,count] of [[2024,366],[2025,365]]){
    const date=`${year}-03-01`,days=trainingDays([workout('a',date),body('b',`${year}-03-02`)]);
    const html=yearHtml({year,days,today:date,selected:date,onSelect:()=>{}});
    assert.equal((html.match(/class="calendar-day-grid calendar-year-grid"/g)||[]).length,1);
    assert.equal((html.match(/<button /g)||[]).length,count);
    assert.ok(html.includes(`${date}，已训练 1 次`));
    assert.ok(html.includes('is-trained is-today is-selected'));
    assert.ok(!html.includes('calendar-mini-month'));
  }
});
