// First- and second-year staples: DC and AC circuits, power, machines, gain and lines.
// Each one needs every value it uses; otherwise it stays quiet.
import { done } from './engSolve';
import { asksMore } from './asksMore';
import type { SolveResult } from './supabase';

const n = (x: number) => String(Number(x.toPrecision(6)));
const PRE: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, '': 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
const NUM = '(\\d+(?:\\.\\d+)?)';
const OHM = '(?:\\u03A9|\\u2126|[Oo]hms?)';
/** every value carrying this unit, in the order written */
const all = (q: string, unit: string) =>
  [...q.matchAll(new RegExp(`(?<![\\w.^-])${NUM}\\s*([pnuµμmkKMG]?)(?:${unit})(?![A-Za-z0-9/])`, 'g'))].map((m) => Number(m[1]) * PRE[m[2]]);
const one = (q: string, unit: string) => { const v = all(q, unit); return v.length === 1 ? v[0] : undefined; };
const unit = (u: string) => `\\,\\text{${u}}`;
/** a short answer: a line per step, everything asked for in the box */
const out = (parts: [string, string, number, string][], steps: string[], meaning: string) =>
  done(parts.map(([name, , v, u]) => `${name} = ${n(v)}${u ? ` ${u}` : ''}`).join(', '), steps,
    parts.map(([, sym, v, u]) => `${sym} = ${n(v)}${u ? unit(u === 'Ω' ? '\\Omega' : u).replace('\\text{\\Omega}', '\\Omega') : ''}`).join(',\\quad '), meaning);

function resistors(q: string): SolveResult | null {
  const series = /\bin series\b/i.test(q), parallel = /\bin parallel\b/i.test(q);
  if (!/\bresistors\b/i.test(q) || series === parallel || /capacitor|inductor|bridge|delta|star|internal/i.test(q)) return null;
  const R = all(q, OHM);
  const count = /\b(two|three|four|five)\s+(?:\w+\s+)?resistors/i.exec(q);
  if (R.length < 2 || (count && { two: 2, three: 3, four: 4, five: 5 }[count[1].toLowerCase() as 'two'] !== R.length)) return null;
  const Req = series ? R.reduce((s, r) => s + r, 0) : 1 / R.reduce((s, r) => s + 1 / r, 0);
  const V = one(q, 'V');
  const parts: [string, string, number, string][] = [['Req', 'R_{eq}', Req, 'Ω']];
  const steps = [`**1. Combine:** $${series ? `R_{eq} = ${R.map(n).join(' + ')}` : `\\dfrac{1}{R_{eq}} = ${R.map((r) => `\\dfrac{1}{${n(r)}}`).join(' + ')}`}$, so $R_{eq} = ${n(Req)}\\,\\Omega$.`];
  if (V !== undefined) { parts.push(['I', 'I', V / Req, 'A']); steps.push(`**2. Total current:** $I = V/R_{eq} = ${n(V)}/${n(Req)} = ${n(V / Req)}$ A`); }
  else if (/current/i.test(q)) return null;
  return out(parts, steps, series ? 'In series the same current flows through each resistor.' : 'In parallel the same voltage is across each resistor.');
}

function divider(q: string): SolveResult | null {
  if (!/voltage divider|potential divider/i.test(q) || /load/i.test(q)) return null;
  const pick = (re: string, u: string) => { const m = new RegExp(`(?:${re})\\s*=?\\s*${NUM}\\s*([kKMm]?)(?:${u})`).exec(q); return m ? Number(m[1]) * PRE[m[2]] : undefined; };
  const r1 = pick('R1|R_1', OHM), r2 = pick('R2|R_2', OHM), v = one(q, 'V'), across = /across\s+R_?([12])/i.exec(q);
  if (!r1 || !r2 || v === undefined || !across) return null;
  const r = across[1] === '1' ? r1 : r2, vo = (v * r) / (r1 + r2);
  return out([['Vout', 'V_{out}', vo, 'V']], [`**Divider rule:** $V_{out} = V_{in}\\dfrac{R_${across[1]}}{R_1+R_2} = ${n(v)} \\times \\dfrac{${n(r)}}{${n(r1 + r2)}} = ${n(vo)}$ V`], 'This holds when nothing draws current from the output.');
}

