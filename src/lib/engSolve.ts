// Exact engines for common electronics, power and control questions. Each one reads the numbers it needs from the
// question, solves with the standard formulas, and shows the working. If a number is missing it says nothing and
// the question carries on to the rest of the pipeline.
import { poleDiagram } from './poleDiagram';
import type { SolveResult } from './supabase';

/* ---------------------------- reading numbers ---------------------------- */

const PREFIX: Record<string, number> = { T: 1e12, G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, '\u00B5': 1e-6, '\u03BC': 1e-6, n: 1e-9, p: 1e-12 };
const NUM = '([-+]?\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?)';

/** Reads "Rf = 47 kΩ", "f = 50 Hz", "V1 is 230 V": the number after a label, with its prefix. */
export function grab(q: string, labels: string[], units: string): number | undefined {
  const names = labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(?:^|[^A-Za-z0-9_])(?:${names})\\s*(?:=|:|\\bis\\b|\\bof\\b|\\bequals\\b)\\s*\\u00B1?\\s*${NUM}\\s*(T|G|M|k|K|m|u|\\u00B5|\\u03BC|n|p)?\\s*(?:${units})?`);
  const m = re.exec(q);
  if (!m) {
    // a label written without "=" ("Rf 90k", "Vcc 12 V"): read only when the unit after it fits
    const l = new RegExp(`(?:^|[^A-Za-z0-9_])(?:${names})\\s+${NUM}(?:\\s*([A-Za-z\\u03A9\\u00B5\\u03BC/]+))?`).exec(q);
    if (!l) return undefined;
    const tail = l[2] ?? '';
    const fit = !units || !tail ? [] : new RegExp(`^(T|G|M|k|K|m|u|\\u00B5|\\u03BC|n|p)?(?:${units})?$`).exec(tail);
    if (fit === null) return undefined;
    return Number(l[1]) * (fit[1] ? PREFIX[fit[1]] ?? 1 : 1);
  }
  const n = Number(m[1]);
  const sfx = m[2];
  return sfx ? n * (PREFIX[sfx] ?? 1) : n;
}
/** A number with a unit anywhere in the text, e.g. "10 kW", "400 V". */
export function withUnit(q: string, unit: string): number[] {
  const re = new RegExp(`${NUM}\\s*(T|G|M|k|K|m|u|\\u00B5|\\u03BC|n|p)?\\s*${unit}\\b`, 'g');
  return [...q.matchAll(re)].map((m) => Number(m[1]) * (m[2] ? PREFIX[m[2]] ?? 1 : 1));
}

const OHM = '(?:\\u03A9|ohms?|Ohms?)';
const UNIT_TEX: Record<string, string> = { '\u03A9': '\\Omega', V: 'V', A: 'A', W: 'W', Hz: '\\text{Hz}', F: 'F', H: 'H', s: 's', VA: '\\text{VA}', var: '\\text{var}', rpm: '\\text{ rpm}', '': '' };
/** 4700 -> $4.7\,\text{k}\Omega$ */
export function tex(v: number, unit = ''): string {
  if (!Number.isFinite(v)) return '\\infty';
  const u = UNIT_TEX[unit] ?? unit;
  if (v === 0) return `0\\,${u}`.trim();
  const steps: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, '\\mu '], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
  const a = Math.abs(v);
  const [scale, p] = steps.find(([s]) => a >= s * 0.9999) ?? steps[steps.length - 1];
  const num = Number((v / scale).toPrecision(4));
  const pre = p ? (p.startsWith('\\') ? p : `\\text{${p}}`) : '';
  return `${num}\\,${pre}${u}`.replace(/\\,$/, '');
}
export const plain = (v: number, unit: string) => {
  const steps: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, '\u00B5'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
  const a = Math.abs(v);
  if (v === 0) return `0 ${unit}`;
  const [scale, p] = steps.find(([s]) => a >= s * 0.9999) ?? steps[steps.length - 1];
  return `${Number((v / scale).toPrecision(4))} ${p}${unit}`;
};
export const g = (v: number, d = 4) => String(Number(v.toPrecision(d)));

export function done(answer: string, steps: string[], boxed: string, meaning: string): SolveResult {
  return { answer, interpretation: meaning, formula: '', steps: [...steps, `$$\\boxed{${boxed}}$$`], insight: '', circuit_type: 'AI Reasoning (computed)' };
}

/* ---------------------------- op-amps ---------------------------- */

function opamp(q: string): SolveResult | null {
  if (!/op[- ]?amp|operational amplifier|inverting\s+amp(?:lifier)?\b|non-?\s*inverting|voltage follower/i.test(q)) return null;
  const rf = grab(q, ['Rf', 'RF', 'R_f', 'R_F', 'feedback resistor'], OHM);
  const rin = grab(q, ['Rin', 'R_in', 'R1', 'R_1', 'input resistor'], OHM);
  const vin = grab(q, ['Vin', 'V_in', 'Vi', 'input voltage'], '(?:V|volts?)');
  const railText = /\u00B1\s*(\d+(?:\.\d+)?)\s*V/.exec(q)?.[1];
  const rail = grab(q, ['Vcc', 'Vsat', 'rails', 'supply'], '(?:V|volts?)') ?? (railText ? Number(railText) : undefined);
  const non = /non-?\s*inverting/i.test(q);
  const follower = /voltage follower|unity[- ]gain buffer/i.test(q);
  if (follower) {
    return done(vin !== undefined ? `Vout = ${plain(vin, 'V')}` : 'Gain = 1', [
      'A voltage follower connects the output straight to the inverting input, so $R_f = 0$ and there is no input resistor to ground.',
      '$A_v = 1 + \\dfrac{R_f}{R_{in}} \\to 1$, so the output copies the input.',
    ], vin !== undefined ? `V_{out} = V_{in} = ${tex(vin, 'V')}` : 'A_v = 1', 'The follower has gain 1, but it draws almost no current from the source and can drive a heavy load. That is why it is used as a buffer.');
  }
  if (rf === undefined || rin === undefined || rin <= 0) return null;
  const gain = non ? 1 + rf / rin : -rf / rin;
  const steps = [
    `Given: ${non ? 'a non-inverting' : 'an inverting'} amplifier with $R_f = ${tex(rf, '\u03A9')}$ and $R_{in} = ${tex(rin, '\u03A9')}$${vin !== undefined ? ` and $V_{in} = ${tex(vin, 'V')}$` : ''}.`,
    non
      ? `For the non-inverting amplifier the gain is $A_v = 1 + \\dfrac{R_f}{R_{in}} = 1 + \\dfrac{${g(rf)}}{${g(rin)}} = ${g(gain)}$.`
      : `For the inverting amplifier the gain is $A_v = -\\dfrac{R_f}{R_{in}} = -\\dfrac{${g(rf)}}{${g(rin)}} = ${g(gain)}$. The minus sign means the output is inverted.`,
    `In decibels: $20\\log_{10}|A_v| = ${g(20 * Math.log10(Math.abs(gain)))}\\ \\text{dB}$.`,
  ];
  let boxed = `A_v = ${g(gain)}`;
  let answer = `Gain = ${g(gain)}`;
  let meaning = `The output is ${g(Math.abs(gain))} times the input${gain < 0 ? ' and upside down' : ' and in phase with it'}. Gain is set only by the resistor ratio, which is the point of negative feedback.`;
  if (vin !== undefined) {
    const vo = gain * vin;
    steps.push(`Output: $V_{out} = A_v V_{in} = ${g(gain)} \\times ${tex(vin, 'V')} = ${tex(vo, 'V')}$.`);
    boxed = `V_{out} = ${tex(vo, 'V')}`;
    answer = `Vout = ${plain(vo, 'V')}, gain = ${g(gain)}`;
    if (rail !== undefined && Math.abs(vo) > rail - 1.5) {
      steps.push(`The supply is $\\pm ${g(rail)}\\ \\text{V}$ and a general-purpose op-amp saturates about 1.5 V inside it, so the output cannot go beyond about $\\pm ${g(rail - 1.5)}\\ \\text{V}$. The result above is clipped.`);
      meaning = `The ideal answer is ${plain(vo, 'V')}, but the supply limits the real output to about \u00B1${g(rail - 1.5)} V, so the peaks are clipped.`;
      answer = `Gain = ${g(gain)}; the ideal ${plain(vo, 'V')} is clipped to about ${vo < 0 ? '-' : ''}${g(rail - 1.5)} V by the supply`;
      boxed = `V_{out} \\approx ${vo < 0 ? '-' : ''}${g(rail - 1.5)}\\ \\text{V (clipped)}`;
    }
  }
  return done(answer, steps, boxed, meaning);
}

/* ---------------------------- filters and resonance ---------------------------- */

function filter(q: string): SolveResult | null {
  if (!/(low|high)[- ]?pass|cut-?\s*off|corner frequency|-?3\s*dB/i.test(q) || /series rlc|resonan/i.test(q)) return null;
  const r = grab(q, ['R'], OHM);
  const c = grab(q, ['C'], 'F');
  const l = grab(q, ['L'], 'H');
  const f = grab(q, ['f', 'frequency'], '(?:Hz)');
  const high = /high[- ]?pass/i.test(q);
  if (r === undefined || r <= 0) return null;
  const lc = c !== undefined && c > 0 ? 'RC' : l !== undefined && l > 0 ? 'RL' : '';
  if (!lc) return null;
  const fc = lc === 'RC' ? 1 / (2 * Math.PI * r * (c as number)) : r / (2 * Math.PI * (l as number));
  const tau = lc === 'RC' ? r * (c as number) : (l as number) / r;
  const steps = [
    `Given: a ${high ? 'high-pass' : 'low-pass'} ${lc} filter with $R = ${tex(r, '\u03A9')}$ and ${lc === 'RC' ? `$C = ${tex(c as number, 'F')}$` : `$L = ${tex(l as number, 'H')}$`}.`,
    lc === 'RC'
      ? `The cut-off (-3 dB) frequency is $f_c = \\dfrac{1}{2\\pi R C} = \\dfrac{1}{2\\pi \\times ${g(r)} \\times ${g(c as number)}} = ${tex(fc, 'Hz')}$.`
      : `The cut-off (-3 dB) frequency is $f_c = \\dfrac{R}{2\\pi L} = \\dfrac{${g(r)}}{2\\pi \\times ${g(l as number)}} = ${tex(fc, 'Hz')}$.`,
    `The time constant is $\\tau = ${lc === 'RC' ? 'RC' : 'L/R'} = ${tex(tau, 's')}$, and $f_c = \\dfrac{1}{2\\pi\\tau}$.`,
  ];
  let answer = `fc = ${plain(fc, 'Hz')}`;
  let boxed = `f_c = ${tex(fc, 'Hz')}`;
  let meaning = `At ${plain(fc, 'Hz')} the output is 70.7% of the input (down 3 dB) and lags by 45\u00B0. ${high ? 'Below it the signal is blocked; above it the signal passes.' : 'Below it the signal passes; above it the output falls at 20 dB per decade.'}`;
  if (f !== undefined && f > 0) {
    const ratio = f / fc;
    const mag = high ? ratio / Math.sqrt(1 + ratio * ratio) : 1 / Math.sqrt(1 + ratio * ratio);
    const phase = high ? Math.atan(1 / ratio) * (180 / Math.PI) : -Math.atan(ratio) * (180 / Math.PI);
    steps.push(`At $f = ${tex(f, 'Hz')}$ the ratio is $f/f_c = ${g(ratio)}$, so $|H| = ${high ? '\\dfrac{f/f_c}{\\sqrt{1+(f/f_c)^2}}' : '\\dfrac{1}{\\sqrt{1+(f/f_c)^2}}'} = ${g(mag)}$, which is $${g(20 * Math.log10(mag))}\\ \\text{dB}$, and the phase is $${g(phase)}^\\circ$.`);
    answer += `, |H| = ${g(mag)} (${g(20 * Math.log10(mag))} dB) at ${plain(f, 'Hz')}`;
    boxed += `,\\quad |H(${tex(f, 'Hz')})| = ${g(mag)}`;
    meaning += ` At ${plain(f, 'Hz')} the output is ${g(mag * 100, 3)}% of the input.`;
  }
  return done(answer, steps, boxed, meaning);
}

function resonance(q: string): SolveResult | null {
  if (!/resonan|quality factor|\bQ\b|bandwidth/i.test(q) || !/\bRLC\b|series|parallel|resonan/i.test(q)) return null;
  const r = grab(q, ['R'], OHM), l = grab(q, ['L'], 'H'), c = grab(q, ['C'], 'F');
  if (r === undefined || l === undefined || c === undefined || r <= 0 || l <= 0 || c <= 0) return null;
  const parallel = /parallel/i.test(q);
  const w0 = 1 / Math.sqrt(l * c);
  const f0 = w0 / (2 * Math.PI);
  const Q = parallel ? r / (w0 * l) : (w0 * l) / r;
  const bw = f0 / Q;
  const steps = [
    `Given: a ${parallel ? 'parallel' : 'series'} RLC circuit with $R = ${tex(r, '\u03A9')}$, $L = ${tex(l, 'H')}$, $C = ${tex(c, 'F')}$.`,
    `Resonant frequency: $f_0 = \\dfrac{1}{2\\pi\\sqrt{LC}} = ${tex(f0, 'Hz')}$ (so $\\omega_0 = ${g(w0)}\\ \\text{rad/s}$).`,
    parallel ? `Quality factor: $Q = \\dfrac{R}{\\omega_0 L} = ${g(Q)}$.` : `Quality factor: $Q = \\dfrac{\\omega_0 L}{R} = \\dfrac{${g(w0)} \\times ${g(l)}}{${g(r)}} = ${g(Q)}$.`,
    `Bandwidth: $BW = \\dfrac{f_0}{Q} = ${tex(bw, 'Hz')}$, between about $${tex(f0 - bw / 2, 'Hz')}$ and $${tex(f0 + bw / 2, 'Hz')}$.`,
  ];
  return done(`f0 = ${plain(f0, 'Hz')}, Q = ${g(Q)}, BW = ${plain(bw, 'Hz')}`, steps, `f_0 = ${tex(f0, 'Hz')},\\ Q = ${g(Q)},\\ BW = ${tex(bw, 'Hz')}`,
    `The circuit responds most strongly at ${plain(f0, 'Hz')}. A Q of ${g(Q)} means ${Q > 10 ? 'a sharp, narrow peak' : Q > 1 ? 'a moderate peak' : 'a broad, weak peak'}.`);
}

/* ---------------------------- machines and power ---------------------------- */

function induction(q: string): SolveResult | null {
  if (!/induction motor|synchronous speed|\bslip\b/i.test(q)) return null;
  const f = grab(q, ['f', 'frequency'], '(?:Hz)') ?? withUnit(q, 'Hz')[0];
  const poles = /(\d+)[- ]pole/i.exec(q)?.[1] ?? /poles?\s*(?:=|:|is)?\s*(\d+)/i.exec(q)?.[1];
  const P = poles ? Number(poles) : undefined;
  if (f === undefined || P === undefined || P < 2 || P % 2) return null;
  const ns = (120 * f) / P;
  const sPct = /(\d+(?:\.\d+)?)\s*%\s*slip|slip\s*(?:=|of|is)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(q);
  const sFrac = /slip\s*(?:=|of|is)?\s*(0?\.\d+)\b/i.exec(q);
  const nr = /(\d{3,5})\s*rpm/i.exec(q);
  const steps = [`Given: a ${P}-pole induction motor on a ${tex(f, 'Hz')} supply.`, `Synchronous speed: $N_s = \\dfrac{120 f}{P} = \\dfrac{120 \\times ${g(f)}}{${P}} = ${g(ns)}\\ \\text{rpm}$.`];
  if (sPct || sFrac) {
    const s = sPct ? Number(sPct[1] ?? sPct[2]) / 100 : Number(sFrac?.[1]);
    const n = ns * (1 - s);
    steps.push(`Rotor speed: $N_r = N_s (1 - s) = ${g(ns)} \\times (1 - ${g(s)}) = ${g(n)}\\ \\text{rpm}$.`, `Rotor current frequency: $f_r = s f = ${g(s)} \\times ${g(f)} = ${g(s * f)}\\ \\text{Hz}$.`);
    return done(`Ns = ${g(ns)} rpm, rotor speed = ${g(n)} rpm`, steps, `N_s = ${g(ns)}\\ \\text{rpm},\\ N_r = ${g(n)}\\ \\text{rpm}`, `The rotor must turn a little slower than the rotating field, otherwise no current is induced in it. At ${g(s * 100, 3)}% slip it runs ${g(ns - n)} rpm behind.`);
  }
  if (nr) {
    const n = Number(nr[1]);
    if (n >= ns) return null;
    const s = (ns - n) / ns;
    steps.push(`Slip: $s = \\dfrac{N_s - N_r}{N_s} = \\dfrac{${g(ns)} - ${g(n)}}{${g(ns)}} = ${g(s)}$, which is $${g(s * 100, 3)}\\%$.`);
    return done(`Ns = ${g(ns)} rpm, slip = ${g(s * 100, 3)}%`, steps, `s = ${g(s)} = ${g(s * 100, 3)}\\%`, 'Slip is how far the rotor lags the rotating field, as a fraction of the field speed. Small slip (a few percent) is normal at full load.');
  }
  return done(`Ns = ${g(ns)} rpm`, steps, `N_s = ${g(ns)}\\ \\text{rpm}`, 'This is the speed of the rotating magnetic field. The rotor itself always turns slightly slower than this.');
}

function threePhase(q: string): SolveResult | null {
  if (!/three[- ]?phase|3[- ]?phase|\b3\s*\u03C6/i.test(q)) return null;
  const vl = grab(q, ['VL', 'V_L', 'line voltage', 'Vline'], '(?:V)') ?? withUnit(q, 'V')[0];
  const p = withUnit(q, 'W')[0];
  const s = withUnit(q, 'VA')[0];
  const il = grab(q, ['IL', 'I_L', 'line current'], 'A');
  const pfm = /(?:power factor|pf)\s*(?:=|of|is)?\s*(0?\.\d+|1(?:\.0+)?)\s*(lagging|leading)?|(0?\.\d+)\s*(lagging|leading)?\s*(?:power factor|pf)/i.exec(q);
  const pf = pfm ? Number(pfm[1] ?? pfm[3]) : undefined;
  const kind = pfm ? pfm[2] ?? pfm[4] : undefined;
  if (vl === undefined) return null;
  const delta = /delta|\u0394/i.test(q), star = /star|wye|\byconnected\b/i.test(q);
  const steps = [`Given: a balanced three-phase load on a line voltage $V_L = ${tex(vl, 'V')}$${p ? `, real power $P = ${tex(p, 'W')}$` : ''}${s ? `, apparent power $S = ${tex(s, 'VA')}$` : ''}${pf !== undefined ? `, power factor $${g(pf)}$ ${kind ?? ''}` : ''}${il ? `, line current $I_L = ${tex(il, 'A')}$` : ''}.`];
  let i = il, P = p, S = s, ans = '';
  if (i === undefined && S !== undefined) { i = S / (Math.sqrt(3) * vl); steps.push(`Line current: $I_L = \\dfrac{S}{\\sqrt{3} V_L} = \\dfrac{${g(S)}}{\\sqrt{3} \\times ${g(vl)}} = ${tex(i, 'A')}$.`); }
  if (i === undefined && P !== undefined && pf !== undefined && pf > 0) { i = P / (Math.sqrt(3) * vl * pf); steps.push(`For a three-phase load, $P = \\sqrt{3}\\, V_L I_L \\cos\\varphi$, so $I_L = \\dfrac{P}{\\sqrt{3} V_L \\cos\\varphi} = \\dfrac{${g(P)}}{\\sqrt{3} \\times ${g(vl)} \\times ${g(pf)}} = ${tex(i, 'A')}$.`); }
  if (i === undefined) return null;
  S = S ?? Math.sqrt(3) * vl * i;
  steps.push(`Apparent power: $S = \\sqrt{3} V_L I_L = ${tex(S, 'VA')}$.`);
  if (P === undefined && pf !== undefined) { P = S * pf; steps.push(`Real power: $P = S\\cos\\varphi = ${tex(P, 'W')}$.`); }
  if (P !== undefined && pf === undefined && S > 0) steps.push(`Power factor: $\\cos\\varphi = P/S = ${g(P / S)}$.`);
  const pff = pf ?? (P !== undefined ? P / S : undefined);
  if (pff !== undefined && P !== undefined) { const Qv = Math.sqrt(Math.max(0, S * S - P * P)); steps.push(`Reactive power: $Q = \\sqrt{S^2 - P^2} = ${tex(Qv, 'var')}$${kind ? ` (${kind})` : ''}.`); }
  steps.push(`Phase voltage in a star connection is $V_{ph} = V_L/\\sqrt{3} = ${tex(vl / Math.sqrt(3), 'V')}$, and in a delta connection the phase current is $I_{ph} = I_L/\\sqrt{3} = ${tex(i / Math.sqrt(3), 'A')}$.`);
  if (delta && !star) ans = `I_L = ${tex(i, 'A')},\\ I_{ph} = ${tex(i / Math.sqrt(3), 'A')}`;
  else if (star && !delta) ans = `I_L = I_{ph} = ${tex(i, 'A')},\\ V_{ph} = ${tex(vl / Math.sqrt(3), 'V')}`;
  else ans = `I_L = ${tex(i, 'A')},\\ S = ${tex(S, 'VA')}`;
  return done(`IL = ${plain(i, 'A')}, S = ${plain(S, 'VA')}${P !== undefined ? `, P = ${plain(P, 'W')}` : ''}`, steps, ans, 'Three-phase power uses the factor \u221A3 because the three line-to-line voltages are 120\u00B0 apart. A low power factor raises the line current for the same real power, which is why utilities ask for it to be corrected.');
}

function transformer(q: string): SolveResult | null {
  if (!/transformer/i.test(q)) return null;
  // two word orders are tried; if they disagree the value is treated as unknown
  const agree = (patterns: RegExp[], value: (m: RegExpExecArray) => number) => {
    const found = patterns.map((p) => p.exec(q)).filter((m): m is RegExpExecArray => !!m).map(value);
    return found.length && found.every((x) => x === found[0]) ? found[0] : undefined;
  };
  const turns = (side: string) => agree([
    new RegExp(`(\\d+)\\s*(?:turns?\\s*)?(?:(?:on|in)\\s+(?:the\\s+)?)?${side}\\b`, 'i'),
    new RegExp(`\\b${side}\\s*(?:winding\\s*)?(?:has\\s+|with\\s+|of\\s+|:\\s*|=\\s*)?(\\d+)\\s*turns`, 'i'),
  ], (m) => Number(m[1]));
  const volts = (words: string) => agree([
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(k)?V\\b\\s*(?:ac\\s+)?(?:${words})\\b`, 'i'),
    new RegExp(`\\b(?:${words})\\s*(?:voltage\\s*)?(?:is\\s+|of\\s+|=\\s*|:\\s*)?(\\d+(?:\\.\\d+)?)\\s*(k)?V\\b`, 'i'),
  ], (m) => Number(m[1]) * (m[2] ? 1000 : 1));
  const hasTurns = /turns/i.test(q);
  const n1 = grab(q, ['N1', 'N_1'], '(?:turns)?') ?? (hasTurns ? turns('primary') : undefined);
  const n2 = grab(q, ['N2', 'N_2'], '(?:turns)?') ?? (hasTurns ? turns('secondary') : undefined);
  const v1 = grab(q, ['V1', 'V_1', 'Vp', 'primary voltage'], 'V') ?? volts('primary|input|supply|mains');
  const v2 = grab(q, ['V2', 'V_2', 'Vs', 'secondary voltage'], 'V') ?? volts('secondary|output');
  const i1 = grab(q, ['I1', 'I_1', 'Ip'], 'A'), i2 = grab(q, ['I2', 'I_2', 'Is'], 'A');
  const ratio = /(\d+(?:\.\d+)?)\s*(k)?V?\s*(?::|\/(?=\s*\d+(?:\.\d+)?\s*k?V\b))\s*(\d+(?:\.\d+)?)\s*(k)?V?/.exec(q);
  let a: number | undefined = n1 && n2 ? n1 / n2 : v1 && v2 ? v1 / v2 : i1 && i2 ? i2 / i1 : ratio ? (Number(ratio[1]) * (ratio[2] ? 1000 : 1)) / (Number(ratio[3]) * (ratio[4] ? 1000 : 1)) : undefined;
  if (a === undefined || !Number.isFinite(a) || a <= 0) return null;
  const steps = [`Given: an ideal transformer with turns ratio $a = \\dfrac{N_1}{N_2} = \\dfrac{V_1}{V_2} = \\dfrac{I_2}{I_1} = ${g(a)}$.`];
  const out: string[] = [];
  const V1 = v1 ?? (v2 !== undefined ? v2 * a : undefined);
  const V2 = v2 ?? (v1 !== undefined ? v1 / a : undefined);
  const I2 = i2 ?? (i1 !== undefined ? i1 * a : undefined);
  const I1 = i1 ?? (i2 !== undefined ? i2 / a : undefined);
  if (V2 !== undefined && v2 === undefined) { steps.push(`Secondary voltage: $V_2 = V_1 / a = ${tex(V1 as number, 'V')} / ${g(a)} = ${tex(V2, 'V')}$.`); out.push(`V_2 = ${tex(V2, 'V')}`); }
  if (V1 !== undefined && v1 === undefined) { steps.push(`Primary voltage: $V_1 = a V_2 = ${tex(V1, 'V')}$.`); out.push(`V_1 = ${tex(V1, 'V')}`); }
  if (I2 !== undefined && i2 === undefined) { steps.push(`Secondary current: $I_2 = a I_1 = ${g(a)} \\times ${tex(i1 as number, 'A')} = ${tex(I2, 'A')}$.`); out.push(`I_2 = ${tex(I2, 'A')}`); }
  if (I1 !== undefined && i1 === undefined) { steps.push(`Primary current: $I_1 = I_2 / a = ${tex(I1, 'A')}$.`); out.push(`I_1 = ${tex(I1, 'A')}`); }
  const plainOut: string[] = [];
  if (V2 !== undefined && v2 === undefined) plainOut.push(`V2 = ${plain(V2, 'V')}`);
  if (V1 !== undefined && v1 === undefined) plainOut.push(`V1 = ${plain(V1, 'V')}`);
  if (I2 !== undefined && i2 === undefined) plainOut.push(`I2 = ${plain(I2, 'A')}`);
  if (I1 !== undefined && i1 === undefined) plainOut.push(`I1 = ${plain(I1, 'A')}`);
  if (!out.length) { plainOut.push(`a = ${g(a)}`); out.push(`a = ${g(a)}`); steps.push(`The turns ratio is $a = ${g(a)}$, so it ${a > 1 ? 'steps the voltage down' : a < 1 ? 'steps the voltage up' : 'keeps the voltage the same'}.`); }
  if (V1 !== undefined && I1 !== undefined) steps.push(`Power in equals power out for an ideal transformer: $V_1 I_1 = ${tex(V1 * I1, 'VA')}$.`);
  return done(plainOut.join(', '), steps, out.join(',\\ '), 'In an ideal transformer, voltage scales with the turns ratio and current scales the opposite way, so the power stays the same. Real transformers lose a few percent to copper and core losses.');
}

