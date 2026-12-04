// A small circuit simulator for the Engineering Lab.
// Modified nodal analysis with complex numbers: DC operating point, AC (phasor) at one frequency,
// a frequency sweep, and a transient (time) simulation. Parts: R, C, L, independent V and I, ground.
// Sources are cosine-referenced, so an AC source of amplitude A and phase p is A*cos(wt + p).

export const OHM = '\u03A9';

export type PartKind = 'R' | 'C' | 'L' | 'V' | 'I' | 'GND';
export type SourceType = 'dc' | 'ac';
export type Rot = 0 | 1 | 2 | 3;

export interface Part {
  id: string;
  kind: PartKind;
  name: string;
  x: number; // grid units
  y: number;
  rot: Rot; // 0: a left, b right. 1: a top, b bottom. 2: a right, b left. 3: a bottom, b top
  value: number; // ohms, farads, henries, volts or amps (amplitude for ac sources)
  src?: SourceType; // V and I only
  phase?: number; // degrees, ac sources only
}

export interface Wire {
  id: string;
  a: string; // terminal id: "<partId>.a" or "<partId>.b"
  b: string;
}

export const pinsOf = (p: Part): ('a' | 'b')[] => (p.kind === 'GND' ? ['a'] : ['a', 'b']);

export function terminalPos(p: Part, pin: 'a' | 'b'): [number, number] {
  if (p.kind === 'GND') return [p.x, p.y];
  const s = pin === 'a' ? -2 : 2;
  switch (p.rot) {
    case 0: return [p.x + s, p.y];
    case 1: return [p.x, p.y + s];
    case 2: return [p.x - s, p.y];
    default: return [p.x, p.y - s];
  }
}

