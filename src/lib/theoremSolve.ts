// src/lib/theoremSolve.ts
//
// Thevenin, Norton, maximum power transfer, superposition and delta-wye.
// The AI only READS the question into JSON (mode 'theorem'). The numbers are computed exactly
// by theorems.ts, the working is written out there, and the diagrams are drawn by theoremDiagram.ts.
// The result comes back in the same SolveResult shape as the nodal solver, with an optional
// `diagrams` list ({ title, svg }) that the workspace can show above the working.
// Anything it cannot read or solve returns null, and the question carries on as before.

import { askEnginuity } from './ask';
import type { SolveResult } from './supabase';
import {
  thevenin, norton, maxPower, superposition, deltaToWye, wyeToDelta, solveDC, eng,
  type Element, type Port, type Target, type TheoremResult,
} from './Theorems';
import { ladderSvg, theveninSvg, nortonSvg } from './theoremDiagram';

export interface Diagram { title: string; svg: string }

const THEOREM_WORDS =
  /\b(?:th[eé]venin|norton|maximum\s+power(?:\s+transfer)?|superposition|delta|wye|star|y\s*-?\s*delta)\b|Δ/i;

// "State Thevenin's theorem" is theory, not a circuit to solve
const THEORY_ONLY =
  /^\s*(?:state|define|explain|describe|discuss|outline|list|name|write\s+short\s+notes)\b|\bwhat\s+(?:is|are)\s+(?:the\s+)?(?:th[eé]venin|norton|superposition|maximum\s+power)[’']?s?\s+(?:theorem|principle)\b/i;

/** A numerical question that names one of these theorems. */
export function looksLikeTheorem(query: string): boolean {
  if (/\[unclear/i.test(query) || THEORY_ONLY.test(query)) return false;
  if (!THEOREM_WORDS.test(query)) return false;
  return (query.match(/\d/g) ?? []).length >= 2;
}

const MAX_ELEMENTS = 30;
const SIMPLE_NAME = /^[A-Za-z0-9_]{1,12}$/; // element ids and node names that can always be typeset
const clean = (x: number) => (Math.abs(x) < 1e-9 ? 0 : Number(x.toPrecision(12)));

function readJson(raw: string): any | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

function readElements(data: any): { ground: string; els: Element[]; nodes: Set<string> } | null {
  if (!Array.isArray(data.elements) || data.elements.length < 2 || data.elements.length > MAX_ELEMENTS) return null;
  const ground = String(data.ground ?? '0').trim() || '0';
  const els: Element[] = [];
  const ids = new Set<string>();
  const nodes = new Set<string>();
  for (const e of data.elements) {
    const type = String(e?.type ?? '').toUpperCase();
    const id = String(e?.id ?? '').trim();
    const a = String(e?.n1 ?? '').trim();
    const b = String(e?.n2 ?? '').trim();
    const value = Number(e?.value);
    if (type !== 'R' && type !== 'V' && type !== 'I') return null;
    if (!id || ids.has(id) || !a || !b || a === b || !Number.isFinite(value)) return null;
    if (![id, a, b].every(nm => SIMPLE_NAME.test(nm))) return null;
    if (type === 'R' && value <= 0) return null;
    ids.add(id); nodes.add(a); nodes.add(b);
    els.push({ type, id, a, b, value } as Element);
  }
  if (!nodes.has(ground)) return null;
  if (!els.some(e => e.type === 'R') || !els.some(e => e.type !== 'R')) return null;
  // The solver uses '0' as ground, so rename if the AI chose another node
  if (ground !== '0') {
    if (nodes.has('0')) return null;
    for (const e of els) { if (e.a === ground) e.a = '0'; if (e.b === ground) e.b = '0'; }
    nodes.delete(ground); nodes.add('0');
  }
  return { ground, els, nodes };
}

function pack(
  r: TheoremResult, kind: string, answer: string, interpretation: string, formula: string,
  diagrams: (Diagram | null)[] = [], insight = ''
): SolveResult {
  // interpretation = the answer in plain words, insight = the independent check (see "In plain words" below)
  const result: SolveResult = { answer, interpretation, formula, steps: r.steps, insight, circuit_type: kind };
  const shown = diagrams.filter((d): d is Diagram => !!d);
  return shown.length ? Object.assign(result, { diagrams: shown }) : result;
}

const drawn = (title: string, svg: string | null): Diagram | null => (svg ? { title, svg } : null);

/* ------------------------------------------------------------------ */
/* In plain words, and an independent check                            */
/* ------------------------------------------------------------------ */
// Every exact answer comes with a short explanation in ordinary words, worked out from its own numbers, and with a
// check done a different way, so the student can see the answer is right instead of just being told.
// The check is a bonus: if it cannot be done, the answer still stands.

type Words = { plain: string; check: string };
const same = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * (1 + Math.abs(x) + Math.abs(y));
const without = (els: Element[], ids: string[]) => els.filter(e => !ids.includes(e.id));
const nodeV = (s: { v: Record<string, number> }, n: string) => s.v[n] ?? 0;

function theveninWords(els: Element[], port: Port, loadIds: string[], Vth: number, Rth: number): Words {
  let plain = `Seen from terminals A and B, the whole network behaves like a ${eng(clean(Vth), 'V')} source in series with a ${eng(clean(Rth), 'Ω')} resistor. What is inside the network does not matter to anything connected there.`;
  let check = '';
  try {
    const load = loadIds.length === 1 ? els.find(e => e.id === loadIds[0]) : undefined;
    if (load && load.type === 'R') {
      const I = Vth / (Rth + load.value);
      plain += ` With ${load.id} = ${eng(load.value, 'Ω')} connected, it carries ${eng(Math.abs(I), 'A')}, has ${eng(Math.abs(I * load.value), 'V')} across it and uses ${eng(I * I * load.value, 'W')}.`;
      const full = solveDC(els);
      const viaCircuit = Math.abs((nodeV(full, load.a) - nodeV(full, load.b)) / load.value);
      if (same(viaCircuit, Math.abs(I))) {
        check = `Putting ${load.id} back into the original circuit gives ${eng(viaCircuit, 'A')} through it, the same as the equivalent gives.`;
      }
    } else if (Rth > 1e-9) {
      const rest = without(els, loadIds);
      const sc = Math.abs(solveDC([...rest, { type: 'V', id: '__short', a: port.p, b: port.n, value: 0 }]).iV['__short']);
      if (same(sc, Math.abs(Vth / Rth))) {
        check = `Shorting A and B in the original circuit gives ${eng(sc, 'A')}, and V_th / R_th is ${eng(Math.abs(Vth / Rth), 'A')} too.`;
      }
    }
  } catch { /* keep the answer without the check */ }
  return { plain, check };
}

function nortonWords(els: Element[], port: Port, loadIds: string[], IN: number, RN: number): Words {
  const plain = `Seen from terminals A and B, the whole network behaves like a ${eng(Math.abs(clean(IN)), 'A')} current source in parallel with a ${eng(clean(RN), 'Ω')} resistor. Anything connected there takes its share of that current.`;
  let check = '';
  try {
    const open = solveDC(without(els, loadIds));
    const voc = Math.abs(nodeV(open, port.p) - nodeV(open, port.n));
    if (same(voc, Math.abs(IN * RN))) {
      check = `The open-circuit voltage of the original circuit is ${eng(voc, 'V')}, and I_N × R_N is ${eng(Math.abs(IN * RN), 'V')} too.`;
    }
  } catch { /* keep the answer without the check */ }
  return { plain, check };
}

function maxPowerWords(Vth: number, Rth: number, RL: number, Pmax: number): Words {
  const P = (R: number) => (Vth * Vth * R) / ((Rth + R) * (Rth + R));
  const plain = `A source with ${eng(clean(Rth), 'Ω')} of resistance inside it hands over the most power when the load matches that resistance. With R_L = ${eng(clean(RL), 'Ω')} the load gets ${eng(clean(Pmax), 'W')}, but the network wastes the same amount inside itself, so the efficiency is only 50%.`;
  const lower = P(RL / 2), higher = P(RL * 2);
  const check = lower < Pmax && higher < Pmax
    ? `Trying R_L = ${eng(clean(RL / 2), 'Ω')} gives ${eng(clean(lower), 'W')}, and R_L = ${eng(clean(RL * 2), 'Ω')} gives ${eng(clean(higher), 'W')}. Both are lower than ${eng(clean(Pmax), 'W')}, so the match is the peak.`
    : '';
  return { plain, check };
}

function superpositionWords(sourceIds: string[], answer: Record<string, number>, unit: string): Words {
  const parts = sourceIds.map(id => `${id} on its own gives ${eng(clean(answer[id]), unit)}`);
  let plain = `Each source is taken alone while the others are switched off: ${parts.join('; ')}. Adding the contributions gives ${eng(clean(answer.total), unit)}.`;
  if (sourceIds.some(id => answer[id] < 0)) plain += ' A negative contribution means that source pushes the opposite way to the total.';
  const check = same(answer.total, answer.direct)
    ? `Solving the whole circuit with every source on at once gives ${eng(clean(answer.direct), unit)}, which matches the sum.`
    : '';
  return { plain, check };
}

// star = [Ra, Rb, Rc], delta = [Rab, Rbc, Rca]
function starDeltaWords(from: 'delta' | 'star', star: number[], delta: number[]): Words {
  const par = (x: number, y: number) => (x * y) / (x + y);
  const [Ra, Rb, Rc] = star, [Rab, Rbc, Rca] = delta;
  const pairs = [
    { name: 'a–b', star: Ra + Rb, delta: par(Rab, Rbc + Rca) },
    { name: 'b–c', star: Rb + Rc, delta: par(Rbc, Rab + Rca) },
    { name: 'c–a', star: Rc + Ra, delta: par(Rca, Rab + Rbc) },
  ];
  const plain = from === 'delta'
    ? 'The three star resistors replace the delta without changing what the rest of the circuit sees. Each star resistor is smaller than the two delta resistors that meet at its terminal, because it is their product shared over the sum of all three.'
    : 'The three delta resistors replace the star without changing what the rest of the circuit sees. Each delta resistor is larger than the two star resistors at its ends added together.';
  const check = pairs.every(p => same(p.star, p.delta))
    ? `Measured between each pair of terminals, the two networks agree: ${pairs.map(p => `${p.name} ${eng(clean(p.star), 'Ω')}`).join(', ')}.`
    : '';
  return { plain, check };
}

/** Turns the AI's JSON into an exact worked solution, or null if it cannot be trusted. */
export function solveTheoremFromJson(raw: string): SolveResult | null {
  const data = readJson(raw);
  if (!data || data.ok === false) return null;
  const theorem = String(data.theorem ?? '').toLowerCase();

  try {
    // ── Delta <-> Wye conversion on its own ──
    if (theorem === 'delta_wye' || theorem === 'wye_delta') {
      const r: number[] = Array.isArray(data.resistors) ? data.resistors.map(Number) : [];
      if (r.length !== 3 || !r.every(x => Number.isFinite(x) && x > 0)) return null;
      if (theorem === 'delta_wye') {
        const res = deltaToWye(r[0], r[1], r[2]);
        const { Ra, Rb, Rc } = res.answer;
        const words = starDeltaWords('delta', [Ra, Rb, Rc], [r[0], r[1], r[2]]);
        return pack(res, 'Delta–Wye Transformation',
          `R_a = ${eng(Ra, 'Ω')}  |  R_b = ${eng(Rb, 'Ω')}  |  R_c = ${eng(Rc, 'Ω')}`,
          words.plain,
          'R_a = (R_ab × R_ca) / S    |    R_b = (R_ab × R_bc) / S    |    R_c = (R_bc × R_ca) / S    |    S = R_ab + R_bc + R_ca',
          [], words.check);
      }
      const res = wyeToDelta(r[0], r[1], r[2]);
      const { Rab, Rbc, Rca } = res.answer;
      const words = starDeltaWords('star', [r[0], r[1], r[2]], [Rab, Rbc, Rca]);
      return pack(res, 'Wye–Delta Transformation',
        `R_ab = ${eng(Rab, 'Ω')}  |  R_bc = ${eng(Rbc, 'Ω')}  |  R_ca = ${eng(Rca, 'Ω')}`,
        words.plain,
        'R_ab = N / R_c    |    R_bc = N / R_a    |    R_ca = N / R_b    |    N = R_a × R_b + R_b × R_c + R_c × R_a',
        [], words.check);
    }

    // ── Circuit theorems ──
    const net = readElements(data);
    if (!net) return null;
    const { els, nodes } = net;
    const rename = (n: unknown) => { const s = String(n ?? '').trim(); return s === net.ground ? '0' : s; };

    if (theorem === 'superposition') {
      if (els.filter(e => e.type !== 'R').length < 2) return null;
      const t = data.target;
      let target: Target;
      if (t?.what === 'voltage' && t.from && t.to) {
        const p = rename(t.from), n = rename(t.to);
        if (!nodes.has(p) || !nodes.has(n) || p === n) return null;
        target = { kind: 'voltage', p, n };
      } else if (t?.what === 'current' && t.element) {
        const el = els.find(e => e.id === String(t.element).trim());
        if (!el || el.type !== 'R') return null;
        target = { kind: 'current', id: el.id };
      } else return null;
      const res = superposition(els, target);
      if (Math.abs(res.answer.total - res.answer.direct) > 1e-9 * (1 + Math.abs(res.answer.direct))) return null;
      const label = target.kind === 'voltage' ? `V(${target.p},${target.n})` : `I_${target.id}`;
      const unit = target.kind === 'voltage' ? 'V' : 'A';
      const words = superpositionWords(els.filter(e => e.type !== 'R').map(e => e.id), res.answer, unit);
      return pack(res, 'Superposition Theorem',
        `${label} = ${eng(clean(res.answer.total), unit)}`,
        words.plain,
        'x_total = x_1 + x_2 + ...',
        [drawn('The circuit', ladderSvg(els))], words.check);
    }

    if (theorem === 'thevenin' || theorem === 'norton' || theorem === 'max_power') {
      const p = rename(data.port?.p), n = rename(data.port?.n);
      if (!nodes.has(p) || !nodes.has(n) || p === n) return null;
      const port: Port = { p, n };
      const loadIds: string[] = Array.isArray(data.load) ? data.load.map((x: unknown) => String(x).trim()) : [];
      for (const id of loadIds) {
        const el = els.find(e => e.id === id);
        if (!el || el.type !== 'R') return null;
      }
      const circuit = drawn('The circuit', ladderSvg(els, { port, loadIds }));

      if (theorem === 'thevenin') {
        const res = thevenin(els, port, loadIds);
        const { Vth, Rth } = res.answer;
        const words = theveninWords(els, port, loadIds, Vth, Rth);
        return pack(res, "Thevenin's Theorem",
          `V_th = ${eng(clean(Vth), 'V')}  |  R_th = ${eng(clean(Rth), 'Ω')}`,
          words.plain,
          'V_th = V_oc    |    R_th = V_oc / I_sc',
          [circuit, drawn('Thevenin equivalent', theveninSvg(clean(Vth), clean(Rth)))], words.check);
      }
      if (theorem === 'norton') {
        const res = norton(els, port, loadIds);
        const { IN, RN } = res.answer;
        const words = nortonWords(els, port, loadIds, IN, RN);
        return pack(res, "Norton's Theorem",
          `I_N = ${eng(clean(IN), 'A')}  |  R_N = ${eng(clean(RN), 'Ω')}`,
          words.plain,
          'I_N = I_sc    |    R_N = R_th',
          [circuit, drawn('Norton equivalent', nortonSvg(clean(IN), clean(RN)))], words.check);
      }
      const res = maxPower(els, port, loadIds);
      const { RL, Pmax, Vth, Rth } = res.answer;
      const words = maxPowerWords(Vth, Rth, RL, Pmax);
      return pack(res, 'Maximum Power Transfer',
        `R_L = ${eng(clean(RL), 'Ω')}  |  P_max = ${eng(clean(Pmax), 'W')}`,
        words.plain,
        'R_L = R_th    |    P_max = V_th^2 / (4 × R_th)',
        [circuit, drawn('At maximum power', theveninSvg(clean(Vth), clean(Rth), { name: 'RL', value: clean(RL) }))], words.check);
    }
  } catch (err) {
    console.warn('Theorem solve skipped:', err);
  }
  return null;
}

// A reading the program accepted is remembered for this visit, so asking the same question again
// answers instantly instead of calling the AI. A reading that failed is never kept.
const readings = new Map<string, string>();
const MAX_READINGS = 60;
const readingKey = (query: string) => query.trim().replace(/\s+/g, ' ').toLowerCase();

/** Reads the question with the AI, then solves it exactly. Never throws. */
export async function solveWithTheorem(query: string): Promise<SolveResult | null> {
  try {
    const key = readingKey(query);
    const known = readings.get(key);
    if (known) {
      const again = solveTheoremFromJson(known);
      if (again) return again;
      readings.delete(key);
    }

    const raw = await askEnginuity(query, { mode: 'theorem' });
    const result = solveTheoremFromJson(raw);
    if (result) {
      if (readings.size >= MAX_READINGS) readings.delete(readings.keys().next().value as string);
      readings.set(key, raw);
    }
    return result;
  } catch (err) {
    console.warn('Theorem solve skipped:', err);
    return null;
  }
}