/* ---------------------------- BJT bias ---------------------------- */

function bjt(q: string): SolveResult | null {
  if (!/bjt|transistor|common[- ]emitter|voltage[- ]divider bias|collector current/i.test(q)) return null;
  const vcc = grab(q, ['Vcc', 'VCC', 'V_CC', 'supply'], 'V');
  const r1 = grab(q, ['R1', 'R_1'], OHM), r2 = grab(q, ['R2', 'R_2'], OHM);
  const rc = grab(q, ['RC', 'Rc', 'R_C'], OHM), re = grab(q, ['RE', 'Re', 'R_E'], OHM);
  const beta = grab(q, ['beta', '\u03B2', 'hFE', 'hfe'], '');
  if ([vcc, r1, r2, rc, re, beta].some((x) => x === undefined || (x as number) <= 0)) return null;
  const [V, R1, R2, RC, RE, B] = [vcc, r1, r2, rc, re, beta] as number[];
  const vth = (V * R2) / (R1 + R2), rth = (R1 * R2) / (R1 + R2);
  const ib = (vth - 0.7) / (rth + (B + 1) * RE);
  if (ib <= 0) return done('Cut-off', [`$V_{th} = ${g(vth)}\\ \\text{V}$ is below the 0.7 V needed to turn the base-emitter junction on.`], 'I_C \\approx 0', 'The base voltage is too low, so the transistor is off.');
  const ic = B * ib, ie = ic + ib, vce = V - ic * RC - ie * RE;
  const sat = vce < 0.2;
  const re25 = 0.025 / ie;
  const steps = [
    `Given: voltage-divider bias with $V_{CC} = ${tex(V, 'V')}$, $R_1 = ${tex(R1, '\u03A9')}$, $R_2 = ${tex(R2, '\u03A9')}$, $R_C = ${tex(RC, '\u03A9')}$, $R_E = ${tex(RE, '\u03A9')}$, $\\beta = ${g(B)}$, and $V_{BE} = 0.7\\ \\text{V}$.`,
    `Thevenin equivalent of the divider: $V_{th} = V_{CC}\\dfrac{R_2}{R_1+R_2} = ${g(vth)}\\ \\text{V}$ and $R_{th} = R_1 \\parallel R_2 = ${tex(rth, '\u03A9')}$.`,
    `Base current from the base loop: $I_B = \\dfrac{V_{th} - V_{BE}}{R_{th} + (\\beta+1)R_E} = ${tex(ib, 'A')}$.`,
    `Collector current: $I_C = \\beta I_B = ${tex(ic, 'A')}$.`,
    `Collector-emitter voltage: $V_{CE} = V_{CC} - I_C R_C - I_E R_E = ${g(vce)}\\ \\text{V}$.`,
    sat ? `$V_{CE}$ is below 0.2 V, so the transistor is in saturation and the numbers above are not valid. $I_C$ is then limited by the resistors to about $\\dfrac{V_{CC} - 0.2}{R_C + R_E} = ${tex((V - 0.2) / (RC + RE), 'A')}$.` : `$V_{CE} > 0.2\\ \\text{V}$, so the transistor is in the active region and the assumption holds.`,
  ];
  if (!sat) steps.push(`Small-signal gain with the emitter bypassed: $A_v \\approx -\\dfrac{R_C}{r_e}$ with $r_e = \\dfrac{25\\ \\text{mV}}{I_E} = ${g(re25)}\\ \\Omega$, so $A_v \\approx ${g(-RC / re25)}$.`);
  return done(sat ? 'Saturated' : `IC = ${plain(ic, 'A')}, VCE = ${g(vce)} V`, steps, sat ? 'V_{CE} < 0.2\\ \\text{V}\\ (\\text{saturated})' : `I_C = ${tex(ic, 'A')},\\ V_{CE} = ${g(vce)}\\ \\text{V}`, sat ? 'The stage is driven into saturation: it behaves like a closed switch and will clip.' : 'The Q-point sits in the active region. For the largest undistorted swing, VCE should be near half of the supply.');
}