// ---------- complex numbers ----------
export interface Cx { re: number; im: number }
const cx = (re = 0, im = 0): Cx => ({ re, im });
const neg = (a: Cx): Cx => cx(-a.re, -a.im);
const sub = (a: Cx, b: Cx): Cx => cx(a.re - b.re, a.im - b.im);
const mul = (a: Cx, b: Cx): Cx => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: Cx, b: Cx): Cx => {
  const d = b.re * b.re + b.im * b.im;
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
export const cabs = (a: Cx) => Math.hypot(a.re, a.im);
export const cdeg = (a: Cx) => (Math.atan2(a.im, a.re) * 180) / Math.PI;
const polar = (mag: number, deg: number): Cx =>
  cx(mag * Math.cos((deg * Math.PI) / 180), mag * Math.sin((deg * Math.PI) / 180));

// ---------- formatting and parsing ----------
export function fmtSI(value: number, unit = '', digits = 3): string {
  if (!Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  if (abs < 1e-13) return `0 ${unit}`.trim();
  const prefixes: [number, string][] = [
    [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, '\u00B5'], [1e-9, 'n'], [1e-12, 'p'],
  ];
  let chosen = prefixes[prefixes.length - 1];
  for (const p of prefixes) {
    if (abs >= p[0] * 0.9995) { chosen = p; break; }
  }
  const text = Number((value / chosen[0]).toPrecision(digits)).toString();
  return `${text} ${chosen[1]}${unit}`.trim();
}

export function parseSI(text: string): number | null {
  const m = text.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(meg|[pnuT\u00B5\u03BCmkKMG])?\s*[A-Za-z\u03A9\u2126]*$/);
  if (!m) return null;
  const mult: Record<string, number> = {
    p: 1e-12, n: 1e-9, u: 1e-6, '\u00B5': 1e-6, '\u03BC': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, G: 1e9, T: 1e12,
  };
  const v = Number(m[1]) * (m[2] ? mult[m[2]] : 1);
  return Number.isFinite(v) ? v : null;
}

export function fmtPhasor(c: Cx, unit: string): string {
  const mag = cabs(c);
  if (mag < 1e-13) return `0 ${unit}`.trim();
  return `${fmtSI(mag, unit)} \u2220 ${Number(cdeg(c).toFixed(1))}\u00B0`;
}

// ---------- connectivity ----------
export interface NodeMap {
  nodeOf: Map<string, number>; // terminal id -> node index (0 is ground)
  count: number;
  hasGround: boolean;
}

export const nodeName = (k: number) => (k === 0 ? 'GND' : `N${k}`);

export function buildNodes(parts: Part[], wires: Wire[]): NodeMap {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r) as string;
    let c = k;
    while (parent.get(c) !== r) {
      const n = parent.get(c) as string;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  const ensure = (k: string) => { if (!parent.has(k)) parent.set(k, k); };
  const union = (a: string, b: string) => {
    ensure(a); ensure(b);
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const byPos = new Map<string, string>();
  const grounds: string[] = [];
  for (const p of parts) {
    for (const pin of pinsOf(p)) {
      const id = `${p.id}.${pin}`;
      ensure(id);
      const [x, y] = terminalPos(p, pin);
      const key = `${x},${y}`;
      const seen = byPos.get(key);
      if (seen) union(id, seen); else byPos.set(key, id);
      if (p.kind === 'GND') grounds.push(id);
    }
  }
  for (const w of wires) if (parent.has(w.a) && parent.has(w.b)) union(w.a, w.b);
  for (let i = 1; i < grounds.length; i++) union(grounds[0], grounds[i]);

  const rootIndex = new Map<string, number>();
  let count = 1;
  if (grounds.length) rootIndex.set(find(grounds[0]), 0);
  const nodeOf = new Map<string, number>();
  for (const id of [...parent.keys()]) {
    const r = find(id);
    if (!rootIndex.has(r)) rootIndex.set(r, count++);
    nodeOf.set(id, rootIndex.get(r) as number);
  }
  return { nodeOf, count, hasGround: grounds.length > 0 };
}

export interface NodeInfo { index: number; name: string; rep: string; members: string[] }

export function describeNodes(parts: Part[], wires: Wire[]): NodeInfo[] {
  const nm = buildNodes(parts, wires);
  const groups = new Map<number, string[]>();
  const names = new Map(parts.map((p) => [p.id, p.kind === 'GND' ? 'GND' : p.name]));
  const reps = new Map<number, string>();
  for (const p of parts) {
    for (const pin of pinsOf(p)) {
      const id = `${p.id}.${pin}`;
      const k = nm.nodeOf.get(id) as number;
      if (!groups.has(k)) { groups.set(k, []); reps.set(k, id); }
      const label = names.get(p.id) ?? p.id;
      const list = groups.get(k) as string[];
      if (!list.includes(label)) list.push(label);
    }
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, members]) => ({ index, name: nodeName(index), rep: reps.get(index) as string, members }));
}

// ---------- linear algebra ----------
function solveLinear(A: Cx[][], b: Cx[]): Cx[] | null {
  const n = b.length;
  if (n === 0) return [];
  let scale = 0;
  for (const row of A) for (const v of row) scale = Math.max(scale, Math.abs(v.re), Math.abs(v.im));
  const eps = Math.max(scale, 1e-30) * 1e-14;
  for (let c = 0; c < n; c++) {
    let p = c;
    let best = cabs(A[c][c]);
    for (let r = c + 1; r < n; r++) {
      const m = cabs(A[r][c]);
      if (m > best) { best = m; p = r; }
    }
    if (best <= eps) return null;
    if (p !== c) {
      [A[c], A[p]] = [A[p], A[c]];
      [b[c], b[p]] = [b[p], b[c]];
    }
    const pivot = A[c][c];
    for (let r = c + 1; r < n; r++) {
      if (A[r][c].re === 0 && A[r][c].im === 0) continue;
      const f = div(A[r][c], pivot);
      for (let k = c; k < n; k++) {
        const t = mul(f, A[c][k]);
        A[r][k].re -= t.re;
        A[r][k].im -= t.im;
      }
      const tb = mul(f, b[c]);
      b[r].re -= tb.re;
      b[r].im -= tb.im;
    }
  }
  const x: Cx[] = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sRe = b[r].re;
    let sIm = b[r].im;
    for (let k = r + 1; k < n; k++) {
      const t = mul(A[r][k], x[k]);
      sRe -= t.re;
      sIm -= t.im;
    }
    x[r] = div(cx(sRe, sIm), A[r][r]);
  }
  return x;
}

