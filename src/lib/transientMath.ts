// src/lib/transientMath.ts
//
// Exact first-order circuits: one capacitor or one inductor, resistors, constant sources and switches that change
// at t = 0 (charging, discharging, step response). The AI only READS the circuit (see transientSolve.ts).
//
// The method is the standard three-value method, and every value is computed by solveDC (Theorems.ts):
//   1. initial value   the capacitor voltage / inductor current cannot jump, so it is the same just after t = 0
//                      as just before (given, or found from the steady state before the switch changes)
//   2. final value     long after t = 0 the capacitor is an open circuit and the inductor a short circuit
//   3. time constant   tau = R_th C   or   tau = L / R_th, with R_th seen by the storage element
//   then any variable y of the circuit follows   y(t) = y(inf) + (y(0+) - y(inf)) e^(-t/tau)
//
// The check is a different method: the circuit is stepped forward in time (trapezoidal rule) and compared with the formula.

import { eng, solveDC, type Element } from './Theorems';
import { texNum } from './acMath';
import { Working, eq, nodalWork, reduceResistance, texQty, bare, deactivate, vAt, near, type Item } from './dcMath';

export type TType = 'R' | 'V' | 'I' | 'C' | 'L' | 'S';
export interface TElement {
  type: TType; id: string; a: string; b: string; value: number;
  closedBefore?: boolean; closedAfter?: boolean; // switches: state just before t = 0 and from t = 0 on
  initial?: number | 'steady'; // the storage element: starting voltage / current, or 'steady' (from the circuit before t = 0)
}
export type TTarget =
  | { kind: 'variable'; id: string; quantity: 'voltage' | 'current'; at?: number }
  | { kind: 'tau' }
  | { kind: 'time_to'; id: string; quantity: 'voltage' | 'current'; value: number };
export interface TransientInput { els: TElement[]; targets: TTarget[] }
export interface TGraph { type: 'rc_charging'; label: string; data: { t: number; value: number }[]; xLabel: string; yLabel: string; unit: string }
export interface TransientResult { answer: string; steps: string[]; plain: string; check: string; graph: TGraph }

type Solution = ReturnType<typeof solveDC>;

// The circuit with the switches in their states before t = 0 or from t = 0 on. The storage element is left out.
function base(els: TElement[], phase: 'before' | 'after'): Element[] {
  return els.flatMap<Element>(e => {
    if (e.type === 'R' || e.type === 'V' || e.type === 'I') return [{ type: e.type, id: e.id, a: e.a, b: e.b, value: e.value } as Element];
    if (e.type === 'S') return (phase === 'before' ? e.closedBefore : e.closedAfter) ? [{ type: 'V', id: e.id, a: e.a, b: e.b, value: 0 }] : [];
    return [];
  });
}

// Any variable of the circuit, in the circuit as it is just after t = 0 ('zero') or long after ('inf')
function quantity(e: TElement, kind: 'voltage' | 'current', phase: 'zero' | 'inf', sol: Solution, x0: number): number {
  if (kind === 'voltage') return vAt(sol, e.a) - vAt(sol, e.b);
  switch (e.type) {
    case 'R': return (vAt(sol, e.a) - vAt(sol, e.b)) / e.value;
    case 'V': return sol.iV[e.id];
    case 'I': return e.value;
    case 'S': return e.closedAfter ? sol.iV[e.id] : 0;
    case 'C': return phase === 'zero' ? sol.iV[e.id] : 0;
    case 'L': return phase === 'zero' ? x0 : sol.iV[e.id];
  }
}

const unitOf = (kind: 'voltage' | 'current') => (kind === 'voltage' ? 'V' : 'A');
const letter = (kind: 'voltage' | 'current') => (kind === 'voltage' ? 'v' : 'i');
const at = (y0: number, yInf: number, tau: number, t: number) => yInf + (y0 - yInf) * Math.exp(-t / tau);

