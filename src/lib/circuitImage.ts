// src/lib/circuitImage.ts
//
// Reads a picture of a circuit into a circuit model. The AI only READS the diagram into a netlist
// (which parts join which nodes, with their values); the program then solves it exactly.
// Nothing is guessed: a part that cannot be read is reported, and the circuit is not solved
// until the student has seen what was read and corrected it.

import { askEnginuity, type ImageInput } from './ask';
import { solveDCFromJson } from './dcSolve';
import type { CircuitModel, Component } from './circuitModel';
import type { PipelineResult } from './pipeline';
import { OHM, fmtSI } from './labSolver';
import type { Part, Wire } from './labSolver';

export interface ReadElement {
  id: string;
  type: 'R' | 'V' | 'I';
  n1: string;
  n2: string;
  value: number;
  certain: boolean; // false when the value was read with doubt, so the student is asked to check it
}

export interface CircuitReading {
  kind: 'dc' | 'other'; // "other": capacitors, inductors, AC, diodes... which the exact DC solver does not cover
  reason: string;
  ground: string;
  elements: ReadElement[];
  targets: unknown[];
  question: string;
  unclear: string[]; // things in the picture that could not be read
}

const NAME = /^[A-Za-z0-9_]{1,12}$/;

export const unitOfElement = (t: ReadElement['type']) => (t === 'R' ? OHM : t === 'V' ? 'V' : 'A');

export function parseCircuitReading(raw: string): CircuitReading {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  let data: any = null;
  if (start >= 0 && end > start) {
    try { data = JSON.parse(raw.slice(start, end + 1)); } catch { data = null; }
  }
  if (!data) throw new Error('The reply could not be understood. Try a sharper, straight-on picture.');
  if (data.ok === false) {
    throw new Error(typeof data.reason === 'string' && data.reason ? data.reason : 'No circuit was found in that picture.');
  }

  const unclear: string[] = (Array.isArray(data.unclear) ? data.unclear : [])
    .map((u: unknown) => String(u ?? '').trim())
    .filter(Boolean)
    .slice(0, 6);

  const elements: ReadElement[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(data.elements) ? data.elements.slice(0, 40) : []) {
    const type = String(x?.type ?? '').toUpperCase();
    const id = String(x?.id ?? '').trim();
    const n1 = String(x?.n1 ?? '').trim();
    const n2 = String(x?.n2 ?? '').trim();
    const value = Number(x?.value);
    const ok =
      (type === 'R' || type === 'V' || type === 'I') &&
      NAME.test(id) && !seen.has(id) && NAME.test(n1) && NAME.test(n2) && n1 !== n2 &&
      Number.isFinite(value) && !(type === 'R' && value <= 0);
    if (!ok) {
      // Never drop a part silently: a missing part would give a wrong answer
      unclear.push(`${id || 'A part'} could not be read reliably.`);
      continue;
    }
    seen.add(id);
    elements.push({ id, type: type as ReadElement['type'], n1, n2, value, certain: x?.certain !== false });
  }

  // The solver uses node 0 as ground
  let ground = String(data.ground ?? '0').trim() || '0';
  const nodes = new Set(elements.flatMap((e) => [e.n1, e.n2]));
  if (ground !== '0' && NAME.test(ground) && nodes.has(ground) && !nodes.has('0')) {
    for (const e of elements) {
      if (e.n1 === ground) e.n1 = '0';
      if (e.n2 === ground) e.n2 = '0';
    }
    ground = '0';
  }

  return {
    kind: data.kind === 'other' ? 'other' : 'dc',
    reason: String(data.reason ?? '').trim(),
    ground,
    elements,
    targets: Array.isArray(data.targets) ? data.targets : [],
    question: String(data.question ?? '').trim().slice(0, 600),
    unclear: [...new Set(unclear)],
  };
}

export async function readCircuitImage(images: ImageInput[], note = ''): Promise<CircuitReading> {
  const raw = await askEnginuity(
    note ? `Read the circuit in this picture. The student's note: ${note}` : 'Read the circuit in this picture.',
    { mode: 'diagram', images }
  );
  return parseCircuitReading(raw);
}

