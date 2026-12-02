import { read, utils, SSF } from 'xlsx';
import type { CellObject, WorkBook } from 'xlsx';
import type { FitnessRecord, RecordInput } from './lib/fitness';
import { recordSchema } from './lib/validation';
import { DEFAULT_TRAINING_MINUTES } from './defaults';
import { makeRecord, persistRecords, readRecords } from './storage';
import { sortRecords } from './lib/fitness';

export const excelFields = [
  ['date', '日期'], ['title', '课程名称'], ['name', '动作名称'], ['part', '训练部位'],
  ['total', '总组数'], ['group', '组次'], ['weight', '重量(kg)'], ['reps', '次数'], ['note', '握法/备注'],
] as const;
type Field = typeof excelFields[number][0];
export type ExcelRow = Record<Field, string> & { id: string; sheet: string; line: number; excluded?: boolean };
export type ExcelIssue = { row: string; message: string };
export type ExcelTable = { rows: ExcelRow[]; sheets: string[]; notices: string[] };
export type ExcelAnalysis = { inputs: RecordInput[]; errors: ExcelIssue[]; warnings: ExcelIssue[]; duplicateRows: number; existingActions: string[]; excludedRows: number; actions: number; sets: number; updates: number };
const MAX_ROWS = 10000;
const text = (v: unknown) => String(v ?? '').normalize('NFKC').trim();
const header = (v: unknown) => text(v).toLowerCase().replace(/[\s/()（）_·-]/g, '');
const aliases: Record<Field, string[]> = {
  date: ['日期', '训练日期', '上课日期'], title: ['课程名称', '课程', '训练名称'], name: ['动作名称', '动作', '训练动作'],
  part: ['训练部位', '部位', '目标肌群'], total: ['总组数', '组数'], group: ['组次', '组号', '组序', '第几组'],
  weight: ['重量kg', '重量', '负重kg', '负重'], reps: ['次数', '每组次数'], note: ['握法备注', '备注', '动作备注', '握法'],
};
const required: Field[] = ['date', 'title', 'name', 'group', 'weight', 'reps'];
export const actionKey = (date: string, name: string) => date + '\u0000' + text(name).toLowerCase().replace(/\s+/g, '');
function dateValue(value: unknown, date1904 = false): string {
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 20000101 && value <= 21001231) return `${String(value).slice(0,4)}-${String(value).slice(4,6)}-${String(value).slice(6)}`;
    const d = SSF.parse_date_code(value, { date1904 });
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : text(value);
  }
  const s = text(value).replace(/[‐‑‒–—−]/g, '-');
  const match = s.match(/^(20\d{2}|2100)[年./-](\d{1,2})[月./-](\d{1,2})日?(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/);
  return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : s;
}
export function workbookRows(book: WorkBook): ExcelTable {
  if (book.SheetNames.length > 50) throw new Error('工作表超过 50 张，请拆分文件后导入。');
  const result: ExcelTable = { rows: [], sheets: [], notices: [] };
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  for (const [sheetIndex, sheetName] of book.SheetNames.entries()) {
    if (book.Workbook?.Sheets?.[sheetIndex]?.Hidden) { result.notices.push(`已跳过隐藏工作表「${sheetName}」。`); continue; }
    const ws = book.Sheets[sheetName];
    if (!ws?.['!ref']) continue;
    const range = utils.decode_range(ws['!fullref'] || ws['!ref']!);
    if (range.e.r > MAX_ROWS + 50 || range.e.c > 255) throw new Error(`「${sheetName}」范围过大，请移除多余空白行列或拆分文件。`);
    let mapping: Partial<Record<Field, number>> = {}, headerRow = -1;
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 49); r++) {
      const candidate: Partial<Record<Field, number>> = {};
      for (let c = range.s.c; c <= range.e.c; c++) {
        const value = header(ws[utils.encode_cell({r,c})]?.v);
        for (const [field, names] of Object.entries(aliases)) if (names.includes(value)) candidate[field as Field] = c;
      }
      if (required.every(key => candidate[key] !== undefined)) { mapping = candidate; headerRow = r; break; }
    }
    if (headerRow < 0) { result.notices.push(`「${sheetName}」未找到完整表头，未导入。必需列：日期、课程名称、动作名称、组次、重量(kg)、次数。`); continue; }
    result.sheets.push(sheetName);
    const merged = new Map<string, CellObject>();
    for (const merge of ws['!merges'] || []) {
      if (merge.s.c !== merge.e.c || merge.s.r <= headerRow) continue;
      const field = excelFields.find(([k]) => mapping[k] === merge.s.c)?.[0];
      if (!field || !['date','title','name','part','total'].includes(field)) continue;
      const cell = ws[utils.encode_cell(merge.s)];
      if (cell) for (let r = merge.s.r; r <= Math.min(merge.e.r, range.e.r); r++) merged.set(`${r}:${merge.s.c}`, cell);
    }
    let formulaCount = 0;
    for (let r = headerRow + 1; r <= range.e.r; r++) {
      const cells = Object.fromEntries(excelFields.map(([key]) => {
        const c = mapping[key];
        const cell = c === undefined ? undefined : ws[utils.encode_cell({r,c})];
        return [key, c === undefined ? undefined : cell?.v != null || cell?.f ? cell : merged.get(`${r}:${c}`) || cell];
      })) as Partial<Record<Field, CellObject>>;
      if (Object.values(cells).every(cell => cell?.v == null && !cell?.f)) continue;
      if (aliases.date.includes(header(cells.date?.v)) && aliases.name.includes(header(cells.name?.v))) continue;
      const row = { id: `${sheetIndex}:${r}`, sheet: sheetName, line: r + 1 } as ExcelRow;
      for (const [key] of excelFields) {
        const cell = cells[key];
        if (cell?.f) formulaCount++;
        row[key] = cell?.t === 'e' || (cell?.f && cell.v == null) ? '#公式结果不可用' : key === 'date' && cell?.v != null ? dateValue(cell.v, date1904) : text(cell?.v);
      }
      result.rows.push(row);
      if (result.rows.length > MAX_ROWS) throw new Error('一次最多导入 10000 行，请拆分文件。');
    }
    if (formulaCount) result.notices.push(`「${sheetName}」有 ${formulaCount} 个公式单元格，使用文件中已保存的计算结果；请核对，必要时先在 Excel 中重新计算并保存。`);
  }
  if (!result.rows.length) throw new Error(result.notices.join('\n') || '表格中没有训练明细，请检查表头和内容。');
  return result;
}
export function parseExcel(data: ArrayBuffer, fileName: string): ExcelTable {
  if (!/\.(xlsx|xls|csv)$/i.test(fileName)) throw new Error('请选择 .xlsx、.xls 或 .csv 文件。');
  if (data.byteLength > 10 * 1024 * 1024) throw new Error('表格文件不能超过 10 MB。');
  let input: ArrayBuffer | string = data;
  if (/\.csv$/i.test(fileName)) {
    try {
      const bytes = new Uint8Array(data);
      const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
      input = new TextDecoder(encoding, {fatal:true}).decode(data);
    }
    catch { input = new TextDecoder('gb18030', {fatal:true}).decode(data); }
  }
  const book = read(input, {type:typeof input === 'string' ? 'string' : 'array',raw:true,cellDates:false,cellHTML:false,cellText:false,cellFormula:true,sheetRows:MAX_ROWS + 52});
  return workbookRows(book);
}
function numeric(value: string, suffix: RegExp, max: number, integer = false, min = 0) {
  const s = text(value).replace(suffix, '').trim();
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)) ? n : null;
}
export function analyzeExcel(rows: ExcelRow[], existing: FitnessRecord[], fileName: string, today: string): ExcelAnalysis {
  const result: ExcelAnalysis = {inputs:[],errors:[],warnings:[],duplicateRows:0,existingActions:[],excludedRows:0,actions:0,sets:0,updates:0};
  const existingKeys = new Set(existing.flatMap(r => r.kind === 'strength' ? r.data.exercises.map(e => actionKey(r.date,e.name)) : []));
  const skipped = new Map<string,string>();
  type Group = { row: ExcelRow; date: string; title: string; name: string; sheets: Set<string>; titles: Set<string>; parts: Set<string>; totals: Set<number>; sets: Map<number,{weight:number;reps:number;row:string;notes:Set<string>}> };
  const groups = new Map<string,Group>();
  const error = (row: ExcelRow, message: string) => result.errors.push({row:row.id,message:`${row.sheet} 第 ${row.line} 行：${message}`});
  for (const row of rows) {
    if (row.excluded) {result.excludedRows++;continue;}
    const date = dateValue(row.date), name = text(row.name), title = text(row.title);
    const key = actionKey(date,name);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '2000-01-01' && date <= today && Number.isFinite(Date.parse(date+'T12:00:00Z')) && new Date(date+'T12:00:00Z').toISOString().slice(0,10) === date;
    if (!validDate) {error(row,'日期无效或晚于今天，请使用 YYYY-MM-DD。');continue;}
    if (!name || name.length > 80 || name.startsWith('#')) {error(row,'请填写有效的动作名称，最多 80 字。');continue;}
    if (existingKeys.has(key)) {skipped.set(key,`${date} · ${name}`);continue;}
    const weight = numeric(row.weight, /\s*(kg|千克|公斤)$/i, 2000);
    const reps = numeric(row.reps, /\s*次$/, 1000, true, 1);
    const group = numeric(row.group.replace(/^第/, ''), /\s*组$/, 50, true, 1);
    const total = row.total.trim() ? numeric(row.total, /\s*组$/, 50, true, 1) : undefined;
    if (!title || title.length > 80 || title.startsWith('#')) {error(row,'请填写课程名称，最多 80 字。');continue;}
    if (weight === null || reps === null || group === null || total === null) {error(row,'请检查数字：重量 0–2000 kg、次数 1–1000、组次/总组数 1–50；空重量不能当成 0。');continue;}
    if (row.note.length > 500 || row.part.length > 80 || row.note.startsWith('#') || row.part.startsWith('#')) {error(row,'请检查训练部位或备注，备注最多 500 字，公式需有有效结果。');continue;}
    let g = groups.get(key);
    if (!g) {g = {row,date,title,name,sheets:new Set(),titles:new Set(),parts:new Set(),totals:new Set(),sets:new Map()};groups.set(key,g);}
    g.sheets.add(row.sheet);g.titles.add(title);if (row.part) g.parts.add(text(row.part));if (total !== undefined) g.totals.add(total);
    const previous = g.sets.get(group);
    if (previous) {
      if (previous.weight !== weight || previous.reps !== reps) {error(row,`${name} 第 ${group} 组与此前同日同动作的记录冲突，请修改或取消勾选其中一行。`);continue;}
      result.duplicateRows++;if (row.note) previous.notes.add(text(row.note));
    } else g.sets.set(group,{weight,reps,row:row.id,notes:new Set(row.note ? [text(row.note)] : [])});
  }
  result.existingActions = [...skipped.values()];
  const sessions = new Map<string,Extract<RecordInput,{kind:'strength'}>>();
  for (const g of groups.values()) {
    const ordered = [...g.sets.entries()].sort((a,b) => a[0]-b[0]);
    const warn = (message:string) => result.warnings.push({row:g.row.id,message:`${g.date} ${g.name}：${message}`});
    if (g.titles.size > 1) warn(`同日动作出现在多个课程，已合并到「${g.title}」。`);
    if (g.totals.size > 1 || [...g.totals].some(n => n !== ordered.length)) warn(`表格总组数为 ${[...g.totals].join('/')}，实际识别 ${ordered.length} 组，请核对。`);
    const gaps = ordered.some(([n],i) => n !== i+1);
    if (gaps) warn('组次未从 1 连续编号；按原顺序保存为连续组次，原组次保留在备注，不自动补组。');
    const noteGroups = new Map<string, number[]>();
    for (const [n,s] of ordered) for (const note of s.notes) noteGroups.set(note,[...(noteGroups.get(note)||[]),n]);
    const notes = [...(g.parts.size ? [`训练部位：${[...g.parts].join('、')}`] : []),
      ...(gaps ? [`原表组次：${ordered.map(([n])=>n).join('、')}（按此顺序保存）`] : []),
      ...[...noteGroups].map(([note,ns]) => ns.length === ordered.length ? `全部组：${note}` : `原表第 ${ns.join('、')} 组：${note}`)].join('\n');
    const sessionKey = g.date+'\u0000'+g.title;
    let session = sessions.get(sessionKey);
    if (!session) {session={kind:'strength',date:g.date,data:{title:g.title,duration:DEFAULT_TRAINING_MINUTES,note:`表格导入：${fileName.slice(0,250)}`,exercises:[]}};sessions.set(sessionKey,session);}
    session.data.exercises.push({name:g.name,note:notes,sets:ordered.map(([,s]) => ({weight:s.weight,reps:s.reps}))});
    if (notes.length > 500) error(g.row,`${g.name} 合并后的备注超过 500 字，请精简备注。`);
    result.actions++;result.sets+=ordered.length;
  }
  for (const input of sessions.values()) {
    const target = existing.find(r => r.kind === 'strength' && r.date === input.date && actionKey('',r.data.title) === actionKey('',input.data.title));
    if (target?.kind === 'strength') {
      result.updates++;
      input.data.duration = target.data.duration;
      if (target.data.exercises.length + input.data.exercises.length > 30) {
        result.errors.push({row:'',message:`${input.date} ${input.data.title}：补充后超过每课 30 个动作，请调整课程名称或排除多余行。`});
      }
    }
    const parsed = recordSchema.safeParse(input);
    if (!parsed.success) result.errors.push({row:'',message:`${input.date} ${input.data.title}：${parsed.error.issues[0].message}（每课最多 30 个动作、每动作最多 50 组）。`});
    else result.inputs.push(parsed.data);
  }
  return result;
}

// Re-read this profile immediately before the single storage write. Never partially import a file.
export function saveExcelImport(rows: ExcelRow[], profileId: string, fileName: string, today: string) {
  const existing = readRecords(profileId);
  const analysis = analyzeExcel(rows, existing, fileName, today);
  if (analysis.errors.length) throw new Error(analysis.errors[0].message);
  if (existing.length + analysis.inputs.length > 50000) throw new Error('记录数量超过上限，请先导出备份并整理记录。');
  let records = [...existing], added = 0, updated = 0;
  for (const input of analysis.inputs) {
    if (input.kind !== 'strength') continue;
    const target = records.find(r => r.kind === 'strength' && r.date === input.date && actionKey('',r.data.title) === actionKey('',input.data.title));
    if (target?.kind === 'strength') {
      const saved = makeRecord({...target,data:{...target.data,exercises:[...target.data.exercises,...input.data.exercises]}},target.id,records);
      records = records.map(r=>r.id === target.id ? saved : r); updated++;
    } else { records.push(makeRecord(input,undefined,records)); added++; }
  }
  records = sortRecords(records);
  if (added || updated) persistRecords(records, [], profileId);
  return { records, added, updated, skipped: analysis.existingActions.length, actions: analysis.actions };
}