// The formula for y(t), with its numbers, written in LaTeX
function texFormula(y0: number, yInf: number, tau: number, unit: string): string {
  const exp = `e^{-t/(${texQty(tau, 's')})}`;
  const u = `\\ \\text{${unit}}`;
  if (near(y0, 0) && near(yInf, 0)) return `0${u}`;
  if (near(yInf, 0)) return `${texNum(y0)}${exp}${u}`;
  if (near(y0, 0)) return `${texNum(yInf)}\\left(1 - ${exp}\\right)${u}`;
  const d = y0 - yInf;
  return `${texNum(yInf)} ${d < 0 ? '-' : '+'} ${texNum(Math.abs(d))}${exp}${u}`;
}
// the same, as plain text for the answer line
function plainFormula(y0: number, yInf: number, tau: number, unit: string): string {
  const exp = `e^(−t/${eng(tau, 's')})`;
  if (near(y0, 0) && near(yInf, 0)) return `0 ${unit}`;
  if (near(yInf, 0)) return `${eng(y0, unit)} × ${exp}`;
  if (near(y0, 0)) return `${eng(yInf, unit)} × (1 − ${exp})`;
  const d = y0 - yInf;
  return `${eng(yInf, unit)} ${d < 0 ? '−' : '+'} ${eng(Math.abs(d), unit)} × ${exp}`;
}

/* ------------------------------------------------------------------ */
/* The check: step the circuit forward in time and compare             */
/* ------------------------------------------------------------------ */

// Trapezoidal rule: the capacitor or inductor becomes a resistor plus a source for each small time step.
function simulate(
  els: TElement[], storage: TElement, tau: number, x0: number, zero: Solution,
  target: { el: TElement; kind: 'voltage' | 'current' }, times: number[]
): number[] {
  const after = base(els, 'after');
  const dt = tau / 500;
  const isC = storage.type === 'C';
  const g = isC ? (2 * storage.value) / dt : dt / (2 * storage.value); // conductance of the companion resistor
  // state carried from step to step
  let vPrev = isC ? x0 : vAt(zero, storage.a) - vAt(zero, storage.b);
  let iPrev = isC ? zero.iV[storage.id] : x0;
  const wanted = new Map(times.map(t => [Math.round(t / dt), 0]));
  const last = Math.max(...wanted.keys());

  for (let n = 1; n <= last; n++) {
    const ieq = isC ? g * vPrev + iPrev : iPrev + g * vPrev;
    const companion: Element[] = isC
      ? [{ type: 'R', id: '__g', a: storage.a, b: storage.b, value: 1 / g }, { type: 'I', id: '__i', a: storage.b, b: storage.a, value: ieq }]
      : [{ type: 'R', id: '__g', a: storage.a, b: storage.b, value: 1 / g }, { type: 'I', id: '__i', a: storage.a, b: storage.b, value: ieq }];
    const sol = solveDC([...after, ...companion]);
    const v = vAt(sol, storage.a) - vAt(sol, storage.b);
    const i = isC ? g * v - ieq : g * v + ieq; // current a -> b through the storage element
    if (wanted.has(n)) {
      const e = target.el;
      let y: number;
      if (target.kind === 'voltage') y = vAt(sol, e.a) - vAt(sol, e.b);
      else if (e.id === storage.id) y = i;
      else if (e.type === 'R') y = (vAt(sol, e.a) - vAt(sol, e.b)) / e.value;
      else if (e.type === 'V') y = sol.iV[e.id];
      else if (e.type === 'S') y = e.closedAfter ? sol.iV[e.id] : 0;
      else y = e.value;
      wanted.set(n, y);
    }
    vPrev = v;
    iPrev = i;
  }
  return times.map(t => wanted.get(Math.round(t / dt)) as number);
}

/* ------------------------------------------------------------------ */
/* The whole analysis                                                  */
/* ------------------------------------------------------------------ */

