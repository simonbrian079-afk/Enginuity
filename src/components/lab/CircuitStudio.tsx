import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { FilePlus2, ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import { snapshotSvg } from '../../lib/snapshot';
import { addFigure } from '../../lib/reportBasket';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTheme } from '../../lib/theme';
import ImageAnalyzer from '../ImageAnalyzer';
import { StudioSolve } from './StudioSolve';
import { StudioCheck } from './StudioCheck';
import { readingToStudioDoc, type CircuitReading } from '../../lib/circuitImage';
import { runImagePipeline, type PipelineResult } from '../../lib/pipeline';
import { saveHistory } from '../../lib/supabase';
import {
  OHM, buildNodes, describeNodes, fmtPhasor, fmtSI, parseSI, pinsOf, runSweep, runTransient,
  solveCircuit, suggestStopTime, terminalPos,
  type Cx, type Part, type PartKind, type Rot, type Solution, type SourceType, type SweepResult,
  type TransientResult, type Wire,
} from '../../lib/labSolver';
import { layoutCanvas, routeWire, type Pt } from '../../lib/canvasLayout';

// ---------------------------------------------------------------- constants
const GRID = 20;
const COLS = 48;
const ROWS = 28;
const W = COLS * GRID;
const H = ROWS * GRID;
const SNAP = 24; // how close (in canvas pixels) a wire end must be to catch a terminal
const STORAGE_KEY = 'enginuity-circuit-studio-v1';
const CHART_COLORS = ['#e9c46e', '#8fa6c4', '#68c995', '#d68bcb', '#f18b8b'];

type Analysis = 'dc' | 'ac' | 'sweep' | 'tran';
type Tool = 'select' | string;

interface Doc { parts: Part[]; wires: Wire[] }
interface Settings {
  analysis: Analysis;
  freq: number;
  sweep: { start: number; stop: number; out: string };
  tran: { tStop: number; traces: string[] };
}
type Selection = { type: 'part' | 'wire'; id: string } | null;

interface PaletteItem { id: string; kind: PartKind; label: string; value: number; src?: SourceType; prefix: string }
const PALETTE: PaletteItem[] = [
  { id: 'R', kind: 'R', label: 'Resistor', value: 1000, prefix: 'R' },
  { id: 'C', kind: 'C', label: 'Capacitor', value: 1e-6, prefix: 'C' },
  { id: 'L', kind: 'L', label: 'Inductor', value: 1e-2, prefix: 'L' },
  { id: 'V', kind: 'V', label: 'DC source', value: 5, src: 'dc', prefix: 'V' },
  { id: 'VAC', kind: 'V', label: 'AC source', value: 1, src: 'ac', prefix: 'V' },
  { id: 'I', kind: 'I', label: 'Current source', value: 1e-3, src: 'dc', prefix: 'I' },
  { id: 'GND', kind: 'GND', label: 'Ground', value: 0, prefix: 'G' },
];

const unitOf = (kind: PartKind) =>
  kind === 'R' ? OHM : kind === 'C' ? 'F' : kind === 'L' ? 'H' : kind === 'V' ? 'V' : kind === 'I' ? 'A' : '';

// ---------------------------------------------------------------- presets
const mk = (id: string, kind: PartKind, x: number, y: number, rot: Rot, value: number, extra: Partial<Part> = {}): Part => ({
  id, kind, name: id, x, y, rot, value,
  ...(kind === 'V' || kind === 'I' ? { src: 'dc' as SourceType } : {}),
  ...extra,
});
const wr = (a: string, b: string): Wire => ({ id: `${a}~${b}`, a, b });

interface Preset { id: string; label: string; doc: Doc; settings: Settings }

