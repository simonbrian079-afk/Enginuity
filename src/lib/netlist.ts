// src/lib/netlist.ts
//
// Exact DC solver for resistive networks with independent sources.
// A netlist (the components and the nodes they join) is solved by modified nodal analysis,
// and the working is written the way a lecturer would: KCL at each node, Ohm's Law, power check.
// Anything outside this (capacitors, inductors, AC, dependent sources) is refused so the AI can answer it.

import type { SolveResult } from './supabase';
import { num, eng } from './fmt';

export interface NetElement {
  id: string;
  type: 'R' | 'V' | 'I';
  n1: string; // R: either end. V: positive terminal. I: current leaves this node through the source.
  n2: string; // R: either end. V: negative terminal. I: current enters this node.
  value: number; // ohms, volts or amps
}

export interface NetTarget {
  what: 'current' | 'voltage' | 'power' | 'resistance'; // resistance = equivalent resistance seen by the source
  element?: string; // the component the question is about
  from?: string; // or a voltage between two nodes
  to?: string;
}

export interface Netlist {
  ground: string;
  elements: NetElement[];
  targets: NetTarget[];
}

const MAX_ELEMENTS = 30;
const MAX_NODES = 14;

/* ------------------------------------------------------------------ */
/* Reading the AI's netlist                                            */
/* ------------------------------------------------------------------ */

export function parseNetlist(raw: string): Netlist | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  let data: any;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!data || data.ok === false || !Array.isArray(data.elements)) return null;
  if (data.elements.length < 2 || data.elements.length > MAX_ELEMENTS) return null;

  const ground = String(data.ground ?? '0').trim() || '0';
  const elements: NetElement[] = [];
  const ids = new Set<string>();
  const nodes = new Set<string>();

  for (const e of data.elements) {
    const type = String(e?.type ?? '').toUpperCase();
    if (type !== 'R' && type !== 'V' && type !== 'I') return null;
    const id = String(e?.id ?? '').trim();
    const n1 = String(e?.n1 ?? '').trim();
    const n2 = String(e?.n2 ?? '').trim();
    const value = Number(e?.value);
    if (!id || ids.has(id) || !n1 || !n2 || n1 === n2 || !Number.isFinite(value)) return null;
    if (type === 'R' && value <= 0) return null;
    ids.add(id);
    nodes.add(n1);
    nodes.add(n2);
    elements.push({ id, type, n1, n2, value });
  }

  if (!nodes.has(ground) || nodes.size - 1 > MAX_NODES) return null;
  if (!elements.some((e) => e.type === 'R') || !elements.some((e) => e.type !== 'R')) return null;

  const targets: NetTarget[] = [];
  const asked: any[] = Array.isArray(data.targets) ? data.targets.slice(0, 6) : [];
  for (const t of asked) {
    const what = String(t?.what ?? '').toLowerCase();
    const element = t?.element != null ? String(t.element).trim() : '';
    const from = t?.from != null ? String(t.from).trim() : '';
    const to = t?.to != null ? String(t.to).trim() : '';
    if (what === 'resistance') {
      targets.push({ what });
    } else if (what !== 'current' && what !== 'voltage' && what !== 'power') {
      continue;
    } else if (element) {
      if (ids.has(element)) targets.push({ what, element });
    } else if (what === 'voltage' && from && to && nodes.has(from) && nodes.has(to)) {
      targets.push({ what, from, to });
    }
  }
  // If something that was asked for could not be understood, do not answer a different question
  if (targets.length !== asked.length) return null;

  return { ground, elements, targets };
}

/* ------------------------------------------------------------------ */
/* Number helpers                                                      */
/* ------------------------------------------------------------------ */

// Rounds away floating-point dust, so a balanced bridge shows 0 and not 1e-17
const clean = (x: number, floor: number) => (Math.abs(x) < floor ? 0 : Number(x.toPrecision(12)));
const paren = (n: number) => (n < 0 ? `(${num(n)})` : num(n));
const diff = (a: number, b: number) => `${num(a)} - ${paren(b)}`;

