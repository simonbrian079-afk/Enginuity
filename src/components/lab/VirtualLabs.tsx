import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Copy, Download, FlaskConical, Plus, Trash2 } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { parseValue } from '../../lib/studioTheorems';
import { EXPERIMENTS, defaultsOf, eng, reportHtml, type Chart, type Experiment, type ParamDef } from '../../lib/virtualLabs';

interface Bench { params: Record<string, number>; choices: Record<string, string>; rows: Record<string, number>[]; observations: string; conclusion: string }
type Tab = 'procedure' | 'theory' | 'readings' | 'report';
const TABS: [Tab, string][] = [['procedure', 'Procedure'], ['theory', 'Theory'], ['readings', 'Readings'], ['report', 'Report']];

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
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={chart.data} margin={{ top: 14, right: 18, bottom: 6, left: 6 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />
          <XAxis dataKey="x" type="number" scale={chart.xLog ? 'log' : 'linear'} domain={chart.xLog ? [x[0], x[x.length - 1]] : ['dataMin', 'dataMax']} ticks={ticks} tickFormatter={(v: number) => String(Number(v.toPrecision(3)))} tick={{ fill: axis, fontSize: 11 }} axisLine={{ stroke: grid }} tickLine={false} allowDataOverflow
            label={{ value: chart.xLabel, position: 'insideBottom', offset: -2, fill: axis, fontSize: 11 }} height={42} />
          <YAxis yAxisId="left" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => String(Number(v.toPrecision(3)))} label={{ value: chart.yLabel, angle: -90, position: 'insideLeft', fill: axis, fontSize: 11 }} />
          {hasRight && <YAxis yAxisId="right" orientation="right" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={46} label={{ value: chart.yRightLabel ?? '', angle: 90, position: 'insideRight', fill: axis, fontSize: 11 }} />}
          <Tooltip contentStyle={{ background: dark ? '#0e0e10' : '#fff', border: `1px solid ${grid}`, borderRadius: 10, fontSize: 12, color: dark ? '#f1f1ee' : '#1b1b1e' }} labelFormatter={(v) => `${chart.xLabel.split(' (')[0]}: ${Number(Number(v).toPrecision(4))}`} formatter={(v, n) => [Number(Number(v).toPrecision(4)), String(n)]} />
          <Legend wrapperStyle={{ fontSize: 12, color: axis }} />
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
  const [id, setId] = useState(EXPERIMENTS[0].id);
  const [tab, setTab] = useState<Tab>('procedure');
  const [benches, setBenches] = useState<Record<string, Bench>>(() =>
    Object.fromEntries(EXPERIMENTS.map((e) => [e.id, { ...defaultsOf(e), rows: [], observations: '', conclusion: '' }])));
  const [copied, setCopied] = useState(false);

  const exp = EXPERIMENTS.find((e) => e.id === id) as Experiment;
  const bench = benches[id];
  const patch = (next: Partial<Bench>) => setBenches((b) => ({ ...b, [id]: { ...b[id], ...next } }));
  const run = useMemo(() => exp.run(bench.params, bench.choices), [exp, bench.params, bench.choices]);
  const analysis = useMemo(() => exp.analyse(bench.rows, bench.params, bench.choices), [exp, bench.rows, bench.params, bench.choices]);

  const record = () => { patch({ rows: [...bench.rows, run.row].slice(-30) }); setTab('readings'); };
  const csv = () => [exp.columns.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`).join(','), ...bench.rows.map((r) => exp.columns.map((c) => r[c.key].toFixed(c.digits)).join(','))].join('\n');
  const copyCsv = async () => { try { await navigator.clipboard.writeText(csv()); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* clipboard blocked */ } };
  const download = () => {
    const blob = new Blob([reportHtml(exp, bench.params, bench.choices, bench.rows, bench.observations, bench.conclusion)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${exp.id}-lab-report.html`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="vl-root">
      <nav className="vl-list" aria-label="Experiments">
        {EXPERIMENTS.map((e) => (
          <button key={e.id} type="button" className="vl-exp" aria-pressed={e.id === id} onClick={() => { setId(e.id); setTab('procedure'); }}>
            <small>{e.field}</small><b>{e.title}</b>
          </button>
        ))}
      </nav>

      <div className="vl-main">
        <header className="vl-head">
          <span className="vl-ico"><FlaskConical size={18} /></span>
          <div><p className="lab-eyebrow">{exp.field} laboratory</p><h2>{exp.title}</h2><p className="vl-aim"><b>Aim.</b> {exp.aim}</p></div>
        </header>

        <div className="vl-bench">
          <section className="cs-card vl-controls">
            <h3>Bench</h3>
            {exp.params.map((d) => <ParamControl key={d.id} def={d} value={bench.params[d.id]} onChange={(v) => patch({ params: { ...bench.params, [d.id]: v } })} />)}
            {(exp.choices ?? []).map((c) => (
              <label key={c.id} className="cs-field"><span>{c.label}</span>
                <select value={bench.choices[c.id]} onChange={(e) => patch({ choices: { ...bench.choices, [c.id]: e.target.value } })}>{c.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              </label>
            ))}
            <button type="button" className="cs-btn primary vl-record" onClick={record}><Plus size={14} />Record reading</button>
          </section>

          <section className="cs-card vl-scope">
            <h3>Instruments</h3>
            <div className="vl-read">{run.readouts.map((r) => <div key={r.label}><span>{r.label}</span><b>{r.value}</b></div>)}</div>
            {run.status && <p className={`vl-status ${run.status.tone}`} role="status">{run.status.text}</p>}
            <VLChart chart={run.chart} dark={dark} />
          </section>
        </div>

        <section className="cs-card vl-tabs">
          <div className="cs-seg" role="tablist" aria-label="Lab sheet">
            {TABS.map(([t, label]) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{label}{t === 'readings' && bench.rows.length ? ` (${bench.rows.length})` : ''}</button>)}
          </div>

          {tab === 'procedure' && (
            <div className="vl-sheet">
              <h4>Apparatus</h4><ul>{exp.apparatus.map((a) => <li key={a}>{a}</li>)}</ul>
              <h4>Procedure</h4><ol>{exp.procedure.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          )}
          {tab === 'theory' && <div className="vl-sheet">{exp.theory.map((t) => <p key={t}>{t}</p>)}</div>}
          {tab === 'readings' && (
            <div className="vl-sheet">
              {bench.rows.length === 0 ? <p className="cs-fine">No readings yet. Set the bench and press Record reading.</p> : (
                <div className="cs-table-wrap"><table className="cs-table">
                  <thead><tr><th>#</th>{exp.columns.map((c) => <th key={c.key}>{c.label}{c.unit ? ` (${c.unit})` : ''}</th>)}</tr></thead>
                  <tbody>{bench.rows.map((r, i) => <tr key={i}><td>{i + 1}</td>{exp.columns.map((c) => <td key={c.key}>{r[c.key].toFixed(c.digits)}</td>)}</tr>)}</tbody>
                </table></div>
              )}
              <div className="cs-row-actions">
                <button type="button" className="cs-btn" onClick={copyCsv} disabled={!bench.rows.length}><Copy size={13} />{copied ? 'Copied' : 'Copy as CSV'}</button>
                <button type="button" className="cs-btn" onClick={() => patch({ rows: bench.rows.slice(0, -1) })} disabled={!bench.rows.length}>Remove last</button>
                <button type="button" className="cs-btn" onClick={() => patch({ rows: [] })} disabled={!bench.rows.length}><Trash2 size={13} />Clear table</button>
              </div>
              <div className="vl-analysis"><h4>What your readings show</h4>{analysis.map((l) => <p key={l}>{l}</p>)}</div>
            </div>
          )}
          {tab === 'report' && (
            <div className="vl-sheet">
              <label className="cs-field"><span>Observations</span><textarea className="cs-net" rows={4} value={bench.observations} onChange={(e) => patch({ observations: e.target.value })} placeholder="What did you see as you changed the bench?" /></label>
              <label className="cs-field"><span>Conclusion</span><textarea className="cs-net" rows={3} value={bench.conclusion} onChange={(e) => patch({ conclusion: e.target.value })} placeholder="Did the results agree with the theory? Why or why not?" /></label>
              <div className="cs-row-actions"><button type="button" className="cs-btn primary" onClick={download}><Download size={14} />Download report</button><span className="cs-fine">Opens in any browser. Use Print, then Save as PDF to hand it in.</span></div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
