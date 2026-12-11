import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Calculator, CircuitBoard, Cog, Cpu, Download, FileText, FlaskConical, ImagePlus, LineChart, Plus, RotateCcw, Trash2, Zap } from 'lucide-react';
import '../styles/engineering-lab.css';
import { useTheme } from '../lib/theme';
import { UniversalGraph } from '../components/lab/UniversalGraph';
import { AdvancedLab } from '../components/lab/AdvancedLab';
import { DataAnalysisPanel } from '../components/lab/DataAnalysisPanel';
import { NumericalMethodsLab } from '../components/lab/NumericalMethodsLab';
import { CircuitStudio } from '../components/lab/CircuitStudio';
import VirtualLabs from '../components/lab/VirtualLabs';
import type { PipelineResult } from '../lib/pipeline';
import { evaluateMathExpression, exportLabReport, exportToCSV } from '../lib/graphUtils';
import { askEnginuity } from '../lib/ask';
import { prepareImage } from '../lib/Attachments';
import type { AxisScale, DataRow, GraphStyle, TableGraphConfig } from '../types/lab';

/* ------------------------------------------------------------------ */
/* Data Studio                                                         */
/* ------------------------------------------------------------------ */

interface Signal {
  id: string;
  label: string;
  unit: string;
  color: string;
  yAxis: 'left' | 'right';
  style: GraphStyle;
  showTrendline: boolean;
  formula?: string; // a calculated signal: an expression in x and the other signals (y1, y2, ...)
}

interface Row {
  id: string;
  x: number | string;
  [signalId: string]: string | number;
}

const PALETTE = ['#E9C46E', '#8FA6C4', '#9B8AFB', '#68C995', '#F18B8B', '#7FA8F8', '#D68BCB', '#A5B6C4'];

const DEFAULT_SIGNALS: Signal[] = [
  { id: 'y1', label: 'Signal 1', unit: '', color: PALETTE[0], yAxis: 'left', style: 'solid', showTrendline: false },
  { id: 'y2', label: 'Signal 2', unit: '', color: PALETTE[1], yAxis: 'right', style: 'dashed', showTrendline: false },
];

const DEFAULT_META = {
  title: 'Untitled measurement dataset',
  xLabel: 'Independent variable',
  xUnit: '',
  xScale: 'linear' as AxisScale,
  yLeftLabel: 'Measured value',
  yLeftUnit: '',
  yRightLabel: 'Secondary measurement',
  yRightUnit: '',
};

let rowCounter = 0;
const blankRows = (signals: Signal[], count = 8): Row[] =>
  Array.from({ length: count }, () => {
    const row: Row = { id: `row-${Date.now()}-${rowCounter++}`, x: '' };
    signals.forEach((s) => { row[s.id] = ''; });
    return row;
  });

const parseCell = (raw: string): string | number =>
  raw.trim() === '' ? '' : Number.isFinite(Number(raw)) ? Number(raw) : raw;

const round = (v: number, d = 3) => Number(v.toPrecision(d));
const sig = (id: string, label: string, unit: string, i: number, yAxis: 'left' | 'right' = 'left', style: GraphStyle = 'solid'): Signal =>
  ({ id, label, unit, color: PALETTE[i], yAxis, style, showTrendline: false });

interface Example { id: string; group: string; label: string; blurb: string; icon: React.ReactNode; meta: Partial<typeof DEFAULT_META>; signals: Signal[]; points: (number | string)[][] }
const EXAMPLES: Example[] = [
  {
    id: 'rc', group: 'Electrical', label: 'RC charging curve', blurb: 'Capacitor voltage and current against time.', icon: <Zap size={17} />,
    meta: { title: 'RC charging, R = 10 kΩ, C = 1 µF', xLabel: 'Time', xUnit: 'ms', yLeftLabel: 'Capacitor voltage', yLeftUnit: 'V', yRightLabel: 'Charging current', yRightUnit: 'mA' },
    signals: [sig('y1', 'Capacitor voltage', 'V', 0), sig('y2', 'Current', 'mA', 1, 'right', 'dashed')],
    points: Array.from({ length: 11 }, (_, i) => [i * 5, round(10 * (1 - Math.exp(-(i * 5) / 10))), round(Math.exp(-(i * 5) / 10))]),
  },
  {
    id: 'diode', group: 'Electronics', label: 'Silicon diode I–V', blurb: 'The exponential forward curve of a junction.', icon: <Cpu size={17} />,
    meta: { title: 'Silicon diode forward characteristic', xLabel: 'Forward voltage', xUnit: 'V', yLeftLabel: 'Forward current', yLeftUnit: 'mA', yRightLabel: '', yRightUnit: '' },
    signals: [sig('y1', 'Diode current', 'mA', 2)],
    points: Array.from({ length: 17 }, (_, i) => [round(i * 0.05, 2), round(1e-9 * (Math.exp((i * 0.05) / 0.02585) - 1), 3)]),
  },
  {
    id: 'steel', group: 'Mechanical', label: 'Steel tensile test', blurb: 'Stress against strain, through yield.', icon: <Cog size={17} />,
    meta: { title: 'Mild steel tensile test (idealised)', xLabel: 'Strain', xUnit: '%', yLeftLabel: 'Stress', yLeftUnit: 'MPa', yRightLabel: '', yRightUnit: '' },
    signals: [sig('y1', 'Engineering stress', 'MPa', 3)],
    points: [0, 0.04, 0.08, 0.125, 0.5, 1, 2, 3, 4, 5].map((e) => {
      const f = e / 100;
      return [e, round(f <= 0.00125 ? 200000 * f : 250 + 400 * Math.pow(f - 0.00125, 0.35), 4)];
    }),
  },
  {
    id: 'concrete', group: 'Civil', label: 'Concrete strength gain', blurb: 'Cube strength over 28 days of curing.', icon: <Building2 size={17} />,
    meta: { title: 'Concrete cube strength against age', xLabel: 'Curing age', xUnit: 'days', yLeftLabel: 'Compressive strength', yLeftUnit: 'MPa', yRightLabel: '', yRightUnit: '' },
    signals: [sig('y1', 'Cube strength', 'MPa', 4)],
    points: [[1, 0.16], [3, 0.4], [7, 0.65], [14, 0.9], [21, 0.95], [28, 1]].map(([d, f]) => [d, round(36 * f, 3)]),
  },
];

