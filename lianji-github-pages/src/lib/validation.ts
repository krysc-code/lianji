import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '请选择有效日期').refine(value => {
  const d = new Date(value + 'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value && value >= '2000-01-01' && value <= '2100-12-31';
}, '请选择有效日期');
const note = z.string().trim().max(1000, '备注最多 1000 字');
const title = z.string().trim().min(1, '请填写训练名称').max(80, '名称最多 80 字');
const duration = z.number().finite().int().min(1, '训练时长至少 1 分钟').max(1440, '训练时长最多 1440 分钟');
const source = z.object({fileName:z.string().max(250),fingerprint:z.string().max(150),importedAt:z.string().datetime(),originalText:z.string().max(30000),reportedVolume:z.number().finite().min(0).max(1e8).nullable(),reportedVolumeDecimals:z.number().int().min(0).max(4),reviewStatus:z.literal('confirmed'),reviewedBy:z.enum(['user','assistant']).optional(),acknowledged:z.array(z.string().max(100)).max(100),thumbnail:z.string().max(250000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).optional(),engine:z.enum(['tesseract-local-v1','manual-text']),confidence:z.number().min(0).max(100)}).optional();
const optionalMetric = (min:number,max:number) => z.number().finite().min(min).max(max).nullable().optional();
export const recordSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('strength'), date, source, data: z.object({title, duration:duration.nullable(), note, intensity:optionalMetric(1,10), condition:optionalMetric(1,10), coachNote:z.string().max(2000).optional(),memberFeeling:z.string().max(2000).optional(),nextTraining:z.string().max(1000).optional(), exercises: z.array(z.object({name: title, note:z.string().max(500).optional(), sets: z.array(z.object({weight: z.number().finite().min(0).max(2000), reps: z.number().finite().int().min(1).max(1000)})).min(1, '每个动作至少保留一组').max(50)})).min(1, '请添加一个动作').max(30)})}),
  z.object({kind: z.literal('cardio'), date, source, data: z.object({title, duration, note, distance: z.number().finite().min(0, '距离不能为负数').max(2000)})}),
  z.object({kind: z.literal('body'), date, source, data: z.object({weight: z.number().finite().min(20, '体重应在 20–500 kg 之间').max(500), bodyFat: z.number().finite().min(1).max(70).nullable(), waist: z.number().finite().min(20).max(300).nullable(), note, fatMass:optionalMetric(0,300),bmi:optionalMetric(5,100),skeletalMuscle:optionalMetric(0,200),waterKg:optionalMetric(0,300),basalMetabolism:optionalMetric(300,7000),waistHipRatio:optionalMetric(.2,2),bodyAge:optionalMetric(1,120),bodyType:z.string().max(50).optional(),measuredTime:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional()})}),
]);
