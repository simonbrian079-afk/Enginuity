// src/lib/dcMath.ts
//
// Exact DC circuit analysis (resistors, voltage sources, current sources) with the full working written out,
// an explanation in ordinary words, and a check done a different way.
// The AI only READS the circuit (see dcSolve.ts). The numbers come from solveDC in Theorems.ts.
//
// Same house style as the theorem and AC solvers: "Step N: ..." headings, sentences indented two spaces,
// equations indented four spaces and written directly in LaTeX.

import { eng, solveDC, type Element } from './Theorems';
import { texNum, unitTex, scaleFor, sym } from './acMath';

const GND = '0';

export type DCTarget =
  | { kind: 'current'; id: string }
  | { kind: 'voltage'; p: string; n: string; id?: string }
  | { kind: 'power'; id: string }
  | { kind: 'resistance' };

export interface DCResult {
  answer: string; // "name = value | name = value"
  steps: string[];
  plain: string;
  check: string;
}

type Solution = ReturnType<typeof solveDC>;
export type Item = string | { eq: string };
export const eq = (s: string): Item => ({ eq: s });

export class Working {
  lines: string[] = [];
  private n = 0;
  step(title: string, detail: Item[] = []) {
    if (this.n > 0) this.lines.push('');
    this.lines.push(`Step ${++this.n}: ${title}`);
    for (const d of detail) this.lines.push(typeof d === 'string' ? '  ' + d : '    ' + d.eq);
  }
  close(...text: string[]) { this.lines.push('', ...text); }
}

export const vAt = (s: Solution, n: string) => s.v[n] ?? 0;
export const near = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * (1 + Math.abs(x) + Math.abs(y));
// a quantity with a unit prefix: 0.0133 A becomes 13.3 mA
export function texQty(x: number, unit: string): string {
  const [s, p] = scaleFor(x);
  return `${texNum(x / s)}\\ ${unitTex(p, unit)}`;
}
export const bare = (x: number) => (x < 0 ? `(${texNum(x)})` : texNum(x)); // a plain number, in brackets when negative

// Every source switched off: voltage sources become shorts, current sources become open circuits
export const deactivate = (els: Element[]): Element[] =>
  els.flatMap<Element>(e => (e.type === 'V' ? [{ ...e, value: 0 }] : e.type === 'I' ? [] : [e]));

/* ------------------------------------------------------------------ */
/* Kirchhoff's current law, written out                                */
/* ------------------------------------------------------------------ */

