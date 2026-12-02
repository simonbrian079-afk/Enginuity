// src/lib/transientSolve.ts
//
// First-order circuits: RC and RL charging, discharging and switching at t = 0.
// The AI only READS the question into JSON (mode 'transient'). The numbers, the working, the graph, the plain words
// and the check all come from transientMath.ts. Anything it cannot read or solve returns null, and the question
// carries on down the pipeline as before.

import { askEnginuity } from './ask';
import type { SolveResult } from './supabase';
import { ladderSvg } from './theoremDiagram';
import {
  analyseTransient,
  type TElement, type TTarget, type TType,
} from './transientMath';

const TRANSIENT_WORDS =
  /\b(?:time\s+constants?|charg\w*|discharg\w*|step\s+response|transient|switch\w*|initially|uncharged|energi[sz]ed|natural\s+response|settl\w*)\b|\bt\s*=\s*0\b|τ|\btau\b/i;
const STORAGE_WORDS =
  /\b(?:capacitors?|inductors?|coils?|RC|RL)\b|\d\s*[mµuμnp]?[FH]\b|\b[LC]\d?\s*=/;
const THEORY_ONLY =
  /^\s*(?:state|define|explain|describe|discuss|outline|list|name|write\s+short\s+notes)\b/i;

/** A numerical question about charging, discharging or switching in a circuit with a capacitor or an inductor. */
export function looksLikeTransient(query: string): boolean {
  if (/\[unclear/i.test(query) || THEORY_ONLY.test(query)) return false;
  if (!TRANSIENT_WORDS.test(query) || !STORAGE_WORDS.test(query)) return false;
  return (query.match(/\d/g) ?? []).length >= 2;
}

const MAX_ELEMENTS = 25;
const SIMPLE_NAME = /^[A-Za-z0-9_]{1,12}$/; // element ids and node names that can always be typeset

function readJson(raw: string): any | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

const asBool = (v: unknown): boolean | undefined => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined);

/** The AI's reading, checked. Returns null if anything in it cannot be trusted. */
function readCircuit(data: any): { els: TElement[]; targets: TTarget[] } | null {
  if (!Array.isArray(data.elements) || data.elements.length < 2 || data.elements.length > MAX_ELEMENTS) return null;
  const ground = String(data.ground ?? '0').trim() || '0';
  const els: TElement[] = [];
  const ids = new Set<string>();
  const nodes = new Set<string>();
  for (const e of data.elements) {
    const type = String(e?.type ?? '').toUpperCase() as TType;
    const id = String(e?.id ?? '').trim();
    const a = String(e?.n1 ?? '').trim();
    const b = String(e?.n2 ?? '').trim();
    if (!['R', 'V', 'I', 'C', 'L', 'S'].includes(type)) return null;
    if (!id || ids.has(id) || !a || !b || a === b) return null;
    if (![id, a, b].every(nm => SIMPLE_NAME.test(nm))) return null;
    const el: TElement = { type, id, a, b, value: type === 'S' ? 0 : Number(e?.value) };
    if (type === 'S') {
      el.closedBefore = asBool(e?.closed_before);
      el.closedAfter = asBool(e?.closed_after);
      if (el.closedBefore === undefined || el.closedAfter === undefined) return null;
    } else {
      if (!Number.isFinite(el.value)) return null;
      if ((type === 'R' || type === 'C' || type === 'L') && el.value <= 0) return null;
    }
    if (type === 'C' || type === 'L') {
      if (typeof e?.initial === 'number' && Number.isFinite(e.initial)) el.initial = e.initial;
      else if (String(e?.initial ?? '').toLowerCase() === 'steady') el.initial = 'steady';
      else el.initial = undefined;
    }
    ids.add(id); nodes.add(a); nodes.add(b);
    els.push(el);
  }
  if (!nodes.has(ground)) return null;

  // exactly one capacitor or inductor, at least one resistor and one source
  const storages = els.filter(e => e.type === 'C' || e.type === 'L');
  if (storages.length !== 1) return null;
  if (!els.some(e => e.type === 'R') || !els.some(e => e.type === 'V' || e.type === 'I')) return null;

  // The starting value is never guessed. If it is not stated, it can only come from a switch that changes at t = 0.
  const storage = storages[0];
  if (storage.initial === undefined) {
    if (els.some(e => e.type === 'S' && e.closedBefore !== e.closedAfter)) storage.initial = 'steady';
    else return null;
  }

  const rename = (n: unknown) => { const s = String(n ?? '').trim(); return s === ground ? '0' : s; };
  if (ground !== '0') {
    if (nodes.has('0')) return null;
    for (const e of els) { if (e.a === ground) e.a = '0'; if (e.b === ground) e.b = '0'; }
  }
  void rename;

  const targets: TTarget[] = [];
  for (const t of Array.isArray(data.targets) ? data.targets : []) {
    const what = String(t?.what ?? '').toLowerCase();
    const element = t?.element !== undefined ? String(t.element).trim() : '';
    if (what === 'time_constant') {
      targets.push({ kind: 'tau' });
    } else if (what === 'voltage' || what === 'current') {
      if (!ids.has(element)) return null;
      const at = t?.at === undefined ? undefined : Number(t.at);
      if (at !== undefined && !(Number.isFinite(at) && at >= 0)) return null;
      targets.push({ kind: 'variable', id: element, quantity: what, at });
    } else if (what === 'time_to') {
      const quantity = String(t?.quantity ?? 'voltage').toLowerCase();
      const value = Number(t?.value);
      if (!ids.has(element) || (quantity !== 'voltage' && quantity !== 'current') || !Number.isFinite(value)) return null;
      targets.push({ kind: 'time_to', id: element, quantity, value });
    } else return null;
  }
  return { els, targets };
}

