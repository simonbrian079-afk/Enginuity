// src/lib/netlistSolve.ts
//
// Circuits with several branches, nodes or mixed series/parallel parts are not solved by guessing.
// The AI only READS the circuit into a netlist (which parts join which nodes). The numbers are then
// solved exactly by the program: the textbook series-parallel reduction first, nodal analysis for
// everything else. Anything it cannot read or solve returns null, and the question carries on to
// the AI tutor as before.

import { askEnginuity } from './ask';
import type { SolveResult } from './supabase';
import { parseNetlist, solveNetlist } from './netlist';
import { solveSeriesParallel } from './seriesParallel';
import { cacheKey, getCached, setCached } from './answerCache';

// Count the resistors a question mentions: values like "4.7 kΩ" or names like R3
function countResistors(t: string): number {
  const values = t.match(/\d\s*[kKMm]?\s*(?:Ω|ohms?)(?![A-Za-z])/g)?.length ?? 0;
  const names = new Set((t.match(/\bR\s*\d+\b/g) ?? []).map((s) => s.replace(/\s+/g, ''))).size;
  return Math.max(values, names);
}

const hasSource = (t: string) =>
  /\d\s*(?:[kKmM]?V|volts?|mA|µA|uA|A|amps?)(?![A-Za-z])/.test(t) || /\b(?:battery|source|supply|emf)\b/i.test(t);

// Things this engine does not do: AC, energy storage, equivalents of other kinds, optimisation
const NOT_DC_RESISTIVE =
  /\b(?:capacitors?|inductors?|impedance|phasor|hz|frequency|transient|thevenin|norton|maximum\s+power|transfer\s+function|time\s+constant)\b|[µu]F\b|\bnF\b|\bmH\b|[µu]H\b/i;

const NETWORK_WORDS =
  /\b(?:nodes?|nodal|mesh(?:es)?|loops?|bridge|wheatstone|junction|branch(?:es)?|kcl|kvl|kirchhoff|superposition|network|ladder)\b/i;

/** A circuit with a real network structure, which the simple series/parallel formulas would get wrong. */
export function looksLikeNetwork(query: string): boolean {
  if (/\[unclear/i.test(query) || NOT_DC_RESISTIVE.test(query)) return false;
  if (countResistors(query) < 2 || !hasSource(query)) return false;
  const mixed = /\bseries\b/i.test(query) && /\bparallel\b/i.test(query);
  return mixed || NETWORK_WORDS.test(query);
}

/** Any circuit with at least two resistors and a source: worth one exact attempt before the AI. */
export function looksLikeCircuit(query: string): boolean {
  if (/\[unclear/i.test(query) || NOT_DC_RESISTIVE.test(query)) return false;
  return countResistors(query) >= 2 && hasSource(query);
}

// Words that say how the parts are joined. If a circuit has several resistors and none of these,
// nobody can tell if they are in series, in parallel or something else, so we ask instead of guessing.
const CONNECTION_WORDS =
  /\b(?:series|parallel|nodes?|nodal|mesh(?:es)?|loops?|bridge|wheatstone|junction|branch(?:es)?|divider|across|between|connected|connects?|joined|feeds?|fed|network|ladder|ground|kcl|kvl)\b/i;

/** Several resistors and a source, but nothing says how they are connected. */
export function needsConnection(query: string): boolean {
  return looksLikeCircuit(query) && !CONNECTION_WORDS.test(query);
}

/** Solves a resistive circuit exactly. Returns null whenever it cannot, and never throws. */
export async function solveWithNetlist(query: string): Promise<SolveResult | null> {
  try {
    const key = cacheKey(query, 'netlist', false);
    let raw = getCached(key);
    const fromCache = !!raw;
    if (!raw) raw = await askEnginuity(query, { mode: 'netlist' });

    const net = parseNetlist(raw);
    if (!net) return null;

    // The textbook route first (combine resistors, then work back); nodal analysis for everything else
    const result = solveSeriesParallel(net) ?? solveNetlist(net);
    if (result && !fromCache) setCached(key, raw); // only netlists that parsed and solved are kept
    return result;
  } catch (err) {
    console.warn('Netlist solve skipped:', err);
    return null;
  }
}