/* ---------------------------- control systems ---------------------------- */

type Poly = number[]; // highest power first
function parsePoly(src: string): Poly | null {
  const s = src.replace(/\s+/g, '').replace(/\*\*/g, '^').replace(/[\u2212\u2013]/g, '-').replace(/\u00B7|\*/g, '');
  if (!s || /[^0-9s^+\-.()]/.test(s)) return null;
  const body = s.replace(/^\(|\)$/g, '');
  if (/[()]/.test(body)) return null;
  const terms = body.replace(/-/g, '+-').split('+').filter(Boolean);
  const coef = new Map<number, number>();
  for (const t of terms) {
    const m = /^(-?)(\d*\.?\d*)(?:s(?:\^(\d+))?)?$/.exec(t);
    if (!m || (m[2] === '' && !t.includes('s'))) return null;
    const hasS = t.includes('s');
    const k = hasS ? Number(m[3] ?? 1) : 0;
    const v = (m[1] ? -1 : 1) * (m[2] === '' ? 1 : Number(m[2]));
    coef.set(k, (coef.get(k) ?? 0) + v);
  }
  const deg = Math.max(...coef.keys());
  if (deg > 5) return null;
  return Array.from({ length: deg + 1 }, (_, i) => coef.get(deg - i) ?? 0);
}