function stored(q: string): SolveResult | null {
  if (!/energy stored/i.test(q) || /series|parallel|plates|per unit|density/i.test(q)) return null;
  const C = one(q, 'F'), L = one(q, 'H'), V = one(q, 'V'), I = one(q, 'A');
  if (C !== undefined && V !== undefined && L === undefined) return out([['W', 'W', 0.5 * C * V * V, 'J']], [`**Formula:** $W = \\tfrac12 CV^2 = \\tfrac12(${n(C)})(${n(V)})^2 = ${n(0.5 * C * V * V)}$ J`], 'The energy is held in the electric field.');
  if (L !== undefined && I !== undefined && C === undefined) return out([['W', 'W', 0.5 * L * I * I, 'J']], [`**Formula:** $W = \\tfrac12 LI^2 = \\tfrac12(${n(L)})(${n(I)})^2 = ${n(0.5 * L * I * I)}$ J`], 'The energy is held in the magnetic field.');
  return null;
}

function reactance(q: string): SolveResult | null {
  const xl = /inductive reactance/i.test(q), xc = /capacitive reactance/i.test(q);
  if (xl === xc || /series|parallel|resist/i.test(q)) return null;
  const f = one(q, 'Hz'), E = one(q, xl ? 'H' : 'F');
  if (!f || !E) return null;
  const X = xl ? 2 * Math.PI * f * E : 1 / (2 * Math.PI * f * E), V = one(q, 'V');
  const parts: [string, string, number, string][] = [[xl ? 'XL' : 'XC', xl ? 'X_L' : 'X_C', X, 'Ω']];
  const steps = [`**1. Reactance:** $${xl ? 'X_L = 2\\pi fL' : 'X_C = \\dfrac{1}{2\\pi fC}'} = ${n(X)}\\,\\Omega$`];
  if (/current/i.test(q)) { if (V === undefined) return null; parts.push(['I', 'I', V / X, 'A']); steps.push(`**2. Current:** $I = V/X = ${n(V / X)}$ A`); }
  return out(parts, steps, xl ? 'The current lags the voltage by 90°.' : 'The current leads the voltage by 90°.');
}

function seriesRL(q: string): SolveResult | null {
  if (!/series (?:RL|R-L)\b/i.test(q)) return null;
  const pick = (re: string) => { const m = new RegExp(`\\b(?:${re})\\s*=\\s*${NUM}\\s*${OHM}`).exec(q); return m ? Number(m[1]) : undefined; };
  const R = pick('R'), X = pick('XL|X_L'), V = one(q, 'V');
  if (!R || X === undefined || V === undefined) return null;
  const Z = Math.hypot(R, X), I = V / Z, pf = R / Z, P = I * I * R;
  return out([['Z', 'Z', Z, 'Ω'], ['I', 'I', I, 'A'], ['pf', '\\text{pf}', pf, ''], ['P', 'P', P, 'W']], [
    `**1. Impedance:** $Z = \\sqrt{R^2 + X_L^2} = ${n(Z)}\\,\\Omega$`, `**2. Current:** $I = V/Z = ${n(I)}$ A`,
    `**3. Power factor:** $R/Z = ${n(pf)}$ lagging`, `**4. Power:** $P = I^2R = ${n(P)}$ W`,
  ], 'Only the resistance uses real power.');
}

function sine(q: string): SolveResult | null {
  const m = new RegExp(`\\b[vi]\\s*(?:\\(t\\))?\\s*=\\s*${NUM}\\s*\\*?\\s*(?:sin|cos)\\s*\\(?\\s*${NUM}\\s*\\*?\\s*(?:pi|π)?\\s*t`, 'i').exec(q);
  if (!m || !/rms|frequency|peak|average/i.test(q) || /(pi|π)\s*t/i.test(q) || /half|full|rectif/i.test(q)) return null;
  const Vm = Number(m[1]), w = Number(m[2]), rms = Vm / Math.SQRT2, f = w / (2 * Math.PI);
  return out([['rms', 'V_{rms}', rms, ''], ['f', 'f', f, 'Hz']], [
    `**1. RMS:** $V_m/\\sqrt2 = ${n(Vm)}/\\sqrt2 = ${n(rms)}$`, `**2. Frequency:** $f = \\omega/2\\pi = ${n(w)}/2\\pi = ${n(f)}$ Hz`,
  ], 'The RMS value gives the same heating as a DC value of that size.');
}

