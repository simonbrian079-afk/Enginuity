// src/lib/acSolve.ts
//
// AC steady-state analysis (phasors, impedance, reactance, power).
// The AI only READS the question into JSON (mode 'ac'). The numbers are computed exactly by acMath.ts,
// the working is written out there, and the diagrams are drawn by theoremDiagram.ts.
// The result comes back in the same SolveResult shape as the theorem solver, with a `diagrams` list.
// Anything it cannot read or solve returns null, and the question carries on as before.

import { askEnginuity } from './ask';
import type { SolveResult } from './supabase';
import { eng } from './Theorems';
import { ladderSvg, phasorSvg, type DrawElement } from './theoremDiagram';
import {
  analyseAC, acFormula,
  type ACElement, type ACInput, type ACKind, type ACTarget,
} from './acMath';

const AC_WORDS =
  /\b(?:phasors?|impedance|reactance|admittance|susceptance|power\s+factor|sinusoidal|steady[- ]state|ac\s+(?:circuit|source|supply|analysis|voltage|current)|rms)\b|∠|\d\s*(?:k|M)?Hz\b|\bω\s*=|\bomega\s*=/i;
const REACTIVE =
  /\b(?:inductors?|capacitors?|coils?|inductance|capacitance)\b|\d\s*[mµuμnp]?H\b|\d\s*[mµuμnp]?F\b|\b[LC]\d?\s*=/;
const THEORY_ONLY =
  /^\s*(?:state|define|explain|describe|discuss|outline|list|name|write\s+short\s+notes)\b/i;

/** A numerical question about a sinusoidal steady-state circuit with inductors or capacitors. */
export function looksLikeAC(query: string): boolean {
  if (/\[unclear/i.test(query) || THEORY_ONLY.test(query)) return false;
  if (!AC_WORDS.test(query) || !REACTIVE.test(query)) return false;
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

/** Turns the AI's JSON into a checked input for the solver, or null if it cannot be trusted. */
function readCircuit(data: any): ACInput | null {
  if (!Array.isArray(data.elements) || data.elements.length < 2 || data.elements.length > MAX_ELEMENTS) return null;
  const ground = String(data.ground ?? '0').trim() || '0';
  const els: ACElement[] = [];
  const ids = new Set<string>();
  const nodes = new Set<string>();
  for (const e of data.elements) {
    const type = String(e?.type ?? '').toUpperCase() as ACKind;
    const id = String(e?.id ?? '').trim();
    const a = String(e?.n1 ?? '').trim();
    const b = String(e?.n2 ?? '').trim();
    const value = Number(e?.value);
    const phase = e?.phase === undefined || e?.phase === null ? 0 : Number(e.phase);
    if (!['R', 'L', 'C', 'V', 'I'].includes(type)) return null;
    if (!id || ids.has(id) || !a || !b || a === b || !Number.isFinite(value) || !Number.isFinite(phase)) return null;
    if (![id, a, b].every(nm => SIMPLE_NAME.test(nm))) return null;
    if ((type === 'R' || type === 'L' || type === 'C') && value <= 0) return null;
    ids.add(id); nodes.add(a); nodes.add(b);
    els.push({ type, id, a, b, value, phase });
  }
  if (!nodes.has(ground)) return null;
  if (!els.some(e => e.type === 'V' || e.type === 'I')) return null;
  if (!els.some(e => e.type === 'R' || e.type === 'L' || e.type === 'C')) return null;
  // The solver uses '0' as ground, so rename if the AI chose another node
  const g = ground;
  const rename = (n: unknown) => { const s = String(n ?? '').trim(); return s === g ? '0' : s; };
  if (g !== '0') {
    if (nodes.has('0')) return null;
    for (const e of els) { if (e.a === g) e.a = '0'; if (e.b === g) e.b = '0'; }
    nodes.delete(g); nodes.add('0');
  }

  // One frequency for the whole circuit
  const omegaGiven = Number(data.omega);
  const freqGiven = Number(data.frequency);
  let omega: number;
  let frequency: number | undefined;
  if (Number.isFinite(omegaGiven) && omegaGiven > 0) omega = omegaGiven;
  else if (Number.isFinite(freqGiven) && freqGiven > 0) { frequency = freqGiven; omega = 2 * Math.PI * freqGiven; }
  else return null;

  // What was asked
  const targets: ACTarget[] = [];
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
    } else if (what === 'impedance') {
      if (t?.from !== undefined && t?.to !== undefined) {
        const p = rename(t.from), n = rename(t.to);
        if (!nodes.has(p) || !nodes.has(n) || p === n) return null;
        targets.push({ kind: 'impedance', port: { p, n } });
      } else targets.push({ kind: 'impedance' });
    } else if (what === 'power') {
      if (!ids.has(element)) return null;
      targets.push({ kind: 'power', id: element });
    } else return null;
  }

  return { els, omega, frequency, rms: String(data.amplitude ?? '').toLowerCase() === 'rms', targets };
}

const phaseText = (deg: number) => `${Number(deg.toFixed(2))}°`;

/** Turns the AI's JSON into an exact worked solution, or null if it cannot be trusted. */
export function solveACFromJson(raw: string): SolveResult | null {
  const data = readJson(raw);
  if (!data || data.ok === false) return null;
  try {
    const input = readCircuit(data);
    if (!input) return null;
    const res = analyseAC(input);

    // The circuit, with each source shown as a phasor
    const draw: DrawElement[] = input.els.map(e => ({
      ...e,
      label: e.type === 'V' || e.type === 'I' ? `${eng(e.value, e.type === 'V' ? 'V' : 'A')} ∠ ${phaseText(e.phase)}` : undefined,
    }));
    const diagrams: { title: string; svg: string }[] = [];
    const circuit = ladderSvg(draw);
    if (circuit) diagrams.push({ title: 'The circuit', svg: circuit });

    const result: SolveResult = {
      answer: res.answer,
      interpretation: res.plain,
      formula: acFormula,
      steps: res.steps,
      insight: res.check,
      circuit_type: 'AC Circuit Analysis',
    };
    return diagrams.length ? Object.assign(result, { diagrams }) : result;
  } catch (err) {
    console.warn('AC solve skipped:', err);
    return null;
  }
}

// A reading the program accepted is remembered for this visit, so asking the same question again
// answers instantly. A reading that failed is never kept.
const readings = new Map<string, string>();
const MAX_READINGS = 60;
const readingKey = (query: string) => query.trim().replace(/\s+/g, ' ').toLowerCase();

/** Reads the question with the AI, then solves it exactly. Never throws. */
export async function solveWithAC(query: string): Promise<SolveResult | null> {
  try {
    const key = readingKey(query);
    const known = readings.get(key);
    if (known) {
      const again = solveACFromJson(known);
      if (again) return again;
      readings.delete(key);
    }

    // 'ac' is a mode the server understands; the cast keeps this file working even if ask.ts has not listed it yet
    const raw = await askEnginuity(query, { mode: 'ac' } as any);
    const result = solveACFromJson(raw);
    if (result) {
      if (readings.size >= MAX_READINGS) readings.delete(readings.keys().next().value as string);
      readings.set(key, raw);
    }
    return result;
  } catch (err) {
    console.warn('AC solve skipped:', err);
    return null;
  }
}