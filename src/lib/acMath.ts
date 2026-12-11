// src/lib/acMath.ts
//
// Exact AC steady-state analysis at one frequency, with the full working written out.
// The AI only READS the circuit (see acSolve.ts). Everything below is computed exactly.
//
// Conventions:
//   Ground node is '0'.
//   Every source is a phasor with the COSINE as reference: value is its amplitude, phase is its angle in degrees.
//   V source: a is the + terminal. I source: current flows a -> b THROUGH the source.
//   R: Z = R.   L: Z = jωL.   C: Z = 1/(jωC).
//
// Working lines follow the same house style as theorems.ts: "Step N: ..." headings, sentences indented two
// spaces, equations indented four spaces. Here the equations are written directly in LaTeX.

import { eng } from './Theorems';

const GND = '0';

/* ------------------------------------------------------------------ */
/* Complex numbers                                                     */
/* ------------------------------------------------------------------ */

export interface Cx { re: number; im: number }
export const cx = (re: number, im = 0): Cx => ({ re, im });
const add = (a: Cx, b: Cx): Cx => cx(a.re + b.re, a.im + b.im);
const sub = (a: Cx, b: Cx): Cx => cx(a.re - b.re, a.im - b.im);
const mul = (a: Cx, b: Cx): Cx => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const neg = (a: Cx): Cx => cx(-a.re, -a.im);
const conj = (a: Cx): Cx => cx(a.re, -a.im);
const mag = (a: Cx) => Math.hypot(a.re, a.im);
function div(a: Cx, b: Cx): Cx {
  const d = b.re * b.re + b.im * b.im;
  if (d === 0) throw new Error('This circuit cannot be solved: an impedance came out as zero where it has to be divided by.');
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}
const rad = (deg: number) => (deg * Math.PI) / 180;
const polar = (m: number, deg: number): Cx => cx(m * Math.cos(rad(deg)), m * Math.sin(rad(deg)));

// Removes the tiny leftovers of floating-point arithmetic (1e-16 instead of 0)
function tidy(z: Cx): Cx {
  const eps = 1e-10 * mag(z);
  return cx(Math.abs(z.re) < eps ? 0 : z.re, Math.abs(z.im) < eps ? 0 : z.im);
}
const angleOf = (z: Cx): number => {
  const t = tidy(z);
  return Number(((Math.atan2(t.im, t.re) * 180) / Math.PI).toFixed(2)) + 0; // + 0 turns -0 into 0
};

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type ACKind = 'R' | 'L' | 'C' | 'V' | 'I';
export interface ACElement { type: ACKind; id: string; a: string; b: string; value: number; phase: number }

export type ACTarget =
  | { kind: 'current'; id: string }
  | { kind: 'voltage'; p: string; n: string; id?: string }
  | { kind: 'impedance'; port?: { p: string; n: string } }
  | { kind: 'power'; id: string };

export interface ACInput {
  els: ACElement[];
  omega: number;
  frequency?: number; // hertz, when the problem gave it
  rms: boolean;
  targets: ACTarget[];
}

export interface ACPhasor { name: string; z: Cx; unit: 'V' | 'A' }
export interface ACResult {
  answer: string; // "name = value | name = value"
  steps: string[];
  phasors: ACPhasor[];
  plain: string; // the result in ordinary words, worked out from its own numbers
  check: string; // an independent check (complex power balance), or '' if it could not be done
}

const isPassive = (e: ACElement) => e.type === 'R' || e.type === 'L' || e.type === 'C';
const phasorOf = (e: ACElement): Cx => polar(e.value, e.phase);

export function impedanceOf(e: ACElement, w: number): Cx {
  if (e.type === 'R') return cx(e.value);
  if (e.type === 'L') return cx(0, w * e.value);
  if (e.type === 'C') return cx(0, -1 / (w * e.value));
  throw new Error(`${e.id} is a source, not an impedance.`);
}

/* ------------------------------------------------------------------ */
/* Number formatting                                                   */
/* ------------------------------------------------------------------ */

const sig = (x: number) => Number(x.toPrecision(4));

// A number for use inside an equation: 4 significant figures, powers of ten for very large or small values
export function texNum(x: number): string {
  if (!isFinite(x)) return String(x);
  if (Math.abs(x) < 1e-12) return '0';
  const v = sig(x);
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) {
    const [m, e] = v.toExponential(3).split('e');
    return `${Number(m)}\\times10^{${Number(e)}}`;
  }
  return String(v);
}