export function roots(p: Poly): [number, number][] {
  let a = [...p];
  while (a.length > 1 && Math.abs(a[0]) < 1e-14) a = a.slice(1);
  const n = a.length - 1;
  if (n < 1) return [];
  const c = a.map((x) => x / a[0]);
  const r: [number, number][] = Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n + 0.4) * 1.3, Math.sin((2 * Math.PI * k) / n + 0.4) * 1.3]);
  const mul = (x: [number, number], y: [number, number]): [number, number] => [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
  const div = (x: [number, number], y: [number, number]): [number, number] => { const d = y[0] * y[0] + y[1] * y[1]; return [(x[0] * y[0] + x[1] * y[1]) / d, (x[1] * y[0] - x[0] * y[1]) / d]; };
  for (let it = 0; it < 400; it++) {
    let delta = 0;
    for (let i = 0; i < n; i++) {
      let pv: [number, number] = [c[0], 0];
      for (let k = 1; k <= n; k++) pv = [mul(pv, r[i])[0] + c[k], mul(pv, r[i])[1]];
      let den: [number, number] = [1, 0];
      for (let j = 0; j < n; j++) if (j !== i) den = mul(den, [r[i][0] - r[j][0], r[i][1] - r[j][1]]);
      const d = div(pv, den);
      r[i] = [r[i][0] - d[0], r[i][1] - d[1]];
      delta = Math.max(delta, Math.hypot(d[0], d[1]));
    }
    if (delta < 1e-12) break;
  }
  return r.map(([x, y]) => [Math.abs(x) < 1e-9 ? 0 : x, Math.abs(y) < 1e-9 ? 0 : y]);
}
const cx = (r: [number, number]) => (r[1] === 0 ? g(r[0]) : `${g(r[0])} ${r[1] < 0 ? '-' : '+'} j${g(Math.abs(r[1]))}`);