// ---------- model ----------
interface Branch { part: Part; a: number; b: number; k: number }
interface Prepared { nm: NodeMap; n: number; nb: number; branches: Branch[] }

interface Mode {
  kind: 'dc' | 'ac' | 'tran';
  w?: number; // rad/s (ac)
  dt?: number; // time step (tran)
  t?: number; // time (tran)
  freq?: number; // Hz, for ac sources in a transient run
  prevV?: number[]; // node voltages at the previous step
  prevI?: number[]; // inductor currents at the previous step, by branch index
}

const FRIENDLY_SINGULAR =
  'This circuit cannot be solved. Look for a loop made only of voltage sources, or a current source with no path for its current.';

function prepare(parts: Part[], wires: Wire[]): Prepared {
  const nm = buildNodes(parts, wires);
  if (!nm.hasGround) throw new Error('Add a ground symbol to give the circuit a 0 V reference.');
  const els = parts.filter((p) => p.kind !== 'GND');
  if (!els.length) throw new Error('Place some parts to begin.');
  let nb = 0;
  const branches: Branch[] = els.map((p) => ({
    part: p,
    a: nm.nodeOf.get(`${p.id}.a`) as number,
    b: nm.nodeOf.get(`${p.id}.b`) as number,
    k: p.kind === 'V' || p.kind === 'L' ? nb++ : -1,
  }));
  return { nm, n: nm.count, nb, branches };
}

function srcValue(p: Part, mode: Mode): Cx {
  const type = p.src ?? 'dc';
  if (mode.kind === 'dc') return type === 'dc' ? cx(p.value) : cx();
  if (mode.kind === 'ac') return type === 'ac' ? polar(p.value, p.phase ?? 0) : cx();
  if (type === 'dc') return cx(p.value);
  const t = mode.t as number;
  return cx(p.value * Math.cos(2 * Math.PI * (mode.freq as number) * t + ((p.phase ?? 0) * Math.PI) / 180));
}

function assemble(pre: Prepared, mode: Mode): { M: Cx[][]; z: Cx[] } {
  const { n, nb, branches } = pre;
  const N = n - 1 + nb;
  const M: Cx[][] = Array.from({ length: N }, () => Array.from({ length: N }, () => cx()));
  const z: Cx[] = Array.from({ length: N }, () => cx());
  const ni = (k: number) => k - 1;
  const addM = (r: number, c: number, v: Cx) => {
    if (r >= 0 && c >= 0) { M[r][c].re += v.re; M[r][c].im += v.im; }
  };
  const addZ = (r: number, v: Cx) => {
    if (r >= 0) { z[r].re += v.re; z[r].im += v.im; }
  };
  const stampY = (a: number, b: number, y: Cx) => {
    addM(ni(a), ni(a), y);
    addM(ni(b), ni(b), y);
    addM(ni(a), ni(b), neg(y));
    addM(ni(b), ni(a), neg(y));
  };
  // a very small conductance to ground keeps floating nodes from making the matrix singular
  for (let k = 1; k < n; k++) addM(ni(k), ni(k), cx(1e-12));

  for (const br of branches) {
    const { part: p, a, b, k } = br;
    const row = n - 1 + k;
    switch (p.kind) {
      case 'R':
        stampY(a, b, cx(1 / Math.max(p.value, 1e-9)));
        break;
      case 'C':
        if (mode.kind === 'ac') {
          stampY(a, b, cx(0, (mode.w as number) * p.value));
        } else if (mode.kind === 'tran') {
          const g = p.value / (mode.dt as number);
          stampY(a, b, cx(g));
          const pv = (mode.prevV as number[]);
          const hist = (pv[a] - pv[b]) * g;
          addZ(ni(a), cx(hist));
          addZ(ni(b), cx(-hist));
        }
        break;
      case 'L': {
        const zl =
          mode.kind === 'ac' ? cx(0, (mode.w as number) * p.value)
          : mode.kind === 'tran' ? cx(p.value / (mode.dt as number))
          : cx();
        addM(ni(a), row, cx(1));
        addM(ni(b), row, cx(-1));
        addM(row, ni(a), cx(1));
        addM(row, ni(b), cx(-1));
        addM(row, row, neg(zl));
        if (mode.kind === 'tran') addZ(row, cx(-(p.value / (mode.dt as number)) * (mode.prevI as number[])[k]));
        break;
      }
      case 'V':
        addM(ni(a), row, cx(1));
        addM(ni(b), row, cx(-1));
        addM(row, ni(a), cx(1));
        addM(row, ni(b), cx(-1));
        addZ(row, srcValue(p, mode));
        break;
      case 'I': {
        const s = srcValue(p, mode);
        addZ(ni(a), neg(s));
        addZ(ni(b), s);
        break;
      }
      default:
        break;
    }
  }
  return { M, z };
}

