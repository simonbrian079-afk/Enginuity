// src/lib/dcSolve.ts
//
// DC circuits (resistors with voltage and current sources).
// Two entry points:
//   solveWithDC(query)       the AI only READS the circuit into a netlist (mode 'netlist'); the program solves it
//                            exactly, writes the working, draws the circuit and adds the plain-words explanation
//                            and the independent check. Returns null if the circuit cannot be read or trusted.
//   enrichBasic(model, r)    everyday circuits (Ohm, series, parallel, dividers) keep their short working, and get
//                            the same plain-words explanation and independent check added to them.

import { askEnginuity } from './ask';
import type { SolveResult } from './supabase';
import type { CircuitModel } from './circuitModel';
import type { Element } from './Theorems';
import { ladderSvg } from './theoremDiagram';
import { analyseDC, dcWords, type DCTarget } from './dcMath';

const MAX_ELEMENTS = 30;
const SIMPLE_NAME = /^[A-Za-z0-9_]{1,12}$/; // element ids and node names that can always be typeset

function readJson(raw: string): any | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

/** The AI's netlist, checked. Returns null if anything in it cannot be trusted. */
function readNetwork(data: any): { els: Element[]; targets: DCTarget[] } | null {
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
  const rename = (n: unknown) => { const s = String(n ?? '').trim(); return s === ground ? '0' : s; };
  if (ground !== '0') {
    if (nodes.has('0')) return null;
    for (const e of els) { if (e.a === ground) e.a = '0'; if (e.b === ground) e.b = '0'; }
    nodes.delete(ground); nodes.add('0');
  }

  const targets: DCTarget[] = [];
  for (const t of Array.isArray(data.targets) ? data.targets : []) {
    const what = String(t?.what ?? '').toLowerCase();
    const element = t?.element !== undefined ? String(t.element).trim() : '';
    if (what === 'current') {
      if (!ids.has(element)) return null;
      targets.push({ kind: 'current', id: element });
    } else if (what === 'voltage') {
      if (element) {
        const el = els.find(e => e.id === element);
        if (!el) return null;
        targets.push({ kind: 'voltage', p: el.a, n: el.b, id: el.id });
      } else {
        const p = rename(t?.from), n = rename(t?.to);
        if (!nodes.has(p) || !nodes.has(n) || p === n) return null;
        targets.push({ kind: 'voltage', p, n });
      }
    } else if (what === 'power') {
      if (!ids.has(element)) return null;
      targets.push({ kind: 'power', id: element });
    } else if (what === 'resistance') {
      targets.push({ kind: 'resistance' });
    } else return null;
  }
  return { els, targets };
}

const FORMULA = 'V = I\\,R    |    P = V\\,I    |    R_{series} = \\sum R    |    \\frac{1}{R_{parallel}} = \\sum \\frac{1}{R}';

/** Turns the AI's netlist into an exact worked solution, or null if it cannot be trusted. */
export function solveDCFromJson(raw: string): SolveResult | null {
  const data = readJson(raw);
  if (!data || data.ok === false) return null;
  try {
    const net = readNetwork(data);
    if (!net) return null;
    const res = analyseDC(net.els, net.targets);
    const result: SolveResult = {
      answer: res.answer,
      interpretation: res.plain,
      formula: FORMULA,
      steps: res.steps,
      insight: res.check,
      circuit_type: 'DC Circuit Analysis',
    };
    const circuit = ladderSvg(net.els);
    return circuit ? Object.assign(result, { diagrams: [{ title: 'The circuit', svg: circuit }] }) : result;
  } catch (err) {
    console.warn('DC solve skipped:', err);
    return null;
  }
}

// A reading the program accepted is remembered for this visit, so asking the same question again
// answers instantly. A reading that failed is never kept.
const readings = new Map<string, string>();
const MAX_READINGS = 60;
const readingKey = (query: string) => query.trim().replace(/\s+/g, ' ').toLowerCase();

/** Reads the question with the AI, then solves it exactly. Never throws. */
export async function solveWithDC(query: string): Promise<SolveResult | null> {
  try {
    const key = readingKey(query);
    const known = readings.get(key);
    if (known) {
      const again = solveDCFromJson(known);
      if (again) return again;
      readings.delete(key);
    }
    const raw = await askEnginuity(query, { mode: 'netlist' } as any);
    const result = solveDCFromJson(raw);
    if (result) {
      if (readings.size >= MAX_READINGS) readings.delete(readings.keys().next().value as string);
      readings.set(key, raw);
    }
    return result;
  } catch (err) {
    console.warn('DC solve skipped:', err);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Everyday circuits: keep the short working, add the explanation       */
/* ------------------------------------------------------------------ */

// The same circuit written as elements, built only from what the question states (never guessed)
function everydayElements(model: CircuitModel): Element[] | null {
  if (model.components.some(c => c.type !== 'resistor')) return null;
  const res = model.components.filter(c => c.value > 0);
  const ids = res.map(c => c.id);
  if (new Set(ids).size !== ids.length || !ids.every(id => SIMPLE_NAME.test(id)) || ids.includes('Vin') || ids.includes('Is')) return null;
  const V = model.sourceVoltage;
  const I = model.sourceCurrent;
  if (V != null && I != null) return null; // two kinds of source: leave it to the full solver
  const R = (c: { id: string; value: number }, a: string, b: string): Element => ({ type: 'R', id: c.id, a, b, value: c.value });
  const vs = (): Element => ({ type: 'V', id: 'Vin', a: '1', b: '0', value: V as number });
  const cs = (): Element => ({ type: 'I', id: 'Is', a: '0', b: '1', value: I as number });

  switch (model.circuitType) {
    case 'voltage_divider': {
      const r1 = res.find(c => c.id === 'R1'), r2 = res.find(c => c.id === 'R2');
      return r1 && r2 && res.length === 2 && V != null ? [vs(), R(r1, '1', '2'), R(r2, '2', '0')] : null;
    }
    case 'dc_series': {
      if (!res.length || V == null) return null;
      const chain = res.map((c, i) => R(c, String(i + 1), i === res.length - 1 ? '0' : String(i + 2)));
      return [vs(), ...chain];
    }
    case 'dc_parallel':
      return res.length >= 2 && V != null ? [vs(), ...res.map(c => R(c, '1', '0'))] : null;
    case 'current_divider':
      return res.length >= 2 && I != null ? [cs(), ...res.map(c => R(c, '1', '0'))] : null;
    case 'unknown':
      if (res.length !== 1) return null;
      if (V != null) return [vs(), R(res[0], '1', '0')];
      if (I != null) return [cs(), R(res[0], '1', '0')];
      return null;
    default:
      return null;
  }
}

/** Adds the plain-words explanation, the independent check and the circuit diagram to an everyday result. */
export function enrichBasic(model: CircuitModel, basic: SolveResult): SolveResult {
  try {
    const type = basic.circuit_type ?? '';
    if (type === 'Clarification' || type === 'Unsolved' || type.startsWith('AI Reasoning')) return basic;
    const els = everydayElements(model);
    if (!els) return basic;
    const words = dcWords(els);
    if (!words.plain && !words.check) return basic;
    const out: SolveResult = Object.assign({ ...basic }, { interpretation: words.plain, insight: words.check, plainWords: true });
    const circuit = ladderSvg(els);
    return circuit && !(out as any).diagrams?.length ? Object.assign(out, { diagrams: [{ title: 'The circuit', svg: circuit }] }) : out;
  } catch {
    return basic;
  }
}