function routh(p: Poly): { rows: number[][]; flips: number } | null {
  const n = p.length - 1;
  if (n < 1) return null;
  const rows: number[][] = [[], []];
  p.forEach((v, i) => rows[i % 2].push(v));
  while (rows.length < n + 1) {
    const a = rows[rows.length - 2], b = rows[rows.length - 1];
    if (Math.abs(b[0]) < 1e-12) return null; // zero in the first column needs the special cases
    const next: number[] = [];
    for (let k = 0; k < Math.max(a.length, b.length) - 1; k++) next.push(((b[0] * (a[k + 1] ?? 0)) - (a[0] * (b[k + 1] ?? 0))) / b[0]);
    rows.push(next.length ? next : [0]);
  }
  let flips = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i][0] * rows[i - 1][0] < 0) flips++;
  return { rows, flips };
}

/* ------------------------------ feedback ------------------------------ */

const polyMul = (a: Poly, b: Poly): Poly => {
  const out: number[] = new Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; }));
  return out;
};
const polyAdd = (a: Poly, b: Poly): Poly => {
  const n = Math.max(a.length, b.length);
  return Array.from({ length: n }, (_, i) => (a[i - (n - a.length)] ?? 0) + (b[i - (n - b.length)] ?? 0));
};

/** "10", "s(s+2)", "5(s+1)(s+3)", "s^2+2s+5" -> coefficients, or null if any part is unreadable */
function product(text: string): Poly | null {
  const t = text.replace(/[\s*]/g, '').replace(/\u2212/g, '-');
  if (!t) return null;
  if (!t.includes('(')) return parsePoly(t);
  let out: Poly = [1];
  let rest = t;
  while (rest) {
    const m = /^(?:\(([^()]+)\)|(\d+(?:\.\d+)?)|(s))(?:\^(\d))?/.exec(rest);
    if (!m) return null;
    const f = m[1] ? parsePoly(m[1]) : parsePoly(m[2] ?? 's');
    if (!f) return null;
    for (let i = 0; i < Number(m[4] ?? 1); i++) out = polyMul(out, f);
    rest = rest.slice(m[0].length);
  }
  return out;
}

