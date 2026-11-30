'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DateRangeControl } from './date-range-control';
import { filterDateRange, describeDateRange, readDateRange, saveDateRange } from './lib/date-range';
import type { DateRange } from './lib/date-range';
import { DEFAULT_TRAINING_MINUTES } from './defaults';
import { applyAuthorizedImport } from './authorized-import';
import { ScreenshotImport } from './screenshot-import';
import { RecordExtras } from './record-extras';
import { bodyFields, recordSignature } from './import-parser';
import type { UserProfile } from './profiles';
import { readRecords, persistRecords, validateBackup, makeRecord, recordsStorageKey } from './storage';
import { csv, localDate, monday, number, sampleRecords, shiftDate, sortRecords, totalSets, volume } from './lib/fitness';
import type { FitnessRecord, RecordInput, RecordKind } from './lib/fitness';

type IconName = 'dumbbell' | 'grid' | 'calendar' | 'body' | 'chart' | 'plus' | 'download' | 'check' | 'close' | 'clock' | 'bolt' | 'run' | 'chevron' | 'edit' | 'trash' | 'copy' | 'search' | 'cloud' | 'leaf' | 'target';
const paths: Record<IconName, ReactNode> = {
  dumbbell: <><path d="M6 8v8m12-8v8M3 10v4m18-4v4M9 5v14m6-14v14M9 12h6" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/></>,
  body: <><path d="M8 4h8a4 4 0 0 1 4 4v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a4 4 0 0 1 4-4Z"/><path d="M8 8a5 5 0 0 1 8 0l-4 4Z"/></>,
  chart: <><path d="M4 3v17h17M7 15l4-5 4 2 6-7"/></>,
  plus: <path d="M12 5v14M5 12h14"/>, download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
  check: <path d="m5 12 4 4L19 6"/>, close: <path d="m6 6 12 12M6 18 18 6"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, bolt: <path d="m13 2-9 12h7l-1 8 10-13h-7Z"/>,
  run: <><circle cx="15" cy="4" r="2"/><path d="m4 10 5-2 4 4 4 1 3-3M10 9l-2 7-4 4m7-8 4 5v4"/></>, chevron: <path d="m9 5 7 7-7 7"/>,
  edit: <><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-4-4L5 15Z"/></>, trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>, search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  cloud: <><path d="M6 18a5 5 0 1 1 1-10 6 6 0 0 1 11-1 5.5 5.5 0 0 1 0 11"/><path d="m9 16 2 2 4-5"/></>,
  leaf: <><path d="M20 3C7 2 2 9 6 17c7 5 16-1 14-14ZM6 20l9-11"/></>, target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
};
function Icon({name, size = 20, className = ''}: {name: IconName; size?: number; className?: string}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{paths[name]}</svg>;
}
const nav = [{id: 'overview', label: '训练总览', icon: 'grid'}, {id: 'history', label: '训练日志', icon: 'calendar'}, {id: 'body', label: '身体数据', icon: 'body'}, {id: 'progress', label: '进步趋势', icon: 'chart'}] as const;
type Page = typeof nav[number]['id'];
const phoneLabels:Record<string,string>={overview:'总览',history:'日志',record:'记录',body:'身体',progress:'趋势'};
const kindLabel = {strength: '力量训练', cardio: '有氧运动', body: '身体数据'};
const kindIcon: Record<RecordKind, IconName> = {strength: 'dumbbell', cardio: 'run', body: 'body'};
const exercises = ['杠铃卧推', '哑铃卧推', '杠铃深蹲', '硬拉', '罗马尼亚硬拉', '引体向上', '高位下拉', '坐姿划船', '哑铃肩推', '侧平举', '二头弯举', '绳索下压', '俯卧撑', '卷腹'];
function dateLabel(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString('zh-CN', {month: 'long', day: 'numeric'}); }

