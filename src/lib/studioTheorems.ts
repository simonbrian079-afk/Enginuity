// Network theorems and netlists for Circuit Studio. Every number comes from the same exact solver the canvas uses.
import { buildNodes, fmtSI, solveCircuit, type Part, type Solution, type Wire } from './labSolver';

export interface Doc { parts: Part[]; wires: Wire[] }
export interface NodeInfo { index: number; name: string; rep: string; members: string[] }

export interface Outcome {
  title: string;
  facts: { label: string; value: string }[];
  steps: string[];
  check?: string;
  sketch?: { kind: 'thevenin' | 'norton'; a: string; b: string; main: string; rail: string };
}

const isSource = (p: Part) => p.kind === 'V' || p.kind === 'I';
const f = (v: number, unit: string) => fmtSI(v, unit);
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1e-9, Math.abs(a), Math.abs(b));

function potential(sol: Solution, nodeOf: Map<string, number>, pin: string): number {
  const k = nodeOf.get(pin);
  if (k === undefined) throw new Error('A terminal is not connected to the circuit.');
  return sol.nodes[k].re;
}
const switchOff = (parts: Part[]): Part[] => parts.map((p) => (isSource(p) ? { ...p, value: 0, src: 'dc' as const } : p));
const solveDC = (d: Doc): { sol: Solution; nodeOf: Map<string, number> } => ({ sol: solveCircuit(d.parts, d.wires, 'dc'), nodeOf: buildNodes(d.parts, d.wires).nodeOf });

function guard<T>(run: () => T): T {
  try {
    return run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    throw new Error(msg && !/singular|NaN/i.test(msg) ? msg : 'This circuit could not be solved. Check that every part is connected and that the network has a path to ground.');
  }
}

/* ---------------------------- terminals ---------------------------- */

export interface Terminals { parts: Part[]; wires: Wire[]; aPin: string; bPin: string; aName: string; bName: string; load?: Part }

/** Terminals are either the two ends of a load part (the part is taken out) or any two nodes. */
export function resolveTerminals(doc: Doc, nodes: NodeInfo[], sel: { loadId?: string; a?: number; b?: number }): Terminals {
  if (sel.loadId) {
    const load = doc.parts.find((p) => p.id === sel.loadId);
    if (!load || isSource(load) || load.kind === 'GND') throw new Error('Choose a resistor, capacitor or inductor as the load.');
    const side = (pin: string) => {
      const info = nodes.find((n) => n.members.includes(pin));
      const other = info?.members.find((m) => !m.startsWith(load.id + '.'));
      if (!info || !other) throw new Error(load.name + ' has an end that connects to nothing else, so there is no circuit to look into.');
      return { pin: other, name: info.name };
    };
    const a = side(load.id + '.a');
    const b = side(load.id + '.b');
    return {
      parts: doc.parts.filter((p) => p.id !== load.id),
      wires: doc.wires.filter((w) => !w.a.startsWith(load.id + '.') && !w.b.startsWith(load.id + '.')),
      aPin: a.pin, bPin: b.pin, aName: a.name, bName: b.name, load,
    };
  }
  const na = nodes.find((n) => n.index === sel.a);
  const nb = nodes.find((n) => n.index === sel.b);
  if (!na || !nb || na.index === nb.index) throw new Error('Choose two different terminal nodes.');
  return { parts: doc.parts, wires: doc.wires, aPin: na.members[0], bPin: nb.members[0], aName: na.name, bName: nb.name };
}

function thevenin(t: Terminals) {
  const open = guard(() => solveDC({ parts: t.parts, wires: t.wires }));
  const vth = potential(open.sol, open.nodeOf, t.aPin) - potential(open.sol, open.nodeOf, t.bPin);
  const probe = { id: 'ZTEST', kind: 'I', name: 'Itest', x: 0, y: 0, rot: 0, value: 1, src: 'dc' } as Part;
  const dead = guard(() => solveDC({
    parts: [...switchOff(t.parts), probe],
    wires: [...t.wires, { id: 'zt1', a: 'ZTEST.a', b: t.aPin }, { id: 'zt2', a: 'ZTEST.b', b: t.bPin }],
  }));
  const rth = Math.abs(potential(dead.sol, dead.nodeOf, t.aPin) - potential(dead.sol, dead.nodeOf, t.bPin));
  if (!Number.isFinite(rth) || rth < 1e-9) throw new Error('The terminals look shorted by a wire, so the equivalent resistance is zero.');
  return { vth, rth };
}

