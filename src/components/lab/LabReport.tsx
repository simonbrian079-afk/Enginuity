import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, ImagePlus, Trash2 } from 'lucide-react';
import { buildDocx, type Block } from '../../lib/docx';
import { analyse, drawGraph, parseRows } from '../../lib/labAnalysis';
import { basket, removeFigure, subscribe, type Figure as Shelved } from '../../lib/reportBasket';
import { EXPERIMENTS } from '../../lib/virtualLabs';
import { LIBRARY_LABS } from '../../lib/libraryLabs';

const KEY = 'enginuity-lab-report-v1';
const DETAILS = [['unit', 'Unit name'], ['code', 'Unit code'], ['department', 'Department'], ['course', 'Course'], ['title', 'Task title'], ['exercise', 'Date of exercise'], ['submission', 'Date of submission']] as const;
// same order as the department's report layout; prompts guide the student's own writing
const SECTIONS = [
  ['introduction', 'Introduction', 'What is the circuit or method, and where is it used?'],
  ['apparatus', 'Tools and Apparatus', 'One item per line.'],
  ['procedure', 'Procedure', 'One step per line, taken from your lab manual and what you actually did.'],
  ['aim', 'Aim', 'One sentence.'],
  ['objectives', 'Objectives', 'One objective per line.'],
  ['theory', 'Theory', 'The principle and equations, in your own words.'],
  ['results', 'Results', 'Commas between columns, first line headings with units. Column 1 is what you varied, column 2 what you measured.'],
  ['analysis', 'Data analysis', 'Calculations, then what the results show. Answer the manual’s questions here.'],
  ['errors', 'Sources of Error', 'One per line. Only ones that applied to your set-up.'],
  ['recommendations', 'Recommendations', 'One per line.'],
  ['conclusion', 'Conclusions', 'Answer each objective, with your numbers.'],
  ['references', 'References', 'Paste the references you want used, one per line. They are numbered exactly as given.'],
] as const;
const LISTS: Record<string, 'number' | 'bullet'> = { apparatus: 'number', procedure: 'number', objectives: 'bullet', errors: 'bullet', recommendations: 'bullet', conclusion: 'bullet', references: 'number' };

interface Figure { url: string; width: number; height: number; caption: string }
type Report = { fields: Record<string, string>; figure: Figure | null; graph?: Figure | null };
const EMPTY: Report = { fields: {}, figure: null };
const load = (): Report => {
  try { return { ...EMPTY, ...JSON.parse(window.localStorage.getItem(KEY) ?? '{}') }; } catch { return EMPTY; }
};
const rowsOf = parseRows;