export function ratio(q: string, name: 'G' | 'H'): { num: Poly; den: Poly } | null {
  const m = new RegExp(`${name}\\s*(?:\\(\\s*s\\s*\\))?\\s*=\\s*(.+?)(?=\\s*(?:,|;|\\.(?!\\d)|\\?|$|\\b(?:and|with|in|find|determine|what|where|for)\\b|[GH]\\s*\\(\\s*s))`, 'i').exec(q);
  if (!m) return null;
  let depth = 0, cut = -1;
  for (let i = 0; i < m[1].length; i++) {
    const c = m[1][i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === '/' && depth === 0) { if (cut >= 0) return null; cut = i; }
  }
  // drop brackets that wrap the whole expression, e.g. (s(s+2)) but not (s+1)(s+3)
  const strip = (x: string) => {
    const t = x.trim();
    if (!t.startsWith('(') || !t.endsWith(')')) return t;
    let d = 0;
    for (let i = 0; i < t.length - 1; i++) {
      d += t[i] === '(' ? 1 : t[i] === ')' ? -1 : 0;
      if (d === 0) return t;
    }
    return t.slice(1, -1);
  };
  const num = product(strip(cut < 0 ? m[1] : m[1].slice(0, cut)));
  const den = cut < 0 ? [1] : product(strip(m[1].slice(cut + 1)));
  return num && den ? { num, den } : null;
}

