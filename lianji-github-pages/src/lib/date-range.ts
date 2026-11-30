import {DEFAULT_PROFILE_ID,profileStorageKey} from '../profiles';
import {localDate} from './fitness';
export type DateRange = {start: string; end: string};
export const ALL_DATES: DateRange = {start:'',end:''};
const STORAGE_KEY='lianji-date-range-v1';
function isDate(value:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'2000-01-01'||value>'2100-12-31')return false;
  const date=new Date(value+'T12:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function validateDateRange(range:DateRange,today=localDate()):string{
  if((range.start&&!isDate(range.start))||(range.end&&!isDate(range.end)))return '请选择有效的开始和结束日期。';
  if(range.start&&range.end&&range.start>range.end)return '开始日期不能晚于结束日期。';
  if(range.start>today||range.end>today)return '汇总日期不能晚于今天。';
  return '';
}
export function filterDateRange<T extends {date:string}>(records:T[],range:DateRange):T[]{
  return records.filter(r=>(!range.start||r.date>=range.start)&&(!range.end||r.date<=range.end));
}
export function describeDateRange(range:DateRange):string{
  if(!range.start&&!range.end)return '全部记录';
  if(!range.start)return `截至 ${range.end}`;
  if(!range.end)return `${range.start} 起`;
  return range.start===range.end?`${range.start} 当天`:`${range.start} 至 ${range.end}`;
}
export function readDateRange(profileId=DEFAULT_PROFILE_ID):DateRange{
  try{const raw=JSON.parse(localStorage.getItem(profileStorageKey(STORAGE_KEY,profileId))||'null');if(raw&&typeof raw.start==='string'&&typeof raw.end==='string'&&!validateDateRange(raw))return {start:raw.start,end:raw.end};}catch{}
  return {...ALL_DATES};
}
export function saveDateRange(range:DateRange,profileId=DEFAULT_PROFILE_ID):boolean{
  if(validateDateRange(range))return false;
  try{localStorage.setItem(profileStorageKey(STORAGE_KEY,profileId),JSON.stringify(range));return true;}catch{return false;}
}
