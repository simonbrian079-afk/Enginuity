import { useState } from 'react';
import { Copy, Play, RefreshCw } from 'lucide-react';
import { describeTarget, solveReading, type CircuitReading } from '../../lib/circuitImage';
import { saveHistory } from '../../lib/supabase';
import type { PipelineResult } from '../../lib/pipeline';
import {
  deltaWyeOutcome, maxPowerOutcome, netlistToDoc, nortonOutcome, resolveTerminals, sourcesAreDC, superpositionOutcome,
  theveninOutcome, toNetlist, type Doc, type NodeInfo, type Outcome,
} from '../../lib/studioTheorems';

type Mode = 'thev' | 'norton' | 'mpt' | 'super' | 'delta' | 'exact';
const MODES: { id: Mode; label: string; blurb: string }[] = [
  { id: 'thev', label: 'Thevenin', blurb: 'Replace everything behind two terminals with one voltage source and one resistor.' },
  { id: 'norton', label: 'Norton', blurb: 'Replace everything behind two terminals with one current source and one resistor.' },
  { id: 'mpt', label: 'Maximum power', blurb: 'Find the load that draws the most power, and how much that is.' },
  { id: 'super', label: 'Superposition', blurb: 'Switch on one source at a time and add up what each one does.' },
  { id: 'delta', label: 'Delta / wye', blurb: 'Pick three resistors. A triangle becomes a star, and a star becomes a triangle.' },
  { id: 'exact', label: 'Full working', blurb: 'Solve a resistive circuit step by step in the solution workspace.' },
];

function Sketch({ s }: { s: NonNullable<Outcome['sketch']> }) {
  const zig = (x0: number, y0: number, horizontal: boolean) => {
    const pts: string[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const off = i === 0 || i === 10 ? 0 : i % 2 ? -6 : 6;
      pts.push(horizontal ? `${x0 + t * 70},${y0 + off}` : `${x0 + off},${y0 + t * 70}`);
    }
    return pts.join(' ');
  };
  const t = s.kind === 'thevenin';
  return (
    <svg className="cs-sketch" viewBox="0 0 330 130" role="img" aria-label={t ? 'Thevenin equivalent circuit' : 'Norton equivalent circuit'}>
      <path className="cs-sym" d="M50 20 H110 M180 20 H262 M50 110 H262" fill="none" />
      {t ? (
        <>
          <path className="cs-sym" d="M50 20 V47 M50 83 V110" fill="none" />
          <circle className="cs-sym" cx="50" cy="65" r="18" />
          <path className="cs-sym" d="M44 59 H56 M50 53 V65 M44 74 H56" fill="none" />
          <polyline className="cs-sym" points={zig(110, 20, true)} fill="none" />
          <text x="66" y="68" className="lbl">{s.main}</text>
          <text x="145" y="8" className="lbl mid">{s.rail}</text>
        </>
      ) : (
        <>
          <path className="cs-sym" d="M50 20 V47 M50 83 V110 M125 20 V28 M125 98 V110 M110 20 H180" fill="none" />
          <circle className="cs-sym" cx="50" cy="65" r="18" />
          <path className="cs-sym" d="M50 74 V56 M44 62 L50 55 L56 62" fill="none" />
          <polyline className="cs-sym" points={zig(125, 28, false)} fill="none" />
          <text x="74" y="68" className="lbl">{s.main}</text>
          <text x="140" y="80" className="lbl">{s.rail}</text>
        </>
      )}
      <circle className="cs-term on" cx="262" cy="20" r="4" /><circle className="cs-term on" cx="262" cy="110" r="4" />
      <text x="272" y="24" className="lbl">A {s.a}</text><text x="272" y="114" className="lbl">B {s.b}</text>
    </svg>
  );
}