function solveLinear(A: number[][], z: number[]): number[] | null {
  const N = z.length;
  for (let c = 0; c < N; c++) {
    let p = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-13) return null; // singular: floating node, source loop, or short
    if (p !== c) {
      [A[p], A[c]] = [A[c], A[p]];
      [z[p], z[c]] = [z[c], z[p]];
    }
    for (let r = c + 1; r < N; r++) {
      const f = A[r][c] / A[c][c];
      if (f === 0) continue;
      for (let k = c; k < N; k++) A[r][k] -= f * A[c][k];
      z[r] -= f * z[c];
    }
  }
  const x = new Array<number>(N).fill(0);
  for (let r = N - 1; r >= 0; r--) {
    let s = z[r];
    for (let k = r + 1; k < N; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x.every(Number.isFinite) ? x : null;
}

/* ------------------------------------------------------------------ */
/* Solving, and writing the working                                    */
/* ------------------------------------------------------------------ */

export function solveNetlist(net: Netlist): SolveResult | null {
  const { ground, elements, targets } = net;

  const nodes: string[] = [];
  for (const e of elements) for (const nd of [e.n1, e.n2]) if (nd !== ground && !nodes.includes(nd)) nodes.push(nd);
  const vsrc = elements.filter((e) => e.type === 'V');
  const n = nodes.length;
  const N = n + vsrc.length;
  if (n === 0) return null;

  // ── Modified nodal analysis ──
  const idx = (nd: string) => (nd === ground ? -1 : nodes.indexOf(nd));
  const A = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  const z = new Array<number>(N).fill(0);

  for (const e of elements) {
    const a = idx(e.n1);
    const b = idx(e.n2);
    if (e.type === 'R') {
      const g = 1 / e.value;
      if (a >= 0) A[a][a] += g;
      if (b >= 0) A[b][b] += g;
      if (a >= 0 && b >= 0) {
        A[a][b] -= g;
        A[b][a] -= g;
      }
    } else if (e.type === 'I') {
      if (a >= 0) z[a] -= e.value;
      if (b >= 0) z[b] += e.value;
    }
  }
  vsrc.forEach((e, k) => {
    const row = n + k;
    const a = idx(e.n1);
    const b = idx(e.n2);
    if (a >= 0) {
      A[a][row] += 1;
      A[row][a] += 1;
    }
    if (b >= 0) {
      A[b][row] -= 1;
      A[row][b] -= 1;
    }
    z[row] = e.value;
  });

  const x = solveLinear(A.map((r) => [...r]), [...z]);
  if (!x) return null;

  // The answer must satisfy every original equation
  for (let r = 0; r < N; r++) {
    let s = -z[r];
    let mag = Math.abs(z[r]);
    for (let k = 0; k < N; k++) {
      const t = A[r][k] * x[k];
      s += t;
      mag += Math.abs(t);
    }
    if (Math.abs(s) > 1e-8 * (1e-6 + mag)) return null;
  }

  const V: Record<string, number> = { [ground]: 0 };
  nodes.forEach((nd, i) => {
    V[nd] = clean(x[i], 1e-9);
  });
  const iSupplied: Record<string, number> = {}; // current out of the + terminal of each voltage source
  vsrc.forEach((e, k) => {
    iSupplied[e.id] = clean(-x[n + k], 1e-12);
  });
  const vd = (a: string, b: string) => clean(V[a] - V[b], 1e-9);

  // ── Every element: voltage, current, power ──
  const info: Record<string, { v: number; i: number; p: number }> = {};
  let supplied = 0;
  let dissipated = 0;
  for (const e of elements) {
    if (e.type === 'R') {
      const v = vd(e.n1, e.n2);
      const i = clean(v / e.value, 1e-12);
      const p = clean(v * i, 1e-15);
      info[e.id] = { v, i, p };
      dissipated += p;
    } else if (e.type === 'V') {
      const i = iSupplied[e.id];
      const p = clean(e.value * i, 1e-15);
      info[e.id] = { v: e.value, i, p };
      supplied += p;
    } else {
      const v = vd(e.n1, e.n2);
      const p = clean(-v * e.value, 1e-15);
      info[e.id] = { v, i: e.value, p };
      supplied += p;
    }
  }
  // Power in must equal power out
  if (Math.abs(supplied - dissipated) > 1e-6 * (Math.abs(supplied) + Math.abs(dissipated) + 1e-9)) return null;

  // ── Which node voltages are fixed directly by a source to ground ──
  const pinned: Record<string, number> = {};
  const floating: NetElement[] = [];
  for (const e of vsrc) {
    if (e.n2 === ground) pinned[e.n1] = e.value;
    else if (e.n1 === ground) pinned[e.n2] = -e.value;
    else floating.push(e);
  }

  // ── The KCL equation at one node ──
  const kclLine = (node: string): string => {
    const terms: string[] = [];
    let rhs = 0;
    for (const e of elements) {
      if (e.n1 !== node && e.n2 !== node) continue;
      const other = e.n1 === node ? e.n2 : e.n1;
      if (e.type === 'R') {
        terms.push(other === ground ? `V_${node}/${num(e.value)}` : `(V_${node} - V_${other})/${num(e.value)}`);
      } else if (e.type === 'I') {
        rhs += e.n2 === node ? e.value : -e.value;
      } else {
        terms.push(e.n1 === node ? `I_${e.id}` : `-I_${e.id}`);
      }
    }
    let lhs = terms[0] ?? '0';
    for (const t of terms.slice(1)) lhs += t.startsWith('-') ? ` - ${t.slice(1)}` : ` + ${t}`;
    return `  ${lhs} = ${num(rhs)}`;
  };

  const resistors = elements.filter((e) => e.type === 'R');
  const sources = elements.filter((e) => e.type !== 'R');
  const pinnedNodes = nodes.filter((nd) => pinned[nd] !== undefined);
  const freeNodes = nodes.filter((nd) => pinned[nd] === undefined);

  // ── The working: short numbered steps ──
  const L: string[] = [];
  let step = 1;
  L.push(`Step ${step++}: Take node ${ground} as the reference (0 V). The unknown node voltages are ${nodes.map((nd) => `V_${nd}`).join(', ')}.`);

  if (pinnedNodes.length) {
    L.push('', `Step ${step++}: A source connected straight to the reference fixes the voltage at its node.`);
    for (const nd of pinnedNodes) L.push(`  V_${nd} = ${num(pinned[nd])} V`);
  }

  if (freeNodes.length || floating.length) {
    L.push('', `Step ${step++}: Kirchhoff's Current Law at each remaining node (current leaving = current supplied).`);
    for (const nd of freeNodes) {
      L.push(`At node ${nd}:`);
      L.push(kclLine(nd));
    }
    for (const e of floating) {
      L.push(`Source ${e.id} is not tied to the reference, so its current I_${e.id} is also unknown, linked by:`);
      L.push(`  V_${e.n1} - V_${e.n2} = ${num(e.value)}`);
    }
  }

  L.push('', `Step ${step++}: Solve the equations together.`);
  for (const nd of nodes) L.push(`  V_${nd} = ${num(V[nd])} V`);
  for (const e of floating) L.push(`  I_${e.id} = ${num(clean(x[n + vsrc.indexOf(e)], 1e-12))} A`);

  L.push('', `Step ${step++}: Current in each resistor, I = (V_a - V_b) / R, taken from the first node to the second.`);
  for (const e of resistors) {
    const r = info[e.id];
    L.push(`  I_${e.id} = (${diff(V[e.n1], V[e.n2])}) / ${num(e.value)} = ${num(r.i)} A`);
  }

  const powerTargets = targets.filter((t) => t.what === 'power' && t.element);
  if (powerTargets.length) {
    L.push('', `Step ${step++}: Power, P = V × I.`);
    for (const t of powerTargets) {
      const e = elements.find((el) => el.id === t.element)!;
      const r = info[e.id];
      L.push(`  P_${e.id} = ${paren(r.v)} × ${paren(r.i)} = ${num(Math.abs(r.p))} W`);
    }
  }

  const reqTargets = targets.filter((t) => t.what === 'resistance');
  const reqValue = (): number => {
    const src = sources[0];
    const r = info[src.id];
    return src.type === 'V' ? src.value / r.i : -r.v / src.value;
  };
  if (reqTargets.length && sources.length === 1) {
    const src = sources[0];
    const r = info[src.id];
    L.push('', `Step ${step++}: Equivalent resistance seen by the source.`);
    if (src.type === 'V') L.push(`  R_eq = V / I = ${num(src.value)} / ${num(r.i)} = ${num(reqValue())} Ω`);
    else L.push(`  R_eq = V / I = ${num(-r.v)} / ${num(src.value)} = ${num(reqValue())} Ω`);
  }

  L.push('', `Check: the sources supply ${num(supplied)} W and the resistors use ${num(dissipated)} W, so the power balances.`);

  // ── What was asked ──
  const describe = (t: NetTarget): { text: string; sentence: string } | null => {
    if (t.element) {
      const e = elements.find((el) => el.id === t.element);
      if (!e) return null;
      const r = info[e.id];
      if (t.what === 'current') {
        if (e.type === 'R') {
          const dir = r.i >= 0 ? `from node ${e.n1} to node ${e.n2}` : `from node ${e.n2} to node ${e.n1}`;
          return { text: `I_${e.id} = ${eng(r.i, 'A')}`, sentence: `the current through ${e.id} is ${eng(Math.abs(r.i), 'A')}, flowing ${dir}` };
        }
        if (e.type === 'V') {
          return { text: `I_${e.id} = ${eng(r.i, 'A')}`, sentence: `source ${e.id} supplies ${eng(r.i, 'A')}` };
        }
        return { text: `I_${e.id} = ${eng(r.i, 'A')}`, sentence: `source ${e.id} drives ${eng(r.i, 'A')}` };
      }
      if (t.what === 'voltage') {
        return { text: `V_${e.id} = ${eng(r.v, 'V', 1e-3)}`, sentence: `the voltage across ${e.id} is ${eng(r.v, 'V', 1e-3)}, with node ${e.n1} relative to node ${e.n2}` };
      }
      return {
        text: `P_${e.id} = ${eng(r.p, 'W')}`,
        sentence: e.type === 'R' ? `${e.id} uses ${eng(r.p, 'W')}` : `source ${e.id} supplies ${eng(r.p, 'W')}`,
      };
    }
    if (t.what === 'resistance') {
      if (sources.length !== 1) return null;
      const req = reqValue();
      if (!Number.isFinite(req) || req <= 0) return null;
      return { text: `R_eq = ${eng(req, 'Ω', 1e-3)}`, sentence: `the equivalent resistance seen by source ${sources[0].id} is ${eng(req, 'Ω', 1e-3)}` };
    }
    if (t.from && t.to && V[t.from] !== undefined && V[t.to] !== undefined) {
      const v = vd(t.from, t.to);
      const single = t.from.length === 1 && t.to.length === 1 && !/\d/.test(t.from + t.to);
      const label = single ? `V_${t.from}${t.to}` : `V(${t.from},${t.to})`;
      return { text: `${label} = ${eng(v, 'V', 1e-3)}`, sentence: `the voltage from node ${t.from} to node ${t.to} is ${eng(v, 'V', 1e-3)}` };
    }
    return null;
  };

  const asked = targets.map(describe).filter((d): d is { text: string; sentence: string } => !!d);
  if (asked.length !== targets.length) return null; // never answer only part of what was asked

  if (asked.length) {
    L.push('', `Therefore, ${asked.map((a) => a.sentence).join('; ')}.`);
  } else {
    L.push('', 'Therefore, the node voltages and resistor currents are as listed above.');
  }

  let answerItems: string[];
  if (asked.length) {
    answerItems = asked.map((a) => a.text);
  } else {
    answerItems = [
      ...nodes.slice(0, 6).map((nd) => `V_${nd} = ${eng(V[nd], 'V', 1e-3)}`),
      ...resistors.slice(0, 6).map((e) => `I_${e.id} = ${eng(info[e.id].i, 'A')}`),
    ];
  }

  return {
    answer: answerItems.join('  |  '),
    interpretation: "Solved by nodal analysis: one KCL equation for each unknown node, then Ohm's Law for every current.",
    formula: 'ΣI_leaving = ΣI_supplied    |    I = (V_a - V_b) / R',
    steps: L,
    insight: '',
    circuit_type: 'Nodal Analysis',
  };
}