export default function FitnessApp({profile,profiles,onSelectProfile,onManageProfiles}: {profile:UserProfile;profiles:UserProfile[];onSelectProfile:(id:string)=>void;onManageProfiles:()=>void}) {
  const displayName=profile.name;
  const [page, setPage] = useState<Page>('overview');
  const [today, setToday] = useState('');
  const [records, setRecords] = useState<FitnessRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [demo, setDemo] = useState(false);
  const [range, setRange] = useState<DateRange>(()=>readDateRange(profile.id));
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('');
  const [editor, setEditor] = useState<{kind: RecordKind; record?: FitnessRecord; copy?: boolean} | null>(null);
  const [detail, setDetail] = useState<FitnessRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [toast, setToast] = useState('');
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [quickRecordOpen,setQuickRecordOpen]=useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importError, setImportError] = useState('');
  const [pendingBackup,setPendingBackup]=useState<{records:FitnessRecord[];owner:string}|null>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setLoadError('');
    try {
      const result=applyAuthorizedImport(profile.id);
      setRecords(result.records);
      if(result.applied) setToast(`已载入本次截图：新增 ${result.added} 条，更新时长 ${result.updated} 条，已有 ${result.skipped} 条。`);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setLoadError(error instanceof Error ? error.message : '无法读取本机记录，请检查浏览器存储设置');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [profile.id]);
  useEffect(() => {
    setToday(localDate());
    const controller = new AbortController();
    void load(controller.signal);
    const onFocus = () => {setToday(localDate()); void load();};
    const onStorage = (event: StorageEvent) => {if (event.key === recordsStorageKey(profile.id)) void load();};
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {controller.abort(); window.removeEventListener('focus', onFocus); window.removeEventListener('storage', onStorage);};
  }, [load,profile.id]);
  useEffect(() => { if (toast) {const timer = setTimeout(() => setToast(''), 4000); return () => clearTimeout(timer);} }, [toast]);
  const visible = useMemo(() => demo && today ? sampleRecords(today) : records, [demo, today, records]);
  const workouts = visible.filter(r => r.kind !== 'body');
  const bodies = visible.filter((r): r is FitnessRecord & {kind: 'body'} => r.kind === 'body');
  const week = today ? monday(today) : '';
  const weekly = workouts.filter(r => r.date >= week && r.date <= today);
  const latestBody = bodies[0];
  const rangeLabel=describeDateRange(range);
  const recent = filterDateRange(workouts, range);
  const rangeBody=filterDateRange(bodies,range)[0];
  const changeRange=(value:DateRange)=>{setRange(value);if(!saveDateRange(value,profile.id))setToast('日期筛选已应用，本次打开有效；浏览器未能保存筛选偏好。');};
  const totalDuration = recent.reduce((sum, r) => sum + (r.data.duration ?? 0), 0);
  const totalVolume = recent.reduce((sum, r) => sum + volume(r), 0);
  const latestWorkout = workouts[0];
  const heading = nav.find(item => item.id === page)!.label;
  const openEditor = (kind: RecordKind, record?: FitnessRecord, copy = false) => {
    if (demo) {setDemo(false); record = undefined; copy = false;}
    setDetail(null); setEditor({kind, record, copy});
  };
  async function save(input: RecordInput, id?: string) {
    const existing = readRecords(profile.id);
    if (!id && input.source && existing.some(r => (input.source!.fingerprint && r.source?.fingerprint === input.source!.fingerprint) || recordSignature(r) === recordSignature(input))) throw new Error('这份图片或相同内容已录入，请到记录详情中编辑。');
    const saved = makeRecord(input, id, existing);
    const next = sortRecords([saved, ...existing.filter(r => r.id !== saved.id)]);
    persistRecords(next,[],profile.id);
    setRecords(next);
    setEditor(null); setDemo(false); setToast(id ? `${displayName}的记录已更新` : `已保存到${displayName}的记录。`);
  }
  async function remove() {
    if (!detail || demo) return;
    setDeleteBusy(true); setDeleteError('');
    try {
      const next = readRecords(profile.id).filter(r => r.id !== detail.id);
      persistRecords(next,[],profile.id);
      setRecords(next);
      setDetail(null); setDeleting(false); setToast('记录已删除');
    } catch(error) {setDeleteError(error instanceof Error ? error.message : '删除失败，请重试');}
    finally {setDeleteBusy(false);}
  }
  function download(format: 'csv' | 'json') {
    const content = format === 'csv' ? csv(records) : JSON.stringify({app: '练记', version: 1, profile:{id:profile.id,name:profile.name}, exportedAt: new Date().toISOString(), records}, null, 2);
    const blob = new Blob([content], {type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `练记-${displayName.replace(/[\\/:*?"<>|]/g,'_')}-${today}.${format}`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); setExportOpen(false); setToast(`已导出${displayName}的全部记录`);
  }
  function mergeBackup(incoming:FitnessRecord[]){
    const existing=readRecords(profile.id), next=[...existing];let added=0;
    for(const r of incoming)if(!next.some(v=>v.id===r.id||(r.source?.fingerprint&&v.source?.fingerprint===r.source.fingerprint)||recordSignature(v)===recordSignature(r))){next.push(r);added++;}
    const sorted=sortRecords(next);persistRecords(sorted,[],profile.id);setRecords(sorted);setDemo(false);setPendingBackup(null);setExportOpen(false);setToast(`已将 ${added} 条记录导入${displayName}，已有记录保持不变。`);
  }
  async function importBackup(file: File | undefined) {
    if (!file) return;setPendingBackup(null);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('备份文件不能超过 10 MB');
      const payload=JSON.parse(await file.text());const incoming=validateBackup(payload);
      const owner=typeof payload.profile?.name==='string'?payload.profile.name.slice(0,30):'';
      if(owner&&owner!==displayName){setPendingBackup({records:incoming,owner});return;}
      mergeBackup(incoming);
    } catch (error) {setImportError(error instanceof Error ? error.message : '无法读取备份文件');}
  }
  if (!today) return <div className="initial-loading"><span className="logo-mark"><Icon name="dumbbell" size={26}/></span><strong>练记</strong><p>正在打开你的健身手账…</p></div>;
  const history = workouts.filter(r => (filter === 'all' || r.kind === filter) && (!month || r.date.startsWith(month)) && (!query || (`${r.data.title} ${r.data.note} ${r.kind === 'strength' ? r.data.exercises.map(e => e.name).join(' ') : ''}`.toLowerCase().includes(query.toLowerCase()))));

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => {e.preventDefault(); setPage('overview');}}><span className="logo-mark"><Icon name="dumbbell" size={27}/></span><span><strong>练记<span className="brand-dot">.</span></strong><small>每一次，都算数。</small></span></a>
      <p className="nav-caption">我的健身空间</p>
      <nav aria-label="主导航">{nav.map(item => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} aria-current={page === item.id ? 'page' : undefined} onClick={() => {setPage(item.id); window.scrollTo({top: 0});}}><Icon name={item.icon}/><span>{item.label}</span></button>)}</nav>
      <div className="sidebar-bottom">
        <div className="sidebar-note"><Icon name="leaf" size={24}/><strong>找到自己的节奏</strong><p>进步藏在每一次坚持里，<br/>也藏在好好休息的日子里。</p></div>
        <button className="nav-item export-nav" onClick={() => setExportOpen(true)}><Icon name="download"/><span>导出我的数据</span></button>
        <div className="profile"><span className="avatar">{[...displayName][0]}</span><span><strong>{displayName}</strong><small>本机健身手账</small></span><Icon name="cloud" size={19}/></div>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="breadcrumb"><span>我的健身空间</span><span className="breadcrumb-slash">/</span><strong>{heading}</strong></div><div className="topbar-actions"><button className="icon-button mobile-export" aria-label="导出我的数据" title="导出我的数据" onClick={() => setExportOpen(true)}><Icon name="download" size={18}/></button><button className="text-button demo-button" onClick={() => setDemo(!demo)}>{demo ? '返回我的数据' : '体验示例'}</button><span className={`sync-status ${loadError ? 'has-error' : ''}`}><Icon name="cloud" size={17}/>{loading ? '正在加载' : loadError ? '存储异常' : '本机保存'}</span></div></header>
      <main id="main-content"><section className="identity-bar" aria-label="选择用户身份"><span className="profile-initial" aria-hidden="true">{[...displayName][0]}</span><label className="identity-select">当前用户<select aria-label="选择当前用户" value={profile.id} onChange={e=>onSelectProfile(e.target.value)}>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button className="button secondary" onClick={onManageProfiles}><Icon name="plus" size={17}/>添加 / 管理</button></section><div className="local-notice">无需登录 · 当前查看{displayName}的数据。记录按用户保存在本浏览器，换设备可导出、导入备份。</div>
        {demo && <div className="demo-banner"><span><strong>正在浏览示例</strong> · 这些数据仅用于展示，不会存入你的记录。</span><button onClick={() => setDemo(false)}>退出示例</button></div>}
        {loadError && <div className="error-banner" role="alert"><span>{loadError}</span><button onClick={() => void load()}>重新加载</button></div>}
        <div className="page-heading"><div><p className="date-line">{new Date(`${today}T12:00:00`).toLocaleDateString('zh-CN', {year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'})}</p><h1>{heading}<span className="heading-dot">.</span></h1><p className="heading-subtitle">{page === 'overview' ? '认真记录，慢慢变强。' : page === 'history' ? '每一组、每一公里，都值得被记住。' : page === 'body' ? '关注长期变化，给身体一点时间。' : '和过去的自己比，看见积累的力量。'}</p></div><div className="heading-actions"><button className="button secondary" onClick={() => setScreenshotOpen(true)} disabled={loading}>截图导入</button><button className="button primary" onClick={() => openEditor(page === 'body' ? 'body' : 'strength')} disabled={loading && !demo}><Icon name="plus"/>{page === 'body' ? '记录身体数据' : '记录训练'}</button></div></div>
        {page === 'overview' && <div className="overview-content">
          <div className="overview-top">
            <section className="welcome-panel"><div className="welcome-copy"><span className="welcome-badge"><Icon name="bolt" size={15}/> 给进步留个记录</span><h2>今天的努力，<br/>明天看得见。</h2><p>{latestWorkout ? `上次训练：${dateLabel(latestWorkout.date)}，${latestWorkout.data.title}。` : '从第一条训练记录开始，积累属于你的变化。'}</p><div className="welcome-actions"><button className="button white" onClick={() => openEditor('strength')}><Icon name="plus" size={18}/>记录一次训练</button>{latestWorkout && !demo && <button className="welcome-repeat" onClick={() => openEditor(latestWorkout.kind, latestWorkout, true)}>沿用上次动作</button>}</div></div><div className="dumbbell-art" aria-hidden="true"><svg viewBox="0 0 260 230" fill="none"><ellipse cx="138" cy="195" rx="82" ry="12" fill="#0d359d" opacity=".35"/><g transform="rotate(-28 130 110)"><rect x="45" y="99" width="174" height="24" rx="12" fill="#b6cbff"/><rect x="72" y="45" width="32" height="132" rx="13" fill="#a3beff"/><rect x="64" y="45" width="27" height="132" rx="13" fill="#e1eaff"/><rect x="38" y="65" width="25" height="92" rx="11" fill="#84a5f5"/><rect x="28" y="65" width="24" height="92" rx="11" fill="#c5d7ff"/><rect x="164" y="45" width="32" height="132" rx="13" fill="#86a8f7"/><rect x="156" y="45" width="27" height="132" rx="13" fill="#eef3ff"/><rect x="196" y="65" width="28" height="92" rx="11" fill="#779aeb"/><rect x="187" y="65" width="24" height="92" rx="11" fill="#c3d5ff"/><path d="M114 100v20m9-20v20m9-20v20m9-20v20" stroke="#819fe5" strokeWidth="2"/></g><path d="m219 32 4 9 10 3-10 4-4 9-3-9-10-4 10-3Z" fill="#cbdcff"/><circle cx="39" cy="39" r="5" stroke="#7ca2ff" strokeWidth="2"/></svg><span className="art-label">一点一点，成为更好的自己</span></div></section>
            <section className="panel week-panel"><div className="section-heading"><h2>本周节奏</h2><span className="muted">{dateLabel(week)}</span></div><div className="week-total"><strong>{weekly.length}</strong><span>次训练</span><span className="week-message">{weekly.length ? '稳步积累中' : '新的一周，新的开始'}</span></div><div className="week-days">{Array.from({length: 7}, (_, i) => {const d = shiftDate(week, i); const count = weekly.filter(r => r.date === d).length; return <div key={d} className={`week-day ${d === today ? 'today' : ''} ${count ? 'trained' : ''}`} title={`${d} · ${count} 次训练`}><span>{['一', '二', '三', '四', '五', '六', '日'][i]}</span><div>{count ? <Icon name="check" size={19}/> : d.slice(-2)}</div><i/></div>;})}</div><div className="week-foot"><span className="legend-dot"/> 已训练<span className="week-foot-rest">训练与休息，都在计划里。</span></div></section>
          </div>
          <div className="section-heading metrics-heading range-heading"><h2>训练概况</h2><DateRangeControl value={range} onChange={changeRange} today={today}/></div>
          <div className="metrics-grid"><Metric icon="dumbbell" label="完成训练" value={loading && !demo ? '—' : number(recent.length)} unit="次" foot={rangeLabel} color="blue"/><Metric icon="clock" label="累计时长" value={loading && !demo ? '—' : number(totalDuration)} unit="分钟" foot={recent.some(r => r.data.duration === null) ? '仅统计已填写时长的训练' : '留给自己的专注时间'} color="purple"/><Metric icon="bolt" label="力量训练容量" value={loading && !demo ? '—' : number(totalVolume,1)} unit="kg" foot="每组重量 × 次数的总和" color="orange"/><Metric icon="body" label="区间最新体重" value={rangeBody ? number(rangeBody.data.weight, 1) : '—'} unit="kg" foot={rangeBody ? `${rangeBody.date} 测量` : '所选周期内暂无测量'} color="teal"/></div>
          <div className="overview-bottom"><section className="panel activity-panel"><div className="section-heading"><div><h2>训练时长</h2><p>过去 7 天的投入</p></div><span className="legend-label"><i/>分钟</span></div><ActivityChart records={workouts} today={today}/></section><section className="panel body-preview"><div className="section-heading"><h2>身体记录</h2><button className="text-button" onClick={() => setPage('body')}>查看全部</button></div>{latestBody ? <><div className="body-preview-value"><strong>{number(latestBody.data.weight, 1)}</strong><span>kg</span><small>最新体重</small></div><WeightChart records={bodies} compact/></> : <div className="body-empty"><span className="empty-icon"><Icon name="body" size={29}/></span><h3>从今天的状态开始</h3><p>记录体重、体脂和围度，<br/>把变化放进时间里看。</p></div>}<button className="button secondary full" onClick={() => openEditor('body')}><Icon name="plus" size={17}/>记录身体数据</button></section></div>
          <section className="panel recent-panel"><div className="section-heading"><h2>最近训练</h2><button className="text-button" onClick={() => setPage('history')}>全部记录</button></div>{loading && !demo ? <LoadingRows/> : workouts.length ? <RecordList records={workouts.slice(0, 3)} onSelect={r => {setDeleting(false); setDetail(r);}}/> : <Empty icon="calendar" title="第一条记录，从这里开始" description="完成训练后，记下动作、重量和次数。下次打开，就知道自己走了多远。" action="记录第一次训练" onAction={() => openEditor('strength')}/>}</section>
        </div>}
        {page === 'history' && <section className="panel history-panel"><div className="history-tools"><div className="segmented">{[['all','全部'],['strength','力量'],['cardio','有氧']].map(([id,label]) => <button key={id} className={filter === id ? 'selected' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div><div className="history-search"><Icon name="search" size={18}/><input aria-label="搜索训练" placeholder="搜索训练或动作" value={query} onChange={e => setQuery(e.target.value)}/></div><input type="month" aria-label="筛选月份" value={month} onChange={e => setMonth(e.target.value)}/>{month && <button className="text-button" onClick={() => setMonth('')}>清除月份</button>}</div><div className="list-caption">共 {history.length} 条训练记录 <span>按训练日期排序</span></div>{loading && !demo ? <LoadingRows/> : history.length ? <RecordList records={history} onSelect={r => {setDeleting(false); setDetail(r);}}/> : <Empty icon="calendar" title={workouts.length ? '没有符合条件的训练' : '你的训练故事，还在等第一笔'} description={workouts.length ? '换个关键词，或清除筛选条件试试。' : '力量和有氧都可以记录，保存后随时回顾、编辑。'} action={workouts.length ? '清除筛选' : '记录训练'} onAction={() => {if (workouts.length) {setFilter('all'); setQuery(''); setMonth('');} else openEditor('strength');}}/>}</section>}
        {page === 'body' && <><div className="metrics-grid body-metrics"><Metric icon="body" label="最新体重" value={latestBody ? number(latestBody.data.weight, 1) : '—'} unit="kg" foot={latestBody ? dateLabel(latestBody.date) : '等待第一条记录'} color="blue"/><Metric icon="target" label="最新体脂率" value={bodies.find(r => r.data.bodyFat !== null)?.data.bodyFat ?? '—'} unit="%" foot="以实际测量为准" color="orange"/><Metric icon="body" label="最新腰围" value={bodies.find(r => r.data.waist !== null)?.data.waist ?? '—'} unit="cm" foot="使用相同方式测量" color="teal"/></div><section className="panel trend-panel"><div className="section-heading range-heading"><div><h2>体重变化</h2><p>每一天的小波动，也是变化的一部分。</p></div><DateRangeControl value={range} onChange={changeRange} today={today}/></div><WeightChart records={filterDateRange(bodies,range)}/></section><section className="panel body-history"><div className="section-heading"><h2>测量记录</h2><span className="muted">共 {bodies.length} 条</span></div>{bodies.length ? <><div className="mobile-body-records">{bodies.map(r=><button key={r.id} className="body-record-card" onClick={()=>{setDeleting(false);setDetail(r);}}><span className="body-record-card-heading"><strong>{r.date}</strong><span>查看详情 ›</span></span><span className="body-record-card-metrics"><span>体重<strong>{r.data.weight}<small> kg</small></strong></span><span>体脂率<strong>{r.data.bodyFat??'—'}<small> %</small></strong></span><span>腰围<strong>{r.data.waist??'—'}<small> cm</small></strong></span></span>{r.data.note&&<span className="body-record-card-note">{r.data.note}</span>}</button>)}</div><div className="table-scroll desktop-body-records"><table><thead><tr><th>日期</th><th>体重 / kg</th><th>体脂 / %</th><th>腰围 / cm</th><th>备注</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{bodies.map(r => <tr key={r.id}><td>{r.date}</td><td><strong>{r.data.weight}</strong></td><td>{r.data.bodyFat ?? '—'}</td><td>{r.data.waist ?? '—'}</td><td className="table-note">{r.data.note || '—'}</td><td><button className="text-button" aria-label={`查看 ${r.date} 的身体记录`} onClick={() => {setDeleting(false); setDetail(r);}}>查看</button></td></tr>)}</tbody></table></div></> : <Empty icon="body" title="留下一份身体的时间记录" description="建议在相近时间、相同条件下测量，让变化更容易比较。" action="添加第一次测量" onAction={() => openEditor('body')}/>}</section></>}
        {page === 'progress' && <Progress records={visible} range={range} today={today} onRange={changeRange} onRecord={() => openEditor('strength')}/>}
        <footer className="page-footer"><span>练记 · 每一次，都算数。</span><details className="phone-storage-note"><summary>本机保存与备份</summary><p>记录按用户保存在当前浏览器。换设备时，可从右上角导出备份，再在新设备导入。</p><button className="text-button" onClick={()=>setExportOpen(true)}>打开数据备份</button><button className="text-button" onClick={()=>{setDemo(!demo);window.scrollTo({top:0});}}>{demo?'返回我的数据':'体验示例'}</button></details></footer>
      </main>
    </div>
    <nav className="mobile-nav phone-tabs" aria-label="底部主导航">{[nav[0],nav[1],{id:'record',label:'记录',icon:'plus'},nav[2],nav[3]].map(item=><button key={item.id} className={`${item.id==='record'?'phone-record-tab':''} ${page===item.id?'active':''}`} aria-label={item.id==='record'?'添加一条记录':item.label} aria-current={page===item.id?'page':undefined} aria-expanded={item.id==='record'?quickRecordOpen:undefined} onClick={()=>{if(item.id==='record'){setQuickRecordOpen(true);}else{setPage(item.id as Page);window.scrollTo({top:0});}}}><span className="tab-symbol"><Icon name={item.icon as IconName} size={22}/></span><span>{phoneLabels[item.id]}</span></button>)}</nav>
    {quickRecordOpen&&<Modal title="添加记录" subtitle={`当前用户：${displayName}`} onClose={()=>setQuickRecordOpen(false)}><div className="quick-record-options">{([{kind:'strength',label:'力量训练',description:'记录动作、重量与次数',icon:'dumbbell'},{kind:'cardio',label:'有氧运动',description:'记录时长与距离',icon:'run'},{kind:'body',label:'身体测量',description:'记录体重、体脂与围度',icon:'body'},{kind:'screenshot',label:'从截图录入',description:'上传训练记录或体测报告',icon:'copy'}] as const).map(item=><button key={item.kind} onClick={()=>{setQuickRecordOpen(false);if(item.kind==='screenshot')setScreenshotOpen(true);else openEditor(item.kind);}}><span className={`quick-record-icon ${item.kind}`}><Icon name={item.icon} size={23}/></span><span><strong>{item.label}</strong><small>{item.description}</small></span><Icon name="chevron" size={18}/></button>)}</div></Modal>}
    {screenshotOpen && <ScreenshotImport profileName={displayName} records={records} today={today} onSave={save} onClose={() => setScreenshotOpen(false)}/>}
    {editor && <Editor key={`${editor.record?.id || 'new'}-${editor.kind}-${editor.copy}`} profileName={displayName} kind={editor.kind} record={editor.record} copy={editor.copy} today={today} history={records} onClose={() => setEditor(null)} onSave={save}/>}
    {detail && <Modal title={detail.kind === 'body' ? '身体记录' : detail.data.title} subtitle={`${displayName} · ${detail.date} · ${kindLabel[detail.kind]}`} onClose={() => {if (!deleteBusy) {setDetail(null); setDeleting(false);}}}><div className="detail-content">{demo && <p className="inline-info">这是示例记录，仅供查看。</p>}{detail.kind === 'strength' ? <><div className="detail-stats"><span><Icon name="clock"/>{detail.data.duration === null ? '时长未记录' : `${detail.data.duration} 分钟`}</span><span><Icon name="dumbbell"/>{totalSets(detail)} 组</span><span><Icon name="bolt"/>{number(volume(detail),1)} kg</span></div>{detail.data.exercises.map((ex, i) => <div className="detail-exercise" key={i}><h3>{ex.name}</h3>{ex.note && <p className="form-hint">{ex.note}</p>}{ex.sets.map((s, n) => <div className="detail-set" key={n}><span>第 {n + 1} 组</span><strong>{s.weight} <small>kg</small> × {s.reps} <small>次</small></strong><Icon name="check" size={17}/></div>)}</div>)}</> : detail.kind === 'cardio' ? <div className="detail-stat-big"><div><strong>{detail.data.duration}</strong><span>分钟</span></div><div><strong>{detail.data.distance}</strong><span>公里</span></div>{detail.data.distance > 0 && <p>平均配速 {pace(detail.data.duration, detail.data.distance)} / km</p>}</div> : <div className="detail-stat-big"><div><strong>{detail.data.weight}</strong><span>kg 体重</span></div><div><strong>{detail.data.bodyFat ?? '—'}</strong><span>% 体脂</span></div><div><strong>{detail.data.waist ?? '—'}</strong><span>cm 腰围</span></div></div>}<RecordExtras record={detail}/>{detail.data.note && <div className="detail-note"><h3>这次的感受</h3><p>{detail.data.note}</p></div>}</div>{!demo && <div className="modal-footer detail-actions">{deleting ? <>{deleteError && <p className="delete-error" role="alert">{deleteError}</p>}<p className="delete-warning">确定删除这条记录？删除后无法恢复。</p><button className="button secondary" disabled={deleteBusy} onClick={() => setDeleting(false)}>保留</button><button className="button danger" disabled={deleteBusy} onClick={() => void remove()}>{deleteBusy ? '正在删除…' : '确认删除'}</button></> : <><button className="icon-button delete-action" title="删除记录" aria-label="删除记录" onClick={() => {setDeleteError(''); setDeleting(true);}}><Icon name="trash"/></button>{detail.kind !== 'body' && <button className="button secondary" onClick={() => openEditor(detail.kind, detail, true)}><Icon name="copy" size={17}/>再练一次</button>}<button className="button primary" onClick={() => openEditor(detail.kind, detail)}><Icon name="edit" size={17}/>编辑记录</button></>}</div>}</Modal>}
    {exportOpen && <Modal title="数据备份" subtitle={`当前用户：${displayName}。导出与导入只针对该用户。`} onClose={() => setExportOpen(false)}><div className="export-content"><p>{displayName}共有 {records.length} 条记录。导出包含该用户的训练和身体数据。</p><button className="export-option" onClick={() => download('csv')} disabled={!records.length || loading}><span className="export-file">CSV</span><span><strong>导出为表格</strong><small>可用 Excel 或其他表格软件打开</small></span><Icon name="download"/></button><button className="export-option" onClick={() => download('json')} disabled={!records.length || loading}><span className="export-file json">JSON</span><span><strong>当前用户完整备份</strong><small>保留每个动作、每组重量和次数</small></span><Icon name="download"/></button>{!records.length && <p className="muted">添加第一条记录后即可导出。</p>}<label className="export-option import-option"><span className="export-file json">JSON</span><span><strong>导入到{displayName}</strong><small>添加尚未存在的记录，保留当前用户已有记录</small></span><input aria-label="导入 JSON 备份" type="file" accept=".json,application/json" onChange={e => {setImportError(''); void importBackup(e.target.files?.[0]); e.target.value = '';}}/></label>{pendingBackup&&<div className="backup-owner-check"><strong>这份备份属于{pendingBackup.owner}</strong><p>共有 {pendingBackup.records.length} 条记录，当前选择的是{displayName}。</p><button className="button primary" onClick={()=>{try{mergeBackup(pendingBackup.records);}catch(e){setImportError(e instanceof Error?e.message:'导入失败');}}}>确认导入到{displayName}</button><button className="text-button" onClick={()=>setPendingBackup(null)}>取消</button></div>}{importError && <p className="form-error" role="alert">{importError}</p>}</div></Modal>}
    {toast && <div className="toast" role="status"><Icon name="check" size={19}/>{toast}<button aria-label="关闭提示" onClick={() => setToast('')}><Icon name="close" size={16}/></button></div>}
  </div>;
}

function Metric({icon, label, value, unit, foot, color}: {icon: IconName; label: string; value: string | number; unit: string; foot: string; color: string}) {
  return <section className="metric"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${color}`}><Icon name={icon} size={19}/></span></div><div className="metric-value"><strong>{value}</strong><span>{unit}</span></div><p>{foot}</p></section>;
}
function Empty({icon, title, description, action, onAction}: {icon: IconName; title: string; description: string; action?: string; onAction?: () => void}) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} size={28}/></span><h3>{title}</h3><p>{description}</p>{action && <button className="button secondary" onClick={onAction}><Icon name="plus" size={17}/>{action}</button>}</div>;
}
function LoadingRows() {return <div className="loading-rows" role="status">正在加载你的记录…</div>;}
function RecordList({records, onSelect}: {records: FitnessRecord[]; onSelect: (r: FitnessRecord) => void}) {
  return <div className="record-list">{records.map(r => <button key={r.id} className="record-row" onClick={() => onSelect(r)}><span className={`record-icon ${r.kind}`}><Icon name={kindIcon[r.kind]} size={24}/></span><span className="record-info"><strong>{r.kind === 'body' ? '身体测量' : r.data.title}</strong><span>{r.date}<i/>{kindLabel[r.kind]}{r.kind === 'strength' && <><i/>{r.data.exercises.length} 个动作</>}</span></span><span className="record-meta"><strong>{r.kind === 'body' ? `${r.data.weight} kg` : r.data.duration === null ? '时长未记录' : `${r.data.duration} 分钟`}</strong><small>{r.kind === 'strength' ? `${totalSets(r)} 组 · ${number(volume(r),1)} kg` : r.kind === 'cardio' ? `${r.data.distance} km` : '身体数据'}</small></span><Icon name="chevron" size={18}/></button>)}</div>;
}
function ActivityChart({records, today}: {records: FitnessRecord[]; today: string}) {
  const data = Array.from({length: 7}, (_, i) => {const date = shiftDate(today, i - 6); return {date, minutes: records.filter(r => r.date === date && r.kind !== 'body').reduce((sum, r) => sum + (r.kind === 'body' ? 0 : (r.data.duration ?? 0)), 0)};});
  const max = Math.max(60, Math.ceil(Math.max(...data.map(d => d.minutes)) / 30) * 30);
  return <div className="activity-chart"><div className="chart-y"><span>{max}</span><span>{max / 2}</span><span>0</span></div><div className="bar-area"><div className="bar-grid"><i/><i/><i/></div><div className="bars">{data.map(d => <div className={`bar-column ${d.date === today ? 'current' : ''}`} key={d.date}><div className="bar-space"><div className="bar" style={{height: `${d.minutes / max * 100}%`, minHeight: d.minutes ? 4 : 3}} title={`${d.date}：${d.minutes} 分钟`}><span>{d.minutes ? d.minutes : ''}</span></div></div><span className="bar-label">{d.date === today ? '今天' : `${Number(d.date.slice(5,7))}/${Number(d.date.slice(8))}`}</span></div>)}</div></div>{data.every(d => !d.minutes) && <p className="chart-empty-message">记录训练后，这里会画出你的节奏。</p>}</div>;
}
function WeightChart({records, compact = false}: {records: FitnessRecord[]; compact?: boolean}) {
  const data = [...records].filter((r): r is FitnessRecord & {kind: 'body'} => r.kind === 'body').sort((a,b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  if (!data.length) return <div className={`chart-no-data ${compact ? 'compact' : ''}`}><Icon name="chart" size={30}/><p>还没有这段时间的体重记录</p><small>添加测量后，即可查看趋势。</small></div>;
  const w = 360, h = compact ? 105 : 210, left = compact ? 10 : 44, right = 20, top = 25, bottom = compact ? 20 : 40;
  const values = data.map(r => r.data.weight); const min = Math.min(...values) - .5, max = Math.max(...values) + .5;
  const times = data.map(r => new Date(`${r.date}T12:00:00`).getTime()); const timeRange = times[times.length-1] - times[0];
  const points = data.map((r,i) => ({x: timeRange ? left + (times[i] - times[0]) / timeRange * (w - left - right) : (w + left - right) / 2, y: top + (max - r.data.weight) / (max-min) * (h-top-bottom), r}));
  const line = points.map(p => `${p.x},${p.y}`).join(' ');
  return <div className={`weight-chart ${compact ? 'compact' : ''}`}><svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`体重趋势：从 ${data[0].data.weight} kg 到 ${data[data.length-1].data.weight} kg，共 ${data.length} 次测量`}>{!compact && [0,.5,1].map(f => <g key={f}><line x1={left} y1={top+f*(h-top-bottom)} x2={w-right} y2={top+f*(h-top-bottom)} stroke="#e8edf4" strokeDasharray="4 5"/><text x={left-10} y={top+f*(h-top-bottom)+5} textAnchor="end" fill="#748095" fontSize="14">{(max-f*(max-min)).toFixed(1)}</text></g>)}{points.length > 1 && <><polygon points={`${points[0].x},${h-bottom} ${line} ${points[points.length-1].x},${h-bottom}`} fill="#eaf0ff"/><polyline points={line} stroke="#2459e0" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none"/></>}{points.map((p,i) => <circle key={p.r.id} cx={p.x} cy={p.y} r={i === points.length-1 ? 5 : 3.5} fill="#2459e0" stroke="white" strokeWidth="2"><title>{p.r.date} · {p.r.data.weight} kg</title></circle>)}{!compact && <><text x={left} y={h-8} fill="#748095" fontSize="14">{data[0].date.slice(5).replace('-', '/')}</text>{timeRange > 0 && <text x={w-right} y={h-8} textAnchor="end" fill="#748095" fontSize="14">{data[data.length-1].date.slice(5).replace('-', '/')}</text>}</>}</svg>{!compact && data.length === 1 && <p className="muted chart-note">已记录第一次测量，添加更多记录后会显示连线。</p>}</div>;
}
function Progress({records, today, range, onRange, onRecord}: {records: FitnessRecord[]; today: string; range: DateRange; onRange: (range:DateRange) => void; onRecord: () => void}) {
  const rangeLabel=describeDateRange(range); const filtered = filterDateRange(records, range); const workouts = filtered.filter(r => r.kind !== 'body');
  const personal: Record<string, {weight: number; reps: number; date: string}> = Object.create(null);
  for (const r of sortRecords(records)) if (r.kind === 'strength') for (const e of r.data.exercises) for (const s of e.sets) if (!personal[e.name] || s.weight > personal[e.name].weight || (s.weight === personal[e.name].weight && s.reps > personal[e.name].reps)) personal[e.name] = {...s, date: r.date};
  const strength = workouts.filter(r => r.kind === 'strength').length; const cardio = workouts.length - strength;
  return <><div className="section-heading range-heading"><h2>这段时间的积累</h2><DateRangeControl value={range} onChange={onRange} today={today}/></div><div className="metrics-grid body-metrics"><Metric icon="calendar" label="训练天数" value={new Set(workouts.map(r => r.date)).size} unit="天" foot={rangeLabel} color="blue"/><Metric icon="dumbbell" label="完成组数" value={number(workouts.reduce((sum,r) => sum+totalSets(r),0))} unit="组" foot="力量训练的总组数" color="purple"/><Metric icon="run" label="有氧里程" value={number(workouts.reduce((sum,r) => sum+(r.kind === 'cardio' ? r.data.distance : 0),0),1)} unit="km" foot="一公里一公里，慢慢积累" color="teal"/></div><div className="progress-grid"><section className="panel"><div className="section-heading"><div><h2>训练分布</h2><p>{rangeLabel} · 共 {workouts.length} 次</p></div></div><div className="distribution"><div className="donut" style={{background: workouts.length ? `conic-gradient(#2459e0 0 ${strength/workouts.length*100}%, #59b7b0 ${strength/workouts.length*100}% 100%)` : '#e9eef5'}}><div><strong>{workouts.length}</strong><span>次训练</span></div></div><div className="distribution-legend"><p><i/>{'力量训练'}<strong>{strength} 次</strong></p><p><i className="teal"/>{'有氧运动'}<strong>{cardio} 次</strong></p></div></div></section><section className="panel"><div className="section-heading"><div><h2>体重趋势</h2><p>{rangeLabel}的测量</p></div></div><WeightChart records={filtered}/></section></div><section className="panel pr-panel"><div className="section-heading"><div><h2>动作最佳表现</h2><p>全部历史中的最大单组重量；重量相同时，显示最多次数。</p></div><span className="pr-badge"><Icon name="target" size={16}/>自己的纪录</span></div>{Object.keys(personal).length ? <div className="pr-grid">{Object.entries(personal).sort((a,b) => b[1].weight-a[1].weight).map(([name,best]) => <div key={name} className="pr-item"><span className="pr-icon"><Icon name="dumbbell"/></span><div><h3>{name}</h3><small>{best.date}</small></div><strong>{best.weight}<small> kg × {best.reps}</small></strong></div>)}</div> : <Empty icon="target" title="你的第一个纪录，正在路上" description="保存力量训练后，这里会自动汇总各动作的最佳表现。" action="记录力量训练" onAction={onRecord}/>}</section></>;
}
function pace(minutes: number, distance: number) {const seconds = Math.round(minutes * 60 / distance); return `${Math.floor(seconds / 60)}′${String(seconds % 60).padStart(2, '0')}″`;}

export function Modal({title, subtitle, children, onClose}: {title: string; subtitle?: string; children: ReactNode; onClose: () => void}) {
  const ref = useRef<HTMLDialogElement>(null); const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {const el = ref.current; const previous = document.activeElement as HTMLElement | null; el?.showModal(); const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => {el?.close(); document.body.style.overflow = overflow; previous?.focus();};}, []);
  return <dialog className="modal" ref={ref} aria-labelledby="modal-title" onCancel={e => {e.preventDefault(); closeRef.current();}}><div className="modal-heading"><div><h2 id="modal-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="icon-button" aria-label="关闭窗口" onClick={onClose}><Icon name="close"/></button></div>{children}</dialog>;
}
type DraftExercise = {name: string; note?: string; sets: {weight: string; reps: string}[]};
function Editor({profileName,kind: initialKind, record, copy, today, history, onClose, onSave}: {profileName:string;kind: RecordKind; record?: FitnessRecord; copy?: boolean; today: string; history: FitnessRecord[]; onClose: () => void; onSave: (input: RecordInput, id?: string) => Promise<void>}) {
  const [kind, setKind] = useState(initialKind);
  const [date, setDate] = useState(copy ? today : record?.date || today);
  const [title, setTitle] = useState(record && record.kind !== 'body' ? record.data.title : '');
  const [duration, setDuration] = useState(record && record.kind !== 'body' ? String(record.data.duration ?? DEFAULT_TRAINING_MINUTES) : String(DEFAULT_TRAINING_MINUTES));
  const [distance, setDistance] = useState(record?.kind === 'cardio' ? String(record.data.distance) : '');
  const [weight, setWeight] = useState(record?.kind === 'body' ? String(record.data.weight) : '');
  const [bodyFat, setBodyFat] = useState(record?.kind === 'body' ? String(record.data.bodyFat ?? '') : '');
  const [waist, setWaist] = useState(record?.kind === 'body' ? String(record.data.waist ?? '') : '');
  const [note, setNote] = useState(copy ? '' : record?.data.note || '');
  const [items, setItems] = useState<DraftExercise[]>(record?.kind === 'strength' ? record.data.exercises.map(e => ({name: e.name, note:e.note, sets: e.sets.map(s => ({weight: String(s.weight), reps: String(s.reps)}))})) : [{name: '', sets: [{weight: '', reps: ''}]}]);
  const [extraBody,setExtraBody] = useState<Record<string,string>>(Object.fromEntries(bodyFields.filter(([k])=>!['weight','bodyFat','waist'].includes(k)).map(([k])=>[k,record?.kind==='body'?String(record.data[k]??''):''])));
  const [bodyType,setBodyType] = useState(record?.kind==='body'?record.data.bodyType||'':'');
  const [measuredTime,setMeasuredTime] = useState(record?.kind==='body'?record.data.measuredTime||'':'');
  const [extraTraining,setExtraTraining] = useState<Record<string,string>>(Object.fromEntries(['intensity','condition','coachNote','memberFeeling','nextTraining'].map(k=>[k,!copy&&record?.kind==='strength'?String(record.data[k as keyof typeof record.data]??''):''])));
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [dirty, setDirty] = useState(false);
  const close = () => {if (busy) return; if (!dirty || window.confirm('这次填写的内容还未保存，确定关闭吗？')) onClose();};
  const updateExercise = (i: number, fn: (value: DraftExercise) => DraftExercise) => {setDirty(true); setItems(old => old.map((e,index) => i === index ? fn(e) : e));};
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setError(''); setBusy(true);
    try {
      let input: RecordInput;
      if (kind === 'body') input = {kind, date, data: {...(record?.kind==='body'?record.data:{}),weight: Number(weight), bodyFat: bodyFat === '' ? null : Number(bodyFat), waist: waist === '' ? null : Number(waist), note,...Object.fromEntries(Object.entries(extraBody).map(([k,v])=>[k,v.trim()?Number(v):null])),bodyType,measuredTime:measuredTime||undefined}};
      else if (kind === 'cardio') input = {kind, date, data: {title: title.trim() || '有氧运动', duration: Number(duration), distance: Number(distance || 0), note}};
      else input = {kind, date, data: {...(record?.kind==='strength'?record.data:{}),title: title.trim() || '力量训练', duration: duration.trim()?Number(duration):null, ...extraTraining,intensity:extraTraining.intensity?Number(extraTraining.intensity):null,condition:extraTraining.condition?Number(extraTraining.condition):null,exercises: items.map(ex => ({name: ex.name.trim(),note:ex.note, sets: ex.sets.map(s => ({weight: Number(s.weight), reps: Number(s.reps)}))})), note}};
      if (!copy && record?.source) input.source=record.source;
      await onSave(input, !copy ? record?.id : undefined);
    } catch (err) {setError(err instanceof Error ? err.message : '保存失败，请检查网络后重试'); setBusy(false);}
  }
  return <Modal title={record && !copy ? '编辑记录' : kind === 'body' ? '记录身体数据' : '记录一次训练'} subtitle={`${profileName} · ${copy ? '已沿用上次动作和组数，按本次实际情况调整。' : '按本次实际情况填写。'}`} onClose={close}><form onSubmit={submit} onChange={() => setDirty(true)}><fieldset disabled={busy} className="editor-fields"><div className="editor-body">{initialKind !== 'body' && !record && <div className="editor-kind">{(['strength','cardio'] as const).map(k => <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? 'selected' : ''} onClick={() => {setKind(k); setDirty(true);}}><Icon name={kindIcon[k]}/>{kindLabel[k]}</button>)}</div>}<div className="form-row"><label>记录日期<input type="date" required min="2000-01-01" max={today} value={date} onChange={e => setDate(e.target.value)}/></label>{kind !== 'body' && <label>训练时长 <span>分钟</span><input type="number" inputMode="numeric" required={kind==='cardio'} min="1" max="1440" step="1" placeholder={kind==='strength'?'未提供可留空':'例如 45'} value={duration} onChange={e => setDuration(e.target.value)}/></label>}</div>{kind !== 'body' && <label className="field">训练名称 <span>选填</span><input maxLength={80} placeholder={kind === 'strength' ? '例如：胸背训练' : '例如：户外跑步、骑行'} value={title} onChange={e => setTitle(e.target.value)}/></label>}{kind === 'cardio' && <label className="field">运动距离 <span>km · 选填</span><input type="number" inputMode="decimal" min="0" max="2000" step="0.01" placeholder="例如 5.00" value={distance} onChange={e => setDistance(e.target.value)}/></label>}{kind === 'body' && <><label className="field weight-field">体重 <span>kg</span><input type="number" inputMode="decimal" required min="20" max="500" step="0.1" placeholder="0.0" value={weight} onChange={e => setWeight(e.target.value)}/></label><div className="form-row"><label>体脂率 <span>% · 选填</span><input type="number" inputMode="decimal" min="1" max="70" step="0.1" placeholder="例如 20.0" value={bodyFat} onChange={e => setBodyFat(e.target.value)}/></label><label>腰围 <span>cm · 选填</span><input type="number" inputMode="decimal" min="20" max="300" step="0.1" placeholder="例如 75.0" value={waist} onChange={e => setWaist(e.target.value)}/></label></div></>}<label className="field record-note-field">本次备注 <span>选填</span><textarea aria-label="本次备注" rows={3} maxLength={1000} placeholder="记录今天的状态、训练感受，或下次想调整的地方" value={note} onChange={e => setNote(e.target.value)}/></label>{kind === 'strength' && <div className="exercise-editor"><div className="section-heading"><h3>训练动作</h3><span className="muted">共 {items.reduce((sum,e) => sum+e.sets.length,0)} 组</span></div><datalist id="exercise-suggestions">{[...new Set([...exercises, ...history.flatMap(r => r.kind === 'strength' ? r.data.exercises.map(e => e.name) : [])])].map(name => <option key={name} value={name}/>)}</datalist>{items.map((ex, i) => {const previous = history.filter(r => r.kind === 'strength' && r.id !== record?.id).flatMap(r => r.kind === 'strength' ? r.data.exercises : []).find(e => e.name === ex.name); return <div className="exercise-block" key={i}><div className="exercise-name"><span className="exercise-number">{i + 1}</span><input aria-label={`动作 ${i + 1} 名称`} list="exercise-suggestions" placeholder="选择或输入动作" required maxLength={80} value={ex.name} onChange={e => updateExercise(i, old => ({...old, name: e.target.value}))}/>{items.length > 1 && <button type="button" className="icon-button" aria-label={`移除动作 ${i + 1}`} onClick={() => {setItems(items.filter((_,n) => n !== i)); setDirty(true);}}><Icon name="trash" size={17}/></button>}</div><label className="exercise-note-field">动作备注 <span>选填</span><textarea aria-label={`动作 ${i+1} 备注`} rows={2} maxLength={500} placeholder="例如：单侧分别进行、一个深蹲加一个弓步蹲算一次" value={ex.note||''} onChange={e=>updateExercise(i,old=>({...old,note:e.target.value}))}/></label>{previous && <p className="previous-hint">上次：{previous.sets.map(s => `${s.weight} kg × ${s.reps}`).join(' / ')}</p>}<div className="sets-head"><span>组</span><span>重量 / kg</span><span>次数</span><span/></div>{ex.sets.map((s, j) => <div className="set-input-row" key={j}><span>{j+1}</span><input aria-label={`动作 ${i+1} 第 ${j+1} 组重量`} type="number" inputMode="decimal" required min="0" max="2000" step="0.01" placeholder="0" value={s.weight} onChange={e => updateExercise(i, old => ({...old, sets: old.sets.map((v,n) => j === n ? {...v,weight: e.target.value} : v)}))}/><input aria-label={`动作 ${i+1} 第 ${j+1} 组次数`} type="number" inputMode="numeric" required min="1" max="1000" step="1" placeholder="10" value={s.reps} onChange={e => updateExercise(i, old => ({...old, sets: old.sets.map((v,n) => j === n ? {...v,reps: e.target.value} : v)}))}/><button type="button" className="icon-button" disabled={ex.sets.length === 1} aria-label={`删除动作 ${i+1} 第 ${j+1} 组`} onClick={() => updateExercise(i, old => ({...old, sets: old.sets.filter((_,n) => n !== j)}))}><Icon name="close" size={16}/></button></div>)}<button type="button" className="add-set" disabled={ex.sets.length >= 50} onClick={() => updateExercise(i, old => ({...old, sets: [...old.sets, {...old.sets[old.sets.length-1]}]}))}><Icon name="plus" size={15}/>添加一组</button></div>;})}<button type="button" className="button dashed full" disabled={items.length >= 30} onClick={() => {setItems([...items, {name: '', sets: [{weight: '', reps: ''}]}]); setDirty(true);}}><Icon name="plus" size={18}/>添加动作</button><p className="form-hint">自重训练可填 0 kg；所有重量均按实际使用重量记录。</p></div>}{kind==='body'&&<details className="manual-extra body-extra-editor"><summary>更多身体指标与报告信息</summary><div className="review-grid">{bodyFields.filter(([k])=>!['weight','bodyFat','waist'].includes(k)).map(([k,label,unit])=><label key={k}>{label} {unit}<input type="number" step="any" value={extraBody[k]} onChange={e=>setExtraBody({...extraBody,[k]:e.target.value})}/></label>)}</div><div className="form-row"><label>原报告体型标签<input value={bodyType} onChange={e=>setBodyType(e.target.value)} maxLength={50}/></label><label>测量时间<input type="time" value={measuredTime} onChange={e=>setMeasuredTime(e.target.value)}/></label></div></details>}{kind==='strength'&&<details className="manual-extra" open><summary>评分、教练备注与会员感受</summary>{['intensity','condition','coachNote','memberFeeling','nextTraining'].map((k,i)=><label key={k}>{['强度 / 10','状态 / 10','教练备注（原文）','会员感受（原文）','下节课预告'][i]}{i<2?<input type="number" min="1" max="10" step="any" value={extraTraining[k]} onChange={e=>setExtraTraining({...extraTraining,[k]:e.target.value})}/>:<textarea rows={3} maxLength={k==='nextTraining'?1000:2000} value={extraTraining[k]} onChange={e=>setExtraTraining({...extraTraining,[k]:e.target.value})}/>}</label>)}</details>}{error && <div className="form-error" role="alert">{error}</div>}</div><div className="modal-footer"><span className="save-note"><Icon name="cloud" size={17}/>保存到{profileName}</span><button type="button" className="button secondary" onClick={close}>取消</button><button type="submit" className="button primary">{busy ? '正在保存…' : '保存记录'}</button></div></fieldset></form></Modal>;
}