function closedLoop(q: string): SolveResult | null {
  const G = ratio(q, 'G');
  const unity = /unity/i.test(q);
  const H = unity ? { num: [1], den: [1] } : ratio(q, 'H');
  // never guess: without a readable G and H, leave the question to someone else
  if (!G || !H) return null;
  const positive = /positive[\s-]+(?:unity[\s-]+)?feedback/i.test(q);
  const num = polyMul(G.num, H.den);
  const loop = polyMul(G.num, H.num);
  const den = polyAdd(polyMul(G.den, H.den), positive ? loop.map((x) => -x) : loop);
  while (den.length > 1 && Math.abs(den[0]) < 1e-12) den.shift();
  if (den.every((x) => Math.abs(x) < 1e-12)) return null;
  const pr = den.length > 1 ? roots(den) : [];
  const frac = (n: Poly, d: Poly) => `\\dfrac{${polyTex(n)}}{${polyTex(d)}}`;
  const sign = positive ? '-' : '+';
  const stable = pr.every((r) => r[0] < -1e-9);
  const steps = [
    `Given: $G(s) = ${frac(G.num, G.den)}$ and $H(s) = ${unity ? '1' : frac(H.num, H.den)}$, with ${positive ? 'positive' : 'negative'} feedback.`,
    `Closed-loop formula: $T(s) = \\dfrac{G(s)}{1 ${sign} G(s)H(s)}$.`,
    `Clearing the fractions: $T(s) = ${frac(num, den)}$.`,
  ];
  if (pr.length) steps.push(`Closed-loop poles (roots of $${polyTex(den)} = 0$): ${pr.map((r) => `$s = ${cx(r)}$`).join(', ')}. The system is ${stable ? 'stable' : 'not asymptotically stable'}.`);
  return done(`T(s) = ${num.length > 1 && polyText(num).includes(' ') ? `(${polyText(num)})` : polyText(num)} / (${polyText(den)})`, steps, `T(s) = ${frac(num, den)}`,
    'Feedback moves the poles, so the closed-loop behaviour is set by the new denominator, not by the poles of G(s).');
}
const polyText = (p: Poly) => polyTex(p).replace(/[{}]/g, '');

