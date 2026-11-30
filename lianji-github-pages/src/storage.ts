import {DEFAULT_PROFILE_ID,profileStorageKey} from './profiles';
import type { FitnessRecord, RecordInput } from './lib/fitness';
import { sortRecords } from './lib/fitness';
import { recordSchema } from './lib/validation';

export const recordsStorageKey=(profileId=DEFAULT_PROFILE_ID)=>profileStorageKey('lianji-offline-v1',profileId);
export function validateBackup(value: unknown): FitnessRecord[] {
  if (!value || typeof value !== 'object' || !('records' in value) || !Array.isArray(value.records) || value.records.length > 50000) throw new Error('这不是有效的练记 JSON 备份');
  const seen = new Set<string>();
  return value.records.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new Error('备份含有无效记录，未导入任何数据');
    const r = raw as Record<string, unknown>;
    const input = recordSchema.safeParse(r);
    if (!input.success || typeof r.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(r.id) || r.id.startsWith('sample-') || seen.has(r.id) || typeof r.createdAt !== 'string' || !Number.isFinite(Date.parse(r.createdAt)) || typeof r.updatedAt !== 'string' || !Number.isFinite(Date.parse(r.updatedAt))) throw new Error('备份含有无效或重复记录，未导入任何数据');
    seen.add(r.id);
    return {...input.data, id:r.id, createdAt:r.createdAt, updatedAt:r.updatedAt} as FitnessRecord;
  });
}
export function readRecords(profileId=DEFAULT_PROFILE_ID): FitnessRecord[] {
  const KEY=recordsStorageKey(profileId);
  let raw: string | null;
  try {raw = localStorage.getItem(KEY);} catch {throw new Error('浏览器未允许本机存储，请用 Chrome、Edge 或 Safari 正常模式打开此文件');}
  if (!raw) return [];
  try {return sortRecords(validateBackup(JSON.parse(raw)));} catch {throw new Error('本机记录无法读取，原始数据已保留。请勿清除浏览器数据。');}
}
export function readAppliedImports(profileId=DEFAULT_PROFILE_ID): string[] {
  const KEY=recordsStorageKey(profileId);
  // The receipt shares the record envelope so a save and its receipt are atomic.
  const raw=localStorage.getItem(KEY);
  if(!raw)return [];
  const envelope=JSON.parse(raw);
  validateBackup(envelope);
  return Array.isArray(envelope.appliedImports)?envelope.appliedImports.filter((v:unknown):v is string=>typeof v==='string'):[];
}
export function persistRecords(records: FitnessRecord[], newlyApplied: string[] = [], profileId=DEFAULT_PROFILE_ID) {
  const KEY=recordsStorageKey(profileId);
  try {
    const appliedImports=[...new Set([...readAppliedImports(profileId),...newlyApplied])];
    localStorage.setItem(KEY, JSON.stringify({app:'练记',version:1,records,appliedImports}));
  } catch {throw new Error('本机保存失败，请检查浏览器存储权限、已有数据或剩余空间。填写内容已保留。');}
}
export function makeRecord(input: RecordInput, id: string | undefined, existing: FitnessRecord[]): FitnessRecord {
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || '请检查记录内容');
  const previous = id ? existing.find(r => r.id === id) : undefined;
  if (id && !previous) throw new Error('这条记录已被移除，请刷新后重试');
  const now = new Date().toISOString();
  return {...parsed.data, id: id || (crypto.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`), createdAt:previous?.createdAt || now, updatedAt:now} as FitnessRecord;
}
