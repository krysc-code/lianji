import { useEffect, useMemo, useRef, useState } from 'react';
import type { FitnessRecord } from './lib/fitness';
import { analyzeExcel, excelFields, parseExcel } from './excel-parser';
import type { ExcelRow, ExcelTable } from './excel-parser';

type Props = { profileName: string; records: FitnessRecord[]; today: string; onSave: (rows: ExcelRow[], name: string) => Promise<void>; onClose: () => void };
export function ExcelImport({profileName, records, today, onSave, onClose}: Props) {
  const dialog = useRef<HTMLDialogElement>(null), editor = useRef<HTMLDetailsElement>(null), alive = useRef(true);
  const [table, setTable] = useState<ExcelTable | null>(null), [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false), [selected, setSelected] = useState(0), [page, setPage] = useState(0);
  const rows = table?.rows;
  const analysis = useMemo(() => analyzeExcel(rows || [], records, fileName, today), [rows, records, fileName, today]);
  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement as HTMLElement, overflow = document.body.style.overflow;
    dialog.current?.showModal(); document.body.style.overflow = 'hidden';
    return () => { alive.current = false; document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  useEffect(() => { setConfirmed(false); setPage(0); }, [rows, records]);
  const close = () => {
    if (saving) return;
    if (table && !window.confirm('表格尚未保存，关闭后需要重新选择文件。确定关闭吗？')) return;
    onClose();
  };
  async function choose(file?: File) {
    if (!file || busy || saving) return;
    if (table && !window.confirm('替换文件会清除当前未保存的修改，继续吗？')) return;
    setBusy(true); setError('');
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('表格文件不能超过 10 MB。');
      const buffer = await file.arrayBuffer();
      if (!alive.current) return;
      const parsed = parseExcel(buffer, file.name);
      setTable(parsed); setFileName(file.name); setSelected(0); setConfirmed(false);
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : '无法读取表格，请检查文件格式。'); }
    finally { if (alive.current) setBusy(false); }
  }
  const change = (patch: Partial<ExcelRow>) => {
    setError('');
    setTable(old => old && ({...old, rows: old.rows.map((row, i) => i === selected ? {...row, ...patch} : row)}));
  };
  const locate = (id: string) => {
    const index = rows?.findIndex(row => row.id === id) ?? -1;
    if (index < 0) return;
    setSelected(index);
    if (editor.current) { editor.current.open = true; editor.current.scrollIntoView({block:'start', behavior:'smooth'}); }
  };
  async function save() {
    if (!rows || !confirmed || busy || saving || analysis.errors.length || !analysis.inputs.length) return;
    setSaving(true); setError('');
    try { await onSave(rows, fileName); }
    catch (e) { setError(e instanceof Error ? e.message : '保存失败，内容已保留，请重试。'); }
    finally { if (alive.current) setSaving(false); }
  }
  const selectedRow = rows?.[selected];
  const pages = Math.ceil(analysis.inputs.length / 5);
  return <dialog ref={dialog} className="import-modal excel-modal" aria-labelledby="excel-title" onCancel={e => {e.preventDefault(); close();}}>
    <header className="import-header"><div><span className="import-eyebrow">表格录入</span><h2 id="excel-title">把每一组，记下来</h2><p>录入到：{profileName} · 每次训练默认 60 分钟</p></div><button className="icon-button" aria-label="关闭表格录入" disabled={saving} onClick={close}>✕</button></header>
    <div className="import-toolbar"><label className={`button primary file-button ${busy || saving ? 'disabled' : ''}`}>{busy ? '正在读取…' : table ? '更换表格' : '选择表格'}<input aria-label="上传 Excel 训练表格" type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" disabled={busy || saving} onChange={e => {void choose(e.target.files?.[0]); e.target.value = '';}}/></label><span>XLSX / XLS / CSV · ≤10 MB<br/>文件在本机解析，核对后才会保存。</span></div>
    <div className="excel-content" aria-busy={busy || saving}>
      {!table ? <div className="excel-empty" onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); void choose(e.dataTransfer.files[0]);}}><h3>上传逐组训练明细</h3><p>支持你提供的表格格式：</p><p className="excel-columns">日期 · 课程名称 · 动作名称 · 训练部位 · 总组数 · 组次 · 重量(kg) · 次数 · 握法/备注</p><p>同日同动作的不同组次合并，重复组次跳过；同一组数值不一致时提示核对。当前用户已保存的同日动作会跳过。</p></div> : <>
        <div className="excel-file"><strong>{fileName}</strong><span>{table.sheets.join('、')} · {rows!.length} 行明细</span></div>
        <div className="excel-summary" role="status"><div><strong>{analysis.inputs.length}</strong><span>次待录入训练</span></div><div><strong>{analysis.actions}</strong><span>个新动作</span></div><div><strong>{analysis.sets}</strong><span>组有效数据</span></div></div>
        {!!analysis.updates && <p className="inline-info">其中 {analysis.updates} 次会补充到同日期、同课程的已有训练，保留原时长与已有动作。</p>}
        <p className="form-hint">同一天＋同一动作合并核对，不同日期分别保留。“总组数”只用于检查，不重复乘算。</p>
        {(analysis.duplicateRows > 0 || analysis.excludedRows > 0) && <p className="inline-info">已跳过 {analysis.duplicateRows} 行重复组次，手动排除 {analysis.excludedRows} 行。</p>}
        {!!analysis.existingActions.length && <details className="excel-notice"><summary>跳过 {analysis.existingActions.length} 个已保存的同日动作</summary><p>已有动作的重量、次数和备注保持原样。如需调整，请到训练日志中编辑。</p><ul>{analysis.existingActions.map(name => <li key={name}>{name}</li>)}</ul></details>}
        {!!table.notices.length && <details className="excel-notice" open><summary>文件读取提示</summary><ul>{table.notices.map((notice, i) => <li key={i}>{notice}</li>)}</ul></details>}
        {!!analysis.errors.length && <section className="excel-issues form-error" aria-label="待修正问题"><strong>有 {analysis.errors.length} 个问题，修正后才能保存</strong><ul>{analysis.errors.slice(0, 50).map((issue, i) => <li key={i}>{issue.message}{issue.row && <button className="text-button" onClick={() => locate(issue.row)}>修改此行</button>}</li>)}</ul>{analysis.errors.length > 50 && <p>先显示前 50 个问题，修正后会继续显示其余问题。</p>}</section>}
        {!!analysis.warnings.length && <details className="excel-notice" open><summary>{analysis.warnings.length} 项需要核对</summary><ul>{analysis.warnings.slice(0, 50).map((issue, i) => <li key={i}>{issue.message}<button className="text-button" onClick={() => locate(issue.row)}>查看此行</button></li>)}</ul>{analysis.warnings.length > 50 && <p>其余提示可通过逐项预览核对。</p>}</details>}
        <details ref={editor} className="excel-editor"><summary>修改原始行 / 选择不录入的行</summary><fieldset disabled={saving || busy}>
          <div className="excel-pager"><button className="button secondary" disabled={selected === 0} onClick={() => setSelected(selected - 1)}>上一行</button><label>第 <input aria-label="选择明细行" type="number" min="1" max={rows!.length} value={selected + 1} onChange={e => {const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= rows!.length) setSelected(n - 1);}}/> / {rows!.length} 行</label><button className="button secondary" disabled={selected >= rows!.length - 1} onClick={() => setSelected(selected + 1)}>下一行</button></div>
          {selectedRow && <><p className="form-hint">原表位置：{selectedRow.sheet} 第 {selectedRow.line} 行</p><label className="excel-check"><input type="checkbox" checked={!selectedRow.excluded} onChange={e => change({excluded:!e.target.checked})}/>录入此行</label><div className="review-grid">{excelFields.map(([key, label]) => <label key={key} className={key === 'note' ? 'excel-wide' : ''}>{label}{key === 'note' ? <textarea rows={3} value={selectedRow[key]} onChange={e => change({[key]:e.target.value})}/> : <input value={selectedRow[key]} inputMode={['weight','reps','group','total'].includes(key) ? 'decimal' : 'text'} onChange={e => change({[key]:e.target.value})}/>}</label>)}</div></>}
        </fieldset></details>
        <section className="excel-preview" aria-label="合并后的训练预览"><h3>将要保存的训练</h3>{!analysis.inputs.length && <p className="form-hint">{analysis.errors.length ? '请先修正上方问题。' : '没有新动作需要录入；已有的同日动作不会再次添加。'}</p>}{analysis.inputs.slice(page * 5, page * 5 + 5).map((input, i) => input.kind === 'strength' && <details key={`${page}-${i}`}><summary><strong>{input.date} · {input.data.title}</strong><span>{input.data.duration === null ? '时长未记录' : `${input.data.duration} 分钟`} · {input.data.exercises.length} 个动作 · {input.data.exercises.reduce((n, e) => n + e.sets.length, 0)} 组</span></summary>{input.data.exercises.map(ex => <div className="excel-exercise" key={ex.name}><h4>{ex.name}</h4><div className="excel-sets">{ex.sets.map((set, j) => <span key={j}>第 {j + 1} 组：{set.weight} kg × {set.reps} 次</span>)}</div>{ex.note && <p>{ex.note}</p>}</div>)}</details>)}{pages > 1 && <div className="excel-pager"><button className="button secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button><span>{page + 1} / {pages}</span><button className="button secondary" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>下一页</button></div>}</section>
        <label className="excel-check"><input type="checkbox" checked={confirmed} disabled={busy || saving || !analysis.inputs.length || !!analysis.errors.length} onChange={e => setConfirmed(e.target.checked)}/>已核对日期、各组数值、备注及以上提示，确认录入到{profileName}。</label>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <footer className="import-footer"><button className="button secondary" disabled={saving} onClick={close}>关闭</button><button className="button primary" disabled={!confirmed || busy || saving || !!analysis.errors.length || !analysis.inputs.length} onClick={() => void save()}>{saving ? '正在保存…' : `确认录入 ${analysis.inputs.length} 次训练`}</button></footer>
  </dialog>;
}
