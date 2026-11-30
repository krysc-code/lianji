export const DEFAULT_PROFILE_ID='default';
export const PROFILES_KEY='lianji-profiles-v1';
export type UserProfile={id:string;name:string;createdAt:string};
export type ProfileDirectory={version:1;activeProfileId:string;profiles:UserProfile[]};
export function profileStorageKey(base:string,id=DEFAULT_PROFILE_ID){
 if(id===DEFAULT_PROFILE_ID)return base;
 if(!/^user-[a-zA-Z0-9-]{1,90}$/.test(id))throw new Error('无效的用户身份，请重新选择用户。');
 return `${base}:${id}`;
}
const identity=(name:string)=>name.normalize('NFKC').toLowerCase();
function normalizedName(value:string){const name=value.trim().replace(/\s+/g,' ');if(!name||name.length>30)throw new Error('请输入 1–30 个字的用户名称。');return name;}
function defaultDirectory():ProfileDirectory{return {version:1,activeProfileId:DEFAULT_PROFILE_ID,profiles:[{id:DEFAULT_PROFILE_ID,name:'我',createdAt:new Date().toISOString()}]};}
export function readProfileDirectory():ProfileDirectory{
 let raw:string|null;try{raw=localStorage.getItem(PROFILES_KEY);}catch{throw new Error('无法读取本机用户，请检查浏览器存储权限。');}
 if(!raw)return defaultDirectory();
 try{
  const value=JSON.parse(raw);if(value.version!==1||!Array.isArray(value.profiles)||!value.profiles.length||value.profiles.length>200)throw new Error();
  const ids=new Set<string>(),names=new Set<string>();
  const profiles:UserProfile[]=value.profiles.map((p:unknown)=>{
   if(!p||typeof p!=='object')throw new Error();const r=p as Record<string,unknown>;
   if(typeof r.id!=='string'||typeof r.name!=='string'||typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt)))throw new Error();
   profileStorageKey('check',r.id);const name=normalizedName(r.name);if(ids.has(r.id)||names.has(identity(name)))throw new Error();ids.add(r.id);names.add(identity(name));return {id:r.id,name,createdAt:r.createdAt};
  });
  if(!ids.has(DEFAULT_PROFILE_ID)||!ids.has(value.activeProfileId))throw new Error();
  return {version:1,activeProfileId:value.activeProfileId,profiles};
 }catch{throw new Error('用户列表无法读取，原有用户和记录已保留。请勿清除浏览器数据。');}
}
function writeDirectory(value:ProfileDirectory){try{localStorage.setItem(PROFILES_KEY,JSON.stringify(value));}catch{throw new Error('用户信息保存失败，请检查浏览器存储权限或剩余空间。');}return value;}
export function selectProfile(id:string){const directory=readProfileDirectory();if(!directory.profiles.some(p=>p.id===id))throw new Error('该用户不存在，请重新选择。');return writeDirectory({...directory,activeProfileId:id});}
export function createProfile(value:string){
 const name=normalizedName(value),directory=readProfileDirectory();
 if(directory.profiles.length>=200)throw new Error('本机最多支持 200 位用户。');
 if(directory.profiles.some(p=>identity(p.name)===identity(name)))throw new Error('这个用户名称已经存在，请直接选择或换一个名称。');
 const id='user-'+(crypto.randomUUID?.()??`${Date.now()}-${Math.random().toString(36).slice(2)}`);
 const profile={id,name,createdAt:new Date().toISOString()};return writeDirectory({...directory,activeProfileId:id,profiles:[...directory.profiles,profile]});
}
export function renameProfile(id:string,value:string){
 const name=normalizedName(value),directory=readProfileDirectory();if(!directory.profiles.some(p=>p.id===id))throw new Error('该用户不存在，请重新选择。');
 if(directory.profiles.some(p=>p.id!==id&&identity(p.name)===identity(name)))throw new Error('这个用户名称已经存在，请换一个名称。');
 return writeDirectory({...directory,profiles:directory.profiles.map(p=>p.id===id?{...p,name}:p)});
}