function shortCurrent(t: Terminals): number {
  const link = { id: 'ZSHORT', kind: 'V', name: 'short', x: 0, y: 0, rot: 0, value: 0, src: 'dc' } as Part;
  const r = guard(() => solveDC({ parts: [...t.parts, link], wires: [...t.wires, { id: 'zs1', a: 'ZSHORT.a', b: t.aPin }, { id: 'zs2', a: 'ZSHORT.b', b: t.bPin }] }));
  const el = r.sol.elements.find((e) => e.part.id === 'ZSHORT');
  return el ? Math.abs(el.i.re) : NaN;
}

function loadLines(t: Terminals, vth: number, rth: number, full: Doc): { lines: string[]; check?: string } {
  const L = t.load;
  if (!L || L.kind !== 'R') return { lines: [] };
  const il = vth / (rth + L.value);
  const lines = [
    `With ${L.name} = ${f(L.value, '\u03A9')} back on the terminals: I = V_th / (R_th + R_L) = ${f(vth, 'V')} / (${f(rth, '\u03A9')} + ${f(L.value, '\u03A9')}) = ${f(il, 'A')}.`,
    `Voltage across ${L.name}: ${f(il * L.value, 'V')}. Power in ${L.name}: ${f(il * il * L.value, 'W')}.`,
  ];
  let check: string | undefined;
  try {
    const whole = solveDC(full).sol.elements.find((e) => e.part.id === L.id);
    if (whole) check = close(Math.abs(whole.i.re), Math.abs(il))
      ? `Check: solving the whole circuit gives ${f(Math.abs(whole.i.re), 'A')} through ${L.name}, the same as the equivalent.`
      : `Check: the whole circuit gives ${f(Math.abs(whole.i.re), 'A')} through ${L.name}, which differs from the equivalent. A dependent or non-linear part may be involved.`;
  } catch { /* the check is optional */ }
  return { lines, check };
}

export function sourcesAreDC(doc: Doc): boolean {
  return !doc.parts.some((p) => isSource(p) && p.src === 'ac');
}

/* ---------------------------- theorems ---------------------------- */

const where = (t: Terminals) => (t.load ? `the load ${t.load.name} taken out` : `terminals A (${t.aName}) and B (${t.bName})`);

export function theveninOutcome(doc: Doc, t: Terminals): Outcome {
  const { vth, rth } = thevenin(t);
  const extra = loadLines(t, vth, rth, doc);
  return {
    title: 'Thevenin equivalent',
    facts: [{ label: 'V_th', value: f(vth, 'V') }, { label: 'R_th', value: f(rth, '\u03A9') }],
    steps: [
      `Look into ${where(t)}. Terminal A is ${t.aName}, terminal B is ${t.bName}.`,
      `Open-circuit voltage: V(A) \u2212 V(B) = ${f(vth, 'V')}. This is V_th.`,
      `Switch every source off (voltage sources become wires, current sources become gaps), then push a 1 A test current into the terminals. The voltage that appears, ${f(rth, 'V')} per amp, is R_th = ${f(rth, '\u03A9')}.`,
      `The equivalent is ${f(vth, 'V')} in series with ${f(rth, '\u03A9')}.`,
      ...extra.lines,
    ],
    check: extra.check,
    sketch: { kind: 'thevenin', a: t.aName, b: t.bName, main: f(vth, 'V'), rail: f(rth, '\u03A9') },
  };
}

export function nortonOutcome(doc: Doc, t: Terminals): Outcome {
  const { vth, rth } = thevenin(t);
  const inn = vth / rth;
  const isc = shortCurrent(t);
  const extra = loadLines(t, vth, rth, doc);
  return {
    title: 'Norton equivalent',
    facts: [{ label: 'I_N', value: f(inn, 'A') }, { label: 'R_N', value: f(rth, '\u03A9') }],
    steps: [
      `Look into ${where(t)}.`,
      `Find the Thevenin pair first: V_th = ${f(vth, 'V')} and R_th = ${f(rth, '\u03A9')}.`,
      `Source transformation: I_N = V_th / R_th = ${f(vth, 'V')} / ${f(rth, '\u03A9')} = ${f(inn, 'A')}, and R_N = R_th = ${f(rth, '\u03A9')}.`,
      `The equivalent is a ${f(inn, 'A')} current source in parallel with ${f(rth, '\u03A9')}.`,
      ...extra.lines,
    ],
    check: Number.isFinite(isc)
      ? (close(isc, Math.abs(inn)) ? `Check: shorting the terminals in the real circuit gives ${f(isc, 'A')}, which equals I_N.` : `Check: shorting the terminals gives ${f(isc, 'A')}, which differs from I_N.`)
      : extra.check,
    sketch: { kind: 'norton', a: t.aName, b: t.bName, main: f(inn, 'A'), rail: f(rth, '\u03A9') },
  };
}