const PRESETS: Preset[] = [
  {
    id: 'rc',
    label: 'RC low-pass filter',
    doc: {
      parts: [
        mk('V1', 'V', 8, 12, 1, 1, { src: 'ac' }), mk('R1', 'R', 12, 10, 0, 1000), mk('C1', 'C', 14, 14, 1, 1e-6),
        mk('G1', 'GND', 14, 18, 0, 0), mk('G2', 'GND', 8, 16, 0, 0),
      ],
      wires: [wr('V1.a', 'R1.a'), wr('R1.b', 'C1.a'), wr('C1.b', 'G1.a'), wr('V1.b', 'G2.a')],
    },
    settings: { analysis: 'sweep', freq: 159, sweep: { start: 10, stop: 100000, out: 'C1.a' }, tran: { tStop: 0.03, traces: ['v:C1.a'] } },
  },
  {
    id: 'divider',
    label: 'Voltage divider',
    doc: {
      parts: [
        mk('V1', 'V', 8, 12, 1, 12), mk('R1', 'R', 12, 10, 0, 1000), mk('R2', 'R', 14, 14, 1, 2000),
        mk('G1', 'GND', 14, 18, 0, 0), mk('G2', 'GND', 8, 16, 0, 0),
      ],
      wires: [wr('V1.a', 'R1.a'), wr('R1.b', 'R2.a'), wr('R2.b', 'G1.a'), wr('V1.b', 'G2.a')],
    },
    settings: { analysis: 'dc', freq: 1000, sweep: { start: 10, stop: 100000, out: 'R2.a' }, tran: { tStop: 0.001, traces: ['v:R2.a'] } },
  },
  {
    id: 'rlc',
    label: 'Series RLC resonance',
    doc: {
      parts: [
        mk('V1', 'V', 8, 12, 1, 1, { src: 'ac' }), mk('R1', 'R', 12, 10, 0, 10), mk('L1', 'L', 18, 10, 0, 0.01),
        mk('C1', 'C', 20, 14, 1, 1e-5), mk('G1', 'GND', 20, 18, 0, 0), mk('G2', 'GND', 8, 16, 0, 0),
      ],
      wires: [wr('V1.a', 'R1.a'), wr('R1.b', 'L1.a'), wr('L1.b', 'C1.a'), wr('C1.b', 'G1.a'), wr('V1.b', 'G2.a')],
    },
    settings: { analysis: 'sweep', freq: 503, sweep: { start: 50, stop: 5000, out: 'C1.a' }, tran: { tStop: 0.02, traces: ['v:C1.a'] } },
  },
  {
    id: 'rl',
    label: 'RL step response',
    doc: {
      parts: [
        mk('V1', 'V', 8, 12, 1, 10), mk('R1', 'R', 12, 10, 0, 100), mk('L1', 'L', 14, 14, 1, 0.01),
        mk('G1', 'GND', 14, 18, 0, 0), mk('G2', 'GND', 8, 16, 0, 0),
      ],
      wires: [wr('V1.a', 'R1.a'), wr('R1.b', 'L1.a'), wr('L1.b', 'G1.a'), wr('V1.b', 'G2.a')],
    },
    settings: { analysis: 'tran', freq: 1000, sweep: { start: 10, stop: 100000, out: 'L1.a' }, tran: { tStop: 0.0005, traces: ['i:L1', 'v:L1.a'] } },
  },
  {
    id: 'network',
    label: 'Two-source network',
    doc: {
      parts: [
        mk('V1', 'V', 8, 12, 1, 10), mk('R1', 'R', 12, 10, 0, 1000), mk('R3', 'R', 14, 14, 1, 2000), mk('R2', 'R', 18, 10, 0, 1000),
        mk('V2', 'V', 22, 12, 1, 5), mk('G1', 'GND', 14, 18, 0, 0), mk('G2', 'GND', 8, 16, 0, 0), mk('G3', 'GND', 22, 16, 0, 0),
      ],
      wires: [
        wr('V1.a', 'R1.a'), wr('R1.b', 'R3.a'), wr('R1.b', 'R2.a'), wr('R2.b', 'V2.a'),
        wr('R3.b', 'G1.a'), wr('V1.b', 'G2.a'), wr('V2.b', 'G3.a'),
      ],
    },
    settings: { analysis: 'dc', freq: 1000, sweep: { start: 10, stop: 100000, out: 'R3.a' }, tran: { tStop: 0.001, traces: ['v:R3.a'] } },
  },
];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function loadInitial(): { doc: Doc; settings: Settings } {
  const fallback = PRESETS[0];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as { doc?: Doc; settings?: Settings };
      const okParts = Array.isArray(saved.doc?.parts) && saved.doc!.parts.every((p) => p && typeof p.id === 'string' && typeof p.kind === 'string');
      if (okParts && Array.isArray(saved.doc?.wires) && saved.settings?.analysis) {
        return { doc: saved.doc as Doc, settings: saved.settings };
      }
    }
  } catch {
    /* storage blocked or corrupt: start from the example */
  }
  return { doc: clone(fallback.doc), settings: clone(fallback.settings) };
}

// ---------------------------------------------------------------- small pieces
function Glyph({ kind, src }: { kind: PartKind; src?: SourceType }) {
  switch (kind) {
    case 'R':
      return (<><rect className="cs-hit" x={-40} y={-14} width={80} height={28} /><path className="cs-sym" d="M-40 0 H-20 l4 -9 l8 18 l8 -18 l8 18 l8 -18 l4 9 H40" /></>);
    case 'C':
      return (<><rect className="cs-hit" x={-40} y={-16} width={80} height={32} /><path className="cs-sym" d="M-40 0 H-5 M-5 -13 V13 M5 -13 V13 M5 0 H40" /></>);
    case 'L':
      return (<><rect className="cs-hit" x={-40} y={-14} width={80} height={28} /><path className="cs-sym" d="M-40 0 H-20 a5 5 0 0 1 10 0 a5 5 0 0 1 10 0 a5 5 0 0 1 10 0 a5 5 0 0 1 10 0 H40" /></>);
    case 'V':
      return (
        <>
          <rect className="cs-hit" x={-40} y={-18} width={80} height={36} />
          <path className="cs-sym" d="M-40 0 H-16 M16 0 H40" />
          <circle className="cs-sym" cx={0} cy={0} r={16} />
          {src === 'ac'
            ? <path className="cs-sym" d="M-9 0 q4.5 -9 9 0 t9 0" />
            : <path className="cs-sym" d="M-11 0 H-5 M-8 -3 V3 M5 0 H11" />}
        </>
      );
    case 'I':
      return (
        <>
          <rect className="cs-hit" x={-40} y={-18} width={80} height={36} />
          <path className="cs-sym" d="M-40 0 H-16 M16 0 H40" />
          <circle className="cs-sym" cx={0} cy={0} r={16} />
          <path className="cs-sym" d="M-9 0 H9 M3 -5 L9 0 L3 5" />
        </>
      );
    default:
      return (<><rect className="cs-hit" x={-16} y={-4} width={32} height={30} /><path className="cs-sym" d="M0 0 V10 M-14 10 H14 M-9 16 H9 M-4 22 H4" /></>);
  }
}

function NumField({ label, value, unit, onChange, min, plain = false }: {
  label: string; value: number; unit?: string; onChange: (v: number) => void; min?: number; plain?: boolean;
}) {
  const show = (v: number) => (plain ? String(Number(v.toPrecision(6))) : fmtSI(v, unit ?? ''));
  const [draft, setDraft] = useState(show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setDraft(show(value)); setBad(false); }, [value, unit, plain]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const v = plain ? (draft.trim() === '' ? null : Number(draft)) : parseSI(draft);
    if (v === null || !Number.isFinite(v) || (min !== undefined && v <= min)) { setBad(true); return; }
    setBad(false);
    if (v !== value) onChange(v);
    setDraft(show(v));
  };
  return (
    <label className="cs-field">
      <span>{label}</span>
      <input
        value={draft}
        className={bad ? 'bad' : ''}
        aria-invalid={bad}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        spellCheck={false}
      />
    </label>
  );
}

interface ChartSeries { key: string; label: string; unit: string; color: string; axis: 'left' | 'right'; values: number[] }

