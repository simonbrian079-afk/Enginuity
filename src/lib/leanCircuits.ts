// src/lib/leanCircuits.ts
//
// The everyday circuits, solved instantly and written in short numbered steps:
// Ohm's Law, resistors in series, resistors in parallel, the voltage divider, and power in a resistor.
//
// It only answers when the connection is STATED ("in series", "in parallel", "voltage divider")
// or there is a single resistor. If the wording is mixed, unclear or describes a network, it returns
// null and the question goes to the circuit reader (netlist) or the AI instead of being guessed.

import type { CircuitModel } from './circuitModel';
import type { SolveResult } from './supabase';

const trimZeros = (value: number): string => {
  const text = Number(value.toPrecision(12)).toString();
  return text.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
};

const num = (value: number): string => trimZeros(value);

const eng = (value: number, unit: string, threshold = 1): string => {
  const magnitude = Math.abs(value);
  const prefixes: [number, string][] = [
    [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'],
  ];
  const prefix = magnitude >= threshold
    ? prefixes.find(([scale]) => magnitude >= scale)?.[1] ?? ''
    : prefixes.find(([scale]) => magnitude >= scale * threshold)?.[1] ?? '';
  const scale = prefixes.find(([_, symbol]) => symbol === prefix)?.[0] ?? 1;
  return `${trimZeros(value / scale)} ${prefix}${unit}`;
};

const engGroup = (values: number[], unit: string, threshold = 1): string[] =>
  values.map((value) => eng(value, unit, threshold));

const NETWORK_WORDS =
  /\b(?:nodes?|nodal|mesh(?:es)?|loops?|bridge|wheatstone|junction|branch(?:es)?|kcl|kvl|kirchhoff|superposition|network|ladder)\b/i;

const done = (answer: string[], interpretation: string, formula: string[], steps: string[], type: string): SolveResult => ({
  answer: answer.join('  |  '),
  interpretation,
  formula: formula.join('    |    '),
  steps,
  insight: '',
  circuit_type: type,
});

type Res = { id: string; value: number };

/* ---------------- one resistor: Ohm's Law ---------------- */

function ohm(r: Res, V: number | null, I: number | null): SolveResult | null {
  if (V !== null && I === null) {
    const cur = V / r.value;
    const p = V * cur;
    return done(
      [`I = ${eng(cur, 'A')}`, `P = ${eng(p, 'W')}`],
      `A ${num(V)} V source across ${num(r.value)} Ω pushes ${eng(cur, 'A')} through the resistor, which uses ${eng(p, 'W')}.`,
      ['I = V / R', 'P = V × I'],
      [
        "Step 1: Current, from Ohm's Law.",
        `  I = V / R = ${num(V)} / ${num(r.value)} = ${num(cur)} A`,
        '',
        'Step 2: Power.',
        `  P = V × I = ${num(V)} × ${num(cur)} = ${num(p)} W`,
      ],
      "Ohm's Law"
    );
  }
  if (I !== null && V === null) {
    const v = I * r.value;
    const p = v * I;
    return done(
      [`V = ${eng(v, 'V', 1e-3)}`, `P = ${eng(p, 'W')}`],
      `${num(I)} A through ${num(r.value)} Ω gives a ${eng(v, 'V', 1e-3)} drop and uses ${eng(p, 'W')}.`,
      ['V = I × R', 'P = V × I'],
      [
        "Step 1: Voltage, from Ohm's Law.",
        `  V = I × R = ${num(I)} × ${num(r.value)} = ${num(v)} V`,
        '',
        'Step 2: Power.',
        `  P = V × I = ${num(v)} × ${num(I)} = ${num(p)} W`,
      ],
      "Ohm's Law"
    );
  }
  return null;
}

function ohmResistance(V: number, I: number): SolveResult | null {
  if (I === 0) return null;
  const r = V / I;
  const p = V * I;
  return done(
    [`R = ${eng(r, 'Ω', 1e-3)}`, `P = ${eng(p, 'W')}`],
    `The load draws ${eng(I, 'A')} from ${num(V)} V, so it looks like ${eng(r, 'Ω', 1e-3)} and uses ${eng(p, 'W')}.`,
    ['R = V / I', 'P = V × I'],
    [
      "Step 1: Resistance, from Ohm's Law.",
      `  R = V / I = ${num(V)} / ${num(I)} = ${num(r)} Ω`,
      '',
      'Step 2: Power.',
      `  P = V × I = ${num(V)} × ${num(I)} = ${num(p)} W`,
    ],
    "Ohm's Law"
  );
}

/* ---------------- power given, find current and voltage ---------------- */

function powerInResistor(r: Res, P: number): SolveResult | null {
  if (P <= 0) return null;
  const cur = Math.sqrt(P / r.value);
  const v = cur * r.value;
  return done(
    [`I = ${eng(cur, 'A')}`, `V = ${eng(v, 'V', 1e-3)}`],
    `To use ${eng(P, 'W')} in ${num(r.value)} Ω, ${eng(cur, 'A')} must flow, which puts ${eng(v, 'V', 1e-3)} across the resistor.`,
    ['P = I² × R', 'V = I × R'],
    [
      'Step 1: Current, from P = I² × R.',
      `  I = √(P / R) = √(${num(P)} / ${num(r.value)}) = ${num(cur)} A`,
      '',
      "Step 2: Voltage, from Ohm's Law.",
      `  V = I × R = ${num(cur)} × ${num(r.value)} = ${num(v)} V`,
    ],
    'Power'
  );
}

/* ---------------- resistors in series ---------------- */

function seriesSolve(R: Res[], V: number | null, wantPower: boolean): SolveResult {
  const Rt = R.reduce((s, r) => s + r.value, 0);
  const steps: string[] = [
    'Step 1: Total resistance. Resistors in series add.',
    `  R_total = ${R.map((r) => num(r.value)).join(' + ')} = ${num(Rt)} Ω`,
  ];
  const answer = [`R_total = ${eng(Rt, 'Ω', 1e-3)}`];
  const formula = ['R_total = R1 + R2 + R3'];

  if (V === null) {
    return done(answer, `In series the resistances simply add, so the total is ${eng(Rt, 'Ω', 1e-3)}.`, formula, steps, 'Series');
  }

  const cur = V / Rt;
  const drops = R.map((r) => ({ id: r.id, r: r.value, v: cur * r.value }));
  const sumV = drops.reduce((s, d) => s + d.v, 0);

  steps.push(
    '',
    "Step 2: Current. The same current flows through every resistor (Ohm's Law).",
    `  I = V / R_total = ${num(V)} / ${num(Rt)} = ${num(cur)} A`,
    '',
    'Step 3: Voltage across each resistor, V = I × R.',
    ...drops.map((d) => `  V_${d.id} = ${num(cur)} × ${num(d.r)} = ${num(d.v)} V`),
    '',
    `Check: ${drops.map((d) => num(d.v)).join(' + ')} = ${num(sumV)} V, the source voltage.`
  );
  const dropText = engGroup(drops.map((d) => d.v), 'V', 1e-3);
  answer.push(`I = ${eng(cur, 'A')}`, ...drops.map((d, k) => `V_${d.id} = ${dropText[k]}`));
  formula.push('I = V / R_total', 'V_R = I × R');

  if (wantPower) {
    const p = V * cur;
    steps.push('', 'Step 4: Power.', `  P_total = V × I = ${num(V)} × ${num(cur)} = ${num(p)} W`);
    answer.push(`P_total = ${eng(p, 'W')}`);
    formula.push('P = V × I');
  }

  return done(
    answer,
    `The same ${eng(cur, 'A')} flows through every resistor, and the ${num(V)} V is shared out in proportion to resistance, so the largest resistor takes the biggest share.`,
    formula,
    steps,
    'Series'
  );
}

/* ---------------- resistors in parallel ---------------- */

function parallelSolve(R: Res[], V: number | null, wantPower: boolean): SolveResult {
  const inv = R.reduce((s, r) => s + 1 / r.value, 0);
  const Rt = 1 / inv;
  const steps: string[] = [
    'Step 1: Equivalent resistance. In parallel, the reciprocals add.',
    `  1 / R_total = ${R.map((r) => `1/${num(r.value)}`).join(' + ')} = ${num(inv)}`,
    `  R_total = 1 / ${num(inv)} = ${num(Rt)} Ω`,
  ];
  const answer = [`R_total = ${eng(Rt, 'Ω', 1e-3)}`];
  const formula = ['1 / R_total = 1/R1 + 1/R2'];
  const smallest = Math.min(...R.map((r) => r.value));

  if (V === null) {
    return done(
      answer,
      `The total resistance is ${eng(Rt, 'Ω', 1e-3)}, which is always smaller than the smallest resistor (${num(smallest)} Ω).`,
      formula,
      steps,
      'Parallel'
    );
  }

  const total = V / Rt;
  const branches = R.map((r) => ({ id: r.id, r: r.value, i: V / r.value }));
  const sumI = branches.reduce((s, b) => s + b.i, 0);

  steps.push(
    '',
    "Step 2: Total current (Ohm's Law).",
    `  I_total = V / R_total = ${num(V)} / ${num(Rt)} = ${num(total)} A`,
    '',
    'Step 3: Every branch has the full source voltage, so the current in each is I = V / R.',
    ...branches.map((b) => `  I_${b.id} = ${num(V)} / ${num(b.r)} = ${num(b.i)} A`),
    '',
    `Check: ${branches.map((b) => num(b.i)).join(' + ')} = ${num(sumI)} A, the total current.`
  );
  const branchText = engGroup([total, ...branches.map((b) => b.i)], 'A');
  answer.push(`I_total = ${branchText[0]}`, ...branches.map((b, k) => `I_${b.id} = ${branchText[k + 1]}`));
  formula.push('I = V / R');

  if (wantPower) {
    const p = V * total;
    steps.push('', 'Step 4: Power.', `  P_total = V × I_total = ${num(V)} × ${num(total)} = ${num(p)} W`);
    answer.push(`P_total = ${eng(p, 'W')}`);
    formula.push('P = V × I');
  }

  return done(
    answer,
    `Every branch sits at ${num(V)} V, so the smaller resistor carries the larger current, and the total resistance is below the smallest resistor.`,
    formula,
    steps,
    'Parallel'
  );
}

/* ---------------- voltage divider ---------------- */

function dividerSolve(r1: Res, r2: Res, Vin: number, outputIsR1: boolean): SolveResult {
  const Rt = r1.value + r2.value;
  const out = outputIsR1 ? r1 : r2;
  const vout = (Vin * out.value) / Rt;
  const pct = (vout / Vin) * 100;
  return done(
    [`V_out = ${eng(vout, 'V', 1e-3)}`],
    `${out.id} takes ${num(pct)}% of the input voltage, because it is ${num(pct)}% of the total resistance.`,
    ['V_out = V_in × R_out / (R1 + R2)'],
    [
      'Step 1: Total resistance. The two resistors are in series.',
      `  R_total = ${num(r1.value)} + ${num(r2.value)} = ${num(Rt)} Ω`,
      '',
      `Step 2: Voltage divider rule, with the output taken across ${out.id}.`,
      `  V_out = V_in × ${out.id} / R_total = ${num(Vin)} × ${num(out.value)} / ${num(Rt)} = ${num(vout)} V`,
    ],
    'Voltage Divider'
  );
}

/* ---------------- entry point ---------------- */

export function solveBasicCircuit(model: CircuitModel): SolveResult | null {
  const q = model.rawQuery ?? '';
  const comps = model.components;

  if (/\[unclear/i.test(q) || NETWORK_WORDS.test(q)) return null;
  if (comps.some((c) => c.type === 'capacitor' || c.type === 'inductor' || c.type === 'unknown')) return null;

  // The same name twice (R1 and R1) means values from different circuits were mixed together
  const ids = comps.map((c) => c.id);
  if (new Set(ids).size !== ids.length) return null;

  const R: Res[] = comps.filter((c) => c.type === 'resistor').map((c) => ({ id: c.id, value: c.value }));
  const vs = comps.filter((c) => c.type === 'voltage_source');
  const cs = comps.filter((c) => c.type === 'current_source');
  if (vs.length > 1 || cs.length > 1) return null;
  const V = vs[0]?.value ?? null;
  const I = cs[0]?.value ?? null;

  const series = /\bseries\b/i.test(q);
  const parallel = /\bparallel\b/i.test(q);
  if (series && parallel) return null; // a mixed circuit: needs the circuit reader
  const wantPower = /\b(?:power|watts?|dissipat\w*)\b/i.test(q);

  if (R.length === 0) return V !== null && I !== null ? ohmResistance(V, I) : null;

  if (R.length === 1) {
    if (V === null && I === null) {
      const pm = q.match(/(\d+\.?\d*)\s*(mW|kW|W|watts?)\b/i);
      if (!pm) return null;
      const unit = pm[2].toLowerCase();
      const P = parseFloat(pm[1]) * (unit === 'kw' ? 1e3 : unit === 'mw' ? 1e-3 : 1);
      return powerInResistor(R[0], P);
    }
    return ohm(R[0], V, I);
  }

  // Two or more resistors: only when the connection is stated, and only with a voltage source or none
  if (I !== null) return null;
  const isDivider = /\bdivider\b/i.test(q) && R.length === 2 && V !== null && !parallel;
  if (isDivider) {
    const r1 = R.find((r) => r.id === 'R1') ?? R[0];
    const r2 = R.find((r) => r.id === 'R2') ?? R[1];
    const outputIsR1 = /across\s+R1\b/i.test(q) && !/across\s+R2\b/i.test(q);
    return dividerSolve(r1, r2, V!, outputIsR1);
  }
  if (series) return seriesSolve(R, V, wantPower);
  if (parallel) return parallelSolve(R, V, wantPower);
  return null;
}