function control(q: string): SolveResult | null {
  if (/steady[\s-]*state error/i.test(q)) return null;
  if (/closed[\s-]?loop|feedback/i.test(q) && /G\s*(?:\(\s*s\s*\))?\s*=/i.test(q)) return closedLoop(q);
  if (/closed[\s-]?loop|unity[\s-]+(?:negative[\s-]+)?feedback/i.test(q)) return null;
  if (!/G\s*\(s\)|H\s*\(s\)|transfer function|poles?|stab|routh|damping|overshoot|natural frequency|characteristic equation/i.test(q)) return null;
  const named = (label: string) => {
    const m = new RegExp(`${label}\\s*(?:of|is|=|:)?\\s*(\\d*\\.?\\d+)(?![\\d.]|\\s*[kMm](?:rad|Hz))`, 'i').exec(q);
    return m ? Number(m[1]) : undefined;
  };
  const zeta = grab(q, ['zeta', '\u03B6'], '') ?? named('damping (?:ratio|factor)');
  const wn = grab(q, ['wn', '\u03C9n', 'omega_n', '\u03C9_n', 'natural frequency'], '(?:rad/s)?') ?? named('natural frequency');
  if (zeta !== undefined && wn !== undefined && zeta > 0 && wn > 0) {
    const steps = [`Given: a standard second-order system with $\\zeta = ${g(zeta)}$ and $\\omega_n = ${g(wn)}\\ \\text{rad/s}$.`];
    const wd = zeta < 1 ? wn * Math.sqrt(1 - zeta * zeta) : NaN;
    if (zeta >= 1) { steps.push(`Since $\\zeta \\ge 1$ the system is ${zeta === 1 ? 'critically damped' : 'over-damped'}: it has no overshoot and no oscillation.`); return done(zeta === 1 ? 'Critically damped' : 'Over-damped', steps, '\\%OS = 0', 'The response rises smoothly to its final value without overshooting.'); }
    const os = 100 * Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
    steps.push(`Damped frequency: $\\omega_d = \\omega_n\\sqrt{1-\\zeta^2} = ${g(wd)}\\ \\text{rad/s}$.`, `Percentage overshoot: $\\%OS = 100\\, e^{-\\pi\\zeta/\\sqrt{1-\\zeta^2}} = ${g(os)}\\%$.`, `Peak time: $t_p = \\dfrac{\\pi}{\\omega_d} = ${g(Math.PI / wd)}\\ \\text{s}$.`, `Settling time (2%): $t_s \\approx \\dfrac{4}{\\zeta\\omega_n} = ${g(4 / (zeta * wn))}\\ \\text{s}$.`, `Poles: $s = -\\zeta\\omega_n \\pm j\\omega_d = ${g(-zeta * wn)} \\pm j${g(wd)}$.`);
    return done(`%OS = ${g(os)}%, tp = ${g(Math.PI / wd)} s, ts = ${g(4 / (zeta * wn))} s`, steps, `\\%OS = ${g(os)}\\%,\\ t_p = ${g(Math.PI / wd)}\\ \\text{s},\\ t_s \\approx ${g(4 / (zeta * wn))}\\ \\text{s}`, `The step response overshoots by ${g(os, 3)}% and settles within 2% after about ${g(4 / (zeta * wn), 3)} s. More damping (larger \u03B6) lowers the overshoot.`);
  }
  // G(s) = N(s)/D(s)
  const tf = /(?:[GH]\s*\(s\)\s*=\s*)?([^=]*?)\s*\/\s*\(([^()]+)\)/.exec(q.replace(/\s+/g, ' ').replace(/\\?[?.]$/, ''));
  const ce = /(?:characteristic equation|polynomial|denominator)[^=]*?(?:is|:)?\s*([0-9s^+\-.\s*\u2212]*s[0-9s^+\-.\s*\u2212]*?)\s*=\s*0/i.exec(q) ?? /([0-9s^+\-.\s]*s[0-9s^+\-.\s]*)=\s*0/.exec(q);
  let num: Poly | null = null, den: Poly | null = null;
  if (tf) { num = parsePoly(tf[1].replace(/^.*=\s*/, '').replace(/^\((.*)\)$/, '$1')); den = parsePoly(tf[2]); }
  else if (ce) den = parsePoly(ce[1]);
  else if (/routh|hurwitz|stab|poles|roots/i.test(q)) {
    // a bare polynomial in s; a symbol such as K next to it means "not sure"
    const T = '(?:(?:\\d+(?:\\.\\d+)?\\s*\\*?\\s*)?s(?:\\^\\d+)?|\\d+(?:\\.\\d+)?)';
    const found = (q.match(new RegExp(`(?<![A-Za-z^\\d.]|[+\\-*/)]\\s*)${T}(?:\\s*[+\\-]\\s*${T})+(?!\\s*[+\\-*/(]|[A-Za-z^\\d.(])`, 'g')) ?? []).filter((x) => x.includes('s'));
    if (found.length === 1) den = parsePoly(found[0]);
  }
  if (!den || den.length < 2 || den[0] === 0) return null;
  const pr = roots(den);
  const zeros = num && num.length > 1 ? roots(num) : [];
  const stable = pr.every((r) => r[0] < -1e-9), marginal = !stable && pr.every((r) => r[0] <= 1e-9);
  const verdict = stable ? 'Stable' : marginal ? 'Marginally stable' : 'Unstable';
  const steps = [
    `**Given:** ${num ? `$G(s) = \\dfrac{${polyTex(num)}}{${polyTex(den)}}$` : `$${polyTex(den)} = 0$`}`,
    `**1. Poles** (set the denominator to zero): ${pr.map((r) => `$s = ${cx(r)}$`).join(', ')}`,
  ];
  if (zeros.length) steps.push(`**Zeros:** ${zeros.map((r) => `$s = ${cx(r)}$`).join(', ')}`);
  steps.push(`**2. Stability:** ${stable ? 'every pole is left of the imaginary axis, so it is stable.' : marginal ? 'a pole sits on the imaginary axis and none is to the right of it.' : 'a pole is right of the imaginary axis, so it is unstable.'}`);
  const rh = den.every((x) => Math.abs(x) > 1e-12) || den.length <= 3 ? routh(den) : null;
  if (rh && den.length >= 3) steps.push(`**Routh check:** first column ${rh.rows.map((r) => `$${g(r[0])}$`).join(', ')} has ${rh.flips} sign change${rh.flips === 1 ? '' : 's'}.`);
  // these two are only worked when the question asks for them, to keep the working short
  if (/gain|final value|steady/i.test(q) && num && stable && Math.abs(den[den.length - 1]) > 1e-12) steps.push(`**DC gain:** $G(0) = ${g(num[num.length - 1] / den[den.length - 1])}$`);
  if (/damping|natural frequency|zeta|\u03B6/i.test(q) && den.length === 3 && den[2] / den[0] > 0) {
    const w = Math.sqrt(den[2] / den[0]), z = den[1] / den[0] / (2 * w);
    steps.push(`**Damping:** $\\omega_n = ${g(w)}\\ \\text{rad/s}$, $\\zeta = ${g(z)}$ (${z > 1 ? 'over-damped' : z === 1 ? 'critically damped' : z > 0 ? 'under-damped' : 'not damped'}).`);
  }
  // when damping is asked for, it belongs in the answer, not only in the working
  let extraText = '', extraTex = '';
  if (/damping|natural frequency|zeta|\u03B6/i.test(q) && den.length === 3 && den[2] / den[0] > 0) {
    const w = Math.sqrt(den[2] / den[0]), z = den[1] / den[0] / (2 * w);
    extraText = `zeta = ${g(z)}, wn = ${g(w)} rad/s. `;
    extraTex = `\\zeta = ${g(z)},\\quad \\omega_n = ${g(w)}\\,\\text{rad/s},\\quad `;
  }
  if (/\bzeros?\b/i.test(q)) {
    extraText += zeros.length ? `Zeros: ${zeros.map(cx).join(', ')}. ` : 'No finite zeros. ';
    extraTex += zeros.length ? `\\text{zeros: } s = ${zeros.map(cx).join(',\\ ')},\\quad ` : '\\text{no finite zeros},\\quad ';
  }
  const result = done(`${extraText}${verdict}. Poles: ${pr.map(cx).join(', ')}`, steps, `${extraTex}\\text{${verdict}},\\quad s = ${pr.map(cx).join(',\\ ')}`,
    stable ? 'Every pole has a negative real part, so any disturbance dies away and the output settles.' : marginal ? 'A pole sits on the imaginary axis, so the output does not die away.' : 'At least one pole has a positive real part, so the response grows without limit.');
  return { ...result, diagrams: [poleDiagram(pr, zeros)] };
}
function polyTex(p: Poly): string {
  const deg = p.length - 1;
  const t = p.map((c, i) => {
    const k = deg - i;
    if (Math.abs(c) < 1e-12) return '';
    const mag = Math.abs(c) === 1 && k > 0 ? '' : g(Math.abs(c));
    const v = k === 0 ? g(Math.abs(c)) : k === 1 ? `${mag}s` : `${mag}s^{${k}}`;
    return `${c < 0 ? '-' : '+'} ${v}`;
  }).filter(Boolean).join(' ');
  return t.replace(/^\+ /, '').replace(/^- /, '-');
}

/* ---------------------------- entry point ---------------------------- */

export function solveEngineering(query: string): SolveResult | null {
  const q = query.trim();
  if (q.length > 600 || /\n.*\n.*\n/.test(q)) return null;
  const engines = [opamp, bjt, induction, threePhase, transformer, resonance, filter, control];
  for (const run of engines) {
    try {
      const r = run(q);
      if (r) return r;
    } catch {
      /* an engine that cannot read the question stays quiet */
    }
  }
  return null;
}
