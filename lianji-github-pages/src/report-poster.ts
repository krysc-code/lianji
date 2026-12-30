import {fmt,delta,unitText,type AnnualReport,type BodyReport,type Report,type ReportMetric} from './report-data';

export type ReportSettings={name:string;message:string;coach:string};
type Context=CanvasRenderingContext2D;
type Paint=string|CanvasGradient;
type Options=ReportSettings & {heights:Record<string,number>};
const stamp=(p:{date:string;time:string})=>p.date+(p.time?' '+p.time:'');

const gold='#ffdc92', purple='#ccafff', coral='#ff9e75', mint='#7fddcc', lime='#c4f472';
const ink='#faf8ff', muted='#c1becd', panel='#1a1a20', rule='#ffffff24';
const W=760, edge=16, left=44, right=W-left, inside=right-left;
const font=(s:number,w:number)=>w+' '+s+'px "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
const heat=['#403c4b','#7655ae','#9976dc','#b89bf5','#dfccff'];

function path(c:Context,d:string,fill:string|null,stroke?:string,width=1.5) {
  const p=new Path2D(d);
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
}
// An identical scale across the two views maps session counts to the same color.
function silhouette(c:Context,x:number,y:number,back:boolean,color:(group:string)=>string) {
  c.save();
  c.translate(x,y);
  const stroke='#93899f', base=heat[0], seam='#282132';
  c.lineJoin='round';
  const shape=(d:string,fill:string|null=base,outline=stroke,w=1.5)=>path(c,d,fill,outline,w);
  shape('M-2 7 C-7 -9 17 -12 18 3 Q19 14 11 17Z','#494357');
  shape('M-13 47 L-15 61 C-23 68 -52 66 -58 82 Q-63 99 -60 115 L-73 169 Q-77 177 -79 189 L-88 222 Q-96 239 -91 247 Q-86 252 -78 245 L-72 229 Q-70 216 -64 206 Q-57 193 -54 177 L-41 122 Q-34 144 -34 157 Q-35 174 -43 193 Q-55 232 -40 280 Q-33 303 -34 320 Q-40 347 -27 385 L-23 411 Q-26 419 -40 424 Q-45 428 -43 432 Q-42 436 -14 435 Q-9 434 -10 426 L-12 412 Q-3 352 -10 319 Q-6 267 -1 240 L1 240 Q6 267 10 319 Q3 352 12 412 L10 426 Q9 434 14 435 Q42 436 43 432 Q45 428 40 424 Q26 419 23 411 L27 385 Q40 347 34 320 Q33 303 40 280 Q55 232 43 193 Q35 174 34 157 Q34 144 41 122 L54 177 Q57 193 64 206 Q70 216 72 229 L78 245 Q86 252 91 247 Q96 239 88 222 L79 189 Q77 177 73 169 L60 115 Q63 99 58 82 C52 66 23 68 15 61 L13 47Z');
  shape('M-22 27 C-25 -2 22 -4 22 24 C22 40 13 56 0 56 C-13 56 -22 40 -22 27Z');
  if(back) shape('M-16 43 Q-22 14 0 6 Q22 14 16 43 M0 61 V71',null,stroke,1);
  else shape('M-21 27 Q-6 25 9 13 Q14 24 22 25 M-12 32 h5 M7 32 h5 M-4 44 q4 3 8 0',null,stroke,1.4);
  for (const side of [-1,1]) {
    c.save();c.scale(side,1);
    const fill=(d:string,key:string)=>shape(d,color(key),seam,2.3);
    fill('M37 72 Q58 67 59 94 L58 111 Q50 116 45 110 Q45 91 37 72Z','肩');
    fill('M46 113 Q54 117 59 113 L70 166 L56 173 Q45 142 46 113Z','手臂');
    fill('M56 176 L71 169 Q78 192 85 219 L74 223 Q58 198 56 176Z','手臂');
    if(back) {
      fill('M2 65 Q22 66 37 75 Q45 98 42 108 Q33 131 31 164 Q22 176 2 168Z','背');
      shape('M16 86 Q32 97 32 118',null,'#24183477',1.4);
      fill('M2 193 C24 168 45 187 45 217 C45 237 14 239 3 226Z','臀腿');
      fill('M5 233 Q29 246 46 229 Q44 267 31 302 Q23 311 12 305Z','臀腿');
    } else {
      fill('M2 80 Q19 70 36 76 L44 104 Q41 125 25 124 Q10 124 2 119Z','胸');
      fill('M2 123 Q21 131 38 122 Q28 152 37 174 Q26 189 2 186Z','核心');
      shape('M2 144 L19 144 M2 165 L18 165 M21 129 Q14 151 21 181',null,'#24183466',1.6);
      fill('M6 207 Q24 196 43 202 Q51 246 31 304 Q20 310 12 303 Q10 254 6 207Z','臀腿');
      shape('M21 221 Q17 252 24 295',null,'#24183466',1.4);
    }
    fill('M12 326 Q18 318 31 326 Q36 345 19 401 Q10 358 12 326Z','臀腿');
    c.restore();
  }
  c.restore();
}

