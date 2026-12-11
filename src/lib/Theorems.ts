// theorems.ts — exact circuit theorems for Enginuity, with the full working written out.
// The AI only reads the circuit into Element[]; everything below is computed exactly.
// Conventions (same as netlist.ts):
//   Ground node is '0'.
//   V source: a is the + terminal, value = Va - Vb.
//   I source: current flows a -> b THROUGH the source (takes current out of a, puts it into b).
//   R: value in ohms (> 0).

export type Element =
  | { type: 'R'; id: string; a: string; b: string; value: number }
  | { type: 'V'; id: string; a: string; b: string; value: number }
  | { type: 'I'; id: string; a: string; b: string; value: number };

export interface Port { p: string; n: string }
export type Target = { kind: 'voltage'; p: string; n: string } | { kind: 'current'; id: string };
/** steps are ready-to-show lines in the house style ("Step N: ...", indented working, blank lines) */
export interface TheoremResult { answer: Record<string, number>; steps: string[] }

const GND = '0';

// ---------- formatting ----------
export function eng(x: number, unit = ''): string {
  if (!isFinite(x)) return `${x}${unit}`;
  if (Math.abs(x) < 1e-12) return `0 ${unit}`.trim();
  const P = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']] as const;
  const ax = Math.abs(x);
  const [s, pre] = P.find(([m]) => ax >= m * 0.9999999) ?? P[P.length - 1];
  const v = Number((x / s).toPrecision(4));
  return `${v} ${pre}${unit}`.trim();
}
const fmtN = (x: number): string => String(Number((Math.abs(x) < 1e-12 ? 0 : x).toPrecision(6)));
const paren = (x: number): string => (x < 0 ? `(${fmtN(x)})` : fmtN(x));

// A line of working is either a sentence or an equation. In the finished lines a sentence is indented
// two spaces and an equation four, so the page can typeset the equations and leave the sentences as text.
type Item = string | { eq: string };
const eq = (s: string): Item => ({ eq: s });

class Working {
  lines: string[] = [];
  private n = 0;
  step(title: string, detail: Item[] = []) {
    if (this.n > 0) this.lines.push('');
    this.lines.push(`Step ${++this.n}: ${title}`);
    for (const d of detail) this.lines.push(typeof d === 'string' ? '  ' + d : '    ' + d.eq);
  }
  close(...text: string[]) { this.lines.push('', ...text); }
}

// ---------- linear algebra ----------
function gauss(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12)
      throw new Error('This circuit cannot be solved: part of it has no path to the reference node, or sources conflict.');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// ---------- DC solve (modified nodal analysis) ----------
export interface DCSolution { v: Record<string, number>; iV: Record<string, number> }

export function solveDC(els: Element[]): DCSolution {
  const nodes = [...new Set(els.flatMap(e => [e.a, e.b]))].filter(n => n !== GND);
  const idx = new Map(nodes.map((n, i) => [n, i]));
  const vs = els.filter(e => e.type === 'V');
  const N = nodes.length, size = N + vs.length;
  const A = Array.from({ length: size }, () => new Array(size).fill(0));
  const rhs = new Array(size).fill(0);
  const ia = (n: string) => (n === GND ? -1 : idx.get(n)!);

  for (const e of els) {
    const a = ia(e.a), b = ia(e.b);
    if (e.type === 'R') {
      if (!(e.value > 0)) throw new Error(`Resistor ${e.id} must have a positive value.`);
      const g = 1 / e.value;
      if (a >= 0) A[a][a] += g;
      if (b >= 0) A[b][b] += g;
      if (a >= 0 && b >= 0) { A[a][b] -= g; A[b][a] -= g; }
    } else if (e.type === 'I') {
      if (a >= 0) rhs[a] -= e.value;
      if (b >= 0) rhs[b] += e.value;
    }
  }
  vs.forEach((e, k) => {
    const r = N + k, a = ia(e.a), b = ia(e.b);
    if (a >= 0) { A[r][a] += 1; A[a][r] += 1; }
    if (b >= 0) { A[r][b] -= 1; A[b][r] -= 1; }
    rhs[r] = e.value;
  });

  const x = size ? gauss(A, rhs) : [];
  const v: Record<string, number> = { [GND]: 0 };
  nodes.forEach((n, i) => (v[n] = x[i]));
  const iV: Record<string, number> = {};
  vs.forEach((e, k) => (iV[e.id] = x[N + k])); // current a -> b through the source
  return { v, iV };
}

const vdiff = (s: DCSolution, p: string, n: string) => (s.v[p] ?? 0) - (s.v[n] ?? 0);

