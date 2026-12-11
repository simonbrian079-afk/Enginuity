// src/lib/seriesParallel.ts
//
// The textbook way to solve a circuit with ONE voltage source and resistors in series and parallel:
// combine the resistors step by step into one equivalent resistor, find the current from Ohm's Law,
// then work back through the circuit to the resistor you were asked about.
//
// If the circuit cannot be reduced this way (a bridge, several sources, a current source) it returns
// null and the nodal-analysis solver takes over.

import type { SolveResult } from './supabase';
import type { Netlist } from './netlist';
import { num, eng } from './fmt';

type Leaf = { kind: 'R'; id: string; value: number; order: number };
type Combo = { kind: 'S' | 'P'; kids: Block[]; value: number; order: number; name: string; digits: string | null };
type Block = Leaf | Combo;

interface Edge {
  a: string;
  b: string;
  block: Block;
}
interface Merge {
  kind: 'S' | 'P';
  kids: Block[];
  result: Combo;
}

export interface SeriesParallelAnalysis {
  root: Combo;
  merges: Merge[];
  V: number;
  Rtotal: number;
  Itotal: number;
  source: string;
}

const digitsOf = (b: Block): string | null => (b.kind === 'R' ? b.id.match(/^R(\d+)$/)?.[1] ?? null : b.digits);

/** Reduces the resistors between the source terminals to one block, or returns null if that is not possible. */
export function analyseSeriesParallel(net: Netlist): SeriesParallelAnalysis | null {
  const sources = net.elements.filter((e) => e.type !== 'R');
  if (sources.length !== 1 || sources[0].type !== 'V' || !(sources[0].value > 0)) return null;
  const src = sources[0];
  const rs = net.elements.filter((e) => e.type === 'R');
  if (rs.length < 2) return null;

  const a = src.n1;
  const b = src.n2;
  let edges: Edge[] = rs.map((r, i) => ({ a: r.n1, b: r.n2, block: { kind: 'R', id: r.id, value: r.value, order: i } }));
  const merges: Merge[] = [];
  const names = new Set<string>(rs.map((r) => r.id));
  let eq = 0;

  const combine = (kind: 'S' | 'P', parts: Block[]): Combo => {
    // Three resistors in series (or parallel) are combined in one step, not two
    const absorbed: Combo[] = [];
    const flat: Block[] = [];
    for (const p of parts) {
      if (p.kind === kind) {
        absorbed.push(p);
        flat.push(...p.kids);
      } else flat.push(p);
    }
    for (const ab of absorbed) {
      const at = merges.findIndex((m) => m.result === ab);
      if (at >= 0) merges.splice(at, 1);
      names.delete(ab.name);
    }
    const kids = flat.sort((x, y) => x.order - y.order);
    const value = kind === 'S' ? kids.reduce((s, k) => s + k.value, 0) : 1 / kids.reduce((s, k) => s + 1 / k.value, 0);
    const ds = kids.map(digitsOf);
    const digits = ds.every((d) => d !== null) ? (ds as string[]).join('') : null;
    let name = digits ? `R_${digits}` : `R_eq${++eq}`;
    while (names.has(name)) name = `R_eq${++eq}`;
    names.add(name);
    return { kind, kids, value, order: Math.min(...kids.map((k) => k.order)), name, digits };
  };

  const sameEnds = (x: Edge, y: Edge) => (x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a);

  let changed = true;
  while (changed && edges.length > 1) {
    changed = false;

    // Parallel: two parts joining the same pair of nodes
    for (let i = 0; i < edges.length && !changed; i++) {
      for (let j = i + 1; j < edges.length && !changed; j++) {
        if (!sameEnds(edges[i], edges[j])) continue;
        const result = combine('P', [edges[i].block, edges[j].block]);
        merges.push({ kind: 'P', kids: result.kids, result });
        const merged: Edge = { a: edges[i].a, b: edges[i].b, block: result };
        edges = edges.filter((_, k) => k !== i && k !== j).concat(merged);
        changed = true;
      }
    }
    if (changed) continue;

    // Series: a node (not a source terminal) where exactly two parts meet
    const at = new Map<string, Edge[]>();
    for (const e of edges) for (const nd of [e.a, e.b]) at.set(nd, [...(at.get(nd) ?? []), e]);
    for (const [node, list] of at) {
      if (node === a || node === b) continue;
      if (list.length === 1) return null; // a dead end: carries no current, so let the nodal solver handle it
      if (list.length !== 2) continue;
      const [e1, e2] = list;
      const p = e1.a === node ? e1.b : e1.a;
      const q = e2.a === node ? e2.b : e2.a;
      const result = combine('S', [e1.block, e2.block]);
      merges.push({ kind: 'S', kids: result.kids, result });
      edges = edges.filter((e) => e !== e1 && e !== e2).concat({ a: p, b: q, block: result });
      changed = true;
      break;
    }
  }

  if (edges.length !== 1) return null;
  const last = edges[0];
  if (!((last.a === a && last.b === b) || (last.a === b && last.b === a))) return null;
  if (last.block.kind === 'R') return null;

  const root = last.block;
  root.name = 'R_total';
  const Rtotal = root.value;
  return { root, merges, V: src.value, Rtotal, Itotal: src.value / Rtotal, source: src.id };
}