function texRect(z: Cx): string {
  const t = tidy(z);
  if (t.im === 0) return texNum(t.re);
  const jPart = `j${texNum(Math.abs(t.im))}`;
  if (t.re === 0) return `${t.im < 0 ? '-' : ''}${jPart}`;
  return `${texNum(t.re)} ${t.im < 0 ? '-' : '+'} ${jPart}`;
}
const texPolar = (z: Cx): string => `${texNum(mag(tidy(z)))}\\angle ${angleOf(z)}^\\circ`;
const parA = (z: Cx) => `(${texRect(z)})`; // always in brackets (used for factors in a product)
function par(z: Cx): string {
  const t = tidy(z);
  const simple = (t.im === 0 && t.re >= 0) || (t.re === 0 && t.im > 0);
  return simple ? texRect(t) : `(${texRect(t)})`;
}

const PREFIX: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
export function scaleFor(x: number): [number, string] {
  const ax = Math.abs(x);
  if (!(ax > 0)) return [1, ''];
  return PREFIX.find(([m]) => ax >= m * 0.9999999) ?? PREFIX[PREFIX.length - 1];
}
export function unitTex(prefix: string, unit: string): string {
  if (unit === 'Ω') {
    if (!prefix) return '\\Omega';
    return prefix === 'µ' ? '\\mu\\Omega' : `\\text{${prefix}}\\Omega`;
  }
  if (!prefix) return `\\text{${unit}}`;
  return prefix === 'µ' ? `\\mu\\text{${unit}}` : `\\text{${prefix}${unit}}`;
}
function texQtyPolar(z: Cx, unit: string): string {
  const t = tidy(z);
  const m = mag(t);
  const [s, p] = scaleFor(m);
  return `${texNum(m / s)}\\ ${unitTex(p, unit)}\\angle ${angleOf(t)}^\\circ`;
}
function texQtyRect(z: Cx, unit: string): string {
  const t = tidy(z);
  const [s, p] = scaleFor(mag(t));
  const body = texRect(cx(t.re / s, t.im / s));
  return t.im === 0 ? `${body}\\ ${unitTex(p, unit)}` : `(${body})\\ ${unitTex(p, unit)}`;
}
// An impedance in ohms: rectangular form, then polar form when it is complex
function texZ(z: Cx): string {
  const t = tidy(z);
  if (t.im === 0) return `${texNum(t.re)}\\ \\Omega`;
  return `(${texRect(t)})\\ \\Omega = ${texNum(mag(t))}\\ \\Omega\\angle ${angleOf(t)}^\\circ`;
}
const plainPolar = (z: Cx, unit: string) => `${eng(mag(tidy(z)), unit)} ∠ ${angleOf(z)}°`;

// A symbol for the equations: R1 becomes R_{1}
export function sym(id: string): string {
  const m = id.match(/^([A-Za-z]+)(\d+)$/);
  if (m) return `${m[1]}_{${m[2]}}`;
  const u = id.match(/^([A-Za-z]+)_(.+)$/);
  if (u) return `${u[1]}_{${u[2]}}`;
  return id;
}

/* ------------------------------------------------------------------ */
/* The written working                                                 */
/* ------------------------------------------------------------------ */

type Item = string | { eq: string };
const eq = (s: string): Item => ({ eq: s });

class Working {
  lines: string[] = [];
  private n = 0;
  step(title: string, detail: Item[] = []) {
    if (this.n > 0) this.lines.push('');
    this.lines.push(`Step ${++this.n}: ${title}`);
    for (const d of detail) this.lines.push(typeof d === 'string' ? '  ' + d : '    ' + d.eq);
  }
  close(...text: string[]) { this.lines.push('', ...text); }
}

/* ------------------------------------------------------------------ */
/* Solving: complex nodal analysis                                     */
/* ------------------------------------------------------------------ */

function gaussC(A: Cx[][], b: Cx[]): Cx[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  let scale = 0;
  for (const r of A) for (const v of r) scale = Math.max(scale, mag(v));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (mag(M[r][c]) > mag(M[p][c])) p = r;
    if (mag(M[p][c]) < 1e-12 * Math.max(scale, 1e-30))
      throw new Error('This circuit cannot be solved: part of it has no path to the reference node, or sources conflict.');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = div(M[r][c], M[c][c]);
      for (let k = c; k <= n; k++) M[r][k] = sub(M[r][k], mul(f, M[c][k]));
    }
  }
  const x: Cx[] = new Array(n).fill(null).map(() => cx(0));
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s = sub(s, mul(M[r][k], x[k]));
    x[r] = div(s, M[r][r]);
  }
  return x;
}