export function maxPowerOutcome(doc: Doc, t: Terminals): Outcome {
  const { vth, rth } = thevenin(t);
  const pmax = (vth * vth) / (4 * rth);
  const steps = [
    `Look into ${where(t)}: V_th = ${f(vth, 'V')}, R_th = ${f(rth, '\u03A9')}.`,
    `A load takes the most power when R_L = R_th, so the best load is ${f(rth, '\u03A9')}.`,
    `P_max = V_th\u00B2 / (4 R_th) = ${f(vth, 'V')}\u00B2 / (4 \u00D7 ${f(rth, '\u03A9')}) = ${f(pmax, 'W')}.`,
    `At that point half of V_th (${f(vth / 2, 'V')}) sits across the load and half is lost inside the source, so the efficiency is 50%.`,
  ];
  if (t.load && t.load.kind === 'R') {
    const il = vth / (rth + t.load.value);
    const pl = il * il * t.load.value;
    steps.push(`${t.load.name} = ${f(t.load.value, '\u03A9')} takes ${f(pl, 'W')}, which is ${Number(((pl / pmax) * 100).toFixed(1))}% of the maximum.`);
  }
  return {
    title: 'Maximum power transfer',
    facts: [{ label: 'R_L for max', value: f(rth, '\u03A9') }, { label: 'P_max', value: f(pmax, 'W') }, { label: 'V_th', value: f(vth, 'V') }],
    steps,
    sketch: { kind: 'thevenin', a: t.aName, b: t.bName, main: f(vth, 'V'), rail: f(rth, '\u03A9') },
  };
}

export function superpositionOutcome(doc: Doc, targetId: string, what: 'current' | 'voltage'): Outcome {
  const target = doc.parts.find((p) => p.id === targetId);
  if (!target || isSource(target) || target.kind === 'GND') throw new Error('Choose a resistor, capacitor or inductor to look at.');
  const live = doc.parts.filter(isSource);
  if (live.length < 2) throw new Error('Superposition needs at least two sources. With one source, just read the answer from the DC result.');
  const unit = what === 'current' ? 'A' : 'V';
  const read = (d: Doc) => {
    const el = solveDC(d).sol.elements.find((e) => e.part.id === targetId);
    if (!el) throw new Error('That part is not part of the solved circuit.');
    return what === 'current' ? el.i.re : el.v.re;
  };
  const rows = live.map((s) => {
    const parts = doc.parts.map((p) => (isSource(p) && p.id !== s.id ? { ...p, value: 0, src: 'dc' as const } : p));
    return { s, v: guard(() => read({ parts, wires: doc.wires })) };
  });
  const total = rows.reduce((a, r) => a + r.v, 0);
  const whole = guard(() => read(doc));
  const dir = what === 'current' ? 'through' : 'across';
  return {
    title: 'Superposition',
    facts: [{ label: `${what === 'current' ? 'I' : 'V'}(${target.name})`, value: f(total, unit) }],
    steps: [
      `Find the ${what} ${dir} ${target.name}, counted from its first terminal to its second.`,
      ...rows.map((r, i) => `Source ${i + 1}: ${r.s.name} alone (every other source switched off) gives ${f(r.v, unit)}.`),
      `Add the contributions: ${rows.map((r) => f(r.v, unit)).join(' + ')} = ${f(total, unit)}.`,
    ],
    check: close(total, whole)
      ? `Check: solving with all sources on gives ${f(whole, unit)}, the same total.`
      : `Check: solving with all sources on gives ${f(whole, unit)}, which differs. Superposition only holds for linear circuits.`,
  };
}