const FORMULA =
  'y(t) = y(\\infty) + \\left[y(0^{+}) - y(\\infty)\\right]e^{-t/\\tau}    |    \\tau = R_{th}C    |    \\tau = \\frac{L}{R_{th}}';

/** Turns the AI's JSON into an exact worked solution, or null if it cannot be trusted. */
export function solveTransientFromJson(raw: string): SolveResult | null {
  const data = readJson(raw);
  if (!data || data.ok === false) return null;
  try {
    const net = readCircuit(data);
    if (!net) return null;
    const res = analyseTransient(net);
    const result: SolveResult = {
      answer: res.answer,
      interpretation: res.plain,
      formula: FORMULA,
      steps: res.steps,
      insight: res.check,
      circuit_type: 'Transient Analysis',
    };
    const extras: Record<string, unknown> = { graph: res.graph };
    // The circuit drawing has no switch symbol yet, so a circuit with a switch is shown by its working and graph only
    if (!net.els.some(e => e.type === 'S')) {
      const circuit = ladderSvg(net.els.filter(e => e.type !== 'S') as Parameters<typeof ladderSvg>[0]);
      if (circuit) extras.diagrams = [{ title: 'The circuit', svg: circuit }];
    }
    return Object.assign(result, extras);
  } catch (err) {
    console.warn('Transient solve skipped:', err);
    return null;
  }
}

// A reading the program accepted is remembered for this visit, so asking the same question again
// answers instantly. A reading that failed is never kept.
const readings = new Map<string, string>();
const MAX_READINGS = 60;
const readingKey = (query: string) => query.trim().replace(/\s+/g, ' ').toLowerCase();

/** Reads the question with the AI, then solves it exactly. Never throws. */
export async function solveWithTransient(query: string): Promise<SolveResult | null> {
  try {
    const key = readingKey(query);
    const known = readings.get(key);
    if (known) {
      const again = solveTransientFromJson(known);
      if (again) return again;
      readings.delete(key);
    }
    // 'transient' is a mode the server understands; the cast keeps this file working even if ask.ts has not listed it yet
    const raw = await askEnginuity(query, { mode: 'transient' } as any);
    const result = solveTransientFromJson(raw);
    if (result) {
      if (readings.size >= MAX_READINGS) readings.delete(readings.keys().next().value as string);
      readings.set(key, raw);
    }
    return result;
  } catch (err) {
    console.warn('Transient solve skipped:', err);
    return null;
  }
}