// Layout runs twice, once for exact text height and once for the downloadable canvas.
function layout(c:Context,report:Report,options:Options,paint:boolean) {
  const annual=report.type==='year', alt:string[]=[];
  let y=0;
  const measure=(str:string,size:number,weight=400)=>{c.font=font(size,weight);return c.measureText(str).width};
  function text(t:string|number,x:number,top:number,size:number,color=ink,weight=400,align:CanvasTextAlign='left',width=inside) {
    if(!paint) return;
    c.font=font(size,weight);c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';
    c.fillText(String(t),x,top+size*0.55,width);
  }
  function paragraph(t:string,size=26,color='#e7e5ee',weight=400,x=left,width=inside) {
    if(!t) return;
    alt.push(t);
    const step=Math.round(size*1.62);
    for(const part of t.split('\n')) {
      let line='';
      const draw=()=>{text(line,x,y+(step-size)/2,size,color,weight,'left',width);y+=step};
      for(const token of part.match(/[a-zA-Z0-9.,%/+-]+|./gu)||[]) {
        if(line && measure(line+token,size,weight)>width-5 && !/^[。，、？！）]/.test(token)) {
          draw(); line='';
        }
        if(line || token!==' ') line+=token;
      }
      draw();
    }
  }
  function box(x:number,t:number,w:number,h:number,fill:Paint,radius:number|number[]=0,border='') {
    if(!paint) return;
    c.beginPath();
    if (c.roundRect) c.roundRect(x,t,w,h,radius);
    else c.rect(x,t,w,h);
    c.fillStyle=fill;c.fill();
    if(border){c.strokeStyle=border;c.lineWidth=1.5;c.stroke()}
  }
  function line(x1:number,y1:number,x2:number,y2:number,col=rule,w=1.5) {
    if(!paint) return;
    c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
  }
  function dot(x:number,top:number,r:number,color:string) {
    if(!paint) return;
    c.beginPath();c.arc(x,top,r,0,2*Math.PI);c.fillStyle=color;c.fill();
  }
  function section(title:string,col:string,note='') {
    alt.push(title);
    box(left,y+4,6,28,col,3);
    text(title,left+21,y,32,ink,700);
    if(note) text(note,right,y+7,21,muted,400,'right',320);
    y+=54;
  }
  // Reuse the first pass's measured heights so that backgrounds fit variable copy.
  function card(title:string,col:string,fill:Paint,contents:()=>void,note='') {
    const top=y, w=W-edge*2;
    if(paint) box(edge,y,w,options.heights[title],fill,28,'#ffffff20');
    y+=32;section(title,col,note);contents();y+=30;
    if(!paint) options.heights[title]=y-top;
    y+=24;
  }
  function value(v:number|string,u:string,x:number,t:number,max=280,size=43) {
    const num=String(v),uw=measure(u,23,500),nw=Math.min(max-uw-9,measure(num,size,700));
    text(num,x,t,size,ink,700,'left',nw);
    if(u) text(u,x+nw+9,t+size*.41,23,muted,500);
  }
  function yearCover(report:AnnualReport,title:string,period:string) {
    const pad=52, end=W-pad;
    if(paint) {
      const shade=c.createLinearGradient(0,0,W,340);
      shade.addColorStop(0,'#302141');
      shade.addColorStop(.6,'#241c33');
      shade.addColorStop(1,'#201829');
      box(edge,16,W-edge*2,354,shade,30,'#ffffff26');
      const glow=c.createRadialGradient(610,132,0,610,132,288);
      glow.addColorStop(0,'#9365b837');
      glow.addColorStop(1,'#9365b800');
      box(edge,16,W-edge*2,354,glow,30);
      for(let i=0;i<3;i++) {
        c.save();c.translate(pad+6+i*10,48);c.transform(1,0,-.27,1,0,0);
        box(0,0,6,19,gold,1);c.restore();
      }
    }
    text('练记',pad+41,46,22,ink,700);
    text(report.demo?'演示数据':'年度训练档案',end,48,17,'#dac9ec',500,'right');
    line(pad,88,end,88,'#ead9ff38');
    let x=pad-4;
    for(const digit of report.year) {
      text(digit,x,102,118,gold,700);
      x+=measure(digit,118,700)-4;
    }
    text(title,pad,233,36,ink,600,'left',303);
    const first=393,dx=(end-first)/12;
    text('每月训练天数',first+4,117,21,'#e0d5ec',500);
    const max=Math.max(1,...report.calendar.map(m=>m.count));
    for(let i=0;i<3;i++)line(first,247-i*36,end,247-i*36,'#f4e4ff1a',1);
    report.calendar.forEach((m,i)=>{
      const cx=first+dx*(i+.5),h=m.count/max*75;
      const active=m.cells.some(v=>v!==null);
      if(m.count) {
        const color=m.count===max?gold:'#c2a3ef';
        box(cx-8,247-h,16,h,color,[5,5,1,1]);
        text(m.count,cx,223-h,18,color,600,'center');
      } else if(active) box(cx-6,244,12,3,'#9e86b0',2);
      text(i+1,cx,258,17,active?'#cfc1df':'#887995',400,'center');
    });
    line(pad,297,end,297,'#ead9ff38');
    text('训练周期',pad,321,21,'#cfc1df',500);
    text(period,end,318,24,ink,500,'right');
    y=408;
  }
  function hero() {
    const title=(options.name.trim()||'我')+'的'+(annual?'年度报告':'身体数据');
    const period=annual ? (report.start?report.start+' 至 '+report.end:'本年暂无训练记录') :
      (report.first===report.last ? report.last : report.first.slice(0,10)===report.last.slice(0,10)?
        (report.first.length>10 && report.last.length>10?report.first+' 至 '+report.last.slice(11):report.first.slice(0,10)):
        report.first.slice(0,10)+' 至 '+report.last.slice(0,10));
    alt.push(title,period);
    if(annual) return yearCover(report,title,period);
    if(paint) {
      const g=c.createLinearGradient(20,0,W,300);
      g.addColorStop(0,'#322344');g.addColorStop(.45,'#2a1c3e');g.addColorStop(1,'#316269');
      box(edge,16,W-2*edge,352,g,32,'#ffffff35');
      c.save();c.clip();
      const light=c.createRadialGradient(579,166,5,579,166,245);
      light.addColorStop(0,'#dbc6ff44');light.addColorStop(1,'#dbc6ff00');
      box(edge,16,W-2*edge,352,light);
      for(const [x,top,r] of [[660,104,9],[683,91,4],[620,285,5]]) {
        path(c,'M'+x+' '+(top-r)+' q0 '+r+' '+r+' '+r+' q-'+r+' 0 -'+r+' '+r+' q0 -'+r+' -'+r+' -'+r+' q'+r+' 0 '+r+' -'+r,'#ffe8bbbf');
      }
      c.restore();
    }
    const quote=['每一次坚持，','都让你更有力量。'];
    alt.push(quote.join(''));
    text('“',450,91,78,gold,700);
    quote.forEach((line,i)=>text(line,454,153+i*49,32,ink,600,'left',right-454));
    text('练记    /    身体档案',left+3,47,18,'#d6c2eb',600);
    text(fmt(report.count),left,72,112,mint,700,'left',242);
    text('次体测',left+Math.min(242,measure(fmt(report.count),112,700))+10,135,30,mint,600,'left',112);
    text(title,left+2,193,39,ink,700,'left',383);
    text(report.label===period?'测量日期':report.label,left+3,268,23,'#d8cae8',500,'left',380);
    text(period,left+3,308,24,ink,500,'left',385);
    if(report.demo) text('演示数据',right,39,18,gold,500,'right');
    y=408;
  }
  function overview(report:AnnualReport) {
    card('年度训练总览',gold,panel,()=>{
      const cells:[string,string|number,string][]=[
        ['训练次数',report.count,'次'],['训练天数',report.days,'天'],
        ['累计训练时长',report.recorded?fmt(report.minutes/60):'—','小时'],['有训练的月份',report.months,'个月']
      ];
      line(left,y,right,y);line(left,y+133,right,y+133);line(left,y+266,right,y+266);
      line(W/2,y,W/2,y+266);
      cells.forEach(([name,n,u],i)=>{
        const x=left+(i%2)*(inside/2+25),top=y+Math.floor(i/2)*133;
        text(name,x,top+20,24,muted,500);
        value(n,u,x,top+59,298,52);alt.push(name+' '+n+u);
      });
      y+=287;
      paragraph('同一天练多次，训练天数只记一天。'+
        (report.recorded?'时长来自 '+report.recorded+' 次训练，共 '+fmt(report.minutes)+' 分钟。':'暂无时长记录。')+
        (report.count>report.recorded?'还有 '+(report.count-report.recorded)+' 次未填时长。':''),21,muted);
    });
  }
  function calendar(report:AnnualReport) {
    card('年度训练日历',coral,panel,()=>{
      const xpos=(d:number)=>109+(d-1)*18.45;
      for(const d of [1,5,10,15,20,25,31]) text(d,xpos(d),y,19,muted,500,'center');
      text('天',right,y,19,muted,500,'right');
      y+=42;
      for(const row of report.calendar) {
        alt.push(row.label+' '+row.count+' 天');
        text(row.label,left,y-12,21,ink,500);
        row.cells.forEach((v,i)=>{
          if(v) box(xpos(i+1)-7.7,y-8,15.4,16,coral,3.5);
          else if(v===false) dot(xpos(i+1),y,4.3,'#66636f');
        });
        text(row.count,right,y-12,22,row.count?coral:muted,600,'right');
        y+=32;
      }
      box(left,y+4,16,16,coral,3);
      text('训练日',left+26,y,21,muted);
      dot(194,y+12,4.5,'#75737e');text('已过无记录',212,y,21,muted);
      text('空白为未来或不存在的日期',right,y,21,muted,400,'right');
      y+=27;
    },'截至 '+report.cutoff);
  }
  function muscles(report:AnnualReport) {
    card('训练部位分布',purple,'#221c2e',()=>{
      paragraph('同一部位每次训练只计一次，单次可覆盖多个部位。',22,muted);
      y+=26;
      const counts=report.counts,peak=Math.max(0,...['肩','胸','背','手臂','臀腿','核心'].map(k=>counts[k]));
      const color=(g:string)=>heat[Math.ceil(4*counts[g]/(peak||1))];
      if(paint){silhouette(c,265,y,false,color);silhouette(c,495,y,true,color)}
      const labels:[string,string,number,number,number,number][]=[
        ['肩','肩部',0,47,213,91], ['胸','胸部',0,139,244,104], ['核心','核心',0,232,247,158],
        ['背','背部',1,76,519,112], ['手臂','手臂',1,187,556,155], ['臀腿','臀腿',1,297,518,215]
      ];
      for(const [g,name,side,t,tx,ty] of labels) {
        const x=side?right:left,align=side?'right':'left', ly=y+t+25;
        text(name,x,y+t,27,ink,600,align);
        text(counts[g]+' 次',x,y+t+36,30,purple,600,align,97);
        const ax=side?624:135,bx=side?606:157;
        line(ax,ly,bx,ly,'#c6b9d5aa');line(bx,ly,tx,y+ty,'#c6b9d5aa');dot(tx,y+ty,3.7,'#ffffff');
        alt.push(name+' '+counts[g]+' 次');
      }
      y+=454;
      text('正面',265,y,23,muted,500,'center');text('背面',495,y,23,muted,500,'center');
      y+=64;
      if(peak){
        heat.forEach((color,i)=>box(259+i*49,y,41,17,color,4));
        text('0 次',245,y-3,20,muted,400,'right');text(peak+' 次',513,y-3,20,muted);
      }else text('暂无分部位训练记录',W/2,y-3,20,muted,400,'center');
      y+=45;
      const groups=['有氧','全身','其他'].filter(g=>g!=='其他'||counts[g]);
      const w=(inside+12)/groups.length-12;
      groups.forEach((g,i)=>{
        const x=left+i*(w+12);
        box(x,y,w,74,'#30273f',13,'#ffffff23');
        text(g,x+17,y+24,23,ink,600);text(counts[g]+' 次',x+w-17,y+21,27,purple,600,'right',w-93);
        alt.push(g+' '+counts[g]+' 次');
      });
      y+=94;
      paragraph('紫色越浅，训练次数越多。臀腿合并统计，标为全身的课程也计入全身训练。',21,muted);
    });
  }
  function sparkline(m:ReportMetric) {
    const pts=m.points, values=pts.map(p=>p.value), hi=Math.max(...values), lo=Math.min(...values);
    // Match the body dashboard: each reading has its own x-position, even on the same day.
    const x0=left+14,x1=right-14;
    y+=14;
    const xy=pts.map((p,i)=>[x0+(x1-x0)*(i/(pts.length-1)),y+103-(hi===lo?41:82*(p.value-lo)/(hi-lo))]);
    for (const n of [21,62,103]) line(x0,y+n,x1,y+n,'#ffffff1a');
    if(paint) {
      const area=c.createLinearGradient(0,y,0,y+120);
      area.addColorStop(0,'#73e1cd55');area.addColorStop(1,'#73e1cd00');
      const trace=()=>{
        c.beginPath();c.moveTo(xy[0][0],xy[0][1]);
        for(let i=1;i<xy.length;i++){
          const [x,t]=xy[i], [prev,h]=xy[i-1], dx=(x-prev)/3;
          c.bezierCurveTo(prev+dx,h,x-dx,t,x,t);
        }
      };
      trace();c.lineTo(x1,y+120);c.lineTo(x0,y+120);c.closePath();c.fillStyle=area;c.fill();
      trace();
      c.strokeStyle=mint;c.lineWidth=3;c.lineJoin='round';c.stroke();
      xy.forEach(([x,t],i)=>{
        if(i===0||i===pts.length-1||pts.length<70) {
          dot(x,t,7,'#162826');dot(x,t,4.7,mint);
        }
        if(i>0&&i<pts.length-1 && x-xy[i-1][0]>85 && xy[i+1][0]-x>85) {
          text(fmt(pts[i].value),x,t-32,20,ink,500,'center',81);
        }
      });
    }
    text(stamp(m.first),x0,y+128,19,muted,400,'left',228);
    text(pts.length+' 次实测',W/2,y+128,19,muted,400,'center');
    text(stamp(m.last),x1,y+128,19,muted,400,'right',228);
    y+=161;
  }
  const detailMetrics=report.metrics.filter(m=>annual || report.count>1 || !m.previous);
  function bodyChanges() {
    const metrics=detailMetrics.filter(m=>!m.extra);
    if(!metrics.length && !annual)return;
    card('身体成分的变化',mint,'#172626',()=>{
      if (!metrics.length) {
        paragraph('这一年没有身体成分测量记录。',23,muted);return;
      }
      paragraph(annual?'各指标按年内首次和末次实测比较。':'每项指标按所选范围内的实测时间排列。',22,muted);
      for (const m of metrics) {
        y+=24;line(left,y,right,y);y+=24;
        text(m.label,left,y,29,ink,700);
        const one=m.change==null, change=m.change==null?'仅一次实测':'变化  '+delta(m.change,m.unit);
        text(change,right,y+3,24,one?muted:mint,600,'right');
        alt.push(m.label,change,stamp(m.first)+' '+fmt(m.first.value)+m.unit,stamp(m.last)+' '+fmt(m.last.value)+m.unit);
        y+=56;
        text(one?'实测':'首次',left,y,22,muted);
        if(!one) text('末次',416,y,22,muted);
        y+=35;
        value(fmt(m.first.value),m.unit,left,y);
        if(!one) {
          value(fmt(m.last.value),m.unit,416,y);
          line(351,y+24,383,y+24,mint,3);
          line(372,y+13,383,y+24,mint,3);line(372,y+35,383,y+24,mint,3);
        }
        y+=59;
        if(annual || one) {
          text(stamp(m.first),left,y,22,muted,400,'left',300);
          if(!one)text(stamp(m.last),416,y,22,muted,400,'left',295);
          y+=24;
        } else sparkline(m);
      }
    });
  }
  function extras() {
    const list=detailMetrics.filter(m=>m.extra);
    if(!list.length)return;
    card('其他实测指标',purple,'#211d2e',()=>{
      for (const m of list) {
        line(left,y,right,y);y+=19;
        text(m.label,left,y,25,ink,600);
        text(m.change==null?'仅一次实测':delta(m.change,m.unit),right,y,23,m.change==null?muted:purple,500,'right');
        y+=43;
        const entry=(p:ReportMetric["first"])=>stamp(p)+'   '+fmt(p.value)+unitText(m.unit);
        const desc=(m.change==null?'':entry(m.first)+'    →    ')+entry(m.last);
        text(desc,left,y,23,muted,400,'left',inside);
        alt.push(m.label,desc);y+=46;
      }
      y-=16;
    });
  }
  function comparison(report:BodyReport) {
    if(!report.comparison)return;
    const list=report.metrics.filter((m):m is ReportMetric & {previous:NonNullable<ReportMetric['previous']>}=>!!m.previous);
    card('对比分析',gold,panel,()=>{
      paragraph(report.comparison==='此前最近一次实测'?'各项指标与此前最近一次实测比较。':'对比期为 '+report.comparison+'，各指标取最近一次实测。',22,muted);
      if(!list.length){y+=16;paragraph('没有可对比的同类指标。',23,muted);return}
      const cols=[left,338,490,right];
      y+=21;
      ['指标','对比值','本次值','变化'].forEach((h,i)=>text(h,cols[i],y,21,muted,500,i?'right':'left'));
      y+=43;
      for (const m of list) {
        const values=[m.label,fmt(m.previous.value)+unitText(m.unit),fmt(m.last.value)+unitText(m.unit),delta(m.previous.change,m.unit)];
        line(left,y,right,y); y+=19;
        values.forEach((v,i)=>text(v,cols[i],y,23,i===3?gold:ink,500,i?'right':'left',[155,132,132,193][i]));
        alt.push(values.join(' '));
        y+=34;
        [m.previous,m.last].forEach((p,i)=>text(stamp(p),cols[i+1],y,18,muted,400,'right',144));
        y+=36;
      }
      y-=14;
    });
  }
  function history(report:BodyReport) {
    if(report.count<3)return;
    const title=report.pageCount>1?'测量记录 · '+(report.page+1)+' / '+report.pageCount:'测量记录';
    card(title,mint,panel,()=>{
      const cols=[left,336,462,588,right];
      ['日期','体重','骨骼肌','体脂肪','体脂率'].forEach((v,i)=>text(v,cols[i],y,22,muted,500,i?'right':'left'));
      y+=42;
      for(const row of report.readings){
        line(left,y,right,y);y+=15;
        text(stamp(row),left,y,21,ink,500,'left',192);
        row.values.forEach((v,i)=>text(v==null?'—':fmt(v)+(i===3?'%':''),cols[i+1],y,23,ink,500,'right',104));
        y+=39;
      }
    },'重量单位为 kg');
  }
  function closing(report:AnnualReport) {
    if(report.recap.length) {
      y+=12;section('年度总结',gold);
      for(const [title,t] of report.recap) {
        y+=10;paragraph(title,26,gold,600);y+=6;
        paragraph(t);y+=25;
      }
    }
    if(report.highlights.length) {
      y+=8;line(left,y,right,y);y+=38;
      section('本年亮点',coral);
      for(const [title,t] of report.highlights) {
        y+=18;
        if(paint){c.save();c.translate(left+8,y+21);c.rotate(Math.PI/4);box(-7,-7,14,14,gold,2);c.restore()}
        paragraph(title,27,ink,700,left+30,inside-30);y+=8;
        paragraph(t,24,'#d2cedb',400,left+30,inside-30);y+=25;
        line(left+30,y,right,y);
      }
      y+=38;
    }
    const custom=options.message.trim();
    card(custom?'教练寄语':'年度寄语',lime,'#19251e',()=>{
      const top=y;
      paragraph(custom||report.letter,25,'#edf6e9',500,left+22,inside-27);
      line(left+2,top,left+2,y,'#c4f47273',3);
      const author=custom?options.coach.trim():'练记';
      if(author){y+=22;text('—  '+author,right,y,23,lime,600,'right');y+=27}
    });
  }
  hero();
  if(annual) {
    section('这一年的你',gold);
    paragraph(report.heading,28,ink,600);y+=34;
    if(report.count){overview(report);calendar(report);muscles(report);}
    bodyChanges();extras();closing(report);
  } else {
    if(!report.page){comparison(report);bodyChanges();extras();}
    history(report);
  }
  text('练记    /    '+(annual?'年度训练档案':'身体数据档案'),left,y+6,20,muted,600);
  text('生成于 '+report.now,right,y+6,20,muted,400,'right');
  return {height:y+65,alt:alt.join('。').replace(/。+/g,'。')};
}
export function renderPoster(report:Report,settings:ReportSettings) {
  const canvas=document.createElement('canvas'), options={...settings,heights:{}};
  const ctx=canvas.getContext('2d');
  if (!ctx) throw new Error('无法绘制图片，请使用 Safari 或 Chrome 重试。');
  const {height,alt}=layout(ctx,report,options,false);
  // Stay within the 16 MP limit of smaller mobile browsers.
  const scale=Math.min(2,15400/height,Math.sqrt(15000000/(W*height)));
  if (scale<.65) throw new Error('图片内容过多，请缩小体测范围或精简寄语后重试。');
  canvas.width=Math.floor(W*scale);canvas.height=Math.floor(height*scale);
  ctx.scale(canvas.width/W,canvas.height/height);
  ctx.fillStyle='#0d0d11';ctx.fillRect(0,0,W,height);
  layout(ctx,report,options,true);
  return {canvas,alt};
}
