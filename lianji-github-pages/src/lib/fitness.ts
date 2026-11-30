export type RecordKind = 'strength' | 'cardio' | 'body';
export type Exercise = { name: string; note?: string; sets: { weight: number; reps: number }[] };
export type StrengthData = { title: string; duration: number | null; exercises: Exercise[]; note: string; intensity?: number | null; condition?: number | null; coachNote?: string; memberFeeling?: string; nextTraining?: string };
export type CardioData = { title: string; duration: number; distance: number; note: string };
export type BodyData = { weight: number; bodyFat: number | null; waist: number | null; note: string; fatMass?: number | null; bmi?: number | null; skeletalMuscle?: number | null; waterKg?: number | null; basalMetabolism?: number | null; waistHipRatio?: number | null; bodyAge?: number | null; bodyType?: string; measuredTime?: string };
export type FitnessData = StrengthData | CardioData | BodyData;
export type ImportSource = {fileName: string; fingerprint: string; importedAt: string; originalText: string; reportedVolume: number | null; reportedVolumeDecimals: number; reviewStatus: 'confirmed'; reviewedBy?: 'user' | 'assistant'; acknowledged: string[]; thumbnail?: string; engine: 'tesseract-local-v1' | 'manual-text'; confidence: number};
export type FitnessRecord = { id: string; date: string; createdAt: string; updatedAt: string; source?: ImportSource } & (
  { kind: 'strength'; data: StrengthData } | { kind: 'cardio'; data: CardioData } | { kind: 'body'; data: BodyData }
);
export type RecordInput = { date: string; source?: ImportSource } & (
  { kind: 'strength'; data: StrengthData } | { kind: 'cardio'; data: CardioData } | { kind: 'body'; data: BodyData }
);

export function localDate(value = new Date()): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}
export function monday(date: string): string {
  const day = new Date(`${date}T12:00:00`).getDay();
  return shiftDate(date, -(day === 0 ? 6 : day - 1));
}
export function volume(record: FitnessRecord): number {
  return record.kind === 'strength' ? record.data.exercises.reduce((total, exercise) => total + exercise.sets.reduce((sum, set) => sum + set.weight * set.reps, 0), 0) : 0;
}
export function totalSets(record: FitnessRecord): number {
  return record.kind === 'strength' ? record.data.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0) : 0;
}
export function inPeriod(records: FitnessRecord[], days: number, today = localDate()): FitnessRecord[] {
  const from = shiftDate(today, 1 - days);
  return records.filter((r) => r.date >= from && r.date <= today);
}
export function sortRecords(records: FitnessRecord[]): FitnessRecord[] {
  return [...records].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
export function number(value: number, digits = 0): string {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: digits }).format(value);
}
export function csv(records: FitnessRecord[]): string {
  const escape = (value: unknown) => {
    let s = String(value ?? '');
    if (/^[=+@\-\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const rows: unknown[][] = [['日期', '类型', '名称', '时长(分钟)', '距离(km)', '训练容量(kg)', '体重(kg)', '体脂率(%)', '动作明细', '备注', '体脂肪(kg)', 'BMI', '骨骼肌(kg)', '身体水分(kg)', '基础代谢(kcal)', '腰臀比', '身体年龄(报告值)', '来源文件', '报告容量(kg)', '教练备注', '会员感受', '下节课预告']];
  for (const r of sortRecords(records)) {
    if (r.kind === 'body') rows.push([r.date, '身体数据', '', '', '', '', r.data.weight, r.data.bodyFat, '', r.data.note, r.data.fatMass, r.data.bmi, r.data.skeletalMuscle, r.data.waterKg, r.data.basalMetabolism, r.data.waistHipRatio, r.data.bodyAge, r.source?.fileName, '', '', '', '']);
    else rows.push([r.date, r.kind === 'strength' ? '力量训练' : '有氧运动', r.data.title, r.data.duration, r.kind === 'cardio' ? r.data.distance : '', r.kind === 'strength' ? volume(r) : '', '', '', r.kind === 'strength' ? r.data.exercises.map(e => `${e.name}: ${e.sets.map(s => `${s.weight}kg×${s.reps}`).join(' / ')}${e.note ? `（动作备注：${e.note}）` : ''}`).join('; ') : '', r.data.note, '', '', '', '', '', '', '', r.source?.fileName, r.source?.reportedVolume, r.kind === 'strength' ? r.data.coachNote : '', r.kind === 'strength' ? r.data.memberFeeling : '', r.kind === 'strength' ? r.data.nextTraining : '']);
  }
  return '\uFEFF' + rows.map(row => row.map(escape).join(',')).join('\r\n');
}
export function sampleRecords(today = localDate()): FitnessRecord[] {
  const result: FitnessRecord[] = [];
  for (let i = 0; i < 13; i++) {
    const date = shiftDate(today, -i * 2);
    const common = { id: `sample-workout-${i}`, date, createdAt: `${date}T10:00:00Z`, updatedAt: `${date}T10:00:00Z` };
    if (i % 3 === 2) result.push({ ...common, kind: 'cardio', data: { title: '轻松跑', duration: 32 + i, distance: 5, note: '呼吸平稳，保持自己的节奏。' } });
    else result.push({ ...common, kind: 'strength', data: { title: i % 2 ? '下肢力量' : '胸背训练', duration: 45 + i, note: '专注动作质量，最后一组还有余力。', exercises: i % 2 ? [{ name: '杠铃深蹲', sets: Array.from({length: 4}, () => ({weight: 60 + Math.max(0, 5 - i) * 2.5, reps: 8})) }, { name: '罗马尼亚硬拉', sets: Array.from({length: 3}, () => ({weight: 50, reps: 10})) }] : [{ name: '杠铃卧推', sets: Array.from({length: 4}, () => ({weight: 40 + Math.max(0, 5 - i) * 2.5, reps: 10})) }, { name: '坐姿划船', sets: Array.from({length: 3}, () => ({weight: 35, reps: 12})) }] } });
  }
  for (let i = 0; i < 9; i++) {
    const date = shiftDate(today, -i * 3);
    result.push({id: `sample-body-${i}`, date, createdAt: `${date}T00:00:00Z`, updatedAt: `${date}T00:00:00Z`, kind: 'body', data: {weight: Number((70.2 + i * .13 + (i % 3) * .1).toFixed(1)), bodyFat: Number((18.5 + i * .08).toFixed(1)), waist: null, skeletalMuscle: Number((29.6 - i * .06).toFixed(1)), fatMass: Number(((70.2 + i * .13 + (i % 3) * .1) * (18.5 + i * .08) / 100).toFixed(1)), note: '晨起测量'}});
  }
  return sortRecords(result);
}