function run(pre: Prepared, mode: Mode): { x: Cx[]; nodeV: Cx[] } {
  const { M, z } = assemble(pre, mode);
  const x = solveLinear(M, z);
  if (!x) throw new Error(FRIENDLY_SINGULAR);
  const nodeV: Cx[] = [cx(), ...Array.from({ length: pre.n - 1 }, (_, i) => x[i])];
  return { x, nodeV };
}

function currentOf(pre: Prepared, br: Branch, mode: Mode, x: Cx[], nodeV: Cx[]): Cx {
  const { part: p, a, b, k } = br;
  const v = sub(nodeV[a], nodeV[b]);
  switch (p.kind) {
    case 'R': return div(v, cx(Math.max(p.value, 1e-9)));
    case 'C':
      if (mode.kind === 'ac') return mul(cx(0, (mode.w as number) * p.value), v);
      if (mode.kind === 'tran') {
        const pv = mode.prevV as number[];
        const g = p.value / (mode.dt as number);
        return cx(g * (v.re - (pv[a] - pv[b])));
      }
      return cx();
    case 'L':
    case 'V': return x[pre.n - 1 + k];
    case 'I': return srcValue(p, mode);
    default: return cx();
  }
}

// ---------- public analyses ----------
export interface ElementResult { part: Part; v: Cx; i: Cx; p: number }
export interface Solution {
  mode: 'dc' | 'ac';
  freq: number;
  nodes: Cx[];
  nodeCount: number;
  elements: ElementResult[];
  delivered: number;
  dissipated: number;
}

export function solveCircuit(parts: Part[], wires: Wire[], kind: 'dc' | 'ac', freq = 0): Solution {
  if (kind === 'ac' && !(freq > 0)) throw new Error('Enter a frequency greater than zero.');
  const pre = prepare(parts, wires);
  const mode: Mode = kind === 'ac' ? { kind: 'ac', w: 2 * Math.PI * freq } : { kind: 'dc' };
  const { x, nodeV } = run(pre, mode);
  const elements: ElementResult[] = pre.branches.map((br) => {
    const v = sub(nodeV[br.a], nodeV[br.b]);
    const i = currentOf(pre, br, mode, x, nodeV);
    const p = kind === 'ac' ? 0.5 * (v.re * i.re + v.im * i.im) : v.re * i.re;
    return { part: br.part, v, i, p };
  });
  let delivered = 0;
  let dissipated = 0;
  for (const e of elements) {
    if (e.part.kind === 'V' || e.part.kind === 'I') delivered += -e.p;
    else dissipated += e.p;
  }
  return { mode: kind, freq, nodes: nodeV, nodeCount: pre.n, elements, delivered, dissipated };
}