export default function LabReport() {
  const [report, setReport] = useState<Report>(load);
  const [current, setCurrent] = useState<string>('details');
  const [note, setNote] = useState('');
  const [shelf, setShelf] = useState<Shelved[]>(basket);
  useEffect(() => subscribe(() => setShelf(basket())), []);
  const place = (item: Shelved, where: 'figure' | 'graph') => {
    setReport((r) => ({ ...r, [where]: { url: item.url, width: item.width, height: item.height, caption: item.caption } }));
    setCurrent(where === 'figure' ? 'procedure' : 'analysis');
    setNote(where === 'figure' ? 'Circuit diagram placed in Procedure.' : 'Graph placed in Data analysis.');
  };
  const f = report.fields;
  const set = (key: string, value: string) => setReport((r) => ({ ...r, fields: { ...r.fields, [key]: value } }));
  useEffect(() => {
    try { window.localStorage.setItem(KEY, JSON.stringify(report)); } catch { setNote('This browser could not save your draft. Export it before leaving.'); }
  }, [report]);

  const importLab = (id: string) => {
    const exp = [...EXPERIMENTS, ...LIBRARY_LABS].find((e) => e.id === id);
    let bench: { rows?: Record<string, number>[]; observations?: string; conclusion?: string } | undefined;
    try { bench = JSON.parse(window.localStorage.getItem('enginuity-virtual-lab-v1') ?? '{}')[id]; } catch { /* nothing saved */ }
    if (!exp || !bench?.rows?.length) { setNote('Record readings for that experiment in the Virtual Lab first.'); return; }
    if ((f.results || f.analysis || f.conclusion) && !window.confirm('Replace the matching sections with this experiment?')) return;
    const head = exp.columns.map((c) => (c.unit ? `${c.label} (${c.unit})` : c.label));
    const rows = bench.rows.map((r) => exp.columns.map((c) => r[c.key].toFixed(c.digits)));
    setReport((old) => ({ ...old, fields: { ...old.fields, title: exp.title, aim: exp.aim, apparatus: exp.apparatus.join('\n'), results: [head, ...rows].map((r) => r.join(', ')).join('\n'), analysis: bench?.observations ?? '', conclusion: bench?.conclusion ?? '' } }));
    setNote('Imported your readings and notes. Theory and procedure are left for you to write.');
  };

  const addFigure = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_500_000) { setNote('Choose an image smaller than 1.5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result), img = new Image();
      img.onload = () => setReport((r) => ({ ...r, figure: { url, width: img.width, height: img.height, caption: 'Circuit diagram' } }));
      img.src = url;
    };
    reader.readAsDataURL(file);
  };

  const runAnalysis = () => {
    const out = analyse(rowsOf(f.results ?? ''), Number(f.vin), Number(f.xcol ?? 0), Number(f.ycol ?? 1));
    if (typeof out === 'string') { setNote(out); return; }
    const block = `${out.calculations}\n\n${out.findings}`;
    if (f.analysis && !window.confirm('Replace the Data analysis text with the new calculations?')) return;
    setReport((r) => ({ ...r, fields: { ...r.fields, analysis: block }, graph: { ...drawGraph(out), caption: `Graph of ${out.yLabel} against ${out.xLabel}` } }));
    setNote('Calculations and graph added to Data analysis. Check them against your manual.');
  };

  const exportWord = () => {
    // cover page, then the body starts on a new page
    const blocks: Block[] = DETAILS.map(([key, label]) => ({ type: 'centre' as const, text: `${label.toUpperCase()}: ${f[key] ?? ''}` }));
    const members = rowsOf(f.members ?? '');
    if (members.length) blocks.push({ type: 'table', rows: [['Name', 'Reg no.', 'Sign'], ...members.map((m) => [m[0] ?? '', m[1] ?? '', ''])] });
    blocks.push({ type: 'pagebreak' });
    const picture = (fig: Figure): Block => {
      const [head, data] = fig.url.split(',');
      return { type: 'image', data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), ext: head.includes('png') ? 'png' : 'jpeg', width: fig.width, height: fig.height, caption: fig.caption };
    };
    for (const [key, label] of SECTIONS) {
      const value = f[key]?.trim();
      const figure = key === 'procedure' ? report.figure : key === 'analysis' ? report.graph : null;
      if (!value && !figure) continue;
      blocks.push({ type: 'heading', text: label });
      if (value) {
        const kind = LISTS[key];
        if (key === 'results') blocks.push({ type: 'table', rows: rowsOf(value) });
        else if (kind) blocks.push({ type: 'text', text: value.split('\n').filter((l) => l.trim()).map((l, i) => `${kind === 'number' ? `${i + 1}.` : '•'} ${l.replace(/^\s*(\d+[.)]|[-•])\s*/, '')}`).join('\n') });
        else blocks.push({ type: 'text', text: value });
      }
      if (figure) blocks.push(picture(figure));
    }
    const url = URL.createObjectURL(new Blob([buildDocx(blocks) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(f.title || 'lab-report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const done = (key: string) => (key === 'details' ? Boolean(f.title && f.members) : Boolean(f[key]?.trim()));
  const steps: [string, string][] = [['details', 'Cover and names'], ...SECTIONS.map(([k, l]) => [k, l] as [string, string])];
  const at = steps.findIndex(([k]) => k === current);
  const section = SECTIONS.find(([k]) => k === current);
  const complete = steps.filter(([k]) => done(k)).length;
  const words = (f[current] ?? '').split(/\s+/).filter(Boolean).length;

  return (
    <div className="lr">
      <aside className="cs-card lr-side">
        <div className="lr-progress"><b>{complete}/{steps.length}</b><span>sections filled</span><progress value={complete} max={steps.length} /></div>
        {steps.map(([k, label]) => <button key={k} type="button" aria-current={k === current ? 'step' : undefined} onClick={() => setCurrent(k)}><i className={done(k) ? 'done' : ''} />{label}</button>)}
        <button type="button" className="cs-btn primary" onClick={exportWord} disabled={!complete}><Download size={14} />Export to Word</button>
        <button type="button" className="cs-btn quiet" onClick={() => { if (window.confirm('Clear the whole report?')) { setReport(EMPTY); setNote(''); } }}><Trash2 size={13} />New report</button>
      </aside>
      <section className="cs-card wide lr-main">
        {shelf.length > 0 && (
          <div className="lr-shelf" aria-label="Pictures from your Studios">
            <span className="cs-fine">From your Studios</span>
            <div>
              {shelf.map((f) => (
                <figure key={f.id}>
                  <img src={f.url} alt={f.caption} />
                  <figcaption>{f.caption}</figcaption>
                  <div>
                    <button type="button" className="cs-btn" onClick={() => place(f, f.kind === 'circuit' ? 'figure' : 'graph')}>{f.kind === 'circuit' ? 'Use in Procedure' : 'Use in Data analysis'}</button>
                    <button type="button" className="cs-btn quiet" onClick={() => removeFigure(f.id)} aria-label={`Remove ${f.caption}`}>Remove</button>
                  </div>
                </figure>
              ))}
            </div>
          </div>
        )}
        <ol className="lr-guide"><li>Optional: import an experiment you ran</li><li>Fill each section on the left</li><li>Export to Word</li></ol>
        <label className="cs-field"><span>Import readings from a Virtual Lab experiment</span>
          <select value="" onChange={(e) => importLab(e.target.value)}>
            <option value="">Choose an experiment…</option>
            {[...EXPERIMENTS, ...LIBRARY_LABS].map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        {note && <p className="vl-status ok" role="status">{note}</p>}
        <div className="lr-head">
          <h2>{steps[at][1]} <small>{at + 1} of {steps.length}</small></h2>
          <div className="lr-nav">
            <button type="button" className="cs-btn" disabled={at === 0} onClick={() => setCurrent(steps[at - 1][0])}>← Back</button>
            <button type="button" className="cs-btn primary" disabled={at === steps.length - 1} onClick={() => setCurrent(steps[at + 1][0])}>Next →</button>
          </div>
        </div>
        {section ? (
          <>
            <p className="cs-fine">{section[2]}</p>
            <textarea className="cs-net lr-text" value={f[current] ?? ''} onChange={(e) => set(current, e.target.value)} aria-label={section[1]} />
            {current === 'results' ? (
              <>
                {rowsOf(f.results ?? '').length > 0 && <div className="cs-table-wrap"><table className="cs-table"><tbody>{rowsOf(f.results).map((r, i) => <tr key={i}>{r.map((c, j) => (i ? <td key={j}>{c}</td> : <th key={j}>{c}</th>))}</tr>)}</tbody></table></div>}
                <div className="cs-row">
                  {(['xcol', 'ycol'] as const).map((k, n) => (
                    <label key={k} className="cs-field"><span>{n ? 'Plot (column)' : 'Against (column)'}</span>
                      <select value={f[k] ?? String(n)} onChange={(e) => set(k, e.target.value)}>{(rowsOf(f.results ?? '')[0] ?? []).map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select>
                    </label>
                  ))}
                </div>
                <label className="cs-field"><span>Input voltage in volts (frequency response only)</span><input inputMode="decimal" value={f.vin ?? ''} onChange={(e) => set('vin', e.target.value)} /></label>
                <button type="button" className="cs-btn primary lr-upload" onClick={runAnalysis}>Calculate and plot</button>
              </>
            ) : <span className="cs-fine">{words} words</span>}
            {current === 'analysis' && report.graph && <figure className="lr-figure"><img src={report.graph.url} alt={report.graph.caption} /></figure>}
            {current === 'procedure' && (
              <>
                <label className="cs-btn lr-upload"><ImagePlus size={14} />{report.figure ? 'Replace circuit diagram' : 'Add circuit diagram'}<input type="file" accept="image/png,image/jpeg" onChange={addFigure} hidden /></label>
                {report.figure && <figure className="lr-figure"><img src={report.figure.url} alt={report.figure.caption} /><button type="button" className="cs-btn quiet" onClick={() => setReport((r) => ({ ...r, figure: null }))}>Remove</button></figure>}
              </>
            )}
          </>
        ) : (
          <div className="vl-cols">{DETAILS.map(([k, label]) => <label key={k} className="cs-field"><span>{label}</span><input value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></label>)}<label className="cs-field"><span>Group members, one per line: name, reg number</span><textarea className="cs-net" rows={6} value={f.members ?? ''} onChange={(e) => set('members', e.target.value)} /></label></div>
        )}
      </section>
      <aside className="lr-preview" aria-label="Report preview">
        <p className="lr-preview-title">Live preview</p>
        <div className="lr-page">
          {DETAILS.some(([k]) => f[k]) && (
            <div className="lr-cover">{DETAILS.filter(([k]) => f[k]).map(([k, label]) => <p key={k}><b>{label.toUpperCase()}:</b> {f[k]}</p>)}</div>
          )}
          {rowsOf(f.members ?? '').length > 0 && (
            <table><tbody><tr><th>Name</th><th>Reg no.</th><th>Sign</th></tr>{rowsOf(f.members).map((m, i) => <tr key={i}><td>{m[0]}</td><td>{m[1]}</td><td /></tr>)}</tbody></table>
          )}
          {SECTIONS.map(([key, label]) => {
            const value = f[key]?.trim(), figure = key === 'procedure' ? report.figure : key === 'analysis' ? report.graph : null;
            if (!value && !figure) return null;
            const kind = LISTS[key];
            return (
              <div key={key} className={`lr-sec${key === current ? ' on' : ''}`} onClick={() => setCurrent(key)}>
                <h5>{label}</h5>
                {value && key === 'results' ? <table><tbody>{rowsOf(value).map((r, i) => <tr key={i}>{r.map((c, j) => (i ? <td key={j}>{c}</td> : <th key={j}>{c}</th>))}</tr>)}</tbody></table>
                  : value && kind ? <ol className={kind === 'bullet' ? 'dots' : ''}>{value.split('\n').filter((l) => l.trim()).map((l, i) => <li key={i}>{l.replace(/^\s*(\d+[.)]|[-•])\s*/, '')}</li>)}</ol>
                  : value && <p>{value}</p>}
                {figure && <img src={figure.url} alt={figure.caption} />}
              </div>
            );
          })}
          {!Object.values(f).some((v) => v?.trim()) && <p className="lr-empty">Your report appears here as you type.</p>}
        </div>
      </aside>
    </div>
  );
}