interface Solution { v: Record<string, Cx>; iV: Record<string, Cx> } // iV: current a -> b through the source

function solveNodes(els: ACElement[], w: number): Solution {
  const nodes = [...new Set(els.flatMap(e => [e.a, e.b]))].filter(n => n !== GND);
  const idx = new Map(nodes.map((n, i) => [n, i]));
  const vs = els.filter(e => e.type === 'V');
  const N = nodes.length, size = N + vs.length;
  const A: Cx[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => cx(0)));
  const rhs: Cx[] = Array.from({ length: size }, () => cx(0));
  const ia = (n: string) => (n === GND ? -1 : idx.get(n)!);

  for (const e of els) {
    const a = ia(e.a), b = ia(e.b);
    if (isPassive(e)) {
      const y = div(cx(1), impedanceOf(e, w));
      if (a >= 0) A[a][a] = add(A[a][a], y);
      if (b >= 0) A[b][b] = add(A[b][b], y);
      if (a >= 0 && b >= 0) { A[a][b] = sub(A[a][b], y); A[b][a] = sub(A[b][a], y); }
    } else if (e.type === 'I') {
      const i = phasorOf(e);
      if (a >= 0) rhs[a] = sub(rhs[a], i);
      if (b >= 0) rhs[b] = add(rhs[b], i);
    }
  }
  vs.forEach((e, k) => {
    const r = N + k, a = ia(e.a), b = ia(e.b);
    if (a >= 0) { A[r][a] = add(A[r][a], cx(1)); A[a][r] = add(A[a][r], cx(1)); }
    if (b >= 0) { A[r][b] = sub(A[r][b], cx(1)); A[b][r] = sub(A[b][r], cx(1)); }
    rhs[r] = phasorOf(e);
  });

  const x = size ? gaussC(A, rhs) : [];
  const v: Record<string, Cx> = { [GND]: cx(0) };
  nodes.forEach((n, i) => (v[n] = x[i]));
  const iV: Record<string, Cx> = {};
  vs.forEach((e, k) => (iV[e.id] = x[N + k]));
  return { v, iV };
}

const vAt = (s: Solution, n: string): Cx => s.v[n] ?? cx(0);
const vDiff = (s: Solution, p: string, n: string): Cx => sub(vAt(s, p), vAt(s, n));

// Current from a to b through any element
function currentThrough(e: ACElement, s: Solution, w: number): Cx {
  if (isPassive(e)) return div(vDiff(s, e.a, e.b), impedanceOf(e, w));
  if (e.type === 'V') return s.iV[e.id];
  return phasorOf(e);
}

// Every source switched off: voltage sources become shorts, current sources become open circuits
const deactivate = (els: ACElement[]): ACElement[] =>
  els.flatMap<ACElement>(e => (e.type === 'V' ? [{ ...e, value: 0 }] : e.type === 'I' ? [] : [e]));

/* ------------------------------------------------------------------ */
/* Kirchhoff's current law, written out                                */
/* ------------------------------------------------------------------ */