function useLabFonts() {
  useEffect(() => {
    if (document.getElementById('lab-fonts')) return;
    const link = document.createElement('link');
    link.id = 'lab-fonts';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap';
    document.head.appendChild(link);
  }, []);
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="lab-field">
      <span>{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
    </label>
  );
}

/* ---- reading a table from a picture ---- */
interface TableRead {
  title: string;
  xLabel: string;
  xUnit: string;
  columns: { label: string; unit: string }[];
  rows: (number | string | null)[][];
  blanks: number;
}

const readCell = (v: unknown): number | string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v).trim();
  if (!t || /^[-–—]+$/.test(t)) return null;
  return Number.isFinite(Number(t)) ? Number(t) : t;
};

function parseTableReply(raw: string): TableRead {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  let data: any = null;
  if (start >= 0 && end > start) {
    try { data = JSON.parse(raw.slice(start, end + 1)); } catch { data = null; }
  }
  if (!data) throw new Error('The reply could not be understood. Try a sharper, straight-on picture.');
  if (data.ok === false) throw new Error(typeof data.reason === 'string' && data.reason ? data.reason : 'No table was found in that picture.');

  const columns = (Array.isArray(data.columns) ? data.columns : []).slice(0, 8).map((c: any, i: number) => ({
    label: String(c?.label ?? '').trim() || `Signal ${i + 1}`,
    unit: String(c?.unit ?? '').trim(),
  }));
  const width = columns.length + 1;
  const rows = (Array.isArray(data.rows) ? data.rows : [])
    .slice(0, 300)
    .map((r: any) => Array.from({ length: width }, (_, i) => readCell(Array.isArray(r) ? r[i] : null)))
    .filter((r: (number | string | null)[]) => r.some((c) => c !== null));
  if (!columns.length || !rows.length) throw new Error('No table rows could be read from that picture.');

  const blanks = rows.reduce((n: number, r: (number | string | null)[]) => n + r.filter((c) => c === null).length, 0);
  return {
    title: String(data.title ?? '').trim(),
    xLabel: String(data.xLabel ?? '').trim(),
    xUnit: String(data.xUnit ?? '').trim(),
    columns,
    rows,
    blanks,
  };
}