function power(q: string): SolveResult | null {
  if (!/power (?:dissipated|consumed|absorbed)/i.test(q) || !/resistor/i.test(q) || /series|parallel|resistors|rms|ac\b/i.test(q)) return null;
  const R = one(q, OHM), I = one(q, 'A'), V = one(q, 'V');
  if (!R || (I === undefined) === (V === undefined)) return null;
  const P = I !== undefined ? I * I * R : (V! * V!) / R;
  return out([['P', 'P', P, 'W']], [`**Formula:** $P = ${I !== undefined ? 'I^2R' : 'V^2/R'} = ${n(P)}$ W`], 'This power leaves the resistor as heat.');
}

function maxPower(q: string): SolveResult | null {
  if (!/maximum power/i.test(q) || !/internal resistance|thevenin resistance/i.test(q)) return null;
  const V = one(q, 'V'), R = one(q, OHM);
  if (V === undefined || !R) return null;
  return out([['RL', 'R_L', R, 'Ω'], ['Pmax', 'P_{max}', (V * V) / (4 * R), 'W']], [`**1. Match the load:** $R_L = R_{int} = ${n(R)}\\,\\Omega$`, `**2. Power:** $P_{max} = \\dfrac{V^2}{4R} = ${n((V * V) / (4 * R))}$ W`], 'At maximum power transfer only half the power reaches the load.');
}

function transformerCurrents(q: string): SolveResult | null {
  if (!/transformer/i.test(q) || !/full[\s-]load/i.test(q) || !/current/i.test(q) || /three|3[\s-]?phase|efficiency|loss/i.test(q)) return null;
  const s = one(q, 'VA'), v = new RegExp(`${NUM}\\s*/\\s*${NUM}\\s*V\\b`).exec(q);
  if (!s || !v) return null;
  const V1 = Number(v[1]), V2 = Number(v[2]);
  return out([['I1', 'I_1', s / V1, 'A'], ['I2', 'I_2', s / V2, 'A']], [`**1. Primary:** $I_1 = S/V_1 = ${n(s)}/${n(V1)} = ${n(s / V1)}$ A`, `**2. Secondary:** $I_2 = S/V_2 = ${n(s)}/${n(V2)} = ${n(s / V2)}$ A`], 'The lower-voltage side carries the larger current.');
}

function dcMachine(q: string): SolveResult | null {
  if (/generator/i.test(q) && /conductors/i.test(q) && /e\.?m\.?f/i.test(q)) {
    const P = /(\d+)[\s-]*poles?\b/i.exec(q), Z = new RegExp(`${NUM}\\s*(?:armature )?conductors`, 'i').exec(q);
    const flux = one(q, 'Wb'), N = one(q, '(?:rpm|r/min)'), lap = /\blap\b/i.test(q), wave = /\bwave\b/i.test(q);
    if (!P || !Z || !flux || !N || lap === wave) return null;
    const p = Number(P[1]), A = lap ? p : 2, E = (p * flux * Number(Z[1]) * N) / (60 * A);
    return out([['E', 'E', E, 'V']], [`**1. Parallel paths:** ${lap ? 'lap' : 'wave'} winding, so $A = ${A}$.`, `**2. EMF:** $E = \\dfrac{P\\phi ZN}{60A} = ${n(E)}$ V`], 'Flux is in webers per pole and speed in rev/min.');
  }
  if (/series motor/i.test(q) && /back[\s-]*e\.?m\.?f/i.test(q) && /(total|totalling|and (?:series )?field resistance)/i.test(q)) {
    const V = one(q, 'V'), I = one(q, 'A'), R = one(q, OHM);
    if (V === undefined || I === undefined || R === undefined || /brush/i.test(q)) return null;
    return out([['Eb', 'E_b', V - I * R, 'V']], [`**Series motor:** $E_b = V - I(R_a + R_{se}) = ${n(V)} - ${n(I)} \\times ${n(R)} = ${n(V - I * R)}$ V`], 'The same current flows through the armature and the field.');
  }
  return null;
}