function checkPort(els: Element[], port: Port) {
  const nodes = new Set(els.flatMap(e => [e.a, e.b]).concat(GND));
  for (const n of [port.p, port.n]) if (!nodes.has(n)) throw new Error(`Port node ${n} is not in the circuit.`);
  if (port.p === port.n) throw new Error('The two port terminals must be different nodes.');
}

const strip = (els: Element[], ids: string[] = []) => els.filter(e => !ids.includes(e.id));
const deactivate = (els: Element[], keep?: string): Element[] =>
  els.flatMap<Element>(e => {
    if (e.id === keep) return [e];
    if (e.type === 'V') return [{ ...e, value: 0 }];  // voltage source -> short
    if (e.type === 'I') return [];                    // current source -> open
    return [e];
  });

// ---------- the written working: KCL at each node, then the solved voltages ----------
function nodalWork(els: Element[], sol: DCSolution): Item[] {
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
  for (const [nd, p] of pinned) out.push(`${p.id} fixes the voltage at node ${nd} directly:`, eq(`V_${nd} = ${fmtN(p.value)} V`));

  // "V_x minus the voltage at the other end", with known voltages put in as numbers
  const across = (nd: string, other: string): string => {
    if (other === GND) return `V_${nd}`;
    const p = pinned.get(other);
    if (p) return p.value === 0 ? `V_${nd}` : p.value > 0 ? `(V_${nd} - ${fmtN(p.value)})` : `(V_${nd} + ${fmtN(-p.value)})`;
    return `(V_${nd} - V_${other})`;
  };

  const free = nodes.filter(nd => !pinned.has(nd));
  if (free.length || floating.length) out.push('Kirchhoff’s Current Law at each unknown node (current leaving = current supplied):');
  for (const nd of free) {
    const terms: string[] = [];
    let rhs = 0;
    for (const e of els) {
      if (e.a !== nd && e.b !== nd) continue;
      const other = e.a === nd ? e.b : e.a;
      if (e.type === 'R') terms.push(`${across(nd, other)}/${fmtN(e.value)}`);
      else if (e.type === 'I') rhs += e.b === nd ? e.value : -e.value;
      else if (floating.includes(e)) terms.push(e.a === nd ? `I_${e.id}` : `-I_${e.id}`);
    }
    let lhs = terms[0] ?? '0';
    for (const t of terms.slice(1)) lhs += t.startsWith('-') ? ` - ${t.slice(1)}` : ` + ${t}`;
    out.push(`At node ${nd}:`, eq(`${lhs} = ${fmtN(rhs)}`));
  }
  for (const e of floating) out.push(`Source ${e.id} links node ${e.a} to node ${e.b}:`, eq(`V_${e.a} - V_${e.b} = ${fmtN(e.value)}`));

  if (free.length || floating.length) {
    out.push('Solving these together:');
    for (const nd of free) out.push(eq(`V_${nd} = ${eng(sol.v[nd], 'V')}`));
    for (const e of floating) out.push(eq(`I_${e.id} = ${eng(sol.iV[e.id], 'A')}`));
  }
  return out;
}