function nodalWork(els: ACElement[], sol: Solution): Item[] {
  const out: Item[] = [];
  const nodes = [...new Set(els.flatMap(e => [e.a, e.b]))].filter(n => n !== GND);
  const pinned = new Map<string, { value: Cx; id: string }>();
  const floating: ACElement[] = [];
  for (const e of els) {
    if (e.type !== 'V') continue;
    const ph = phasorOf(e);
    if (e.b === GND && !pinned.has(e.a)) pinned.set(e.a, { value: ph, id: e.id });
    else if (e.a === GND && !pinned.has(e.b)) pinned.set(e.b, { value: neg(ph), id: e.id });
    else floating.push(e);
  }
  for (const [nd, p] of pinned) {
    out.push(`${p.id} fixes the voltage at node ${nd} directly:`, eq(`V_{${nd}} = ${texQtyPolar(p.value, 'V')}`));
  }

  // "V_x minus the voltage at the other end", with known voltages put in as numbers
  const across = (nd: string, other: string): string => {
    if (other === GND) return `V_{${nd}}`;
    const p = pinned.get(other);
    if (p) return mag(p.value) === 0 ? `V_{${nd}}` : `V_{${nd}} - ${texPolar(p.value)}`;
    return `V_{${nd}} - V_{${other}}`;
  };

  const free = nodes.filter(nd => !pinned.has(nd));
  if (free.length || floating.length) {
    out.push('At each unknown node, the currents leaving through the impedances add up to the current supplied to it:');
  }
  for (const nd of free) {
    const terms: string[] = [];
    let rhs = cx(0);
    for (const e of els) {
      if (e.a !== nd && e.b !== nd) continue;
      const other = e.a === nd ? e.b : e.a;
      if (isPassive(e)) terms.push(`\\frac{${across(nd, other)}}{Z_{${e.id}}}`);
      else if (e.type === 'I') rhs = e.b === nd ? add(rhs, phasorOf(e)) : sub(rhs, phasorOf(e));
      else if (floating.includes(e)) terms.push(e.a === nd ? `I_{${e.id}}` : `-I_{${e.id}}`);
    }
    let lhs = terms[0] ?? '0';
    for (const t of terms.slice(1)) lhs += t.startsWith('-') ? ` - ${t.slice(1)}` : ` + ${t}`;
    out.push(`At node ${nd}:`, eq(`${lhs} = ${mag(rhs) === 0 ? '0' : texQtyPolar(rhs, 'A')}`));
  }
  for (const e of floating) {
    out.push(`Source ${e.id} links node ${e.a} to node ${e.b}:`, eq(`V_{${e.a}} - V_{${e.b}} = ${texQtyPolar(phasorOf(e), 'V')}`));
  }

  if (free.length || floating.length) {
    out.push('Solving these together:');
    for (const nd of free) out.push(eq(`V_{${nd}} = ${texQtyRect(sol.v[nd], 'V')} = ${texQtyPolar(sol.v[nd], 'V')}`));
    for (const e of floating) out.push(eq(`I_{${e.id}} = ${texQtyRect(sol.iV[e.id], 'A')} = ${texQtyPolar(sol.iV[e.id], 'A')}`));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The textbook way to find an impedance seen from two terminals       */
/* ------------------------------------------------------------------ */

function reduceImpedance(dead: ACElement[], port: { p: string; n: string }, w: number): { lines: Item[]; z: Cx } | null {
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; return r; };
  for (const e of dead) if (e.type === 'V') { const ra = find(e.a), rb = find(e.b); if (ra !== rb) parent.set(ra, rb); }

  type Z = { id: string; tex: string; a: string; b: string; z: Cx };
  let rs: Z[] = dead.filter(isPassive).map(e => ({ id: e.id, tex: `Z_{${e.id}}`, a: find(e.a), b: find(e.b), z: impedanceOf(e, w) }));
  const P = find(port.p), N = find(port.n);
  if (P === N) return { lines: ['The shorted source joins the two terminals directly, so the impedance is 0.'], z: cx(0) };

  const lines: Item[] = [];
  let k = 0;
  for (let guard = 0; guard < 60; guard++) {
    const loop = rs.findIndex(r => r.a === r.b);
    if (loop >= 0) {
      lines.push(`${rs[loop].id} has both ends on the same node, so it is shorted out and carries no current.`);
      rs.splice(loop, 1);
      continue;
    }
    const incident = (n: string) => rs.filter(r => r.a === n || r.b === n);
    const nodes = [...new Set(rs.flatMap(r => [r.a, r.b]))];
    const dangling = nodes.find(n => n !== P && n !== N && incident(n).length === 1);
    if (dangling) {
      const r = incident(dangling)[0];
      lines.push(`${r.id} is connected at one end only, so no current flows through it and it is ignored.`);
      rs.splice(rs.indexOf(r), 1);
      continue;
    }
    let merged = false;
    for (let i = 0; i < rs.length && !merged; i++) {
      for (let j = i + 1; j < rs.length && !merged; j++) {
        const x = rs[i], y = rs[j];
        if ((x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a)) {
          const z = div(mul(x.z, y.z), add(x.z, y.z));
          const name = `eq${++k}`;
          lines.push(
            `${x.id} and ${y.id} are in parallel:`,
            eq(`Z_{${name}} = \\frac{${x.tex}${y.tex}}{${x.tex}+${y.tex}} = \\frac{${parA(x.z)}${parA(y.z)}}{${par(x.z)}+${par(y.z)}} = ${texZ(z)}`)
          );
          rs = rs.filter(r => r !== x && r !== y);
          rs.push({ id: `Zeq${k}`, tex: `Z_{${name}}`, a: x.a, b: x.b, z });
          merged = true;
        }
      }
    }
    if (merged) continue;
    const mid = nodes.find(n => n !== P && n !== N && incident(n).length === 2);
    if (mid) {
      const [x, y] = incident(mid);
      const xo = x.a === mid ? x.b : x.a;
      const yo = y.a === mid ? y.b : y.a;
      const z = add(x.z, y.z);
      const name = `eq${++k}`;
      lines.push(
        `${x.id} and ${y.id} are in series:`,
        eq(`Z_{${name}} = ${x.tex} + ${y.tex} = ${par(x.z)} + ${par(y.z)} = ${texZ(z)}`)
      );
      rs = rs.filter(r => r !== x && r !== y);
      rs.push({ id: `Zeq${k}`, tex: `Z_{${name}}`, a: xo, b: yo, z });
      continue;
    }
    break;
  }
  if (rs.length !== 1) return null;
  const r = rs[0];
  if (!((r.a === P && r.b === N) || (r.a === N && r.b === P))) return null;
  return { lines, z: r.z };
}


/* ------------------------------------------------------------------ */
/* In plain words, and an independent check                            */
/* ------------------------------------------------------------------ */

// What a source sees: the voltage across it over the current it delivers, at any frequency
function seenBySource(els: ACElement[], w: number): { id: string; z: Cx; current: Cx; voltageSource: boolean } | null {
  const src = els.find(e => e.type === 'V') ?? els.find(e => e.type === 'I');
  if (!src) return null;
  const s = solveNodes(els, w);
  if (src.type === 'V') {
    const i = neg(s.iV[src.id]); // the current it delivers into the circuit
    if (mag(i) < 1e-15) return null;
    return { id: src.id, z: div(phasorOf(src), i), current: i, voltageSource: true };
  }
  const i = phasorOf(src);
  if (mag(i) < 1e-15) return null;
  return { id: src.id, z: div(sub(vAt(s, src.b), vAt(s, src.a)), i), current: i, voltageSource: false };
}

function acWords(els: ACElement[], w: number, rms: boolean, sol: Solution): { plain: string; check: string } {
  const paras: string[] = [];
  let check = '';

  try {
    const seen = seenBySource(els, w);
    if (seen) {
      const z = tidy(seen.z);
      const phi = angleOf(z);
      const size = Math.abs(phi);
      const kind = size < 0.5 ? 'resistive' : phi > 0 ? 'inductive' : 'capacitive';
      let s = `Seen by ${seen.id}, the circuit is ${kind}: its impedance is ${eng(mag(z), 'Ω')} at ${phi}°`;
      if (kind === 'resistive') s += ', so voltage and current are in step.';
      else if (seen.voltageSource) s += `, so the current ${phi > 0 ? 'lags' : 'leads'} the voltage by ${size}°.`;
      else s += `, so the voltage ${phi > 0 ? 'leads' : 'lags'} the current by ${size}°.`;
      if (seen.voltageSource) s += ` ${seen.id} delivers ${eng(mag(seen.current), 'A')}.`;
      const pf = Math.cos(rad(phi));
      s += ` The power factor is ${Number(pf.toPrecision(3))}${kind === 'resistive' ? '' : phi > 0 ? ' lagging' : ' leading'}.`;
      paras.push(s);

      // Resonance: only said when it is true, because the circuit is solved again at that frequency
      const L = els.filter(e => e.type === 'L'), C = els.filter(e => e.type === 'C');
      if (L.length === 1 && C.length === 1) {
        const w0 = 1 / Math.sqrt(L[0].value * C[0].value);
        const at0 = seenBySource(els, w0);
        if (at0 && mag(at0.z) > 0 && Math.abs(tidy(at0.z).im) <= 1e-6 * mag(at0.z)) {
          const f0 = w0 / (2 * Math.PI);
          const r0 = eng(Math.abs(tidy(at0.z).re), 'Ω');
          paras.push(
            Math.abs(w - w0) <= 1e-6 * w0
              ? `The source is at the resonant frequency, f₀ = ${eng(f0, 'Hz')}. The inductor and the capacitor cancel each other, so ${seen.id} sees only the resistance, ${r0}.`
              : `This circuit resonates at ω₀ = ${eng(w0, 'rad/s')} (f₀ = ${eng(f0, 'Hz')}). There the inductor and the capacitor cancel and ${seen.id} would see only ${r0}. The source runs ${w < w0 ? 'below' : 'above'} that frequency.`
          );
        }
      }
    }
  } catch { /* the explanation is a bonus; the answer stands without it */ }

  paras.push('Read each result as size ∠ phase: the angle says how far the quantity is ahead of (+) or behind (−) the cosine reference.');

  // Check: complex power is conserved, so what the sources deliver must equal what the R, L and C absorb
  try {
    let delivered = cx(0), absorbed = cx(0);
    for (const e of els) {
      const s = mul(vDiff(sol, e.a, e.b), conj(currentThrough(e, sol, w))); // power absorbed by this element
      if (e.type === 'V' || e.type === 'I') delivered = add(delivered, neg(s));
      else absorbed = add(absorbed, s);
    }
    if (mag(sub(delivered, absorbed)) <= 1e-9 * (1 + mag(delivered) + mag(absorbed))) {
      const k = rms ? 1 : 0.5;
      const kinds = [
        els.some(e => e.type === 'R') && 'resistors',
        els.some(e => e.type === 'L') && 'inductors',
        els.some(e => e.type === 'C') && 'capacitors',
      ].filter((x): x is string => !!x);
      const who = kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} and ${kinds[kinds.length - 1]}` : kinds[0];
      check = `The sources deliver ${eng(k * delivered.re, 'W')} and ${eng(k * delivered.im, 'var')}, and the ${who}${kinds.length > 1 ? ' together' : ''} absorb exactly the same. Real power and reactive power both balance.`;
    }
  } catch { /* keep the answer without the check */ }

  return { plain: paras.join('\n\n'), check };
}

/* ------------------------------------------------------------------ */
/* The whole analysis                                                  */
/* ------------------------------------------------------------------ */

export function analyseAC(input: ACInput): ACResult {
  const { els, omega: w, rms } = input;
  if (!(w > 0) || !isFinite(w)) throw new Error('The frequency must be positive.');
  const byId = new Map(els.map(e => [e.id, e]));
  const nodeSet = new Set(els.flatMap(e => [e.a, e.b]));
  const sol = solveNodes(els, w);

  // What was asked for. If nothing was, give the impedance the source sees and the current in each part.
  let targets = input.targets;
  if (!targets.length) {
    targets = [];
    if (els.some(e => e.type === 'V')) targets.push({ kind: 'impedance' });
    for (const e of els.filter(isPassive).slice(0, 5)) targets.push({ kind: 'current', id: e.id });
  }

  const wk = new Working();
  const amp = rms ? 'rms' : 'peak';
  const sources = els.filter(e => e.type === 'V' || e.type === 'I');

  // Step 1: phasors and angular frequency
  wk.step('Write the sources as phasors and find the angular frequency.', [
    input.frequency
      ? 'The angular frequency follows from the source frequency:'
      : 'The angular frequency is given:',
    eq(
      input.frequency
        ? `\\omega = 2\\pi f = 2\\pi(${texNum(input.frequency)}) = ${texNum(w)}\\ \\text{rad/s}`
        : `\\omega = ${texNum(w)}\\ \\text{rad/s}`
    ),
    `Each source is written as a phasor, with the cosine as the reference. The values are ${amp} values, so these are ${amp} phasors.`,
    ...sources.map(e => {
      const unit = e.type === 'V' ? 'V' : 'A';
      return eq(`${sym(e.id)} = ${texNum(e.value)}\\angle ${e.phase}^\\circ\\ \\text{${unit}} = ${texQtyRect(phasorOf(e), unit)}`);
    }),
  ]);

  // Step 2: impedances
  const passives = els.filter(isPassive);
  wk.step('Find the impedance of each element.', [
    'A resistor has Z = R, an inductor has Z = jωL, and a capacitor has Z = 1/(jωC).',
    ...passives.map(e => {
      const z = impedanceOf(e, w);
      if (e.type === 'R') return eq(`Z_{${e.id}} = ${sym(e.id)} = ${texNum(e.value)}\\ \\Omega`);
      if (e.type === 'L') {
        return eq(`Z_{${e.id}} = j\\omega ${sym(e.id)} = j(${texNum(w)})(${texNum(e.value)}) = ${texZ(z)}`);
      }
      return eq(`Z_{${e.id}} = \\frac{1}{j\\omega ${sym(e.id)}} = \\frac{1}{j(${texNum(w)})(${texNum(e.value)})} = ${texZ(z)}`);
    }),
  ]);

  // Step 3: Kirchhoff's current law
  wk.step('Apply Kirchhoff’s Current Law at each unknown node.', nodalWork(els, sol));

  // Step 4: what was asked
  const detail: Item[] = [];
  const parts: { name: string; value: string }[] = [];
  const phasors: ACPhasor[] = [];
  const kPower = rms ? 1 : 0.5;

  for (const t of targets) {
    if (t.kind === 'current') {
      const e = byId.get(t.id);
      if (!e) throw new Error(`Element ${t.id} not found.`);
      const name = `I_${e.id}`;
      let z: Cx;
      if (isPassive(e)) {
        const zz = impedanceOf(e, w);
        z = currentThrough(e, sol, w);
        const va = vAt(sol, e.a), vb = vAt(sol, e.b);
        const numSym = e.b === GND ? `V_{${e.a}}` : e.a === GND ? `-V_{${e.b}}` : `V_{${e.a}} - V_{${e.b}}`;
        const numNum = e.b === GND ? par(va) : e.a === GND ? `-${par(vb)}` : `${par(va)} - ${par(vb)}`;
        detail.push(
          `Current through ${e.id}, from node ${e.a} to node ${e.b}:`,
          eq(`I_{${e.id}} = \\frac{${numSym}}{Z_{${e.id}}} = \\frac{${numNum}}{${par(zz)}} = ${texQtyRect(z, 'A')} = ${texQtyPolar(z, 'A')}`)
        );
      } else if (e.type === 'V') {
        z = neg(sol.iV[e.id]);
        detail.push(
          `${e.id} delivers the current that leaves its positive terminal and flows into the circuit. It comes from the equations in step 3:`,
          eq(`I_{${e.id}} = ${texQtyRect(z, 'A')} = ${texQtyPolar(z, 'A')}`)
        );
      } else {
        z = phasorOf(e);
        detail.push(`The current through the current source ${e.id} is its own value:`, eq(`I_{${e.id}} = ${texQtyPolar(z, 'A')}`));
      }
      parts.push({ name, value: plainPolar(z, 'A') });
      phasors.push({ name, z, unit: 'A' });
    } else if (t.kind === 'voltage') {
      if (!nodeSet.has(t.p) || !nodeSet.has(t.n)) throw new Error('A voltage was asked between nodes that are not in the circuit.');
      const z = vDiff(sol, t.p, t.n);
      const name = t.id ? `V_${t.id}` : t.n === GND ? `V(${t.p},0)` : `V(${t.p},${t.n})`;
      const sy = t.id ? `V_{${t.id}}` : t.n === GND ? `V_{${t.p}}` : `V_{${t.p},${t.n}}`;
      const head = t.id ? `Voltage across ${t.id}, from node ${t.p} to node ${t.n}:` : `Voltage from node ${t.p} to node ${t.n}:`;
      if (t.n === GND || t.p === GND) {
        // one of the two nodes is the reference, so this is just a node voltage
        const node = t.n === GND ? t.p : t.n;
        const how = t.n === GND ? `V_{${node}}` : `-V_{${node}}`;
        detail.push(head, eq(`${sy}${sy === how ? '' : ` = ${how}`} = ${texQtyRect(z, 'V')} = ${texQtyPolar(z, 'V')}`));
      } else {
        detail.push(
          head,
          eq(`${sy} = V_{${t.p}} - V_{${t.n}} = ${par(vAt(sol, t.p))} - ${par(vAt(sol, t.n))} = ${texQtyRect(z, 'V')} = ${texQtyPolar(z, 'V')}`)
        );
      }
      parts.push({ name, value: plainPolar(z, 'V') });
      phasors.push({ name, z, unit: 'V' });
    } else if (t.kind === 'impedance') {
      // Which two terminals are we looking into?
      let port = t.port;
      let rest = els;
      let said: string;
      if (!port) {
        const src = els.find(e => e.type === 'V') ?? els.find(e => e.type === 'I');
        if (!src) throw new Error('There is no source, so there is no impedance to look into.');
        port = { p: src.a, n: src.b };
        rest = els.filter(e => e !== src);
        said = `Look into the circuit from the terminals of ${src.id}, with ${src.id} taken away and every other source switched off (voltage sources become short circuits, current sources become open circuits).`;
      } else {
        // A source connected exactly across these two nodes is the thing we look away from, so it is taken away too
        const p = port;
        rest = els.filter(e => !((e.type === 'V' || e.type === 'I') && ((e.a === p.p && e.b === p.n) || (e.a === p.n && e.b === p.p))));
        said = `Look into the circuit from node ${port.p} and node ${port.n} with every source switched off (voltage sources become short circuits, current sources become open circuits).`;
      }
      const dead = deactivate(rest);
      const testEls: ACElement[] = [...dead, { type: 'I', id: '__test', a: port.n, b: port.p, value: 1, phase: 0 }];
      const z = vDiff(solveNodes(testEls, w), port.p, port.n); // 1 A test current, so the voltage equals the impedance
      const red = reduceImpedance(dead, port, w);
      const agrees = red && mag(sub(red.z, z)) <= 1e-9 * (1 + mag(z));
      detail.push(said);
      if (red && agrees) detail.push(...red.lines);
      else detail.push('This is not a simple series-parallel combination, so a 1 A test current is pushed in and the voltage across the terminals gives the impedance directly.');
      detail.push(eq(`Z_{total} = ${texZ(z)}`));
      const name = t.port ? `Z(${t.port.p},${t.port.n})` : 'Z_total';
      parts.push({ name, value: plainPolar(z, 'Ω') });
    } else {
      const e = byId.get(t.id);
      if (!e) throw new Error(`Element ${t.id} not found.`);
      const v = vDiff(sol, e.a, e.b);
      const i = currentThrough(e, sol, w);
      const sAbs = mul(v, conj(i)); // absorbed
      const S = e.type === 'V' || e.type === 'I' ? neg(sAbs) : sAbs;
      const Sk = cx(S.re * kPower, S.im * kPower);
      const verb = e.type === 'V' || e.type === 'I' ? 'delivered by' : 'absorbed by';
      const k = rms ? '' : '\\frac{1}{2}';
      const form = e.type === 'V' || e.type === 'I' ? `S = -${k}VI^{*}` : `S = ${k}VI^{*}`;
      const P = tidy(Sk).re, Q = tidy(Sk).im, Sa = mag(Sk);
      detail.push(
        `Complex power ${verb} ${e.id}. With ${amp} phasors, the voltage across it and the current through it (from node ${e.a} to node ${e.b}) are:`,
        eq(`V = ${texQtyPolar(v, 'V')},\\qquad I = ${texQtyPolar(i, 'A')}`),
        eq(`${form} = ${texQtyRect(Sk, 'VA')}`),
        'The real part is the real power, the imaginary part is the reactive power, and the size is the apparent power:',
        eq(`P = ${texQtyRect(cx(P), 'W')},\\qquad Q = ${texQtyRect(cx(Q), 'var')},\\qquad |S| = ${texQtyRect(cx(Sa), 'VA')}`)
      );
      const pf = Sa > 0 ? Math.abs(P) / Sa : 1;
      const kind = Math.abs(Q) < 1e-9 * (Sa || 1) ? '' : Q > 0 ? ' lagging' : ' leading';
      detail.push(eq(`\\text{pf} = \\frac{|P|}{|S|} = ${texNum(pf)}`));
      parts.push({ name: `P_${e.id}`, value: eng(P, 'W') });
      parts.push({ name: `Q_${e.id}`, value: eng(Q, 'var') });
      parts.push({ name: `S_${e.id}`, value: eng(Sa, 'VA') });
      parts.push({ name: `pf_${e.id}`, value: `${Number(pf.toPrecision(4))}${kind}` });
    }
  }

  wk.step('Find what the question asks for.', detail);
  wk.close(`Therefore, ${parts.map(p => `${p.name} = ${p.value}`).join(', ')}.`);

  const words = acWords(els, w, rms, sol);
  return {
    answer: parts.map(p => `${p.name} = ${p.value}`).join('  |  '),
    steps: wk.lines,
    phasors,
    plain: words.plain,
    check: words.check,
  };
}

// A short note on how to read the answer, shown under it
export const acInterpretation = (rms: boolean) =>
  `Every voltage and current is a phasor: the first number is the ${rms ? 'rms' : 'peak'} amplitude and the angle is the phase compared with the cosine reference. A negative angle means the quantity lags the reference.`;

export const acFormula = 'Z_R = R    |    Z_L = j\\omega L    |    Z_C = \\frac{1}{j\\omega C}    |    V = IZ';