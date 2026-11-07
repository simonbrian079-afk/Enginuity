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
  thevenin, norton, maxPower, superposition, deltaToWye, wyeToDelta, eng,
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
  r: TheoremResult, kind: string, answer: string, interpretation: string, formula: string, diagrams: (Diagram | null)[] = []
): SolveResult {
  const result: SolveResult = { answer, interpretation, formula, steps: r.steps, insight: '', circuit_type: kind };
  const shown = diagrams.filter((d): d is Diagram => !!d);
  return shown.length ? Object.assign(result, { diagrams: shown }) : result;
}

const drawn = (title: string, svg: string | null): Diagram | null => (svg ? { title, svg } : null);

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
        return pack(res, 'Delta–Wye Transformation',
          `R_a = ${eng(Ra, 'Ω')}  |  R_b = ${eng(Rb, 'Ω')}  |  R_c = ${eng(Rc, 'Ω')}`,
          'The wye network draws the same current as the delta network for the same voltages at the three terminals.',
          'R_a = (R_ab × R_ca) / S    |    R_b = (R_ab × R_bc) / S    |    R_c = (R_bc × R_ca) / S    |    S = R_ab + R_bc + R_ca');
      }
      const res = wyeToDelta(r[0], r[1], r[2]);
      const { Rab, Rbc, Rca } = res.answer;
      return pack(res, 'Wye–Delta Transformation',
        `R_ab = ${eng(Rab, 'Ω')}  |  R_bc = ${eng(Rbc, 'Ω')}  |  R_ca = ${eng(Rca, 'Ω')}`,
        'The delta network draws the same current as the wye network for the same voltages at the three terminals.',
        'R_ab = N / R_c    |    R_bc = N / R_a    |    R_ca = N / R_b    |    N = R_a × R_b + R_b × R_c + R_c × R_a');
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
      return pack(res, 'Superposition Theorem',
        `${label} = ${eng(clean(res.answer.total), unit)}`,
        'In a linear circuit the response to several sources is the sum of the responses to each source acting alone.',
        'x_total = x_1 + x_2 + ...',
        [drawn('The circuit', ladderSvg(els))]);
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
        return pack(res, "Thevenin's Theorem",
          `V_th = ${eng(clean(Vth), 'V')}  |  R_th = ${eng(clean(Rth), 'Ω')}`,
          'Seen from the terminals, the whole network behaves like one voltage source in series with one resistor.',
          'V_th = V_oc    |    R_th = V_oc / I_sc',
          [circuit, drawn('Thevenin equivalent', theveninSvg(clean(Vth), clean(Rth)))]);
      }
      if (theorem === 'norton') {
        const res = norton(els, port, loadIds);
        const { IN, RN } = res.answer;
        return pack(res, "Norton's Theorem",
          `I_N = ${eng(clean(IN), 'A')}  |  R_N = ${eng(clean(RN), 'Ω')}`,
          'Seen from the terminals, the whole network behaves like one current source in parallel with one resistor.',
          'I_N = I_sc    |    R_N = R_th',
          [circuit, drawn('Norton equivalent', nortonSvg(clean(IN), clean(RN)))]);
      }
      const res = maxPower(els, port, loadIds);
      const { RL, Pmax, Vth, Rth } = res.answer;
      return pack(res, 'Maximum Power Transfer',
        `R_L = ${eng(clean(RL), 'Ω')}  |  P_max = ${eng(clean(Pmax), 'W')}`,
        'The load takes the most power when its resistance equals the Thevenin resistance of the network feeding it.',
        'R_L = R_th    |    P_max = V_th^2 / (4 × R_th)',
        [circuit, drawn('At maximum power', theveninSvg(clean(Vth), clean(Rth), { name: 'RL', value: clean(RL) }))]);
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