function gains(q: string): SolveResult | null {
  const vg = /(voltage|current|power) gain of\s*(\d+(?:\.\d+)?)/i.exec(q);
  if (vg && /\bdB\b|decibel/i.test(q)) {
    const k = vg[1].toLowerCase() === 'power' ? 10 : 20, v = k * Math.log10(Number(vg[2]));
    return out([['Gain', 'G', v, 'dB']], [`**Formula:** $G = ${k}\\log_{10}(${vg[2]}) = ${n(v)}$ dB`], 'Use 20 log for voltage or current and 10 log for power.');
  }
  if (/\bdBm\b/.test(q) && /express|convert|in dBm/i.test(q)) {
    const P = one(q, 'W');
    if (!P) return null;
    return out([['P', 'P', 10 * Math.log10(P / 1e-3), 'dBm']], [`**Formula:** $P_{dBm} = 10\\log_{10}\\dfrac{P}{1\\,\\text{mW}} = ${n(10 * Math.log10(P / 1e-3))}$`], 'dBm measures power relative to 1 mW.');
  }
  if (/open[\s-]loop gain/i.test(q) && /feedback (?:factor|fraction)/i.test(q) && /closed[\s-]loop gain/i.test(q) && !/positive/i.test(q)) {
    const A = /open[\s-]loop gain\s*(?:=|of|is)?\s*(\d+(?:\.\d+)?)/i.exec(q), B = /feedback (?:factor|fraction)\s*(?:=|of|is)?\s*(\d*\.?\d+)/i.exec(q);
    if (!A || !B) return null;
    const v = Number(A[1]) / (1 + Number(A[1]) * Number(B[1]));
    return out([['Af', 'A_f', v, '']], [`**Negative feedback:** $A_f = \\dfrac{A}{1 + A\\beta} = \\dfrac{${A[1]}}{1 + ${A[1]} \\times ${B[1]}} = ${n(v)}$`], 'Feedback trades gain for stability and bandwidth.');
  }
  if (/\bDAC\b|digital[\s-]to[\s-]analog/i.test(q) && /resolution|step size/i.test(q)) {
    const bits = /(\d+)[\s-]*bits?\b/i.exec(q), V = one(q, 'V');
    if (!bits || !V || Number(bits[1]) > 32) return null;
    const step = V / (2 ** Number(bits[1]) - 1);
    return out([['Resolution', '\\Delta', step * 1000, 'mV']], [`**Formula:** $\\Delta = \\dfrac{V_{FS}}{2^n - 1} = ${n(step * 1000)}$ mV`], 'Some books divide by 2^n; use your course convention.');
  }
  return null;
}

function lines(q: string): SolveResult | null {
  if (/dipole/i.test(q) && /half[\s-]?wave/i.test(q) && /length|how long/i.test(q)) {
    const f = one(q, 'Hz');
    if (!f) return null;
    return out([['Length', 'l', 3e8 / (2 * f), 'm']], [`**Formula:** $l = \\lambda/2 = \\dfrac{c}{2f} = ${n(3e8 / (2 * f))}$ m`], 'A practical dipole is cut about 5% shorter.');
  }
  if (/characteristic impedance/i.test(q) && /lossless/i.test(q)) {
    const pick = (u: string) => { const m = new RegExp(`${NUM}\\s*([pnuµμm]?)${u}/m`).exec(q); return m ? Number(m[1]) * PRE[m[2]] : undefined; };
    const L = pick('H'), C = pick('F');
    if (!L || !C) return null;
    return out([['Z0', 'Z_0', Math.sqrt(L / C), 'Ω']], [`**Lossless line:** $Z_0 = \\sqrt{L/C} = ${n(Math.sqrt(L / C))}\\,\\Omega$`], 'Terminating the line in Z0 gives no reflection.');
  }
  return null;
}

export function solveBasics(query: string): SolveResult | null {
  const q = query.trim();
  if (q.length > 400) return null;
  for (const run of [resistors, divider, stored, reactance, seriesRL, sine, power, maxPower, transformerCurrents, dcMachine, gains, lines]) {
    const r = run(q);
    if (r) return asksMore(q, r.answer) ? null : r;
  }
  return null;
}
