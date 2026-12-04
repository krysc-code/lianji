type Point = {x:number;y:number};
// Control points stay inside each pair of measurements, avoiding artificial peaks.
export function softLine(points: Point[]): string {
  if (!points.length) return '';
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],dx=(b.x-a.x)/3;
    path += b.x===a.x ? ` L ${b.x} ${b.y}` : ` C ${a.x+dx} ${a.y}, ${b.x-dx} ${b.y}, ${b.x} ${b.y}`;
  }
  return path;
}
export function KittyMark() {
  return <svg className="kitty-mark" viewBox="0 0 110 88" role="img" aria-label="Hello Kitty 紫色蝴蝶结装饰">
    <path d="M23 28 22 9Q23 5 28 8L43 20Q57 16 72 21L88 10Q93 7 93 14L91 36Q101 46 97 59Q94 78 57 80Q22 80 13 63Q5 46 23 28Z" fill="#fff" stroke="#51405f" strokeWidth="2.3" strokeLinejoin="round"/>
    <g stroke="#51405f" strokeWidth="2.2" strokeLinecap="round"><path d="m10 43 15 3m-17 9 16-1m-11 14 14-6m66-20 13-5m-11 15 13-1m-16 12 13 4"/></g>
    <ellipse cx="38" cy="51" rx="3" ry="4.5" fill="#403347"/><ellipse cx="76" cy="51" rx="3" ry="4.5" fill="#403347"/>
    <ellipse cx="57" cy="60" rx="4.8" ry="3.5" fill="#e8c978" stroke="#51405f" strokeWidth="1.5"/>
    <g transform="rotate(-16 81 25)" stroke="#76549c" strokeWidth="2"><path d="M79 24Q63 7 61 23Q59 39 79 29ZM84 24Q102 9 103 25Q105 40 84 30Z" fill="#c8afe0"/><ellipse cx="81.5" cy="26" rx="6" ry="6.5" fill="#b28ecf"/></g>
  </svg>;
}