function SimChart({ x, xLog, xFormat, series, leftTitle, rightTitle }: {
  x: number[]; xLog?: boolean; xFormat: (v: number) => string; series: ChartSeries[]; leftTitle: string; rightTitle?: string;
}) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const grid = dark ? '#26262a' : '#e4e4e7';
  const axis = dark ? '#8d8d90' : '#6c6c72';
  const stride = Math.max(1, Math.ceil(x.length / 500));
  const data: Record<string, number>[] = [];
  for (let i = 0; i < x.length; i += stride) {
    const row: Record<string, number> = { x: x[i] };
    series.forEach((s, k) => { row[`s${k}`] = s.values[i]; });
    data.push(row);
  }
  const hasRight = series.some((s) => s.axis === 'right');
  let ticks: number[] | undefined;
  if (xLog && x.length > 1) {
    ticks = [];
    for (let e = Math.ceil(Math.log10(x[0]) - 1e-9); e <= Math.floor(Math.log10(x[x.length - 1]) + 1e-9); e++) ticks.push(Math.pow(10, e));
  }
  const unitByName = new Map(series.map((s) => [s.label, s.unit]));
  return (
    <div className="cs-chart">
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={data} margin={{ top: 12, right: 18, bottom: 6, left: 6 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="x"
            type="number"
            scale={xLog ? 'log' : 'linear'}
            domain={xLog ? [x[0], x[x.length - 1]] : ['dataMin', 'dataMax']}
            ticks={ticks}
            tickFormatter={(v: number) => xFormat(v)}
            tick={{ fill: axis, fontSize: 11 }}
            axisLine={{ stroke: grid }}
            tickLine={false}
            allowDataOverflow
          />
          <YAxis yAxisId="left" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={56}
            label={{ value: leftTitle, angle: -90, position: 'insideLeft', fill: axis, fontSize: 11 }} />
          {hasRight && (
            <YAxis yAxisId="right" orientation="right" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={56}
              label={{ value: rightTitle ?? '', angle: 90, position: 'insideRight', fill: axis, fontSize: 11 }} />
          )}
          <Tooltip
            contentStyle={{ background: dark ? '#0e0e10' : '#ffffff', border: `1px solid ${grid}`, borderRadius: 10, fontSize: 12, color: dark ? '#f1f1ee' : '#1b1b1e' }}
            labelFormatter={(v) => xFormat(Number(v))}
            formatter={(value, name) => [fmtSI(Number(value), unitByName.get(String(name)) ?? ''), String(name)]}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: axis }} />
          {series.map((s, k) => (
            <Line key={s.key} type="monotone" dataKey={`s${k}`} name={s.label} yAxisId={s.axis} stroke={s.color} strokeWidth={2.2} dot={false} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function sweepInsights(d: SweepResult): string[] {
  const { f, gainDb } = d;
  let pk = 0;
  gainDb.forEach((g, i) => { if (g > gainDb[pk]) pk = i; });
  const out: string[] = [];
  const unit = d.relative ? 'dB' : 'dBV';
  out.push(`Peak ${Number(gainDb[pk].toFixed(2))} ${unit} at ${fmtSI(f[pk], 'Hz')}`);
  const target = gainDb[pk] - 3.0103;
  const cross = (from: number, to: number, step: number): number | null => {
    for (let i = from; i !== to; i += step) {
      const a = gainDb[i], b = gainDb[i + step];
      if ((a - target) * (b - target) <= 0 && a !== b) {
        const t = (target - a) / (b - a);
        return f[i] * Math.pow(f[i + step] / f[i], t);
      }
    }
    return null;
  };
  const high = cross(pk, f.length - 1, 1);
  const low = cross(pk, 0, -1);
  if (low) out.push(`-3 dB below the peak at ${fmtSI(low, 'Hz')}`);
  if (high) out.push(`-3 dB below the peak at ${fmtSI(high, 'Hz')}`);
  return out;
}

// ---------------------------------------------------------------- main
export function CircuitStudio({ onSolve }: { onSolve?: (query: string, result: PipelineResult) => void } = {}) {
  const initial = useMemo(loadInitial, []);
  const [doc, setDoc] = useState<Doc>(initial.doc);
  const docRef = useRef<Doc>(initial.doc);
  const history = useRef<Doc[]>([]);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [tool, setTool] = useState<Tool>('select');
  const [zoomed, setZoomed] = useState(false); // phones only: a larger drawing you can swipe across
  const [sel, setSel] = useState<Selection>(null);
  const [wireFrom, setWireFrom] = useState<string | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const wireDrag = useRef<{ from: string; x: number; y: number; moved: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [picture, setPicture] = useState<File | null>(null);
  const [pictureMsg, setPictureMsg] = useState('');
  const [pictureBusy, setPictureBusy] = useState(false);
  const drag = useRef<{ id: string; gx: number; gy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const apply = (fn: (d: Doc) => Doc, record = true) => {
    const prev = docRef.current;
    const next = fn(prev);
    if (next === prev) return;
    if (record) {
      history.current.push(prev);
      if (history.current.length > 60) history.current.shift();
    }
    docRef.current = next;
    setDoc(next);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    docRef.current = prev;
    setDoc(prev);
    setSel(null);
    setWireFrom(null);
  };

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ doc, settings })); } catch { /* storage blocked */ }
  }, [doc, settings]);

  const setSetting = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));

  // ----- geometry helpers
  const toGrid = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || !r.width) return { x: 0, y: 0, gx: 0, gy: 0 };
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    return { x, y, gx: Math.round(x / GRID), gy: Math.round(y / GRID) };
  };
  const clampX = (v: number) => Math.min(COLS - 3, Math.max(3, v));
  const clampY = (v: number) => Math.min(ROWS - 4, Math.max(3, v));

  const termPos = useMemo(() => {
    const m = new Map<string, [number, number]>();
    for (const p of doc.parts) for (const pin of pinsOf(p)) m.set(`${p.id}.${pin}`, terminalPos(p, pin));
    return m;
  }, [doc.parts]);

  const nodeMap = useMemo(() => buildNodes(doc.parts, doc.wires), [doc]);
  const connected = useMemo(() => {
    const counts = new Map<number, number>();
    nodeMap.nodeOf.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
    const set = new Set<string>();
    nodeMap.nodeOf.forEach((k, id) => { if ((counts.get(k) ?? 0) > 1) set.add(id); });
    return set;
  }, [nodeMap]);

  // ----- editing
  const nextName = (item: PaletteItem) => {
    let n = 1;
    const used = new Set(doc.parts.map((p) => p.id));
    while (used.has(`${item.prefix}${n}`)) n++;
    return `${item.prefix}${n}`;
  };
  const placePart = (item: PaletteItem, gx: number, gy: number) => {
    const id = nextName(item);
    const part: Part = {
      id, kind: item.kind, name: item.kind === 'GND' ? 'GND' : id, x: clampX(gx), y: clampY(gy), rot: 0, value: item.value,
      ...(item.src ? { src: item.src, phase: 0 } : {}),
    };
    apply((d) => ({ ...d, parts: [...d.parts, part] }));
    setSel({ type: 'part', id });
    setTool('select');
  };
  const updatePart = (id: string, patch: Partial<Part>, record = true) =>
    apply((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), record);
  const deleteSelection = () => {
    if (!sel) return;
    if (sel.type === 'wire') {
      apply((d) => ({ ...d, wires: d.wires.filter((w) => w.id !== sel.id) }));
    } else {
      apply((d) => ({
        parts: d.parts.filter((p) => p.id !== sel.id),
        wires: d.wires.filter((w) => !w.a.startsWith(`${sel.id}.`) && !w.b.startsWith(`${sel.id}.`)),
      }));
    }
    setSel(null);
  };
  const rotateSelection = () => {
    if (sel?.type !== 'part') return;
    const p = doc.parts.find((q) => q.id === sel.id);
    if (p && p.kind !== 'GND') updatePart(p.id, { rot: (((p.rot + 1) % 4) as Rot) });
  };
  const addWire = (a: string, b: string) => {
    const pa = termPos.get(a), pb = termPos.get(b);
    if (!pa || !pb || (pa[0] === pb[0] && pa[1] === pb[1])) return;
    if (doc.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return;
    apply((d) => ({ ...d, wires: [...d.wires, { id: `w${Date.now().toString(36)}${d.wires.length}`, a, b }] }));
  };
  // examples and imports are drawn near the origin: move them to the middle of the canvas
  const centred = (raw: Doc): Doc => {
    if (!raw.parts.length) return raw;
    const xs = raw.parts.map((p) => p.x), ys = raw.parts.map((p) => p.y);
    const dx = Math.round(COLS / 2 - (Math.min(...xs) + Math.max(...xs)) / 2);
    const dy = Math.round(ROWS / 2 - (Math.min(...ys) + Math.max(...ys)) / 2);
    return { ...raw, parts: raw.parts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
  };
  const loadPreset = (id: string) => {
    const p = PRESETS.find((q) => q.id === id);
    if (!p) return;
    apply(() => centred(clone(p.doc)));
    setSettings(clone(p.settings));
    setSel(null);
    setWireFrom(null);
    setTool('select');
  };
  // a circuit built from a netlist replaces the canvas in one undoable step
  const loadDoc = (raw: Doc) => {
    const next = centred(raw);
    apply(() => next);
    setSetting({ analysis: 'dc' });
    setSel(null);
    setWireFrom(null);
    setTool('select');
  };
  const clearAll = () => {
    if (doc.parts.length && !window.confirm('Clear the whole circuit?')) return;
    apply(() => ({ parts: [], wires: [] }));
    setSel(null);
    setWireFrom(null);
  };

  // ----- circuit pictures
  const choosePicture = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setPictureMsg('Choose an image file (PNG or JPG).'); return; }
    setPictureMsg('');
    setPicture(file);
  };
  // the reading was confirmed: build it in the editor, ready for DC, AC, frequency and transient analysis
  const openReading = (reading: CircuitReading) => {
    apply(() => readingToStudioDoc(reading));
    setSetting({ analysis: 'dc' });
    setSel(null);
    setWireFrom(null);
    setTool('select');
    setPicture(null);
    setPictureMsg('Loaded from the image. Drag the parts to tidy the layout; the connections are exactly as read.');
  };
  // the reading was confirmed and solved exactly: the full working opens in the solution workspace
  const pictureSolved = (query: string, result: PipelineResult) => {
    void saveHistory({ query, result: result.solution });
    setPicture(null);
    setPictureMsg('');
    onSolve?.(query, result);
  };
  // capacitors, inductors, AC and other parts the exact reader does not cover go to the general solver
  const pictureFallback = async (why: string) => {
    const file = picture;
    setPicture(null);
    if (!file) return;
    if (!onSolve) { setPictureMsg(why); return; }
    setPictureMsg(why + ' Using the general solver instead.');
    setPictureBusy(true);
    try {
      const { query, result } = await runImagePipeline(file);
      void saveHistory({ query, result: result.solution });
      setPictureMsg('');
      onSolve(query, result);
    } catch (err) {
      setPictureMsg(err instanceof Error && err.message ? err.message : 'That image could not be read. Try a clearer, straight-on photo.');
    } finally {
      setPictureBusy(false);
    }
  };

  // ----- pointer handling
  const nearestTerminal = (x: number, y: number, skip: string | null) => {
    let best: string | null = null, bestDist = SNAP;
    termPos.forEach(([tx, ty], id) => {
      if (id === skip || id.split('.')[0] === skip?.split('.')[0]) return;
      const d = Math.hypot(tx * GRID - x, ty * GRID - y);
      if (d < bestDist) { best = id; bestDist = d; }
    });
    return best as string | null;
  };
  const onBackgroundDown = (e: ReactPointerEvent) => {
    const g = toGrid(e);
    const item = PALETTE.find((p) => p.id === tool);
    if (item) { placePart(item, g.gx, g.gy); return; }
    // a click that just misses a terminal still finishes the wire
    if (wireFrom) {
      const target = nearestTerminal(g.x, g.y, wireFrom);
      if (target) addWire(wireFrom, target);
    }
    setSel(null);
    setWireFrom(null);
  };
  const onPartDown = (e: ReactPointerEvent, p: Part) => {
    e.stopPropagation();
    if (tool !== 'select') return;
    setSel({ type: 'part', id: p.id });
    setWireFrom(null);
    const g = toGrid(e);
    drag.current = { id: p.id, gx: g.gx, gy: g.gy, ox: p.x, oy: p.y, moved: false };
  };
  const onTerminalDown = (e: ReactPointerEvent, id: string) => {
    e.stopPropagation();
    if (tool !== 'select') return;
    if (wireFrom && wireFrom !== id) { addWire(wireFrom, id); setWireFrom(null); return; }
    if (wireFrom === id) { setWireFrom(null); return; }
    const g = toGrid(e);
    wireDrag.current = { from: id, x: g.x, y: g.y, moved: false };
    setCursor({ x: g.x, y: g.y });
    setWireFrom(id);
    setSel(null);
  };
  const onMove = (e: ReactPointerEvent) => {
    const g = toGrid(e);
    setCursor({ x: g.x, y: g.y });
    const w = wireDrag.current;
    if (w && Math.hypot(g.x - w.x, g.y - w.y) > 8) w.moved = true;
    const d = drag.current;
    if (!d) return;
    const nx = clampX(d.ox + g.gx - d.gx);
    const ny = clampY(d.oy + g.gy - d.gy);
    const cur = docRef.current.parts.find((p) => p.id === d.id);
    if (cur && (cur.x !== nx || cur.y !== ny)) {
      updatePart(d.id, { x: nx, y: ny }, !d.moved);
      d.moved = true;
    }
  };
  const endDrag = () => { drag.current = null; wireDrag.current = null; };
  const onUp = (e: ReactPointerEvent) => {
    const w = wireDrag.current;
    // released after dragging from a terminal: finish the wire. A plain click keeps it pending.
    if (w?.moved) {
      const g = toGrid(e);
      const target = nearestTerminal(g.x, g.y, w.from);
      if (target) addWire(w.from, target);
      setWireFrom(null);
    }
    endDrag();
  };

  const onKey = (e: ReactKeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') { setTool('select'); setWireFrom(null); setSel(null); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) rotateSelection();
  };

  // ----- analysis
  type Outcome =
    | { kind: 'dc' | 'ac'; sol: Solution }
    | { kind: 'sweep'; data: SweepResult }
    | { kind: 'tran'; data: TransientResult }
    | { kind: 'error'; message: string };

  const nodesInfo = useMemo(() => describeNodes(doc.parts, doc.wires), [doc]);

  const outcome = useMemo<Outcome>(() => {
    try {
      const { parts, wires } = doc;
      if (settings.analysis === 'dc') return { kind: 'dc', sol: solveCircuit(parts, wires, 'dc') };
      if (settings.analysis === 'ac') return { kind: 'ac', sol: solveCircuit(parts, wires, 'ac', settings.freq) };
      if (settings.analysis === 'sweep') {
        const fallback = nodesInfo.length ? nodesInfo[nodesInfo.length - 1].index : 1;
        const out = nodeMap.nodeOf.get(settings.sweep.out) ?? fallback;
        return { kind: 'sweep', data: runSweep(parts, wires, { fStart: settings.sweep.start, fStop: settings.sweep.stop, points: 160, outNode: out }) };
      }
      return { kind: 'tran', data: runTransient(parts, wires, { tStop: settings.tran.tStop, steps: 600, freq: settings.freq }) };
    } catch (err) {
      return { kind: 'error', message: err instanceof Error ? err.message : 'This circuit could not be solved.' };
    }
  }, [doc, settings, nodeMap, nodesInfo]);

  const [practice, setPractice] = useState(false); // hides every computed answer
  const [shareNote, setShareNote] = useState('');
  const sendToReport = async () => {
    if (!svgRef.current || !doc.parts.length) return;
    try {
      const shot = await snapshotSvg(svgRef.current);
      setShareNote(addFigure({ kind: 'circuit', ...shot, caption: 'Circuit diagram' }) ? 'Added to your report. Open Lab Report to place it.' : 'The picture could not be saved: browser storage is full.');
    } catch (e) { setShareNote(e instanceof Error ? e.message : 'The picture could not be captured.'); }
    window.setTimeout(() => setShareNote(''), 3500);
  };
  // node voltage badges on the canvas
  const badges = useMemo(() => {
    if (outcome.kind !== 'dc' && outcome.kind !== 'ac') return [];
    const sol = outcome.sol;
    const seen = new Set<number>();
    const list: { x: number; y: number; text: string }[] = [];
    for (const p of doc.parts) {
      for (const pin of pinsOf(p)) {
        const id = `${p.id}.${pin}`;
        const k = nodeMap.nodeOf.get(id);
        if (k === undefined || k === 0 || seen.has(k)) continue;
        seen.add(k);
        const pos = termPos.get(id);
        if (!pos) continue;
        const v = sol.nodes[k];
        list.push({ x: pos[0] * GRID, y: pos[1] * GRID, text: outcome.kind === 'ac' ? fmtPhasor(v, 'V') : fmtSI(v.re, 'V') });
      }
    }
    return list;
  }, [outcome, doc.parts, nodeMap, termPos]);

  // ----- transient traces
  const traceOptions = useMemo(() => {
    const opts: { key: string; label: string }[] = nodesInfo
      .filter((n) => n.index !== 0)
      .map((n) => ({ key: `v:${n.rep}`, label: `V(${n.name})` }));
    for (const p of doc.parts) if (p.kind !== 'GND') opts.push({ key: `i:${p.id}`, label: `I(${p.name})` });
    return opts;
  }, [nodesInfo, doc.parts]);
  const activeTraces = useMemo(() => {
    const valid = settings.tran.traces.filter((k) => traceOptions.some((o) => o.key === k));
    return valid.length ? valid : traceOptions.filter((o) => o.key.startsWith('v:')).slice(0, 2).map((o) => o.key);
  }, [settings.tran.traces, traceOptions]);
  const toggleTrace = (key: string) => {
    const has = activeTraces.includes(key);
    const next = has ? activeTraces.filter((k) => k !== key) : [...activeTraces, key].slice(-5);
    setSetting({ tran: { ...settings.tran, traces: next } });
  };

  // ----- derived render data
  const selPart = sel?.type === 'part' ? doc.parts.find((p) => p.id === sel.id) ?? null : null;
  const activeItem = PALETTE.find((p) => p.id === tool) ?? null;
  const px = (t: [number, number]): Pt => [t[0] * GRID, t[1] * GRID];
  const toPoints = (pts: Pt[]) => pts.map((q) => q.join(',')).join(' ');
  const partLabel = (p: Part) => {
    const val = p.kind === 'GND' ? '' : `${fmtSI(p.value, unitOf(p.kind))}${p.src === 'ac' ? ' ac' : ''}`;
    return { name: p.name, val };
  };

  const routes: { id: string; pts: Pt[] }[] = [];
  for (const w of doc.wires) {
    const a = termPos.get(w.a), b = termPos.get(w.b);
    if (a && b) routes.push({ id: w.id, pts: routeWire(px(a), px(b), doc.parts, GRID, routes.map((r) => r.pts)) });
  }
  const layout = layoutCanvas(
    doc.parts,
    doc.parts.filter((p) => p.kind !== 'GND').map((p) => { const l = partLabel(p); return { id: p.id, name: l.name, value: l.val }; }),
    practice ? [] : badges,
    routes.map((r) => r.pts),
    GRID, W, H,
  );
  const snapId = wireFrom && cursor ? nearestTerminal(cursor.x, cursor.y, wireFrom) : null;
  const previewEnd: Pt | null = !cursor ? null
    : snapId ? px(termPos.get(snapId) as [number, number])
    : [Math.round(cursor.x / GRID) * GRID, Math.round(cursor.y / GRID) * GRID];

  const fmtC = (c: Cx, unit: string, ac: boolean) => (ac ? fmtPhasor(c, unit) : fmtSI(c.re, unit));

  return (
    <div className="cs-root" onKeyDown={onKey}>
      <div className="cs-toolbar">
        <div className="cs-tools" role="toolbar" aria-label="Parts">
          <button type="button" className="cs-tool" aria-pressed={tool === 'select'} onClick={() => { setTool('select'); setWireFrom(null); }}>
            <svg viewBox="-46 -26 92 52" aria-hidden="true"><path className="cs-sym" d="M-10 -14 L-10 14 L-3 8 L3 18 L8 16 L2 6 L11 5 Z" /></svg>
            <span>Select</span>
          </button>
          {PALETTE.map((item) => (
            <button key={item.id} type="button" className="cs-tool" aria-pressed={tool === item.id} onClick={() => { setTool(item.id); setWireFrom(null); setSel(null); }}>
              <svg viewBox="-46 -26 92 52" aria-hidden="true">
                <g transform={item.kind === 'GND' ? 'translate(0 -10)' : undefined}><Glyph kind={item.kind} src={item.src} /></g>
              </svg>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="cs-actions">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { choosePicture(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="cs-btn" onClick={() => fileRef.current?.click()} disabled={pictureBusy} title="Import a photo or screenshot of a circuit"><ImagePlus size={14} />Import image</button>
          <select className="cs-select" value="" aria-label="Load an example" onChange={(e) => { loadPreset(e.target.value); }}>
            <option value="">Load an example</option>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <button type="button" className="cs-btn" onClick={undo} disabled={!history.current.length}>Undo</button>
          <button type="button" className="cs-btn" onClick={rotateSelection} disabled={selPart?.kind === undefined || selPart.kind === 'GND'} title="Rotate (R)"><RotateCcw size={14} />Rotate</button>
          <button type="button" className="cs-btn" onClick={deleteSelection} disabled={!sel} title="Delete (Del)"><Trash2 size={14} />Delete</button>
          <button type="button" className="cs-btn quiet" onClick={clearAll}>Clear</button>
          <button type="button" className="cs-btn" onClick={sendToReport} disabled={!doc.parts.length} title="Send a print-ready picture of this circuit to the Lab Report"><FilePlus2 size={14} />Add to report</button>
          {shareNote && <span className="cs-fine" role="status">{shareNote}</span>}
        </div>
      </div>

      {pictureMsg && <p className="cs-note" role="status">{pictureMsg}</p>}
      {picture && (
        <ImageAnalyzer image={picture} onSolved={pictureSolved} onFallback={pictureFallback} onEdit={openReading} onCancel={() => setPicture(null)} />
      )}

      <div className="cs-main">
        <button type="button" className="lab-btn cs-zoom" aria-pressed={zoomed} onClick={() => setZoomed((z) => !z)}>{zoomed ? 'Fit to screen' : 'Enlarge drawing'}</button>
        <div className={`cs-canvas${zoomed ? ' zoomed' : ''}`} tabIndex={0}>
          <svg
            ref={svgRef}
            className={`cs-svg${activeItem ? ' placing' : ''}${wireFrom ? ' wiring' : ''}`}
            viewBox={`0 0 ${W} ${H}`}
            role="application"
            aria-label="Circuit schematic editor"
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={endDrag}
            onPointerLeave={() => { endDrag(); setCursor(null); }}
          >
            <defs>
              <pattern id="cs-grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
                <circle cx={0} cy={0} r={1} className="cs-gridDot" />
              </pattern>
            </defs>
            <rect x={0} y={0} width={W} height={H} fill="url(#cs-grid)" onPointerDown={onBackgroundDown} />

            {routes.map((r) => {
              const pts = toPoints(r.pts);
              const on = sel?.type === 'wire' && sel.id === r.id;
              return (
                <g key={r.id} onPointerDown={(e) => { e.stopPropagation(); if (tool === 'select') { setSel({ type: 'wire', id: r.id }); setWireFrom(null); } }}>
                  <polyline points={pts} className="cs-wire-hit" />
                  <polyline points={pts} className={`cs-wire${on ? ' sel' : ''}`} />
                </g>
              );
            })}

            {doc.parts.map((p) => {
              const on = sel?.type === 'part' && sel.id === p.id;
              const lx = p.x * GRID, ly = p.y * GRID;
              const label = partLabel(p);
              const place = layout.labels.get(p.id);
              return (
                <g key={p.id}>
                  <g
                    transform={`translate(${lx} ${ly}) rotate(${p.kind === 'GND' ? 0 : p.rot * 90})`}
                    className={`cs-part${on ? ' sel' : ''}`}
                    onPointerDown={(e) => onPartDown(e, p)}
                  >
                    <Glyph kind={p.kind} src={p.src} />
                  </g>
                  {place && (
                    <g className="cs-label" textAnchor={place.anchor}>
                      <text x={place.x} y={place.y + 11} className="name">{label.name}</text>
                      <text x={place.x} y={place.y + 24}>{label.val}</text>
                    </g>
                  )}
                </g>
              );
            })}

            {doc.parts.flatMap((p) =>
              pinsOf(p).map((pin) => {
                const id = `${p.id}.${pin}`;
                const pos = termPos.get(id) as [number, number];
                return (
                  <g key={id} onPointerDown={(e) => onTerminalDown(e, id)}>
                    <circle cx={pos[0] * GRID} cy={pos[1] * GRID} r={13} className="cs-term-hit" />
                    {snapId === id && <circle cx={pos[0] * GRID} cy={pos[1] * GRID} r={11} className="cs-snap" />}
                    <circle cx={pos[0] * GRID} cy={pos[1] * GRID} r={connected.has(id) ? 3.6 : 3} className={`cs-term${connected.has(id) ? ' on' : ''}${wireFrom === id ? ' active' : ''}`} />
                  </g>
                );
              })
            )}

            {!practice && badges.map((b, i) => {
              const { box } = layout.badges[i];
              return (
                <g key={i} transform={`translate(${box.x} ${box.y})`} className="cs-badge" pointerEvents="none">
                  <rect width={box.w} height={box.h} rx={6} />
                  <text x={6} y={14}>{b.text}</text>
                </g>
              );
            })}

            {wireFrom && previewEnd && termPos.get(wireFrom) && (
              <polyline
                className="cs-wire preview"
                pointerEvents="none"
                points={toPoints(routeWire(px(termPos.get(wireFrom) as [number, number]), previewEnd, doc.parts, GRID, routes.map((r) => r.pts)))}
              />
            )}
            {activeItem && cursor && (
              <g transform={`translate(${clampX(Math.round(cursor.x / GRID)) * GRID} ${clampY(Math.round(cursor.y / GRID)) * GRID})`} className="cs-part ghost" pointerEvents="none">
                <Glyph kind={activeItem.kind} src={activeItem.src} />
              </g>
            )}
          </svg>
          <p className="cs-hint">
            Pick a part, then click the grid to place it. To wire, drag from one terminal to another, or click each in turn. Drag to move, R to rotate, Delete to remove.
          </p>
        </div>

        <aside className="cs-side">
          <section className="cs-card">
            <h3>Analysis</h3>
            <div className="cs-seg" role="tablist" aria-label="Analysis type">
              {([['dc', 'DC'], ['ac', 'AC'], ['sweep', 'Frequency'], ['tran', 'Transient']] as [Analysis, string][]).map(([id, text]) => (
                <button key={id} type="button" role="tab" aria-selected={settings.analysis === id} onClick={() => setSetting({ analysis: id })}>{text}</button>
              ))}
            </div>
            {(settings.analysis === 'ac' || settings.analysis === 'tran') && (
              <NumField label={settings.analysis === 'ac' ? 'Frequency' : 'AC source frequency'} value={settings.freq} unit="Hz" min={0} onChange={(v) => setSetting({ freq: v })} />
            )}
            {settings.analysis === 'sweep' && (
              <>
                <div className="cs-row">
                  <NumField label="From" value={settings.sweep.start} unit="Hz" min={0} onChange={(v) => setSetting({ sweep: { ...settings.sweep, start: v } })} />
                  <NumField label="To" value={settings.sweep.stop} unit="Hz" min={0} onChange={(v) => setSetting({ sweep: { ...settings.sweep, stop: v } })} />
                </div>
                <label className="cs-field">
                  <span>Output node</span>
                  <select
                    value={nodeMap.nodeOf.has(settings.sweep.out) ? settings.sweep.out : ''}
                    onChange={(e) => setSetting({ sweep: { ...settings.sweep, out: e.target.value } })}
                  >
                    {!nodeMap.nodeOf.has(settings.sweep.out) && <option value="">Choose a node</option>}
                    {nodesInfo.filter((n) => n.index !== 0).map((n) => (
                      <option key={n.index} value={n.rep}>{n.name} ({n.members.join(', ')})</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {settings.analysis === 'tran' && (
              <div className="cs-row">
                <NumField label="Stop time" value={settings.tran.tStop} unit="s" min={0} onChange={(v) => setSetting({ tran: { ...settings.tran, tStop: v } })} />
                <button type="button" className="cs-btn" onClick={() => setSetting({ tran: { ...settings.tran, tStop: suggestStopTime(doc.parts, settings.freq) } })}>Auto time</button>
              </div>
            )}
            <p className="cs-fine">
              {settings.analysis === 'dc' && 'Capacitors are open, inductors are shorts, and only DC sources act.'}
              {settings.analysis === 'ac' && 'Steady-state phasors at one frequency. Only AC sources act; values are peak.'}
              {settings.analysis === 'sweep' && 'Gain and phase from the AC source to the chosen node.'}
              {settings.analysis === 'tran' && 'Sources switch on at t = 0 from rest. DC sources step; AC sources are cosines.'}
            </p>
          </section>

          <section className="cs-card">
            <h3>{selPart ? selPart.name : sel?.type === 'wire' ? 'Wire' : 'Properties'}</h3>
            {selPart ? (
              <>
                <label className="cs-field">
                  <span>Name</span>
                  <input value={selPart.name} onChange={(e) => updatePart(selPart.id, { name: e.target.value }, false)} spellCheck={false} />
                </label>
                {selPart.kind !== 'GND' && (
                  <NumField
                    label={selPart.kind === 'V' ? (selPart.src === 'ac' ? 'Amplitude' : 'Voltage') : selPart.kind === 'I' ? (selPart.src === 'ac' ? 'Amplitude' : 'Current') : 'Value'}
                    value={selPart.value}
                    unit={unitOf(selPart.kind)}
                    min={selPart.kind === 'R' || selPart.kind === 'C' || selPart.kind === 'L' ? 0 : undefined}
                    onChange={(v) => updatePart(selPart.id, { value: v })}
                  />
                )}
                {(selPart.kind === 'V' || selPart.kind === 'I') && (
                  <>
                    <div className="cs-seg small" role="tablist" aria-label="Source type">
                      <button type="button" role="tab" aria-selected={selPart.src !== 'ac'} onClick={() => updatePart(selPart.id, { src: 'dc' })}>DC</button>
                      <button type="button" role="tab" aria-selected={selPart.src === 'ac'} onClick={() => updatePart(selPart.id, { src: 'ac', phase: selPart.phase ?? 0 })}>AC</button>
                    </div>
                    {selPart.src === 'ac' && (
                      <NumField label="Phase (degrees)" plain value={selPart.phase ?? 0} onChange={(v) => updatePart(selPart.id, { phase: v })} />
                    )}
                  </>
                )}
              </>
            ) : sel?.type === 'wire' ? (
              <p className="cs-fine">Press Delete to remove this wire.</p>
            ) : (
              <p className="cs-fine">Select a part to edit its value. Parts that touch end to end connect automatically.</p>
            )}
          </section>
        </aside>
      </div>

      <section className="cs-results" aria-live="polite" hidden={practice}>
        {outcome.kind === 'error' && <p className="cs-note">{outcome.message}</p>}

        {(outcome.kind === 'dc' || outcome.kind === 'ac') && (
          <div className="cs-card wide">
            <div className="cs-card-head">
              <h3>{outcome.kind === 'dc' ? 'DC operating point' : `Phasors at ${fmtSI(outcome.sol.freq, 'Hz')}`}</h3>
              <span className="cs-fine">{outcome.kind === 'ac' ? 'Peak values, angle in degrees' : 'Steady state'}</span>
            </div>
            <div className="cs-chips">
              {outcome.sol.nodes.map((v, k) => k === 0 ? null : (
                <span key={k} className="cs-chip"><b>{`N${k}`}</b>{fmtC(v, 'V', outcome.kind === 'ac')}</span>
              ))}
            </div>
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead><tr><th>Part</th><th>Value</th><th>Voltage a to b</th><th>Current a to b</th><th>Power</th></tr></thead>
                <tbody>
                  {outcome.sol.elements.map((e) => {
                    const source = e.part.kind === 'V' || e.part.kind === 'I';
                    return (
                      <tr key={e.part.id}>
                        <td>{e.part.name}</td>
                        <td>{fmtSI(e.part.value, unitOf(e.part.kind))}{e.part.src === 'ac' ? ' ac' : ''}</td>
                        <td>{fmtC(e.v, 'V', outcome.kind === 'ac')}</td>
                        <td>{fmtC(e.i, 'A', outcome.kind === 'ac')}</td>
                        <td>{source ? `${fmtSI(-e.p, 'W')} supplied` : fmtSI(e.p, 'W')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="cs-fine">
              Sources supply {fmtSI(outcome.sol.delivered, 'W')} and the circuit dissipates {fmtSI(outcome.sol.dissipated, 'W')}
              {Math.abs(outcome.sol.delivered - outcome.sol.dissipated) <= 1e-6 * Math.max(Math.abs(outcome.sol.delivered), 1e-12) ? ', so the power balances.' : '.'}
            </p>
          </div>
        )}

        {outcome.kind === 'sweep' && (
          <div className="cs-card wide">
            <div className="cs-card-head"><h3>Frequency response</h3></div>
            <SimChart
              x={outcome.data.f}
              xLog
              xFormat={(v) => fmtSI(v, 'Hz')}
              leftTitle={outcome.data.relative ? 'Gain (dB)' : 'Level (dBV)'}
              rightTitle="Phase (degrees)"
              series={[
                { key: 'g', label: outcome.data.relative ? 'Gain' : 'Level', unit: 'dB', color: CHART_COLORS[0], axis: 'left', values: outcome.data.gainDb },
                { key: 'p', label: 'Phase', unit: '\u00B0', color: CHART_COLORS[1], axis: 'right', values: outcome.data.phase },
              ]}
            />
            <div className="cs-chips">
              {sweepInsights(outcome.data).map((t) => <span key={t} className="cs-chip">{t}</span>)}
            </div>
          </div>
        )}

        {outcome.kind === 'tran' && (() => {
          const data = outcome.data;
          const tStop = data.t[data.t.length - 1];
          const scale = tStop < 1e-6 ? 1e9 : tStop < 1e-3 ? 1e6 : tStop < 1 ? 1e3 : 1;
          const xUnit = tStop < 1e-6 ? 'ns' : tStop < 1e-3 ? '\u00B5s' : tStop < 1 ? 'ms' : 's';
          const series: ChartSeries[] = activeTraces.map((key, i) => {
            const opt = traceOptions.find((o) => o.key === key) as { key: string; label: string };
            if (key.startsWith('v:')) {
              const k = nodeMap.nodeOf.get(key.slice(2)) ?? 0;
              return { key, label: opt.label, unit: 'V', color: CHART_COLORS[i % 5], axis: 'left' as const, values: data.nodes[k] ?? [] };
            }
            const cur = data.currents[key.slice(2)] ?? [];
            return { key, label: opt.label, unit: 'A', color: CHART_COLORS[i % 5], axis: 'right' as const, values: cur };
          });
          return (
            <div className="cs-card wide">
              <div className="cs-card-head"><h3>Transient response</h3><span className="cs-fine">0 to {fmtSI(tStop, 's')}</span></div>
              <div className="cs-chips pick">
                {traceOptions.map((o) => (
                  <button key={o.key} type="button" className={`cs-chip toggle${activeTraces.includes(o.key) ? ' on' : ''}`} onClick={() => toggleTrace(o.key)}>{o.label}</button>
                ))}
              </div>
              {series.length ? (
                <SimChart
                  x={data.t.map((v) => v * scale)}
                  xFormat={(v) => `${Number(v.toPrecision(3))} ${xUnit}`}
                  leftTitle="Voltage (V)"
                  rightTitle="Current (A)"
                  series={series}
                />
              ) : <p className="cs-note">Choose a trace to plot.</p>}
            </div>
          );
        })()}
      </section>

      <StudioCheck parts={doc.parts} wires={doc.wires} practice={practice} onToggle={() => setPractice(!practice)} />
      <div hidden={practice}><StudioSolve doc={doc} nodes={nodesInfo} nodeOf={nodeMap.nodeOf} onLoad={loadDoc} onSolve={onSolve} /></div>
    </div>
  );
}

export default CircuitStudio;