const label = (b: Block) => (b.kind === 'R' ? b.id : b.name);
const sub = (b: Block) => (b.kind === 'R' ? b.id : b.name.replace(/^R_?/, ''));
const listNames = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Solves a series-parallel circuit with textbook working. Returns null if it is not one, or if a target is not supported. */
export function solveSeriesParallel(net: Netlist): SolveResult | null {
  const an = analyseSeriesParallel(net);
  if (!an) return null;
  const { root, merges, V, Rtotal, Itotal, source } = an;

  // What was asked: only resistors, the total resistance and the source are handled here
  const ids = new Set(net.elements.filter((e) => e.type === 'R').map((e) => e.id));
  for (const t of net.targets) {
    if (t.what === 'resistance') continue;
    if (!t.element) return null; // a voltage between two nodes: the nodal solver does that
    if (!ids.has(t.element) && t.element !== source) return null;
  }
  const asked = net.targets;
  const needed = new Set<string>();
  for (const t of asked) if (t.element && ids.has(t.element)) needed.add(t.element);
  const everything = asked.length === 0;
  const leaves: Leaf[] = [];
  const collect = (b: Block) => (b.kind === 'R' ? leaves.push(b) : b.kids.forEach(collect));
  collect(root);
  if (everything) leaves.forEach((l) => needed.add(l.id));
  const wants = (b: Block): boolean => (b.kind === 'R' ? needed.has(b.id) : b.kids.some(wants));

  const L: string[] = [];
  let step = 1;
  const gap = () => (L.length ? L.push('') : 0);

  // 1. Combine the resistors, one step at a time
  for (const m of merges) {
    gap();
    const kidNames = m.kids.map(label);
    const res = m.result === root ? 'R_total' : m.result.name;
    if (m.kind === 'P') {
      L.push(`Step ${step++}: ${listNames(kidNames)} are in parallel, so combine them.`);
      if (m.kids.length === 2) {
        const [x, y] = m.kids;
        L.push(`  ${res} = ${label(x)} × ${label(y)} / (${label(x)} + ${label(y)}) = ${num(x.value)} × ${num(y.value)} / (${num(x.value)} + ${num(y.value)}) = ${num(m.result.value)} Ω`);
      } else {
        const inv = m.kids.reduce((s, k) => s + 1 / k.value, 0);
        L.push(`  1 / ${res} = ${m.kids.map((k) => `1/${num(k.value)}`).join(' + ')} = ${num(inv)}`);
        L.push(`  ${res} = 1 / ${num(inv)} = ${num(m.result.value)} Ω`);
      }
    } else {
      L.push(`Step ${step++}: ${listNames(kidNames)} are in series, so add them.`);
      L.push(`  ${res} = ${kidNames.join(' + ')} = ${m.kids.map((k) => num(k.value)).join(' + ')} = ${num(m.result.value)} Ω`);
    }
  }

  // 2. The current from the source
  gap();
  L.push(`Step ${step++}: Current from the source, from Ohm's Law.`);
  L.push(`  I_total = V / R_total = ${num(V)} / ${num(Rtotal)} = ${num(Itotal)} A`);

  // 3. Work back to what was asked
  const info: Record<string, { i: number; v: number }> = {};
  const back: string[] = [];
  const walk = (b: Block, I: number, Vb: number, iName: string, vName: string) => {
    if (b.kind === 'R') {
      info[b.id] = { i: I, v: Vb };
      return;
    }
    if (b.kind === 'S') {
      for (const k of b.kids) {
        const vk = I * k.value;
        if (wants(k)) {
          back.push(`  V_${sub(k)} = ${iName} × ${label(k)} = ${num(I)} × ${num(k.value)} = ${num(vk)} V`);
          walk(k, I, vk, iName, `V_${sub(k)}`);
        }
      }
    } else {
      for (const k of b.kids) {
        const ik = Vb / k.value;
        if (wants(k)) {
          back.push(`  I_${sub(k)} = ${vName} / ${label(k)} = ${num(Vb)} / ${num(k.value)} = ${num(ik)} A`);
          walk(k, ik, Vb, `I_${sub(k)}`, vName);
        }
      }
    }
  };
  walk(root, Itotal, V, 'I_total', 'V');
  if (needed.size) {
    gap();
    L.push(`Step ${step++}: Work back through the circuit to the resistors you need.`);
    L.push(...back);
  }

  // 4. Power, if asked
  const powerTargets = asked.filter((t) => t.what === 'power' && t.element);
  if (powerTargets.length) {
    gap();
    L.push(`Step ${step++}: Power, P = V × I.`);
    for (const t of powerTargets) {
      if (t.element === source) L.push(`  P_${source} = ${num(V)} × ${num(Itotal)} = ${num(V * Itotal)} W`);
      else {
        const r = info[t.element!];
        L.push(`  P_${t.element} = ${num(r.v)} × ${num(r.i)} = ${num(r.v * r.i)} W`);
      }
    }
  }

  // The answer
  const items: { text: string; sentence: string }[] = [];
  for (const t of asked) {
    if (t.what === 'resistance') {
      items.push({ text: `R_total = ${eng(Rtotal, 'Ω', 1e-3)}`, sentence: `the total resistance is ${eng(Rtotal, 'Ω', 1e-3)}` });
    } else if (t.element === source) {
      if (t.what === 'current') items.push({ text: `I_total = ${eng(Itotal, 'A')}`, sentence: `the source supplies ${eng(Itotal, 'A')}` });
      else if (t.what === 'voltage') items.push({ text: `V = ${eng(V, 'V', 1e-3)}`, sentence: `the source voltage is ${eng(V, 'V', 1e-3)}` });
      else items.push({ text: `P_${source} = ${eng(V * Itotal, 'W')}`, sentence: `the source supplies ${eng(V * Itotal, 'W')}` });
    } else {
      const r = info[t.element!];
      if (t.what === 'current') items.push({ text: `I_${t.element} = ${eng(r.i, 'A')}`, sentence: `the current through ${t.element} is ${eng(r.i, 'A')}` });
      else if (t.what === 'voltage') items.push({ text: `V_${t.element} = ${eng(r.v, 'V', 1e-3)}`, sentence: `the voltage across ${t.element} is ${eng(r.v, 'V', 1e-3)}` });
      else items.push({ text: `P_${t.element} = ${eng(r.v * r.i, 'W')}`, sentence: `${t.element} uses ${eng(r.v * r.i, 'W')}` });
    }
  }
  if (everything) {
    items.push({ text: `R_total = ${eng(Rtotal, 'Ω', 1e-3)}`, sentence: `the total resistance is ${eng(Rtotal, 'Ω', 1e-3)}` });
    items.push({ text: `I_total = ${eng(Itotal, 'A')}`, sentence: `the source supplies ${eng(Itotal, 'A')}` });
    for (const l of leaves.slice(0, 6)) {
      items.push({ text: `I_${l.id} = ${eng(info[l.id].i, 'A')}`, sentence: '' });
    }
  }

  gap();
  const sentences = items.map((i) => i.sentence).filter(Boolean);
  L.push(`Therefore, ${sentences.join('; ')}.`);

  const kinds = new Set(merges.map((m) => m.kind));
  const formula = [
    ...(kinds.has('S') ? ['Series: R = R1 + R2'] : []),
    ...(kinds.has('P') ? ['Parallel: R = R1 × R2 / (R1 + R2)'] : []),
    'I = V / R_total',
  ].join('    |    ');

  return {
    answer: items.map((i) => i.text).join('  |  '),
    interpretation: 'Combining the resistors step by step reduces the circuit to one equivalent resistor. The current then divides back through the branches.',
    formula,
    steps: L,
    insight: '',
    circuit_type: 'Series-Parallel',
  };
}