export function deltaWyeOutcome(doc: Doc, ids: string[]): Outcome {
  const { nodeOf } = buildNodes(doc.parts, doc.wires);
  const rs = ids.map((id) => doc.parts.find((p) => p.id === id));
  if (rs.some((p) => !p || p.kind !== 'R') || new Set(ids).size !== 3) throw new Error('Choose three different resistors.');
  const parts = rs as Part[];
  const ends = parts.map((p) => [nodeOf.get(p.id + '.a'), nodeOf.get(p.id + '.b')] as [number, number]);
  const count = new Map<number, number>();
  ends.flat().forEach((n) => count.set(n, (count.get(n) ?? 0) + 1));
  const nm = (n: number) => 'N' + n;
  const Ohm = '\u03A9';
  if (count.size === 3 && [...count.values()].every((c) => c === 2)) {
    // delta: each node is shared by two resistors. R at a node = (product of its two) / (sum of all three)
    const S = parts.reduce((a, p) => a + p.value, 0);
    const out = [...count.keys()].map((n) => {
      const two = parts.filter((_, i) => ends[i].includes(n));
      return { n, name: two.map((p) => p.name).join(' and '), r: (two[0].value * two[1].value) / S };
    });
    return {
      title: 'Delta to wye',
      facts: out.map((o) => ({ label: `R at ${nm(o.n)}`, value: f(o.r, Ohm) })),
      steps: [
        `The three resistors form a delta between ${out.map((o) => nm(o.n)).join(', ')}.`,
        `Sum of the delta resistors: ${parts.map((p) => f(p.value, Ohm)).join(' + ')} = ${f(S, Ohm)}.`,
        ...out.map((o) => `Wye arm at ${nm(o.n)}: (${o.name}) multiplied together, divided by the sum = ${f(o.r, Ohm)}.`),
        'Replace the delta with these three arms, joined at a new centre node.',
      ],
    };
  }
  const common = [...count.entries()].find(([, c]) => c === 3)?.[0];
  if (count.size === 4 && common !== undefined) {
    // wye: three arms meet at one centre node
    const arms = parts.map((p, i) => ({ p, outer: ends[i].find((n) => n !== common) as number }));
    const T = arms[0].p.value * arms[1].p.value + arms[1].p.value * arms[2].p.value + arms[2].p.value * arms[0].p.value;
    const out = [0, 1, 2].map((i) => {
      const opp = arms[(i + 2) % 3];
      const x = arms[i];
      const y = arms[(i + 1) % 3];
      return { a: x.outer, b: y.outer, r: T / opp.p.value, opp: opp.p.name };
    });
    return {
      title: 'Wye to delta',
      facts: out.map((o) => ({ label: `R between ${nm(o.a)} and ${nm(o.b)}`, value: f(o.r, Ohm) })),
      steps: [
        `The three resistors meet at ${nm(common)}, so they form a wye with arms to ${arms.map((a) => nm(a.outer)).join(', ')}.`,
        `Sum of pair products: ${arms.map((a, i) => `${a.p.name}\u00D7${arms[(i + 1) % 3].p.name}`).join(' + ')} = ${f(T, Ohm + '\u00B2')}.`,
        ...out.map((o) => `Delta side between ${nm(o.a)} and ${nm(o.b)}: that sum divided by the opposite arm ${o.opp} = ${f(o.r, Ohm)}.`),
      ],
    };
  }
  throw new Error('Those three resistors do not form a delta (a triangle of three nodes) or a wye (three arms meeting at one node).');
}

/* ---------------------------- netlists ---------------------------- */

const SUFFIX: [string, number][] = [['T', 1e12], ['G', 1e9], ['M', 1e6], ['k', 1e3], ['', 1], ['m', 1e-3], ['u', 1e-6], ['n', 1e-9], ['p', 1e-12], ['f', 1e-15]];

export function plainSI(v: number): string {
  if (v === 0) return '0';
  const a = Math.abs(v);
  const [sfx, scale] = SUFFIX.find(([, s]) => a >= s * 0.9999999) ?? SUFFIX[SUFFIX.length - 1];
  return String(Number((v / scale).toPrecision(6))) + sfx;
}