export function readingToJson(r: CircuitReading): string {
  return JSON.stringify({
    ok: true,
    ground: r.ground,
    elements: r.elements.map(({ id, type, n1, n2, value }) => ({ id, type, n1, n2, value })),
    targets: r.targets,
  });
}

function modelFromReading(r: CircuitReading): CircuitModel {
  const nodeIds = [...new Set(r.elements.flatMap((e) => [e.n1, e.n2]))];
  const components: Component[] = r.elements.map((e) => ({
    id: e.id,
    type: e.type === 'R' ? 'resistor' : e.type === 'V' ? 'voltage_source' : 'current_source',
    value: e.value,
    unit: unitOfElement(e.type),
    label: fmtSI(e.value, unitOfElement(e.type)),
  }));
  const certain = r.elements.length ? r.elements.filter((e) => e.certain).length / r.elements.length : 0;
  return {
    id: Math.random().toString(36).slice(2, 8),
    circuitType: 'unknown',
    configuration: 'unknown',
    components,
    sourceVoltage: r.elements.find((e) => e.type === 'V')?.value ?? null,
    sourceCurrent: r.elements.find((e) => e.type === 'I')?.value ?? null,
    frequency: null,
    domain: 'DC',
    rawQuery: r.question || '[circuit picture]',
    confidence: Math.min(0.95, 0.5 + certain * 0.45),
    source: 'image',
    parseError: null,
    graph: {
      nodes: nodeIds.map((id) => ({ id, isGround: id === '0' })),
      connections: r.elements.map((e) => ({ componentId: e.id, from: e.n1, to: e.n2 })),
      topologyKnown: true,
      validationErrors: [],
    },
  };
}

/** Solves a reading exactly. Returns null when the circuit cannot be solved. */
export function solveReading(r: CircuitReading): PipelineResult | null {
  const solution = solveDCFromJson(readingToJson(r));
  return solution ? { model: modelFromReading(r), solution } : null;
}

/**
 * Turns a confirmed reading into parts and wires for Circuit Studio.
 * Parts are laid out on a tidy grid; every terminal of a node is wired back to that node's first terminal,
 * and the ground node gets a ground symbol. The wiring is exact; the layout is only a starting point to drag around.
 */
export function readingToStudioDoc(r: CircuitReading): { parts: Part[]; wires: Wire[] } {
  const COLS = 6;
  const DX = 6;
  const X0 = 7;
  const Y0 = 7;
  const DY = r.elements.length > 18 ? 4 : 6;
  const parts: Part[] = [];
  const wires: Wire[] = [];
  const ends = new Map<string, string[]>();
  const join = (node: string, terminal: string) => {
    const list = ends.get(node);
    if (list) list.push(terminal); else ends.set(node, [terminal]);
  };

  r.elements.forEach((e, i) => {
    parts.push({
      id: e.id, kind: e.type, name: e.id,
      x: X0 + (i % COLS) * DX, y: Y0 + Math.floor(i / COLS) * DY, rot: 1, value: e.value,
      ...(e.type === 'R' ? {} : { src: 'dc' as const }),
    } as Part);
    join(e.n1, e.id + '.a');
    join(e.n2, e.id + '.b');
  });

  const ground = ends.has(r.ground) ? r.ground : (ends.keys().next().value as string | undefined);
  if (ground !== undefined) {
    parts.push({ id: 'G1', kind: 'GND', name: 'GND', x: 4, y: 24, rot: 0, value: 0 } as Part);
    for (const t of ends.get(ground) ?? []) wires.push({ id: t + '~G1.a', a: t, b: 'G1.a' });
  }
  for (const [node, list] of ends) {
    if (node === ground) continue;
    for (let k = 1; k < list.length; k++) wires.push({ id: list[0] + '~' + list[k], a: list[0], b: list[k] });
  }
  return { parts, wires };
}

export function describeTarget(t: any): string {
  const what = String(t?.what ?? '').toLowerCase();
  const el = t?.element ? String(t.element) : '';
  if (what === 'resistance') return 'The equivalent resistance seen by the source';
  if (what === 'current') return `The current through ${el}`;
  if (what === 'power') return `The power in ${el}`;
  if (what === 'voltage') return el ? `The voltage across ${el}` : `The voltage from ${t?.from} to ${t?.to}`;
  return 'Something else';
}