export function nodalWork(els: Element[], sol: Solution): Item[] {
  const out: Item[] = [];
  const nodes = [...new Set(els.flatMap(e => [e.a, e.b]))].filter(n => n !== GND);
  const pinned = new Map<string, { value: number; id: string }>();
  const floating: Element[] = [];
  for (const e of els) {
    if (e.type !== 'V') continue;
    if (e.b === GND && !pinned.has(e.a)) pinned.set(e.a, { value: e.value, id: e.id });
    else if (e.a === GND && !pinned.has(e.b)) pinned.set(e.b, { value: -e.value, id: e.id });
    else floating.push(e);
  }
  for (const [nd, p] of pinned) out.push(`${p.id} fixes the voltage at node ${nd} directly:`, eq(`V_{${nd}} = ${texQty(p.value, 'V')}`));

  // "V_x minus the voltage at the other end", with known voltages put in as numbers
  const across = (nd: string, other: string): string => {
    if (other === GND) return `V_{${nd}}`;
    const p = pinned.get(other);
    if (p) return p.value === 0 ? `V_{${nd}}` : p.value > 0 ? `V_{${nd}} - ${texNum(p.value)}` : `V_{${nd}} + ${texNum(-p.value)}`;
    return `V_{${nd}} - V_{${other}}`;
  };

  const free = nodes.filter(nd => !pinned.has(nd));
  if (free.length || floating.length) {
    out.push('At each unknown node, the currents leaving through the resistors add up to the current supplied to it:');
  }
  for (const nd of free) {
    const terms: string[] = [];
    let rhs = 0;
    for (const e of els) {
      if (e.a !== nd && e.b !== nd) continue;
      const other = e.a === nd ? e.b : e.a;
      if (e.type === 'R') terms.push(`\\frac{${across(nd, other)}}{${sym(e.id)}}`);
      else if (e.type === 'I') rhs += e.b === nd ? e.value : -e.value;
      else if (floating.includes(e)) terms.push(e.a === nd ? `I_{${e.id}}` : `-I_{${e.id}}`);
    }
    let lhs = terms[0] ?? '0';
    for (const t of terms.slice(1)) lhs += t.startsWith('-') ? ` - ${t.slice(1)}` : ` + ${t}`;
    out.push(`At node ${nd}:`, eq(`${lhs} = ${rhs === 0 ? '0' : texQty(rhs, 'A')}`));
  }
  for (const e of floating) out.push(`Source ${e.id} links node ${e.a} to node ${e.b}:`, eq(`V_{${e.a}} - V_{${e.b}} = ${texQty(e.value, 'V')}`));

  if (free.length || floating.length) {
    out.push('Solving these together:');
    for (const nd of free) out.push(eq(`V_{${nd}} = ${texQty(sol.v[nd], 'V')}`));
    for (const e of floating) out.push(eq(`I_{${e.id}} = ${texQty(sol.iV[e.id], 'A')}`));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The textbook way to find a resistance seen from two terminals       */
/* ------------------------------------------------------------------ */

export function reduceResistance(dead: Element[], port: { p: string; n: string }): { lines: Item[]; r: number } | null {
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; return r; };
  for (const e of dead) if (e.type === 'V') { const ra = find(e.a), rb = find(e.b); if (ra !== rb) parent.set(ra, rb); }

  type R = { id: string; tex: string; a: string; b: string; v: number };
  let rs: R[] = dead.filter(e => e.type === 'R').map(e => ({ id: e.id, tex: sym(e.id), a: find(e.a), b: find(e.b), v: e.value }));
  const P = find(port.p), N = find(port.n);
  if (P === N) return { lines: ['The shorted source joins the two terminals directly, so the resistance is 0.'], r: 0 };

  const lines: Item[] = [];
  let k = 0;
  for (let guard = 0; guard < 60; guard++) {
    const loop = rs.findIndex(r => r.a === r.b);
    if (loop >= 0) {
      lines.push(`${rs[loop].id} has both ends on the same node, so it is shorted out and carries no current.`);
      rs.splice(loop, 1);
      continue;
    }
    const incident = (n: string) => rs.filter(r => r.a === n || r.b === n);
    const nodes = [...new Set(rs.flatMap(r => [r.a, r.b]))];
    const dangling = nodes.find(n => n !== P && n !== N && incident(n).length === 1);
    if (dangling) {
      const r = incident(dangling)[0];
      lines.push(`${r.id} is connected at one end only, so no current flows through it and it is ignored.`);
      rs.splice(rs.indexOf(r), 1);
      continue;
    }
    let merged = false;
    for (let i = 0; i < rs.length && !merged; i++) {
      for (let j = i + 1; j < rs.length && !merged; j++) {
        const x = rs[i], y = rs[j];
        if ((x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a)) {
          const v = (x.v * y.v) / (x.v + y.v);
          const name = `eq${++k}`;
          lines.push(
            `${x.id} and ${y.id} are in parallel:`,
            eq(`R_{${name}} = \\frac{${x.tex}${y.tex}}{${x.tex}+${y.tex}} = \\frac{(${texNum(x.v)})(${texNum(y.v)})}{${texNum(x.v)}+${texNum(y.v)}} = ${texQty(v, 'Ω')}`)
          );
          rs = rs.filter(r => r !== x && r !== y);
          rs.push({ id: `Req${k}`, tex: `R_{${name}}`, a: x.a, b: x.b, v });
          merged = true;
        }
      }
    }
    if (merged) continue;
    const mid = nodes.find(n => n !== P && n !== N && incident(n).length === 2);
    if (mid) {
      const [x, y] = incident(mid);
      const xo = x.a === mid ? x.b : x.a;
      const yo = y.a === mid ? y.b : y.a;
      const v = x.v + y.v;
      const name = `eq${++k}`;
      lines.push(
        `${x.id} and ${y.id} are in series:`,
        eq(`R_{${name}} = ${x.tex} + ${y.tex} = ${texNum(x.v)} + ${texNum(y.v)} = ${texQty(v, 'Ω')}`)
      );
      rs = rs.filter(r => r !== x && r !== y);
      rs.push({ id: `Req${k}`, tex: `R_{${name}}`, a: xo, b: yo, v });
      continue;
    }
    break;
  }
  if (rs.length !== 1) return null;
  const r = rs[0];
  if (!((r.a === P && r.b === N) || (r.a === N && r.b === P))) return null;
  return { lines, r: r.v };
}

/* ------------------------------------------------------------------ */
/* In plain words, and an independent check                            */
/* ------------------------------------------------------------------ */

// The facts that follow from the solved circuit, worked out from the numbers, never assumed.
export function dcWords(els: Element[], sol: Solution = solveDC(els)): { plain: string; check: string } {
  const res = els.filter(e => e.type === 'R');
  const srcs = els.filter(e => e.type !== 'R');
  if (!res.length || !srcs.length) return { plain: '', check: '' };

  const volt = (e: Element) => vAt(sol, e.a) - vAt(sol, e.b); // a minus b
  const cur = (e: Element) => volt(e) / e.value; // current from a to b through a resistor
  const pw = (e: Element) => cur(e) * cur(e) * e.value;
  const total = res.reduce((s, r) => s + pw(r), 0);

  // Power each source delivers (a V source takes iV from a to b through itself, so it delivers the opposite)
  let delivered = 0;
  for (const s of srcs) delivered += s.type === 'V' ? -(s.value * sol.iV[s.id]) : (vAt(sol, s.b) - vAt(sol, s.a)) * s.value;

  const sameNodes = (a: Element, b: Element) => (a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a);
  const touching = new Map<string, number>();
  for (const e of els) for (const n of [e.a, e.b]) touching.set(n, (touching.get(n) ?? 0) + 1);
  const parallel = res.length >= 2 && res.every(r => sameNodes(r, res[0]));
  const loop = res.length >= 2 && srcs.length === 1 && [...touching.values()].every(c => c === 2);

  const parts: string[] = [];
  const only = srcs.length === 1 ? srcs[0] : null;
  if (only && only.type === 'V') {
    const supplied = -sol.iV[only.id];
    if (Math.abs(supplied) > 1e-15) {
      const req = eng(Math.abs(only.value / supplied), 'Ω');
      parts.push(
        res.length === 1
          ? `${only.id} delivers ${eng(Math.abs(supplied), 'A')} and ${eng(delivered, 'W')} into the ${req} resistor.`
          : `Seen by ${only.id}, all the resistors together act like one ${req} resistor, so ${only.id} delivers ${eng(Math.abs(supplied), 'A')} and ${eng(delivered, 'W')}.`
      );
    }
  } else if (only && only.type === 'I') {
    parts.push(`The current source ${only.id} pushes ${eng(Math.abs(only.value), 'A')} into the circuit and has ${eng(Math.abs(vAt(sol, only.b) - vAt(sol, only.a)), 'V')} across it, so it delivers ${eng(delivered, 'W')}.`);
  } else {
    parts.push(`Together the sources deliver ${eng(delivered, 'W')}.`);
  }

  const biggest = (f: (e: Element) => number) => res.reduce((m, r) => (f(r) > f(m) ? r : m), res[0]);
  if (loop) {
    const r = biggest(e => Math.abs(volt(e)));
    parts.push(`The resistors are in series, so the same current flows through all of them and the voltage divides in proportion to the resistance. The largest share, ${eng(Math.abs(volt(r)), 'V')}, falls across ${r.id}.`);
  } else if (parallel) {
    const r = biggest(e => Math.abs(cur(e)));
    parts.push(`The resistors are in parallel, so each has the same ${eng(Math.abs(volt(res[0])), 'V')} across it and the current divides in inverse proportion to the resistance. The smallest resistor, ${r.id}, takes the most: ${eng(Math.abs(cur(r)), 'A')}.`);
  }
  if (res.length >= 2 && total > 0) {
    const r = biggest(pw);
    parts.push(`The resistor that dissipates the most power is ${r.id}, with ${eng(pw(r), 'W')} (${Math.round((100 * pw(r)) / total)}% of the total).`);
  }

  // Check: power in equals power out, and the loop or the branch sums close
  const checks: string[] = [];
  if (near(delivered, total)) {
    checks.push(`Power in equals power out: the sources deliver ${eng(delivered, 'W')}, and the resistors dissipate the same amount in total.`);
    if (loop && only && only.type === 'V') {
      const drops = res.map(r => Math.abs(volt(r)));
      if (near(drops.reduce((a, b) => a + b, 0), Math.abs(only.value))) {
        checks.push(`The voltage drops add up to the source voltage: ${drops.map(d => eng(d, 'V').replace(/ V$/, '')).join(' + ')} = ${eng(Math.abs(only.value), 'V')}.`);
      }
    } else if (parallel && only && only.type === 'V') {
      const branches = res.map(r => Math.abs(cur(r)));
      const supplied = Math.abs(sol.iV[only.id]);
      if (near(branches.reduce((a, b) => a + b, 0), supplied)) {
        checks.push(`The branch currents add up to the source current: ${branches.map(b => eng(b, 'A').replace(/ A$/, '')).join(' + ')} = ${eng(supplied, 'A')}.`);
      }
    }
  }
  return { plain: parts.join('\n\n'), check: checks.join(' ') };
}

/* ------------------------------------------------------------------ */
/* The whole analysis                                                  */
/* ------------------------------------------------------------------ */

export function analyseDC(els: Element[], askedFor: DCTarget[]): DCResult {
  const byId = new Map(els.map(e => [e.id, e]));
  const nodeSet = new Set(els.flatMap(e => [e.a, e.b]));
  const sol = solveDC(els);

  // What was asked. If nothing was, give the resistance the source sees, its current, and each resistor's current.
  let targets = askedFor;
  if (!targets.length) {
    targets = [];
    const src = els.find(e => e.type === 'V');
    if (src) { targets.push({ kind: 'resistance' }); targets.push({ kind: 'current', id: src.id }); }
    for (const e of els.filter(x => x.type === 'R').slice(0, 4)) targets.push({ kind: 'current', id: e.id });
  }

  const wk = new Working();
  wk.step('Apply Kirchhoff’s Current Law at each unknown node.', nodalWork(els, sol));

  const detail: Item[] = [];
  const parts: { name: string; value: string }[] = [];

  for (const t of targets) {
    if (t.kind === 'current') {
      const e = byId.get(t.id);
      if (!e) throw new Error(`Element ${t.id} not found.`);
      let i: number;
      if (e.type === 'R') {
        i = (vAt(sol, e.a) - vAt(sol, e.b)) / e.value;
        const top = e.b === GND ? `V_{${e.a}}` : e.a === GND ? `-V_{${e.b}}` : `V_{${e.a}} - V_{${e.b}}`;
        const num = e.b === GND ? bare(vAt(sol, e.a)) : e.a === GND ? `-${bare(vAt(sol, e.b))}` : `${bare(vAt(sol, e.a))} - ${bare(vAt(sol, e.b))}`;
        detail.push(
          `Current through ${e.id}, from node ${e.a} to node ${e.b}, by Ohm’s Law:`,
          eq(`I_{${e.id}} = \\frac{${top}}{${sym(e.id)}} = \\frac{${num}}{${texNum(e.value)}} = ${texQty(i, 'A')}`)
        );
      } else if (e.type === 'V') {
        i = -sol.iV[e.id];
        detail.push(`${e.id} delivers the current that leaves its positive terminal and flows into the circuit. It comes from the equations in step 1:`, eq(`I_{${e.id}} = ${texQty(i, 'A')}`));
      } else {
        i = e.value;
        detail.push(`The current through the current source ${e.id} is its own value:`, eq(`I_{${e.id}} = ${texQty(i, 'A')}`));
      }
      parts.push({ name: `I_${e.id}`, value: eng(i, 'A') });
    } else if (t.kind === 'voltage') {
      if (!nodeSet.has(t.p) || !nodeSet.has(t.n)) throw new Error('A voltage was asked between nodes that are not in the circuit.');
      const v = vAt(sol, t.p) - vAt(sol, t.n);
      const name = t.id ? `V_${t.id}` : t.n === GND ? `V(${t.p},0)` : `V(${t.p},${t.n})`;
      const sy = t.id ? `V_{${t.id}}` : t.n === GND ? `V_{${t.p}}` : `V_{${t.p},${t.n}}`;
      const head = t.id ? `Voltage across ${t.id}, from node ${t.p} to node ${t.n}:` : `Voltage from node ${t.p} to node ${t.n}:`;
      if (t.n === GND || t.p === GND) {
        const how = t.n === GND ? `V_{${t.p}}` : `-V_{${t.n}}`;
        detail.push(head, eq(`${sy}${sy === how ? '' : ` = ${how}`} = ${texQty(v, 'V')}`));
      } else {
        detail.push(head, eq(`${sy} = V_{${t.p}} - V_{${t.n}} = ${bare(vAt(sol, t.p))} - ${bare(vAt(sol, t.n))} = ${texQty(v, 'V')}`));
      }
      parts.push({ name, value: eng(v, 'V') });
    } else if (t.kind === 'power') {
      const e = byId.get(t.id);
      if (!e) throw new Error(`Element ${t.id} not found.`);
      if (e.type === 'R') {
        const i = (vAt(sol, e.a) - vAt(sol, e.b)) / e.value;
        const p = i * i * e.value;
        detail.push(
          `Power in ${e.id}, from the current through it:`,
          eq(`P_{${e.id}} = I_{${e.id}}^{2}${sym(e.id)} = (${texQty(i, 'A')})^{2}(${texNum(e.value)}\\ \\Omega) = ${texQty(p, 'W')}`)
        );
        parts.push({ name: `P_${e.id}`, value: eng(p, 'W') });
      } else {
        const delivered = e.type === 'V' ? -(e.value * sol.iV[e.id]) : (vAt(sol, e.b) - vAt(sol, e.a)) * e.value;
        const volts = e.type === 'V' ? e.value : vAt(sol, e.b) - vAt(sol, e.a);
        const amps = e.type === 'V' ? -sol.iV[e.id] : e.value;
        detail.push(
          `Power delivered by ${e.id}: the voltage across it times the current it delivers.`,
          eq(`P_{${e.id}} = V\\,I = (${texQty(volts, 'V')})(${texQty(amps, 'A')}) = ${texQty(delivered, 'W')}`)
        );
        parts.push({ name: `P_${e.id}`, value: eng(delivered, 'W') });
      }
    } else {
      // Resistance seen by the first voltage source (or current source), with every other source switched off
      const src = els.find(e => e.type === 'V') ?? els.find(e => e.type === 'I');
      if (!src) throw new Error('There is no source, so there is no resistance to look into.');
      const port = { p: src.a, n: src.b };
      const dead = deactivate(els.filter(e => e !== src));
      const testEls: Element[] = [...dead, { type: 'I', id: '__test', a: port.n, b: port.p, value: 1 }];
      const ts = solveDC(testEls);
      const r = vAt(ts, port.p) - vAt(ts, port.n); // 1 A test current, so the voltage equals the resistance
      const red = reduceResistance(dead, port);
      detail.push(`Look into the circuit from the terminals of ${src.id}, with ${src.id} taken away and every other source switched off (voltage sources become short circuits, current sources become open circuits).`);
      if (red && near(red.r, r)) detail.push(...red.lines);
      else detail.push('This is not a simple series-parallel combination, so a 1 A test current is pushed in and the voltage across the terminals gives the resistance directly.');
      detail.push(eq(`R_{total} = ${texQty(r, 'Ω')}`));
      parts.push({ name: 'R_total', value: eng(r, 'Ω') });
    }
  }

  wk.step('Find what the question asks for.', detail);
  wk.close(`Therefore, ${parts.map(p => `${p.name} = ${p.value}`).join(', ')}.`);
  const words = dcWords(els, sol);
  return { answer: parts.map(p => `${p.name} = ${p.value}`).join('  |  '), steps: wk.lines, plain: words.plain, check: words.check };
}