/** k kilo, M or meg mega, m milli, u micro, n nano, p pico, f femto, G giga, T tera. */
export function parseValue(tok: string): number | null {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(meg|[TGMkmu\u00B5npf])?(?:[A-Za-z\u03A9]*)$/i.exec(tok.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const raw = m[2] ?? '';
  const scale = raw.toLowerCase() === 'meg' || raw === 'M' ? 1e6 : raw === 'G' ? 1e9 : raw === 'T' ? 1e12 : raw === 'k' || raw === 'K' ? 1e3 : raw === 'm' ? 1e-3 : raw === 'u' || raw === '\u00B5' ? 1e-6 : raw === 'n' ? 1e-9 : raw === 'p' ? 1e-12 : raw === 'f' ? 1e-15 : 1;
  const v = n * scale;
  return Number.isFinite(v) ? v : null;
}

export function toNetlist(doc: Doc): string {
  const { nodeOf } = buildNodes(doc.parts, doc.wires);
  const lines = doc.parts.filter((p) => p.kind !== 'GND').map((p) => {
    const a = nodeOf.get(p.id + '.a');
    const b = nodeOf.get(p.id + '.b');
    return `${p.id} ${a ?? '?'} ${b ?? '?'} ${plainSI(p.value)}${p.src === 'ac' ? ' ac' : ''}`;
  });
  return ['* node 0 is ground; k kilo, M mega, m milli, u micro, n nano, p pico', ...lines].join('\n');
}

export function netlistToDoc(text: string): { doc: Doc | null; errors: string[] } {
  const errors: string[] = [];
  type Row = { id: string; kind: Part['kind']; n1: string; n2: string; value: number; ac: boolean };
  const rows: Row[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line || /^[*#]/.test(line)) return;
    const t = line.split(/\s+/);
    const at = `Line ${i + 1}: `;
    const kind = t[0][0].toUpperCase();
    if (!'RCLVI'.includes(kind) || !/^[A-Za-z][A-Za-z0-9_]{0,11}$/.test(t[0])) { errors.push(`${at}"${t[0]}" is not a part name. Start with R, C, L, V or I, for example R1.`); return; }
    if (t.length < 4) { errors.push(`${at}write it as  ${t[0]} node1 node2 value`); return; }
    if (seen.has(t[0].toUpperCase())) { errors.push(`${at}${t[0]} is used twice.`); return; }
    if (!/^\w{1,12}$/.test(t[1]) || !/^\w{1,12}$/.test(t[2]) || t[1] === t[2]) { errors.push(`${at}${t[0]} needs two different node names (letters, digits, underscore).`); return; }
    const value = parseValue(t[3]);
    if (value === null || ('RCL'.includes(kind) && value <= 0)) { errors.push(`${at}"${t[3]}" is not a usable value for ${t[0]}.`); return; }
    seen.add(t[0].toUpperCase());
    rows.push({ id: t[0], kind: kind as Part['kind'], n1: t[1], n2: t[2], value, ac: (t[4] ?? '').toLowerCase() === 'ac' });
  });
  if (!rows.length && !errors.length) errors.push('Write at least one part, for example  V1 1 0 12');
  if (rows.length > 28) errors.push('The canvas holds up to 28 parts.');
  if (rows.length && !rows.some((r) => r.n1 === '0' || r.n2 === '0')) errors.push('Connect at least one part to node 0, the ground.');
  if (errors.length) return { doc: null, errors };

  const parts: Part[] = [];
  const wires: Wire[] = [];
  const ends = new Map<string, string[]>();
  const join = (node: string, pin: string) => { const l = ends.get(node); if (l) l.push(pin); else ends.set(node, [pin]); };
  rows.forEach((r, i) => {
    parts.push({
      id: r.id, kind: r.kind, name: r.id, x: 6 + (i % 7) * 5, y: 7 + Math.floor(i / 7) * 5, rot: 1, value: r.value,
      ...(r.kind === 'V' || r.kind === 'I' ? { src: r.ac ? ('ac' as const) : ('dc' as const), phase: 0 } : {}),
    } as Part);
    join(r.n1, r.id + '.a');
    join(r.n2, r.id + '.b');
  });
  parts.push({ id: 'G1', kind: 'GND', name: 'GND', x: 3, y: 24, rot: 0, value: 0 } as Part);
  for (const pin of ends.get('0') ?? []) wires.push({ id: pin + '~G1.a', a: pin, b: 'G1.a' });
  for (const [node, list] of ends) {
    if (node === '0') continue;
    for (let k = 1; k < list.length; k++) wires.push({ id: list[0] + '~' + list[k], a: list[0], b: list[k] });
  }
  return { doc: { parts, wires }, errors };
}