// ---------- the textbook way to find a resistance seen from two terminals ----------
function seriesParallelRth(dead: Element[], port: Port): { lines: Item[]; value: number } | null {
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; return r; };
  for (const e of dead) if (e.type === 'V') { const ra = find(e.a), rb = find(e.b); if (ra !== rb) parent.set(ra, rb); }

  type R = { name: string; a: string; b: string; v: number };
  let rs: R[] = dead.filter(e => e.type === 'R').map(e => ({ name: e.id, a: find(e.a), b: find(e.b), v: e.value }));
  const P = find(port.p), N = find(port.n);
  if (P === N) return { lines: ['The shorted source joins terminals A and B directly, so Rth = 0 Ω.'], value: 0 };

  const lines: Item[] = [];
  let k = 0;
  for (let guard = 0; guard < 60; guard++) {
    const loop = rs.findIndex(r => r.a === r.b);
    if (loop >= 0) {
      lines.push(`${rs[loop].name} has both ends on the same node, so it is shorted out and carries no current.`);
      rs.splice(loop, 1);
      continue;
    }
    const incident = (n: string) => rs.filter(r => r.a === n || r.b === n);
    const nodes = [...new Set(rs.flatMap(r => [r.a, r.b]))];
    const dangling = nodes.find(n => n !== P && n !== N && incident(n).length === 1);
    if (dangling) {
      const r = incident(dangling)[0];
      lines.push(`${r.name} is connected at one end only, so no current flows through it and it is ignored.`);
      rs.splice(rs.indexOf(r), 1);
      continue;
    }
    let merged = false;
    for (let i = 0; i < rs.length && !merged; i++) {
      for (let j = i + 1; j < rs.length && !merged; j++) {
        const x = rs[i], y = rs[j];
        if ((x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a)) {
          const v = (x.v * y.v) / (x.v + y.v);
          const name = `Req${++k}`;
          lines.push(
            `${x.name} and ${y.name} are in parallel:`,
            eq(`${name} = (${x.name} × ${y.name}) / (${x.name} + ${y.name}) = (${fmtN(x.v)} × ${fmtN(y.v)}) / (${fmtN(x.v)} + ${fmtN(y.v)}) = ${eng(v, 'Ω')}`)
          );
          rs = rs.filter(r => r !== x && r !== y);
          rs.push({ name, a: x.a, b: x.b, v });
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
      const name = `Req${++k}`;
      lines.push(
        `${x.name} and ${y.name} are in series:`,
        eq(`${name} = ${x.name} + ${y.name} = ${fmtN(x.v)} + ${fmtN(y.v)} = ${eng(v, 'Ω')}`)
      );
      rs = rs.filter(r => r !== x && r !== y);
      rs.push({ name, a: xo, b: yo, v });
      continue;
    }
    break;
  }
  if (rs.length !== 1) return null;
  const r = rs[0];
  if (!((r.a === P && r.b === N) || (r.a === N && r.b === P))) return null;
  if (!lines.length) lines.push(`Only ${r.name} is connected between the terminals, so Rth = ${r.name}.`);
  return { lines, value: r.v };
}

// ---------- Thevenin (shared by Norton and maximum power) ----------
function theveninWork(all: Element[], port: Port, loadIds: string[], w: Working): { Vth: number; Rth: number } {
  const els = strip(all, loadIds);
  checkPort(els, port);

  w.step(
    `${loadIds.length ? `Remove the load (${loadIds.join(', ')}) and leave` : 'Leave'} terminals A and B open. A is node ${port.p} and B is node ${port.n}.`
  );

  const open = solveDC(els);
  const Vth = vdiff(open, port.p, port.n);
  const vp = open.v[port.p] ?? 0, vn = open.v[port.n] ?? 0;
  w.step('Find Vth, the voltage across the open terminals, with every source on.', [
    ...nodalWork(els, open),
    eq(port.n === GND
      ? `Vth = V_${port.p} = ${eng(Vth, 'V')}`
      : `Vth = V_${port.p} - V_${port.n} = ${fmtN(vp)} - ${paren(vn)} = ${eng(Vth, 'V')}`),
  ]);

  const sources = els.filter(e => e.type !== 'R');
  w.step('Switch off every source.', sources.map(e =>
    e.type === 'V' ? `${e.id} (voltage source) becomes a short circuit` : `${e.id} (current source) becomes an open circuit`));

  const dead = deactivate(els);
  const testEls: Element[] = [...dead, { type: 'I', id: '__test', a: port.n, b: port.p, value: 1 }];
  const test = solveDC(testEls);
  const Rth = vdiff(test, port.p, port.n);
  const sp = seriesParallelRth(dead, port);
  if (sp && Math.abs(sp.value - Rth) <= 1e-9 * (1 + Math.abs(Rth))) {
    w.step('Find Rth, the resistance seen looking into terminals A and B.', [...sp.lines, eq(`Rth = ${eng(Rth, 'Ω')}`)]);
  } else {
    w.step('Find Rth by pushing a 1 A test current into terminal A and finding the voltage it produces.', [
      ...nodalWork(testEls, test),
      'With a 1 A test current, the voltage across the terminals equals Rth:',
      eq(`Rth = V_test / I_test = ${eng(Rth, 'V')} / 1 A = ${eng(Rth, 'Ω')}`),
    ]);
  }
  return { Vth, Rth };
}

export function thevenin(all: Element[], port: Port, loadIds: string[] = []): TheoremResult {
  const w = new Working();
  const { Vth, Rth } = theveninWork(all, port, loadIds, w);
  w.close(`Therefore, seen from terminals A and B the circuit is equivalent to a ${eng(Vth, 'V')} source in series with a ${eng(Rth, 'Ω')} resistor.`);
  return { answer: { Vth, Rth }, steps: w.lines };
}

export function norton(all: Element[], port: Port, loadIds: string[] = []): TheoremResult {
  const w = new Working();
  const { Vth, Rth } = theveninWork(all, port, loadIds, w);
  if (Rth < 1e-9) throw new Error('Rth is zero, so this circuit has no Norton equivalent.');
  const IN = Vth / Rth;
  w.step('Change to the Norton form with a source transformation.', [
    eq(`IN = Vth / Rth = ${fmtN(Vth)} / ${fmtN(Rth)} = ${eng(IN, 'A')}`),
    eq(`RN = Rth = ${eng(Rth, 'Ω')}`),
  ]);
  // direct check: short the terminals and measure the current through the short
  const els = strip(all, loadIds);
  const sc = solveDC([...els, { type: 'V', id: '__short', a: port.p, b: port.n, value: 0 }]).iV['__short'];
  if (Math.abs(sc - IN) > 1e-9 * (1 + Math.abs(IN))) throw new Error('Norton check failed.');
  w.close(
    `Therefore, seen from terminals A and B the circuit is equivalent to a ${eng(IN, 'A')} current source in parallel with a ${eng(Rth, 'Ω')} resistor.`,
    `Check: shorting the terminals directly gives ${eng(sc, 'A')}, which agrees.`
  );
  return { answer: { IN, RN: Rth, Vth }, steps: w.lines };
}

export function maxPower(all: Element[], port: Port, loadIds: string[] = []): TheoremResult {
  const w = new Working();
  const { Vth, Rth } = theveninWork(all, port, loadIds, w);
  if (Rth <= 1e-12) throw new Error('Rth is zero, so maximum power transfer is not defined for this circuit.');
  const RL = Rth;
  const I = Vth / (Rth + RL);
  const Pmax = I * I * RL;
  w.step('Maximum power is delivered when the load resistance equals the source resistance.', [eq(`RL = Rth = ${eng(RL, 'Ω')}`)]);
  w.step('Current drawn by the matched load.', [eq(`I = Vth / (Rth + RL) = ${fmtN(Vth)} / (${fmtN(Rth)} + ${fmtN(RL)}) = ${eng(I, 'A')}`)]);
  w.step('Power in the load.', [
    eq(`Pmax = I^2 × RL = ${paren(I)}^2 × ${fmtN(RL)} = ${eng(Pmax, 'W')}`),
    'The other form of the formula gives the same value:',
    eq(`Pmax = Vth^2 / (4 × Rth) = ${paren(Vth)}^2 / (4 × ${fmtN(Rth)}) = ${eng(Pmax, 'W')}`),
  ]);
  w.close(
    `Therefore, the load takes the most power, ${eng(Pmax, 'W')}, when RL = ${eng(RL, 'Ω')}.`,
    'At this point the efficiency is only 50%, because the source resistance dissipates as much as the load.'
  );
  return { answer: { RL, Pmax, Vth, Rth }, steps: w.lines };
}

// ---------- Superposition ----------
function response(sol: DCSolution, els: Element[], t: Target): number {
  if (t.kind === 'voltage') return vdiff(sol, t.p, t.n);
  const r = els.find(e => e.id === t.id);
  if (!r) throw new Error(`Element ${t.id} not found.`);
  if (r.type === 'R') return vdiff(sol, r.a, r.b) / r.value;
  if (r.type === 'V') return sol.iV[r.id];
  return r.value;
}

export function superposition(els: Element[], target: Target): TheoremResult {
  const sources = els.filter(e => e.type !== 'R');
  if (sources.length < 2) throw new Error('Superposition needs at least two independent sources.');
  const unit = target.kind === 'voltage' ? 'V' : 'A';
  const label = target.kind === 'voltage' ? `V(${target.p},${target.n})` : `I_${target.id}`;
  const resistor = target.kind === 'current' ? els.find(e => e.id === target.id) : undefined;
  const parts: number[] = [];
  const w = new Working();

  w.step(`We want ${label}. Take the sources one at a time and switch the others off: voltage sources become short circuits and current sources become open circuits.`);

  for (const s of sources) {
    const only = deactivate(els, s.id);
    const sol = solveDC(only);
    const part = response(sol, only, target);
    parts.push(part);
    const off = sources.filter(o => o.id !== s.id).map(o => `${o.id} ${o.type === 'V' ? 'shorted' : 'opened'}`).join(', ');
    const finish =
      target.kind === 'voltage'
        ? `${label} = V_${target.p} - V_${target.n} = ${fmtN(sol.v[target.p] ?? 0)} - ${paren(sol.v[target.n] ?? 0)} = ${eng(part, 'V')}`
        : resistor && resistor.type === 'R'
          ? `${label} = (V_${resistor.a} - V_${resistor.b}) / ${resistor.id} = (${fmtN(sol.v[resistor.a] ?? 0)} - ${paren(sol.v[resistor.b] ?? 0)}) / ${fmtN(resistor.value)} = ${eng(part, 'A')}`
          : `${label} = ${eng(part, 'A')}`;
    w.step(`${s.id} (${eng(s.value, s.type === 'V' ? 'V' : 'A')}) acts alone, with ${off}.`, [...nodalWork(only, sol), eq(finish)]);
  }

  const total = parts.reduce((a, b) => a + b, 0);
  const direct = response(solveDC(els), els, target);
  w.step('Add the contributions from each source.', [
    eq(`${label} = ${parts.map((p, i) => (i === 0 ? fmtN(p) : p < 0 ? `- ${fmtN(-p)}` : `+ ${fmtN(p)}`)).join(' ')} = ${eng(total, unit)}`),
  ]);
  w.close(
    `Therefore, ${label} = ${eng(total, unit)}.`,
    `Check: solving with all sources on at once gives ${eng(direct, unit)}${Math.abs(direct - total) < 1e-9 * (1 + Math.abs(direct)) ? ', which agrees.' : ', which does not agree — please review the circuit.'}`
  );
  return { answer: { total, direct, ...Object.fromEntries(sources.map((s, i) => [s.id, parts[i]])) }, steps: w.lines };
}

// ---------- Delta <-> Wye ----------
// Delta resistors: Rab, Rbc, Rca.  Wye resistors: Ra, Rb, Rc (Ra touches node A, etc.)
export function deltaToWye(Rab: number, Rbc: number, Rca: number): TheoremResult {
  const S = Rab + Rbc + Rca;
  const Ra = (Rab * Rca) / S, Rb = (Rab * Rbc) / S, Rc = (Rbc * Rca) / S;
  const w = new Working();
  w.step('Add the three delta resistors.', [eq(`S = Rab + Rbc + Rca = ${fmtN(Rab)} + ${fmtN(Rbc)} + ${fmtN(Rca)} = ${eng(S, 'Ω')}`)]);
  w.step('Each wye resistor is the product of the two delta resistors that meet at its node, divided by S.', [
    eq(`Ra = Rab × Rca / S = ${fmtN(Rab)} × ${fmtN(Rca)} / ${fmtN(S)} = ${eng(Ra, 'Ω')}`),
    eq(`Rb = Rab × Rbc / S = ${fmtN(Rab)} × ${fmtN(Rbc)} / ${fmtN(S)} = ${eng(Rb, 'Ω')}`),
    eq(`Rc = Rbc × Rca / S = ${fmtN(Rbc)} × ${fmtN(Rca)} / ${fmtN(S)} = ${eng(Rc, 'Ω')}`),
  ]);
  w.close(`Therefore, the equivalent wye has Ra = ${eng(Ra, 'Ω')}, Rb = ${eng(Rb, 'Ω')} and Rc = ${eng(Rc, 'Ω')}.`);
  return { answer: { Ra, Rb, Rc }, steps: w.lines };
}

export function wyeToDelta(Ra: number, Rb: number, Rc: number): TheoremResult {
  const N = Ra * Rb + Rb * Rc + Rc * Ra;
  const Rab = N / Rc, Rbc = N / Ra, Rca = N / Rb;
  const w = new Working();
  w.step('Add the products of the wye resistors taken in pairs (the units are Ω²).', [
    eq(`N = Ra × Rb + Rb × Rc + Rc × Ra = ${fmtN(Ra)} × ${fmtN(Rb)} + ${fmtN(Rb)} × ${fmtN(Rc)} + ${fmtN(Rc)} × ${fmtN(Ra)} = ${fmtN(N)}`),
  ]);
  w.step('Each delta resistor is N divided by the wye resistor opposite it.', [
    eq(`Rab = N / Rc = ${fmtN(N)} / ${fmtN(Rc)} = ${eng(Rab, 'Ω')}`),
    eq(`Rbc = N / Ra = ${fmtN(N)} / ${fmtN(Ra)} = ${eng(Rbc, 'Ω')}`),
    eq(`Rca = N / Rb = ${fmtN(N)} / ${fmtN(Rb)} = ${eng(Rca, 'Ω')}`),
  ]);
  w.close(`Therefore, the equivalent delta has Rab = ${eng(Rab, 'Ω')}, Rbc = ${eng(Rbc, 'Ω')} and Rca = ${eng(Rca, 'Ω')}.`);
  return { answer: { Rab, Rbc, Rca }, steps: w.lines };
}