const numeric = (v: string | number | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

function summarize(rows: Row[], key: string, logX: boolean) {
  const ys = rows.map((r) => numeric(r[key])).filter((v): v is number => v !== null);
  if (!ys.length) return null;
  const n = ys.length;
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  const std = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const pts = rows
    .map((r) => ({ x: numeric(r.x), y: numeric(r[key]) }))
    .filter((p): p is { x: number; y: number } => p.x !== null && p.y !== null && (!logX || p.x > 0))
    .map((p) => ({ x: logX ? Math.log10(p.x) : p.x, y: p.y }));
  let slope: number | null = null;
  let r2: number | null = null;
  if (pts.length >= 2) {
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
    const sxy = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
    const syy = pts.reduce((a, p) => a + (p.y - my) ** 2, 0);
    if (sxx > 0) {
      slope = sxy / sxx;
      r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
    }
  }
  return { n, min: Math.min(...ys), max: Math.max(...ys), mean, std, slope, r2 };
}

const fmtStat = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : String(Number(v.toPrecision(4)));

type FitKind = 'linear' | 'quadratic' | 'exponential' | 'power';
const FIT_LABEL: Record<FitKind, string> = { linear: 'Linear', quadratic: 'Quadratic', exponential: 'Exponential', power: 'Power law' };

// Least-squares fits. Exponential and power fits are done on the logarithm; R² is always measured on the real data.
function fitCurve(points: { x: number; y: number }[], kind: FitKind): { equation: string; r2: number } | null {
  const g = (v: number) => String(Number(v.toPrecision(4)));
  const sign = (v: number) => (v < 0 ? `− ${g(-v)}` : `+ ${g(v)}`);
  const use = kind === 'exponential' ? points.filter((p) => p.y > 0) : kind === 'power' ? points.filter((p) => p.x > 0 && p.y > 0) : points;
  if (use.length < (kind === 'quadratic' ? 3 : 2)) return null;
  let predict: (x: number) => number;
  let equation: string;

  if (kind === 'quadratic') {
    const S = (k: number) => use.reduce((a, p) => a + Math.pow(p.x, k), 0);
    const T = (k: number) => use.reduce((a, p) => a + p.y * Math.pow(p.x, k), 0);
    const m = [[S(4), S(3), S(2), T(2)], [S(3), S(2), S(1), T(1)], [S(2), S(1), S(0), T(0)]];
    for (let c = 0; c < 3; c++) {
      let piv = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[piv][c])) piv = r;
      if (Math.abs(m[piv][c]) < 1e-12) return null;
      [m[c], m[piv]] = [m[piv], m[c]];
      for (let r = 0; r < 3; r++) {
        if (r === c) continue;
        const f = m[r][c] / m[c][c];
        for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k];
      }
    }
    const a = m[0][3] / m[0][0];
    const b = m[1][3] / m[1][1];
    const c0 = m[2][3] / m[2][2];
    predict = (x) => a * x * x + b * x + c0;
    equation = `y = ${g(a)}x² ${sign(b)}x ${sign(c0)}`;
  } else {
    const tx = (p: { x: number; y: number }) => (kind === 'power' ? Math.log(p.x) : p.x);
    const ty = (p: { x: number; y: number }) => (kind === 'linear' ? p.y : Math.log(p.y));
    const xs = use.map(tx);
    const ys = use.map(ty);
    const mx = xs.reduce((a, v) => a + v, 0) / xs.length;
    const my = ys.reduce((a, v) => a + v, 0) / ys.length;
    let sxx = 0;
    let sxy = 0;
    xs.forEach((v, i) => { sxx += (v - mx) * (v - mx); sxy += (v - mx) * (ys[i] - my); });
    if (sxx === 0) return null;
    const slope = sxy / sxx;
    const icpt = my - slope * mx;
    if (kind === 'linear') {
      predict = (x) => slope * x + icpt;
      equation = `y = ${g(slope)}x ${sign(icpt)}`;
    } else if (kind === 'exponential') {
      const a = Math.exp(icpt);
      predict = (x) => a * Math.exp(slope * x);
      equation = `y = ${g(a)}·e^(${g(slope)}x)`;
    } else {
      const a = Math.exp(icpt);
      predict = (x) => a * Math.pow(x, slope);
      equation = `y = ${g(a)}·x^${g(slope)}`;
    }
  }

  const mean = use.reduce((a, p) => a + p.y, 0) / use.length;
  const sst = use.reduce((a, p) => a + (p.y - mean) * (p.y - mean), 0);
  const sse = use.reduce((a, p) => a + (p.y - predict(p.x)) * (p.y - predict(p.x)), 0);
  return { equation, r2: sst === 0 ? 1 : Math.max(0, 1 - sse / sst) };
}

