import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { parseValue } from '../../lib/studioTheorems';
import { EXPERIMENTS, defaultsOf, eng, reportHtml, type Chart, type Experiment, type ParamDef } from '../../lib/virtualLabs';
import { LIBRARY_LABS } from '../../lib/libraryLabs';

const ALL = [...EXPERIMENTS, ...LIBRARY_LABS];
const SAVE_KEY = 'enginuity-virtual-lab-v1';

interface Bench { params: Record<string, number>; choices: Record<string, string>; rows: Record<string, number>[]; observations: string; conclusion: string }
type Stage = 'prepare' | 'measure' | 'write';
const STAGES: [Stage, string][] = [['prepare', 'Understand'], ['measure', 'Measure'], ['write', 'Write up']];
const FIELDS = ['All', ...new Set(ALL.map((e) => e.field))];

const clean = (n: number) => Number(n.toPrecision(10));
const clamp = (v: number, d: ParamDef) => Math.min(d.max, Math.max(d.min, v));

function ParamControl({ def, value, onChange }: { def: ParamDef; value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const pos = def.log ? Math.round((1000 * Math.log(value / def.min)) / Math.log(def.max / def.min)) : Math.round((1000 * (value - def.min)) / (def.max - def.min));
  const fromPos = (p: number) => {
    const raw = def.log ? def.min * Math.pow(def.max / def.min, p / 1000) : def.min + ((def.max - def.min) * p) / 1000;
    return clamp(clean(def.log ? Number(raw.toPrecision(3)) : Math.round(raw / def.step) * def.step), def);
  };
  const shown = def.unit ? eng(value, def.unit) : String(clean(value));
  const commit = () => {
    if (draft === null) return;
    const v = parseValue(draft);
    if (v !== null) onChange(clamp(v, def));
    setDraft(null);
  };
  return (
    <div className="vl-param">
      <label><span>{def.label}</span>
        <input className="vl-num" value={draft ?? shown} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} spellCheck={false} aria-label={def.label} />
      </label>
      <input type="range" min={0} max={1000} value={Number.isFinite(pos) ? pos : 0} onChange={(e) => onChange(fromPos(Number(e.target.value)))} aria-label={def.label + ' slider'} />
    </div>
  );
}

