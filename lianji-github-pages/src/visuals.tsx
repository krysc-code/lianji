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
declare const __KITTY_HEAD__: string;
export function KittyTab() {
  return <img className="tab-kitty" src={__KITTY_HEAD__} alt="" aria-hidden="true" width="36" height="28" draggable={false}/>;
}