function DataStudio() {
  const [meta, setMetaState] = useState(DEFAULT_META);
  const [signals, setSignals] = useState<Signal[]>(() => DEFAULT_SIGNALS.map((s) => ({ ...s })));
  const [rows, setRows] = useState<Row[]>(() => blankRows(DEFAULT_SIGNALS));
  const setMeta = (patch: Partial<typeof DEFAULT_META>) => setMetaState((m) => ({ ...m, ...patch }));

  // Calculated signals: each row is worked out from x and the other signals, so the grid, graph, statistics and exports all agree
  const computed = useMemo(
    () =>
      rows.map((row) => {
        const out: Row = { ...row };
        signals.forEach((sg) => {
          if (sg.formula === undefined) return;
          const vars: Record<string, number> = {};
          const x = numeric(row.x);
          if (x !== null) vars.x = x;
          signals.forEach((o) => {
            if (o.formula !== undefined) return;
            const v = numeric(row[o.id]);
            if (v !== null) vars[o.id] = v;
          });
          try {
            out[sg.id] = Number(evaluateMathExpression(sg.formula, vars).toPrecision(10));
          } catch {
            out[sg.id] = '';
          }
        });
        return out;
      }),
    [rows, signals]
  );
  const [panel, setPanel] = useState<'axes' | 'signals' | 'export'>('axes');
  const [statId, setStatId] = useState('');
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState('');
  const [draft, setDraft] = useState<TableRead | null>(null);
  const [dropping, setDropping] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (draft) previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [draft]);
  const statSignal = signals.find((x) => x.id === statId) ?? signals[0];
  const summary = useMemo(
    () => (statSignal ? summarize(computed, statSignal.id, meta.xScale === 'logarithmic') : null),
    [computed, statSignal, meta.xScale]
  );
  const [fitKind, setFitKind] = useState<FitKind>('linear');
  const fit = useMemo(() => {
    if (!statSignal) return null;
    const pts = computed
      .map((r) => ({ x: numeric(r.x), y: numeric(r[statSignal.id]) }))
      .filter((p): p is { x: number; y: number } => p.x !== null && p.y !== null);
    return fitCurve(pts, fitKind);
  }, [computed, statSignal, fitKind]);

  const filled = useMemo(
    () => rows.filter((r) => r.x !== '' || signals.some((s) => r[s.id] !== '' && r[s.id] !== undefined)).length,
    [rows, signals]
  );

  // ----- rows
  const setCell = (rowIndex: number, key: string, value: string) =>
    setRows((cur) => cur.map((r, i) => (i === rowIndex ? { ...r, [key]: parseCell(value) } : r)));
  const addRow = () => setRows((cur) => [...cur, ...blankRows(signals, 1)]);
  const removeRow = (index: number) =>
    setRows((cur) => (cur.length > 1 ? cur.filter((_, i) => i !== index) : blankRows(signals, 1)));
  const clearRows = () => {
    if (filled && !window.confirm('Clear every observation? Axis and signal settings are kept.')) return;
    setRows(blankRows(signals));
  };
  const resetAll = () => {
    if (filled && !window.confirm('Reset the whole workspace, including axes and signals?')) return;
    setMetaState(DEFAULT_META);
    setSignals(DEFAULT_SIGNALS.map((s) => ({ ...s })));
    setRows(blankRows(DEFAULT_SIGNALS));
  };

  const loadExample = (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    if (filled && !window.confirm('Replace the current data with this example?')) return;
    setMetaState({ ...DEFAULT_META, ...ex.meta });
    setSignals(ex.signals.map((s) => ({ ...s })));
    setRows(ex.points.map((p) => {
      const row: Row = { id: `row-${Date.now()}-${rowCounter++}`, x: p[0] };
      ex.signals.forEach((s, i) => { row[s.id] = p[i + 1] ?? ''; });
      return row;
    }));
  };

  const readImage = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setReadError('Choose a picture: a PNG, a JPG or a screenshot.');
      return;
    }
    setReading(true);
    setReadError('');
    setDraft(null);
    try {
      const image = await prepareImage(file);
      const reply = await askEnginuity('Read the table in this image.', { mode: 'table', images: [image] });
      setDraft(parseTableReply(reply));
    } catch (err) {
      setReadError(err instanceof Error && err.message ? err.message : 'That picture could not be read. Try a sharper, straight-on photo.');
    } finally {
      setReading(false);
    }
  };

  const applyDraft = () => {
    if (!draft) return;
    if (filled && !window.confirm('Replace the current data with this table?')) return;
    const next = draft.columns.map((c, i): Signal => ({
      id: `y${i + 1}`, label: c.label, unit: c.unit, color: PALETTE[i % PALETTE.length],
      yAxis: i === 1 ? 'right' : 'left', style: 'solid', showTrendline: false,
    }));
    setMetaState((m) => ({ ...m, title: draft.title || m.title, xLabel: draft.xLabel || m.xLabel, xUnit: draft.xLabel ? draft.xUnit : m.xUnit }));
    setSignals(next);
    setRows(draft.rows.map((r) => {
      const row: Row = { id: `row-${Date.now()}-${rowCounter++}`, x: r[0] ?? '' };
      next.forEach((sg, i) => { row[sg.id] = r[i + 1] ?? ''; });
      return row;
    }));
    setDraft(null);
  };

  const handleGridPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const picture = Array.from(event.clipboardData.items).find((it) => it.type.startsWith('image/'));
    const pictureFile = picture?.getAsFile();
    if (pictureFile) {
      event.preventDefault();
      void readImage(pictureFile);
      return;
    }
    const input = event.target as HTMLInputElement;
    if (input.dataset.gridRow === undefined || input.dataset.gridCol === undefined) return;
    const raw = event.clipboardData.getData('text');
    if (!raw.includes('\t') && !raw.includes('\n')) return;
    event.preventDefault();
    const rowStart = Number(input.dataset.gridRow);
    const colStart = Number(input.dataset.gridCol);
    const matrix = raw.replace(/\r/g, '').split('\n').filter(Boolean).map((line) => line.split('\t'));
    const keys = ['x', ...signals.map((s) => s.id)];
    setRows((cur) => {
      const next = [...cur];
      while (next.length < rowStart + matrix.length) next.push(...blankRows(signals, 1));
      matrix.forEach((line, r) =>
        line.forEach((value, c) => {
          const key = keys[colStart + c];
          if (key) next[rowStart + r] = { ...next[rowStart + r], [key]: parseCell(value) };
        })
      );
      return next;
    });
  };

  // ----- signals
  const addSignal = () => {
    if (signals.length >= 8) return;
    let n = signals.length + 1;
    while (signals.some((s) => s.id === `y${n}`)) n += 1;
    const id = `y${n}`;
    setSignals((cur) => [...cur, { id, label: `Signal ${n}`, unit: '', color: PALETTE[cur.length % PALETTE.length], yAxis: 'left', style: 'solid', showTrendline: false }]);
    setRows((cur) => cur.map((r) => ({ ...r, [id]: '' })));
  };
  const addCalculated = () => {
    if (signals.length >= 8) return;
    let n = signals.length + 1;
    while (signals.some((sg) => sg.id === `y${n}`)) n += 1;
    const id = `y${n}`;
    const first = signals.find((sg) => sg.formula === undefined);
    setSignals((cur) => [...cur, { id, label: `Calculated ${n}`, unit: '', color: PALETTE[cur.length % PALETTE.length], yAxis: 'left', style: 'solid', showTrendline: false, formula: first ? `${first.id} * 2` : 'x * 2' }]);
    setRows((cur) => cur.map((r) => ({ ...r, [id]: '' })));
  };
  const removeSignal = (id: string) => {
    if (signals.length <= 1) return;
    setSignals((cur) => cur.filter((s) => s.id !== id));
    setRows((cur) => cur.map((r) => { const copy = { ...r }; delete copy[id]; return copy; }));
  };
  const updateSignal = <K extends keyof Signal>(id: string, key: K, value: Signal[K]) =>
    setSignals((cur) => cur.map((s) => (s.id === id ? { ...s, [key]: value } : s)));

  // ----- graph config
  const graphConfig: TableGraphConfig = useMemo(
    () => ({
      title: meta.title,
      xLabel: meta.xLabel,
      xUnit: meta.xUnit,
      xScale: meta.xScale,
      yLeftLabel: meta.yLeftLabel,
      yLeftUnit: meta.yLeftUnit,
      yRightLabel: meta.yRightLabel,
      yRightUnit: meta.yRightUnit,
      series: signals.map((s) => ({ ...s })),
      rows: computed.map((row) => {
        const out: DataRow = { id: row.id, x: row.x === '' ? NaN : row.x };
        signals.forEach((s) => { out[s.id] = row[s.id] ?? ''; });
        return out;
      }),
    }),
    [meta, signals, computed]
  );

  const exportReport = () => {
    const f = (v: number) => String(Number(v.toPrecision(5)));
    const perSignal = signals.map((sg): string[] => {
      const m = summarize(computed, sg.id, meta.xScale === 'logarithmic');
      return [sg.label, m ? `mean ${f(m.mean)} · min ${f(m.min)} · max ${f(m.max)} · σ ${f(m.std)}${sg.unit ? ' ' + sg.unit : ''} (${m.n} samples)` : 'no valid data'];
    });
    const fitRow: string[][] = fit && statSignal ? [[`${statSignal.label} · ${FIT_LABEL[fitKind]} fit`, `${fit.equation}  (R² = ${f(fit.r2)})`]] : [];
    exportLabReport(
      graphConfig,
      [['Data points', String(filled)], ['Signals', String(signals.length)], ...perSignal, ...fitRow],
      'User-entered or imported measurement dataset. Review units, instrument calibration and source conditions before formal use.'
    );
  };

  return (
    <div className="lab-studio">
      <div className="lab-main">
        {filled === 0 ? (
          <section className="lab-panel lab-welcome">
            <div>
              <span className="lab-eyebrow">Data Studio</span>
              <h2>Start with your data</h2>
              <p>Pick an example from your discipline to see the whole workflow at once, or paste a block straight from Excel into the grid below.</p>
            </div>
            <div className="lab-examples">
              {EXAMPLES.map((ex) => (
                <button key={ex.id} type="button" className="lab-example" onClick={() => loadExample(ex.id)}>
                  <span className="lab-example-icon">{ex.icon}</span>
                  <span className="lab-example-group">{ex.group}</span>
                  <strong>{ex.label}</strong>
                  <small>{ex.blurb}</small>
                </button>
              ))}
              <button type="button" className="lab-example" onClick={() => imageInput.current?.click()}>
                <span className="lab-example-icon"><ImagePlus size={17} /></span>
                <span className="lab-example-group">Your own data</span>
                <strong>Import a table from an image</strong>
                <small>A photo, a screenshot or a scanned lab sheet.</small>
              </button>
            </div>
          </section>
        ) : (
        <section className="lab-panel lab-stats" aria-label="Signal summary">
          <div className="lab-stats-head">
            <span className="lab-eyebrow">Signal summary</span>
            <label className="lab-stats-pick">
              <span className="lab-dot" style={{ background: statSignal?.color }} />
              <select className="lab-select" value={statSignal?.id ?? ''} onChange={(e) => setStatId(e.target.value)} aria-label="Signal to summarise">
                {signals.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </label>
          </div>
          <div className="lab-kpis">
            {([
              ['Samples', summary ? String(summary.n) : '—', ''],
              ['Minimum', fmtStat(summary?.min), statSignal?.unit ?? ''],
              ['Maximum', fmtStat(summary?.max), statSignal?.unit ?? ''],
              ['Mean', fmtStat(summary?.mean), statSignal?.unit ?? ''],
              ['Std. deviation', fmtStat(summary?.std), statSignal?.unit ?? ''],
              [`R² (${FIT_LABEL[fitKind].toLowerCase()})`, fmtStat(fit?.r2), ''],
            ] as const).map(([label, value, unit]) => (
              <div key={label} className={`lab-kpi${value === '—' ? ' dim' : ''}`}>
                <span>{label}</span>
                <b>{value}{value !== '—' && unit ? <i>{unit}</i> : null}</b>
              </div>
            ))}
          </div>
          <div className="lab-fit">
            <label className="lab-fit-pick">
              <span>Curve fit</span>
              <select className="lab-select" value={fitKind} onChange={(e) => setFitKind(e.target.value as FitKind)} aria-label="Curve fit type">
                {(Object.keys(FIT_LABEL) as FitKind[]).map((k) => <option key={k} value={k}>{FIT_LABEL[k]}</option>)}
              </select>
            </label>
            <code className="lab-fit-eq">{fit ? fit.equation : 'Not enough valid points for this fit'}</code>
          </div>
        </section>
        )}

        <section className="lab-panel">
          <div className="lab-panel-head">
            <div>
              <h3>Measurements</h3>
              <p>Type directly or paste a block from Excel. Blank cells stay blank; they are never treated as zero.</p>
            </div>
            <div className="lab-actions">
              <input ref={imageInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void readImage(f); e.target.value = ''; }} />
              <button type="button" className="lab-btn" onClick={() => imageInput.current?.click()} disabled={reading} title="Read a table from a photo, a screenshot or a scan">
                <ImagePlus size={13} />{reading ? 'Reading…' : 'From image'}
              </button>
              <select className="lab-select" value="" aria-label="Load an example dataset" onChange={(e) => { if (e.target.value) loadExample(e.target.value); }}>
                <option value="">Load example…</option>
                {Array.from(new Set(EXAMPLES.map((e) => e.group))).map((g) => (
                  <optgroup key={g} label={g}>
                    {EXAMPLES.filter((e) => e.group === g).map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <button type="button" className="lab-btn quiet" onClick={resetAll}><RotateCcw size={13} />Reset</button>
              <button type="button" className="lab-btn" onClick={clearRows}><Trash2 size={13} />Clear</button>
              <button type="button" className="lab-btn primary" onClick={addRow}><Plus size={13} />Add row</button>
            </div>
          </div>
          <div className="lab-status">
            <span className="lab-chip"><b>{filled}</b>row{filled === 1 ? '' : 's'}</span>
            <span className="lab-chip"><b>{signals.length}</b>signal{signals.length === 1 ? '' : 's'}</span>
            <span className="lab-chip">X · {meta.xLabel || 'X'}{meta.xUnit ? ` (${meta.xUnit})` : ''}</span>
          </div>
          {(reading || readError) && (
            <div className={`lab-import-note${readError ? ' is-error' : ''}`} role={readError ? 'alert' : 'status'}>
              {reading ? 'Reading the table from the picture…' : readError}
            </div>
          )}
          {draft && (
            <div className="lab-import" ref={previewRef}>
              <div className="lab-import-head">
                <div>
                  <strong>Check the table before it is added</strong>
                  <span>{draft.rows.length} rows · {draft.columns.length} signal{draft.columns.length === 1 ? '' : 's'}{draft.blanks ? ` · ${draft.blanks} blank or unreadable cell${draft.blanks === 1 ? '' : 's'}` : ''}</span>
                </div>
                <div className="lab-actions">
                  <button type="button" className="lab-btn quiet" onClick={() => setDraft(null)}>Discard</button>
                  <button type="button" className="lab-btn primary" onClick={applyDraft}>Use this table</button>
                </div>
              </div>
              <div className="eng-data-grid-wrap lab-import-table">
                <table className="eng-data-grid w-full text-left text-xs font-mono">
                  <thead>
                    <tr>
                      <th>{draft.xLabel || 'X'}{draft.xUnit ? <em>{draft.xUnit}</em> : null}</th>
                      {draft.columns.map((c, i) => <th key={i}>{c.label}{c.unit ? <em>{c.unit}</em> : null}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {draft.rows.slice(0, 12).map((r, i) => (
                      <tr key={i}>
                        {r.map((c, k) => <td key={k} className={c === null ? 'blank' : undefined}>{c === null ? '—' : String(c)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {draft.rows.length > 12 && <span className="lab-note">+ {draft.rows.length - 12} more rows. Compare the first rows with your picture; blank cells can be filled in after the table is added.</span>}
            </div>
          )}
          <div
            className={`eng-data-grid-wrap${dropping ? ' is-drop' : ''}`}
            onPaste={handleGridPaste}
            onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
            onDragLeave={() => setDropping(false)}
            onDrop={(e) => { e.preventDefault(); setDropping(false); const f = e.dataTransfer.files[0]; if (f) void readImage(f); }}
          >
            <table className="eng-data-grid w-full text-left text-xs font-mono">
              <thead>
                <tr>
                  <th className="eng-grid-index-head">#</th>
                  <th>{meta.xLabel || 'X'}{meta.xUnit ? <em>{meta.xUnit}</em> : null}</th>
                  {signals.map((s) => (
                    <th key={s.id}><span className="lab-dot" style={{ background: s.color }} />{s.label}{s.unit ? <em>{s.unit}</em> : null}</th>
                  ))}
                  <th aria-label="Row actions" style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.id}>
                    <td className="eng-grid-row-index">{String(i + 1).padStart(2, '0')}</td>
                    <td>
                      <input
                        data-grid-row={i}
                        data-grid-col={0}
                        inputMode="decimal"
                        aria-label={`X value or category, row ${i + 1}`}
                        value={row.x}
                        onChange={(e) => setCell(i, 'x', e.target.value)}
                      />
                    </td>
                    {signals.map((s, c) => {
                      const calc = s.formula !== undefined;
                      const value = (calc ? computed[i]?.[s.id] : row[s.id]) ?? '';
                      return (
                        <td key={s.id}>
                          <input
                            data-grid-row={i}
                            data-grid-col={c + 1}
                            inputMode="decimal"
                            aria-label={`${s.label}, row ${i + 1}`}
                            aria-invalid={!calc && typeof value === 'string' && value !== ''}
                            readOnly={calc}
                            className={calc ? 'is-calc' : undefined}
                            title={calc ? `Calculated: ${s.formula}` : undefined}
                            value={value}
                            onChange={(e) => { if (!calc) setCell(i, s.id, e.target.value); }}
                          />
                        </td>
                      );
                    })}
                    <td style={{ textAlign: 'center' }}>
                      <button type="button" className="lab-icon-btn" onClick={() => removeRow(i)} aria-label={`Delete row ${i + 1}`} title="Delete row">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {filled > 0 && <UniversalGraph config={graphConfig} />}

        <section className="lab-panel lab-panel-bare">
          <DataAnalysisPanel
            config={graphConfig}
            onImport={(importedRows, importedColumns) => {
              const cols = importedColumns?.length
                ? importedColumns.slice(0, 8)
                : signals.filter((sg) => sg.formula === undefined).map((sg) => ({ id: sg.id, label: sg.label, unit: sg.unit }));
              const rowsOut = importedRows.map((r) => [readCell(r.x), ...cols.map((c) => readCell(r[c.id]))]);
              setReadError('');
              setDraft({
                title: '',
                xLabel: '',
                xUnit: '',
                columns: cols.map((c) => ({ label: c.label, unit: c.unit })),
                rows: rowsOut,
                blanks: rowsOut.reduce((n, r) => n + r.filter((c) => c === null).length, 0),
              });
            }}
          />
        </section>
      </div>

      <aside className="lab-side">
        <section className="lab-panel lab-rail">
          <div className="cs-seg lab-seg" role="tablist" aria-label="Inspector">
            {([['axes', 'Axes'], ['signals', `Signals · ${signals.length}`], ['export', 'Export']] as const).map(([id, text]) => (
              <button key={id} type="button" role="tab" aria-selected={panel === id} onClick={() => setPanel(id)}>{text}</button>
            ))}
          </div>

          {panel === 'axes' && (
            <div className="lab-form">
              <Field label="Dataset title" value={meta.title} onChange={(v) => setMeta({ title: v })} />
              <div className="lab-two">
                <Field label="Horizontal axis" value={meta.xLabel} onChange={(v) => setMeta({ xLabel: v })} />
                <Field label="Unit" value={meta.xUnit} onChange={(v) => setMeta({ xUnit: v })} />
              </div>
              <label className="lab-field">
                <span>Horizontal scale</span>
                <select value={meta.xScale} onChange={(e) => setMeta({ xScale: e.target.value as AxisScale })}>
                  <option value="linear">Linear</option>
                  <option value="logarithmic">Logarithmic</option>
                </select>
              </label>
              <div className="lab-two">
                <Field label="Vertical axis" value={meta.yLeftLabel} onChange={(v) => setMeta({ yLeftLabel: v })} />
                <Field label="Unit" value={meta.yLeftUnit} onChange={(v) => setMeta({ yLeftUnit: v })} />
              </div>
              <div className="lab-two">
                <Field label="Secondary axis" value={meta.yRightLabel} onChange={(v) => setMeta({ yRightLabel: v })} />
                <Field label="Unit" value={meta.yRightUnit} onChange={(v) => setMeta({ yRightUnit: v })} />
              </div>
            </div>
          )}

          {panel === 'signals' && (
            <div className="lab-form">
              {signals.map((s) => (
                <div key={s.id} className="lab-signal">
                  <div className="lab-signal-top">
                    <input type="color" value={s.color} onChange={(e) => updateSignal(s.id, 'color', e.target.value)} aria-label={`${s.label} colour`} />
                    <input className="lab-signal-name" value={s.label} onChange={(e) => updateSignal(s.id, 'label', e.target.value)} spellCheck={false} aria-label="Signal name" />
                    {signals.length > 1 && (
                      <button type="button" className="lab-icon-btn" onClick={() => removeSignal(s.id)} title="Remove signal" aria-label={`Remove ${s.label}`}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                  {s.formula !== undefined && (
                    <Field label="Formula · use x and y1, y2, ..." value={s.formula} onChange={(v) => updateSignal(s.id, 'formula', v)} />
                  )}
                  <div className="lab-grid2">
                    <Field label="Unit" value={s.unit} onChange={(v) => updateSignal(s.id, 'unit', v)} />
                    <label className="lab-field">
                      <span>Axis</span>
                      <select value={s.yAxis} onChange={(e) => updateSignal(s.id, 'yAxis', e.target.value as 'left' | 'right')}>
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                    <label className="lab-field">
                      <span>Style</span>
                      <select value={s.style} onChange={(e) => updateSignal(s.id, 'style', e.target.value as GraphStyle)}>
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                        <option value="scatter">Scatter</option>
                      </select>
                    </label>
                    <label className="lab-check">
                      <input type="checkbox" checked={s.showTrendline} onChange={(e) => updateSignal(s.id, 'showTrendline', e.target.checked)} />
                      Trendline
                    </label>
                  </div>
                </div>
              ))}
              <div className="lab-actions">
                <button type="button" className="lab-btn" onClick={addSignal} disabled={signals.length >= 8}><Plus size={13} />Add signal</button>
                <button type="button" className="lab-btn" onClick={addCalculated} disabled={signals.length >= 8}><Plus size={13} />Add calculated signal</button>
              </div>
            </div>
          )}

          {panel === 'export' && (
            <div className="lab-form">
              <p className="lab-note">{filled ? `${filled} observation${filled === 1 ? '' : 's'} across ${signals.length} signal${signals.length === 1 ? '' : 's'} ready to export.` : 'Enter or load some data to enable export.'}</p>
              <button type="button" className="lab-btn" onClick={() => exportToCSV(graphConfig)} disabled={!filled}><Download size={13} />Download CSV</button>
              <button type="button" className="lab-btn" onClick={exportReport} disabled={!filled}><FileText size={13} />Engineering report</button>
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page shell                                                          */
/* ------------------------------------------------------------------ */

type LabTab = 'circuit' | 'library' | 'data' | 'numerical' | 'virtual';
const TAB_KEY = 'enginuity-lab-tab-v2';

const TABS: { id: LabTab; label: string; icon: React.ReactNode; hint: string }[] = [
  { id: 'circuit', label: 'Circuit Studio', icon: <CircuitBoard size={15} />, hint: 'Draw a circuit, read voltages, currents, frequency response and transients live, then apply network theorems with the working shown.' },
  { id: 'library', label: 'Model Library', icon: <FlaskConical size={15} />, hint: 'Ready-made models for transients, filters, rectifiers, devices and logic, each with adjustable parameters.' },
  { id: 'data', label: 'Data Studio', icon: <LineChart size={15} />, hint: 'Enter or import measurements, plot them, then run statistics and a linear fit.' },
  { id: 'numerical', label: 'Numerical Methods', icon: <Calculator size={15} />, hint: 'Roots, integrals, derivatives, linear systems and ODEs with every iteration visible.' },
  { id: 'virtual', label: 'Virtual Labs', icon: <Cog size={15} />, hint: 'Guided experiments with a bench, instruments, a readings table and a report you can hand in.' },
];

type LabProps = { onSolve?: (query: string, result: PipelineResult) => void };

const TAB_SUB: Record<LabTab, string> = {
  circuit: 'Draw, simulate, solve',
  library: 'Ready-made models',
  data: 'Measure, plot, fit',
  numerical: 'Methods, step by step',
  virtual: 'Guided experiments',
};
const FIELDS = ['Electrical', 'Electronics', 'Mechanical', 'Data and statistics', 'Numerical methods'];

const view = (id: LabTab, onSolve?: LabProps['onSolve']) =>
  id === 'circuit' ? <CircuitStudio onSolve={onSolve} /> : id === 'library' ? <AdvancedLab /> : id === 'data' ? <DataStudio /> : id === 'virtual' ? <VirtualLabs /> : <NumericalMethodsLab />;

export default function EngineeringLab({ onSolve }: LabProps = {}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [active, setActive] = useState<LabTab>(() => {
    try {
      const saved = window.sessionStorage.getItem(TAB_KEY);
      return TABS.some((t) => t.id === saved) ? (saved as LabTab) : 'circuit';
    } catch {
      return 'circuit';
    }
  });
  // A tab is mounted the first time it is opened and then kept, so entered data survives switching tabs.
  const opened = useRef(new Set<LabTab>([active]));
  opened.current.add(active);
  useEffect(() => {
    try { window.sessionStorage.setItem(TAB_KEY, active); } catch { /* storage blocked */ }
  }, [active]);
  const current = TABS.find((t) => t.id === active) ?? TABS[0];
  useLabFonts();

  return (
    <div className={`eng-lab-shell ${isDark ? 'is-dark' : 'is-light'}`}>
      <header className="lab-bar">
        <div className="lab-id">
          <span className="lab-id-mark"><FlaskConical size={20} /></span>
          <div>
            <p className="lab-eyebrow">Enginuity</p>
            <h1>Engineering Lab</h1>
            <p aria-live="polite">{current.hint}</p>
            <div className="lab-fields">{FIELDS.map((f) => <span key={f}>{f}</span>)}</div>
          </div>
        </div>
        <span className="lab-pill"><i />Computed in your browser</span>
      </header>

      <nav className="lab-tabs" role="tablist" aria-label="Lab workspaces">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className="eng-lab-tab"
            onClick={() => setActive(tab.id)}
          >
            {tab.icon}
            <span className="lab-tab-text"><b>{tab.label}</b><small>{TAB_SUB[tab.id]}</small></span>
          </button>
        ))}
      </nav>

      <div className="eng-lab-stage">
        {TABS.map((tab) =>
          opened.current.has(tab.id) ? (
            <div key={tab.id} hidden={active !== tab.id}>{view(tab.id, onSolve)}</div>
          ) : null
        )}
      </div>
    </div>
  );
}