function VLChart({ chart, dark }: { chart: Chart; dark: boolean }) {
  const grid = dark ? '#26262a' : '#e4e4e7';
  const axis = dark ? '#8d8d90' : '#6c6c72';
  const x = chart.data.map((d) => d.x);
  const hasRight = chart.series.some((s) => s.axis === 'right');
  let ticks: number[] | undefined;
  if (chart.xLog && x.length > 1) {
    ticks = [];
    for (let e = Math.ceil(Math.log10(x[0]) - 1e-9); e <= Math.floor(Math.log10(x[x.length - 1]) + 1e-9); e++) ticks.push(Math.pow(10, e));
  }
  const mk = chart.marker;
  const mkAxis = mk ? chart.series.find((s) => s.key === mk.series)?.axis ?? 'left' : 'left';
  return (
    <div className="vl-chart">
      <ResponsiveContainer width="100%" height={310}>
        <LineChart data={chart.data} margin={{ top: 14, right: 18, bottom: 6, left: 6 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />
          <XAxis dataKey="x" type="number" scale={chart.xLog ? 'log' : 'linear'} domain={chart.xLog ? [x[0], x[x.length - 1]] : ['dataMin', 'dataMax']} ticks={ticks} tickFormatter={(v: number) => String(Number(v.toPrecision(3)))} tick={{ fill: axis, fontSize: 11 }} axisLine={{ stroke: grid }} tickLine={false} allowDataOverflow minTickGap={28}
            label={{ value: chart.xLabel, position: 'insideBottom', offset: -2, fill: axis, fontSize: 11 }} height={42} />
          <YAxis yAxisId="left" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => String(Number(v.toPrecision(3)))} label={{ value: chart.yLabel, angle: -90, position: 'insideLeft', fill: axis, fontSize: 11 }} />
          {hasRight && <YAxis yAxisId="right" orientation="right" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={46} label={{ value: chart.yRightLabel ?? '', angle: 90, position: 'insideRight', fill: axis, fontSize: 11 }} />}
          <Tooltip contentStyle={{ background: dark ? '#0e0e10' : '#fff', border: `1px solid ${grid}`, borderRadius: 10, fontSize: 12, color: dark ? '#f1f1ee' : '#1b1b1e' }} labelFormatter={(v) => `${chart.xLabel.split(' (')[0]}: ${Number(Number(v).toPrecision(4))}`} formatter={(v, n) => [Number(Number(v).toPrecision(4)), String(n)]} />
          <Legend verticalAlign="top" wrapperStyle={{ fontSize: 12, color: axis, paddingBottom: 8 }} />
          {chart.series.map((s) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} yAxisId={s.axis ?? 'left'} stroke={s.color} strokeWidth={2.2} dot={false} isAnimationActive={false} />)}
          {mk && <ReferenceDot x={mk.x} y={mk.y} yAxisId={mkAxis} r={6} fill="#e9c46e" stroke={dark ? '#0e0e10' : '#fff'} strokeWidth={2} ifOverflow="extendDomain" />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function VirtualLabs() {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [id, setId] = useState(ALL[0].id);
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState<Stage>('measure');
  const [open, setOpen] = useState(false);
  const [field, setField] = useState('All');
  const [step, setStep] = useState(0);
  const [benches, setBenches] = useState<Record<string, Bench>>(() => {
    let saved: Record<string, Bench> = {};
    try { saved = JSON.parse(window.localStorage.getItem(SAVE_KEY) ?? '{}') ?? {}; } catch { /* storage blocked or corrupt */ }
    return Object.fromEntries(ALL.map((e) => {
      const d = defaultsOf(e), s = saved[e.id];
      return [e.id, { params: { ...d.params, ...s?.params }, choices: { ...d.choices, ...s?.choices }, rows: s?.rows ?? [], observations: s?.observations ?? '', conclusion: s?.conclusion ?? '' }];
    }));
  });
  // readings and write-ups survive a refresh
  useEffect(() => { try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(benches)); } catch { /* storage blocked */ } }, [benches]);
  const shownList = ALL.filter((e) => (field === 'All' || e.field === field) && `${e.title} ${e.field} ${e.aim}`.toLowerCase().includes(query.trim().toLowerCase()));
  const [copied, setCopied] = useState(false);

  const exp = ALL.find((e) => e.id === id) as Experiment;
  const bench = benches[id];
  const patch = (next: Partial<Bench>) => setBenches((b) => ({ ...b, [id]: { ...b[id], ...next } }));
  const run = useMemo(() => exp.run(bench.params, bench.choices), [exp, bench.params, bench.choices]);
  const analysis = useMemo(() => exp.analyse(bench.rows, bench.params, bench.choices), [exp, bench.rows, bench.params, bench.choices]);

  const record = () => { patch({ rows: [...bench.rows, run.row].slice(-30) }); };
  const choose = (next: string) => { setId(next); setStep(0); setStage('prepare'); setOpen(true); };
  const csv = () => [exp.columns.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`).join(','), ...bench.rows.map((r) => exp.columns.map((c) => r[c.key].toFixed(c.digits)).join(','))].join('\n');
  const copyCsv = async () => { try { await navigator.clipboard.writeText(csv()); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* clipboard blocked */ } };
  const download = () => {
    const blob = new Blob([reportHtml(exp, bench.params, bench.choices, bench.rows, bench.observations, bench.conclusion)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${exp.id}-lab-report.html`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const table = (rows: Record<string, number>[], first: number) => (
    <div className="cs-table-wrap"><table className="cs-table">
      <thead><tr><th>#</th>{exp.columns.map((c) => <th key={c.key}>{c.label}{c.unit ? ` (${c.unit})` : ''}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={first + i}><td>{first + i + 1}</td>{exp.columns.map((c) => <td key={c.key}>{r[c.key].toFixed(c.digits)}</td>)}</tr>)}</tbody>
    </table></div>
  );

  if (!open) {
    return (
      <div className="vl-gallery">
        <div className="vl-bar">
          <div className="vl-chips">{FIELDS.map((f) => <button key={f} type="button" aria-pressed={field === f} onClick={() => setField(f)}>{f}</button>)}</div>
          <input className="vl-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${ALL.length} experiments`} aria-label="Search experiments" />
        </div>
        <div className="vl-cards">
          {shownList.map((e) => {
            const n = benches[e.id].rows.length;
            return (
              <button key={e.id} type="button" className="vl-card" onClick={() => choose(e.id)}>
                <small>{e.field}</small><b>{e.title}</b><p>{e.aim}</p>
                <span>{n ? `Continue · ${n} reading${n === 1 ? '' : 's'}` : 'Start experiment'} →</span>
              </button>
            );
          })}
        </div>
        {!shownList.length && <p className="cs-fine">No experiment matches that search.</p>}
      </div>
    );
  }

  return (
    <div className="vl-work">
      <header className="vl-top">
        <button type="button" className="cs-btn quiet" onClick={() => setOpen(false)}>← All experiments</button>
        <div><small>{exp.field}</small><h2>{exp.title}</h2></div>
        <nav className="vl-steps" aria-label="Lab stages">
          {STAGES.map(([k, label], i) => <button key={k} type="button" aria-current={stage === k ? 'step' : undefined} onClick={() => setStage(k)}><i>{i + 1}</i>{label}</button>)}
        </nav>
      </header>

      {stage === 'prepare' && (
        <section className="cs-card wide vl-prepare">
          <p className="vl-aim"><b>Aim.</b> {exp.aim}</p>
          <div className="vl-cols">
            <div className="vl-sheet"><h4>Procedure</h4><ol>{exp.procedure.map((t) => <li key={t}>{t}</li>)}</ol></div>
            <div className="vl-sheet"><h4>Theory</h4>{exp.theory.map((t) => <p key={t}>{t}</p>)}<h4>Apparatus</h4><ul>{exp.apparatus.map((a) => <li key={a}>{a}</li>)}</ul></div>
          </div>
          <div><button type="button" className="cs-btn primary" onClick={() => setStage('measure')}>Start measuring →</button></div>
        </section>
      )}

      {stage === 'measure' && (
        <>
          <div className="vl-guide">
            <span>Step {step + 1} of {exp.procedure.length}</span>
            <p>{exp.procedure[step]}</p>
            <button type="button" className="cs-btn" onClick={() => setStep(step - 1)} disabled={step === 0} aria-label="Previous step">←</button>
            <button type="button" className="cs-btn" onClick={() => setStep(step + 1)} disabled={step === exp.procedure.length - 1} aria-label="Next step">→</button>
          </div>
          <div className="vl-bench">
            <section className="cs-card vl-controls">
              <h3>Controls</h3>
              {(exp.choices ?? []).map((c) => (
                <label key={c.id} className="cs-field"><span>{c.label}</span>
                  <select value={bench.choices[c.id]} onChange={(e) => patch({ choices: { ...bench.choices, [c.id]: e.target.value } })}>{c.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                </label>
              ))}
              {exp.params.map((d) => <ParamControl key={d.id} def={d} value={bench.params[d.id]} onChange={(v) => patch({ params: { ...bench.params, [d.id]: v } })} />)}
              <button type="button" className="cs-btn primary vl-record" onClick={record}><Plus size={14} />Record reading{bench.rows.length ? ` (${bench.rows.length})` : ''}</button>
            </section>
            <section className="cs-card vl-scope">
              <div className="vl-read">{run.readouts.map((r) => <div key={r.label}><span>{r.label}</span><b>{r.value}</b></div>)}</div>
              <VLChart chart={run.chart} dark={dark} />
              {run.status && <p className={`vl-status ${run.status.tone}`} role="status">{run.status.text}</p>}
              {bench.rows.length ? (
                <>
                  {table(bench.rows.slice(-3), Math.max(0, bench.rows.length - 3))}
                  <div className="cs-row-actions">
                    <button type="button" className="cs-btn" onClick={() => patch({ rows: bench.rows.slice(0, -1) })}>Undo last reading</button>
                    <button type="button" className="cs-btn primary" onClick={() => setStage('write')}>Write up →</button>
                  </div>
                </>
              ) : <p className="cs-fine">Set the controls, then press Record reading. Your latest readings appear here.</p>}
            </section>
          </div>
        </>
      )}

      {stage === 'write' && (
        <div className="vl-cols">
          <section className="cs-card wide">
            <h3>Readings ({bench.rows.length})</h3>
            {bench.rows.length ? table(bench.rows, 0) : <p className="cs-fine">No readings yet. Go to Measure and record some.</p>}
            <div className="cs-row-actions">
              <button type="button" className="cs-btn" onClick={copyCsv} disabled={!bench.rows.length}><Copy size={13} />{copied ? 'Copied' : 'Copy as CSV'}</button>
              <button type="button" className="cs-btn" onClick={() => { if (window.confirm('Clear all readings for this experiment?')) patch({ rows: [] }); }} disabled={!bench.rows.length}><Trash2 size={13} />Clear</button>
            </div>
            <div className="vl-analysis"><h4>What your readings show</h4>{analysis.map((l) => <p key={l}>{l}</p>)}</div>
          </section>
          <section className="cs-card wide">
            <h3>In your own words</h3>
            <label className="cs-field"><span>Observations</span><textarea className="cs-net" rows={6} value={bench.observations} onChange={(e) => patch({ observations: e.target.value })} placeholder="What did you see as you changed the controls?" /></label>
            <label className="cs-field"><span>Conclusion</span><textarea className="cs-net" rows={4} value={bench.conclusion} onChange={(e) => patch({ conclusion: e.target.value })} placeholder="Did the results agree with the theory? Why or why not?" /></label>
            <button type="button" className="cs-btn primary" onClick={download}><Download size={14} />Download report</button>
            <span className="cs-fine">Opens in any browser. Use Print, then Save as PDF to hand it in.</span>
          </section>
        </div>
      )}
    </div>
  );
}