export function StudioSolve({ doc, nodes, nodeOf, onLoad, onSolve }: {
  doc: Doc; nodes: NodeInfo[]; nodeOf: Map<string, number>; onLoad: (d: Doc) => void;
  onSolve?: (query: string, result: PipelineResult) => void;
}) {
  const [mode, setMode] = useState<Mode>('thev');
  const [termMode, setTermMode] = useState<'load' | 'nodes'>('load');
  const [loadId, setLoadId] = useState('');
  const [na, setNa] = useState<number | null>(null);
  const [nb, setNb] = useState<number | null>(null);
  const [target, setTarget] = useState('');
  const [what, setWhat] = useState<'current' | 'voltage' | 'power'>('current');
  const [tri, setTri] = useState<string[]>(['', '', '']);
  const [out, setOut] = useState<Outcome | null>(null);
  const [error, setError] = useState('');
  const [net, setNet] = useState('');
  const [netMsg, setNetMsg] = useState<string[]>([]);

  const passive = doc.parts.filter((p) => p.kind === 'R' || p.kind === 'C' || p.kind === 'L');
  const resistors = doc.parts.filter((p) => p.kind === 'R');
  const real = nodes.filter((n) => n.index !== 0);
  const loadSel = passive.some((p) => p.id === loadId) ? loadId : passive[passive.length - 1]?.id ?? '';
  const targetSel = passive.some((p) => p.id === target) ? target : passive[0]?.id ?? '';
  const aSel = na !== null && nodes.some((n) => n.index === na) ? na : real[real.length - 1]?.index ?? 1;
  const bSel = nb !== null && nodes.some((n) => n.index === nb) ? nb : 0;
  const triSel = [0, 1, 2].map((i) => (resistors.some((p) => p.id === tri[i]) ? tri[i] : resistors[i]?.id ?? ''));
  const info = MODES.find((m) => m.id === mode) as (typeof MODES)[number];

  const choose = (m: Mode) => { setMode(m); setOut(null); setError(''); };

  const compute = () => {
    setError('');
    setOut(null);
    try {
      if (!doc.parts.length) throw new Error('Draw a circuit first, or build one from a netlist below.');
      if (mode === 'delta') { setOut(deltaWyeOutcome(doc, triSel)); return; }
      if (!doc.parts.some((p) => p.kind === 'GND')) throw new Error('Add a ground symbol so the circuit has a reference.');
      if (!sourcesAreDC(doc)) throw new Error('These theorems work on DC sources. Set the sources to DC, or use the AC analysis for phasors.');
      if (mode === 'super') { setOut(superpositionOutcome(doc, targetSel, what === 'voltage' ? 'voltage' : 'current')); return; }
      if (mode === 'exact') { solveExact(); return; }
      const t = resolveTerminals(doc, nodes, termMode === 'load' ? { loadId: loadSel } : { a: aSel, b: bSel });
      setOut(mode === 'thev' ? theveninOutcome(doc, t) : mode === 'norton' ? nortonOutcome(doc, t) : maxPowerOutcome(doc, t));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'That could not be solved.');
    }
  };

  const solveExact = () => {
    if (!onSolve) throw new Error('The solution workspace is not available here.');
    if (doc.parts.some((p) => !['R', 'V', 'I', 'GND'].includes(p.kind))) throw new Error('Full working covers resistors and DC sources. Capacitors and inductors are solved in the AC and Transient analyses above.');
    const el = doc.parts.find((p) => p.id === targetSel) ?? doc.parts.find((p) => p.kind !== 'GND');
    if (!el) throw new Error('Choose a part to look at.');
    const picked = { what, element: el.id };
    const reading: CircuitReading = {
      kind: 'dc', reason: '', ground: '0', question: describeTarget(picked), unclear: [], targets: [picked],
      elements: doc.parts.filter((p) => p.kind !== 'GND').map((p) => ({
        id: p.id, type: p.kind as 'R' | 'V' | 'I', n1: String(nodeOf.get(p.id + '.a') ?? 0), n2: String(nodeOf.get(p.id + '.b') ?? 0), value: p.value, certain: true,
      })),
    };
    const result = solveReading(reading);
    if (!result) throw new Error('This circuit could not be solved exactly. Check that every part is connected.');
    const query = `Circuit Studio: ${describeTarget(picked)}`;
    void saveHistory({ query, result: result.solution });
    onSolve(query, result);
  };

  const buildNet = () => {
    const r = netlistToDoc(net);
    setNetMsg(r.errors);
    if (r.doc) { onLoad(r.doc); setOut(null); setNetMsg([]); }
  };

  const select = (value: string, set: (v: string) => void, label: string, list: { id: string; name: string }[]) => (
    <label className="cs-field"><span>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    </label>
  );
  const nodeSelect = (value: number, set: (v: number) => void, label: string) => (
    <label className="cs-field"><span>{label}</span>
      <select value={value} onChange={(e) => set(Number(e.target.value))}>{nodes.map((n) => <option key={n.index} value={n.index}>{n.index === 0 ? 'Ground' : n.name} ({n.members.join(', ')})</option>)}</select>
    </label>
  );

  return (
    <div className="cs-card wide cs-solve">
      <div className="cs-card-head"><h3>Theorems and working</h3><span className="cs-fine">Solved exactly from the circuit on the canvas</span></div>
      <div className="cs-seg many" role="tablist" aria-label="Theorem">
        {MODES.map((m) => <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => choose(m.id)}>{m.label}</button>)}
      </div>
      <p className="cs-fine">{info.blurb}</p>

      <div className="cs-solve-form">
        {['thev', 'norton', 'mpt'].includes(mode) && (
          <>
            <div className="cs-seg small" role="tablist" aria-label="Terminals">
              <button type="button" role="tab" aria-selected={termMode === 'load'} onClick={() => setTermMode('load')}>Look in from a part</button>
              <button type="button" role="tab" aria-selected={termMode === 'nodes'} onClick={() => setTermMode('nodes')}>Pick two nodes</button>
            </div>
            {termMode === 'load'
              ? (passive.length ? select(loadSel, setLoadId, 'Load (taken out of the circuit)', passive) : <p className="cs-fine">Add a resistor to use as the load.</p>)
              : <div className="cs-row">{nodeSelect(aSel, setNa, 'Terminal A')}{nodeSelect(bSel, setNb, 'Terminal B')}</div>}
          </>
        )}
        {(mode === 'super' || mode === 'exact') && (
          <div className="cs-row">
            <label className="cs-field"><span>Find</span>
              <select value={what} onChange={(e) => setWhat(e.target.value as typeof what)}>
                <option value="current">Current through</option><option value="voltage">Voltage across</option>
                {mode === 'exact' && <option value="power">Power in</option>}
              </select>
            </label>
            {select(targetSel, setTarget, 'Part', mode === 'exact' ? doc.parts.filter((p) => p.kind !== 'GND') : passive)}
          </div>
        )}
        {mode === 'delta' && (
          resistors.length >= 3
            ? <div className="cs-row three">{[0, 1, 2].map((i) => select(triSel[i], (v) => setTri((c) => c.map((x, k) => (k === i ? v : x))), `Resistor ${i + 1}`, resistors))}</div>
            : <p className="cs-fine">Draw at least three resistors, wired as a triangle or a star.</p>
        )}
        <div className="cs-solve-run">
          <button type="button" className="cs-btn primary" onClick={compute}><Play size={14} />{mode === 'exact' ? 'Solve with working' : 'Work it out'}</button>
        </div>
      </div>

      {error && <p className="cs-note" role="alert">{error}</p>}

      {out && (
        <div className="cs-solve-out">
          <h4>{out.title}</h4>
          <div className="cs-chips">{out.facts.map((x) => <span key={x.label} className="cs-chip"><b>{x.label}</b>{x.value}</span>)}</div>
          {out.sketch && <Sketch s={out.sketch} />}
          <ol className="cs-steps">{out.steps.map((t, i) => <li key={i}>{t}</li>)}</ol>
          {out.check && <p className="cs-check">{out.check}</p>}
        </div>
      )}

      <details className="cs-details" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !net) setNet(toNetlist(doc)); }}>
        <summary>Netlist: copy this circuit out, or type one and build it on the canvas</summary>
        <textarea className="cs-net" value={net} onChange={(e) => setNet(e.target.value)} rows={7} spellCheck={false} aria-label="Netlist" placeholder={'V1 1 0 12\nR1 1 2 1k\nR2 2 0 2k'} />
        <div className="cs-row-actions">
          <button type="button" className="cs-btn" onClick={() => setNet(toNetlist(doc))}><RefreshCw size={13} />Read from canvas</button>
          <button type="button" className="cs-btn" onClick={() => { void navigator.clipboard?.writeText(net); }}><Copy size={13} />Copy</button>
          <button type="button" className="cs-btn primary" onClick={buildNet}>Build on canvas</button>
        </div>
        <p className="cs-fine">One part per line: name, first node, second node, value. Node 0 is ground. Mark an AC source with ac at the end. Values take k, M, m, u, n, p.</p>
        {netMsg.length > 0 && <ul className="cs-errors">{netMsg.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      </details>
    </div>
  );
}

export default StudioSolve;