export function analyseTransient(input: TransientInput): TransientResult {
  const { els } = input;
  const storages = els.filter(e => e.type === 'C' || e.type === 'L');
  if (storages.length !== 1) throw new Error('A first-order circuit has exactly one capacitor or inductor.');
  const storage = storages[0];
  const isC = storage.type === 'C';
  const byId = new Map(els.map(e => [e.id, e]));
  const sName = isC ? `v_{${storage.id}}` : `i_{${storage.id}}`;
  const sKind: 'voltage' | 'current' = isC ? 'voltage' : 'current';
  const sUnit = unitOf(sKind);
  const what = isC ? 'capacitor' : 'inductor';

  const wk = new Working();

  // ---- 1. the value just before t = 0 ----
  let x0: number;
  const first: Item[] = [];
  if (typeof storage.initial === 'number') {
    x0 = storage.initial;
    first.push(`The ${isC ? 'voltage across' : 'current through'} ${storage.id} at the start is given:`, eq(`${sName}(0^{-}) = ${texQty(x0, sUnit)}`));
  } else {
    const before = base(els, 'before');
    const beforeEls: Element[] = isC ? before : [...before, { type: 'V', id: storage.id, a: storage.a, b: storage.b, value: 0 }];
    const sb = solveDC(beforeEls);
    x0 = isC ? vAt(sb, storage.a) - vAt(sb, storage.b) : sb.iV[storage.id];
    first.push(
      `Just before t = 0 the circuit has been connected for a long time, so it is in steady state: the ${what} acts like ${isC ? 'an open circuit' : 'a short circuit'}, and the switches are in their states before t = 0.`,
      ...nodalWork(beforeEls, sb),
      eq(isC ? `${sName}(0^{-}) = V_{${storage.a}} - V_{${storage.b}} = ${texQty(x0, sUnit)}` : `${sName}(0^{-}) = ${texQty(x0, sUnit)}`)
    );
  }
  wk.step(typeof storage.initial === 'number' ? 'Start from the given initial value.' : 'Find the starting value from the steady state before t = 0.', first);

  // ---- 2. just after t = 0 ----
  const afterEls = base(els, 'after');
  const zeroEls: Element[] = [...afterEls, isC
    ? { type: 'V', id: storage.id, a: storage.a, b: storage.b, value: x0 }
    : { type: 'I', id: storage.id, a: storage.a, b: storage.b, value: x0 }];
  const zero = solveDC(zeroEls);

  const targets = input.targets.length ? input.targets : [{ kind: 'variable', id: storage.id, quantity: sKind } as TTarget, { kind: 'tau' } as TTarget];
  const needsOthers = targets.some(t => (t.kind === 'variable' || t.kind === 'time_to') && (t.id !== storage.id || t.quantity !== sKind));
  const second: Item[] = [
    `${isC ? 'A capacitor' : 'An inductor'} cannot change its ${isC ? 'voltage' : 'current'} instantly, so right after t = 0 it still has the same value:`,
    eq(`${sName}(0^{+}) = ${sName}(0^{-}) = ${texQty(x0, sUnit)}`),
  ];
  if (needsOthers) {
    second.push(
      isC ? `For the other quantities, ${storage.id} acts like a ${texPlainV(x0)} source at that moment, and the circuit is solved:` : `For the other quantities, ${storage.id} acts like a ${texPlainA(x0)} current source at that moment, and the circuit is solved:`,
      ...nodalWork(zeroEls, zero)
    );
  }
  wk.step('Values just after t = 0.', second);

  // ---- 3. long after t = 0 ----
  const infEls: Element[] = isC ? afterEls : [...afterEls, { type: 'V', id: storage.id, a: storage.a, b: storage.b, value: 0 }];
  const inf = solveDC(infEls);
  wk.step('Values long after t = 0.', [
    `Everything is steady again: the ${what} acts like ${isC ? 'an open circuit' : 'a short circuit'}, so the circuit is solved with the switches as they are after t = 0.`,
    ...nodalWork(infEls, inf),
  ]);

  // ---- 4. time constant ----
  const port = { p: storage.a, n: storage.b };
  const dead = deactivate(afterEls);
  const tsol = solveDC([...dead, { type: 'I', id: '__t', a: port.n, b: port.p, value: 1 }]);
  const rth = vAt(tsol, port.p) - vAt(tsol, port.n);
  if (!(rth > 0) || !isFinite(rth)) throw new Error('The resistance seen by the storage element is zero or not defined.');
  const red = reduceResistance(dead, port);
  const tau = isC ? rth * storage.value : storage.value / rth;
  const fourth: Item[] = [
    `Look into the circuit from the terminals of ${storage.id}, with ${storage.id} taken away and every source switched off (voltage sources become short circuits, current sources become open circuits), with the switches as they are after t = 0.`,
  ];
  if (red && near(red.r, rth)) fourth.push(...red.lines);
  else fourth.push('This is not a simple series-parallel combination, so a 1 A test current is pushed in and the voltage across the terminals gives the resistance directly.');
  fourth.push(
    eq(`R_{th} = ${texQty(rth, 'Ω')}`),
    eq(isC ? `\\tau = R_{th}C = (${texNum(rth)}\\ \\Omega)(${texNum(storage.value)}\\ \\text{F}) = ${texQty(tau, 's')}` : `\\tau = \\frac{L}{R_{th}} = \\frac{${texNum(storage.value)}\\ \\text{H}}{${texNum(rth)}\\ \\Omega} = ${texQty(tau, 's')}`)
  );
  wk.step('Find the time constant.', fourth);

  // ---- 5. what was asked ----
  const parts: { name: string; value: string }[] = [];
  const detail: Item[] = [];
  let primary: { el: TElement; kind: 'voltage' | 'current' } = { el: storage, kind: sKind };
  let primarySet = false;
  let timeTo: string | null = null;
  let valueAtTau = 0;

  const y = (el: TElement, kind: 'voltage' | 'current') => ({
    y0: quantity(el, kind, 'zero', zero, x0),
    yInf: quantity(el, kind, 'inf', inf, x0),
  });

  // The general formula is explained once, and each variable's own numbers are written out once
  const written = new Set<string>();
  const rowsDone = new Set<string>();
  let explained = false;
  const introduce = (el: TElement, kind: 'voltage' | 'current', y0: number, yInf: number, unit: string, tex: string) => {
    const key = `${el.id}|${kind}`;
    if (written.has(key)) return;
    written.add(key);
    const where = `the ${kind} ${kind === 'voltage' ? 'across' : 'through'} ${el.id}`;
    detail.push(
      explained
        ? `For ${where}:`
        : `Every quantity in a first-order circuit follows y(t) = y(∞) + (y(0⁺) − y(∞)) e^(−t/τ). For ${where}, with t in seconds:`,
      eq(`${tex}(0^{+}) = ${texQty(y0, unit)},\\qquad ${tex}(\\infty) = ${texQty(yInf, unit)}`),
      eq(`${tex}(t) = ${tex}(\\infty) + \\left[${tex}(0^{+}) - ${tex}(\\infty)\\right]e^{-t/\\tau} = ${texFormula(y0, yInf, tau, unit)}`)
    );
    explained = true;
  };

  for (const t of targets) {
    if (t.kind === 'tau') {
      if (!rowsDone.has('tau')) {
        rowsDone.add('tau');
        detail.push('The time constant was found in step 4:', eq(`\\tau = ${texQty(tau, 's')}`));
        parts.push({ name: 'τ', value: eng(tau, 's') });
      }
      continue;
    }
    const el = byId.get(t.id);
    if (!el) throw new Error(`Element ${t.id} not found.`);
    const kind = t.quantity;
    const unit = unitOf(kind);
    const { y0, yInf } = y(el, kind);
    const name = `${letter(kind)}_${el.id}`;
    const tex = `${letter(kind)}_{${el.id}}`;
    if (!primarySet) { primary = { el, kind }; primarySet = true; }
    introduce(el, kind, y0, yInf, unit, tex);

    if (t.kind === 'variable' && t.at === undefined) {
      const key = `${el.id}|${kind}`;
      if (!rowsDone.has(key)) {
        rowsDone.add(key);
        parts.push({ name: `${name}(0+)`, value: eng(y0, unit) });
        parts.push({ name: `${name}(∞)`, value: eng(yInf, unit) });
        parts.push({ name: `${name}(t)`, value: plainFormula(y0, yInf, tau, unit) });
      }
    } else if (t.kind === 'variable' && t.at !== undefined) {
      const v = at(y0, yInf, tau, t.at);
      detail.push(
        `At t = ${eng(t.at, 's')}:`,
        eq(`${tex}(${texQty(t.at, 's')}) = ${bare(yInf)} + ${bare(y0 - yInf)}e^{-${texNum(t.at)}/${texNum(tau)}} = ${texQty(v, unit)}`)
      );
      parts.push({ name: `${name}(${eng(t.at, 's')})`, value: eng(v, unit) });
    } else if (t.kind === 'time_to') {
      const ratio = (t.value - yInf) / (y0 - yInf);
      if (!(ratio > 0 && ratio <= 1)) throw new Error(`${el.id} never reaches that value: it only moves between ${eng(y0, unit)} and ${eng(yInf, unit)}.`);
      const time = -tau * Math.log(ratio);
      detail.push(
        `Time for the ${kind} ${kind === 'voltage' ? 'across' : 'through'} ${el.id} to reach ${eng(t.value, unit)}: solve y(t) = y(∞) + (y(0⁺) − y(∞)) e^(−t/τ) for t:`,
        eq(`t = -\\tau\\ln\\frac{${tex}(t) - ${tex}(\\infty)}{${tex}(0^{+}) - ${tex}(\\infty)} = -(${texNum(tau)})\\ln\\frac{${texNum(t.value)} - ${bare(yInf)}}{${bare(y0)} - ${bare(yInf)}} = ${texQty(time, 's')}`)
      );
      parts.push({ name: `t_${el.id}`, value: eng(time, 's') });
      timeTo = `It takes ${eng(time, 's')} for ${name} to reach ${eng(t.value, unit)}.`;
    }
  }
  wk.step('Find what the question asks for.', detail);
  wk.close(`Therefore, ${parts.map(p => `${p.name} = ${p.value}`).join(', ')}.`);

  // ---- the plain words ----
  const { y0, yInf } = y(primary.el, primary.kind);
  const pUnit = unitOf(primary.kind);
  const pName = `${letter(primary.kind)}_${primary.el.id}`;
  const label = `The ${primary.kind} ${primary.kind === 'voltage' ? 'across' : 'through'} ${primary.el.id}`;
  valueAtTau = at(y0, yInf, tau, tau);
  const sentences: string[] = [];
  sentences.push(
    near(y0, yInf)
      ? `${label} stays at ${eng(y0, pUnit)}.`
      : `${label} starts at ${eng(y0, pUnit)} and ${yInf > y0 ? 'rises' : 'falls'} toward ${eng(yInf, pUnit)}.`
  );
  sentences.push(`The ${what} cannot change its ${isC ? 'voltage' : 'current'} instantly, which is why the circuit settles gradually instead of jumping.`);
  sentences.push(
    `The time constant is τ = ${isC ? 'R_th C' : 'L / R_th'} = ${eng(tau, 's')}. After one time constant ${near(y0, yInf) ? 'nothing changes' : `it has covered 63.2% of the change and reached ${eng(valueAtTau, pUnit)}`}, and after 5τ = ${eng(5 * tau, 's')} it is within 1% of its final value.`
  );
  if (timeTo) sentences.push(timeTo);

  // ---- the check: a different method ----
  let check = '';
  try {
    const sim = simulate(els, storage, tau, x0, zero, primary, [tau, 3 * tau]);
    const formula = [at(y0, yInf, tau, tau), at(y0, yInf, tau, 3 * tau)];
    const scale = Math.abs(y0 - yInf) + 1e-12;
    if (sim.every((v, i) => Math.abs(v - formula[i]) <= 2e-3 * scale)) {
      check = `Stepping the circuit forward in time in tiny steps (a numerical simulation) gives ${eng(sim[0], pUnit)} at t = τ and ${eng(sim[1], pUnit)} at t = 3τ for ${pName}. The formula gives the same values.`;
    }
  } catch { /* keep the answer without the check */ }

  // ---- the graph of the main quantity ----
  const data = Array.from({ length: 81 }, (_, i) => {
    const t = (i / 80) * 5 * tau;
    return { t: Number(t.toPrecision(6)), value: Number(at(y0, yInf, tau, t).toPrecision(6)) };
  });
  const graph: TGraph = {
    type: 'rc_charging',
    label: `${primary.kind === 'voltage' ? 'Voltage across' : 'Current through'} ${primary.el.id}`,
    data,
    xLabel: 'Time (s)',
    yLabel: primary.kind === 'voltage' ? 'Voltage (V)' : 'Current (A)',
    unit: pUnit,
  };

  return { answer: parts.map(p => `${p.name} = ${p.value}`).join('  |  '), steps: wk.lines, plain: sentences.join('\n\n'), check, graph };
}

// a short plain description of a source value, for a sentence (never LaTeX)
const texPlainV = (x: number) => eng(x, 'V');
const texPlainA = (x: number) => eng(x, 'A');