export interface SweepResult {
  f: number[];
  gainDb: number[];
  phase: number[];
  relative: boolean; // true when the gain is relative to an AC voltage source
}

export function runSweep(
  parts: Part[],
  wires: Wire[],
  o: { fStart: number; fStop: number; points: number; outNode: number }
): SweepResult {
  if (!(o.fStart > 0) || !(o.fStop > o.fStart)) throw new Error('Set a start frequency above zero and a stop frequency above it.');
  const pre = prepare(parts, wires);
  const ref = parts.find((p) => p.kind === 'V' && p.src === 'ac');
  const refPhasor = ref ? polar(ref.value, ref.phase ?? 0) : null;
  const f: number[] = [];
  const gainDb: number[] = [];
  const phase: number[] = [];
  const n = Math.max(2, o.points);
  for (let s = 0; s < n; s++) {
    const fr = o.fStart * Math.pow(o.fStop / o.fStart, s / (n - 1));
    const { nodeV } = run(pre, { kind: 'ac', w: 2 * Math.PI * fr });
    const out = nodeV[Math.min(o.outNode, nodeV.length - 1)];
    const rel = refPhasor ? div(out, refPhasor) : out;
    f.push(fr);
    gainDb.push(20 * Math.log10(Math.max(cabs(rel), 1e-12)));
    phase.push(cdeg(rel));
  }
  return { f, gainDb, phase, relative: !!refPhasor };
}

export interface TransientResult {
  t: number[];
  nodes: number[][]; // nodes[k][s]: voltage of node k at sample s
  currents: Record<string, number[]>; // by part id
}

export function runTransient(
  parts: Part[],
  wires: Wire[],
  o: { tStop: number; steps: number; freq: number }
): TransientResult {
  if (!(o.tStop > 0)) throw new Error('Enter a stop time greater than zero.');
  const pre = prepare(parts, wires);
  const dt = o.tStop / o.steps;
  let prevV = new Array<number>(pre.n).fill(0);
  const prevI = new Array<number>(pre.nb).fill(0);
  const t: number[] = [0];
  const nodes: number[][] = Array.from({ length: pre.n }, () => [0]);
  const currents: Record<string, number[]> = {};
  for (const br of pre.branches) currents[br.part.id] = [0];

  for (let s = 1; s <= o.steps; s++) {
    const time = s * dt;
    const mode: Mode = { kind: 'tran', dt, t: time, freq: o.freq, prevV, prevI };
    const { x, nodeV } = run(pre, mode);
    t.push(time);
    const vNow = nodeV.map((c) => c.re);
    for (let k = 0; k < pre.n; k++) nodes[k].push(vNow[k]);
    for (const br of pre.branches) {
      const i = currentOf(pre, br, mode, x, nodeV);
      currents[br.part.id].push(i.re);
      if (br.part.kind === 'L') prevI[br.k] = i.re;
    }
    prevV = vNow;
  }
  return { t, nodes, currents };
}

// A sensible stop time for a transient run: five time constants, or a few cycles of an AC source
export function suggestStopTime(parts: Part[], freq: number): number {
  const rs = parts.filter((p) => p.kind === 'R').map((p) => p.value);
  const cs = parts.filter((p) => p.kind === 'C').map((p) => p.value);
  const ls = parts.filter((p) => p.kind === 'L').map((p) => p.value);
  const sumR = rs.reduce((a, b) => a + b, 0);
  let tau = 0;
  if (cs.length && sumR) tau = Math.max(tau, sumR * Math.max(...cs));
  if (ls.length && rs.length) tau = Math.max(tau, Math.max(...ls) / Math.min(...rs));
  let t = tau * 5;
  const hasAc = parts.some((p) => (p.kind === 'V' || p.kind === 'I') && p.src === 'ac');
  if (hasAc && freq > 0) t = Math.max(t, 6 / freq);
  if (!(t > 0)) return 1e-3;
  const e = Math.pow(10, Math.floor(Math.log10(t)));
  const m = t / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
}
