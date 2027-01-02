// Standard control, electronics, machines and communications questions, solved by formula.
// Every engine needs all its values; if one is missing it stays quiet rather than guessing.
import { done, ratio, roots } from './engSolve';
import { asksMore } from './asksMore';
import type { SolveResult } from './supabase';

const n = (x: number) => String(Number(x.toPrecision(6)));
const PRE: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, '': 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
const NUM = '(-?\\d+(?:\\.\\d+)?)';
/** value written after a label: label (words / = / of) 4.7 k<unit> */
function read(q: string, label: string, unit: string): number | undefined {
  const m = new RegExp(`(?:${label})\\s*(?:=|:|is|of|at)?\\s*${NUM}\\s*([pnuµμmkKMG]?)(?:${unit})(?![A-Za-z])`).exec(q);
  return m ? Number(m[1]) * PRE[m[2]] : undefined;
}
/** the only value in the question carrying this unit */
function only(q: string, unit: string): number | undefined {
  const all = [...q.matchAll(new RegExp(`${NUM}\\s*([pnuµμmkKMG]?)(?:${unit})(?![A-Za-z/])`, 'g'))];
  return all.length === 1 ? Number(all[0][1]) * PRE[all[0][2]] : undefined;
}
const OHM = '(?:\\u03A9|\\u2126|[Oo]hms?)';
const answer = (text: string, steps: string[], boxed: string, meaning: string) => done(text, steps, boxed, meaning);

/* ------------------------------ control ------------------------------ */

/** "s(s+2)" or "s^2+3s" -> [number of poles at s=0, value of the rest at s=0] */
function atOrigin(t: string): [number, number] | null {
  let rest = t.replace(/[\s*]/g, ''), type = 0, value = 1;
  if (!rest.includes('(')) rest = `(${rest})`;
  while (rest) {
    const m = /^(?:\(([^()]+)\)|(s)|(\d+(?:\.\d+)?))(?:\^(\d))?/.exec(rest);
    if (!m) return null;
    const power = Number(m[4] ?? 1);
    if (m[2]) type += power;
    else if (m[3]) value *= Number(m[3]) ** power;
    else {
      const terms = m[1].replace(/-/g, '+-').split('+').filter(Boolean);
      const parsed = terms.map((x) => /^(-?)(\d*\.?\d*)(s(?:\^(\d))?)?$/.exec(x));
      if (parsed.some((p) => !p || (!p[2] && !p[3]))) return null;
      const list = parsed.map((p) => ({ c: (p![1] ? -1 : 1) * Number(p![2] || 1), k: p![3] ? Number(p![4] ?? 1) : 0 }));
      const low = Math.min(...list.map((x) => x.k));
      type += low * power;
      value *= list.filter((x) => x.k === low).reduce((s, x) => s + x.c, 0) ** power;
    }
    rest = rest.slice(m[0].length);
  }
  return [type, value];
}

/** Step or impulse response by partial fractions, for distinct real poles. */
function timeResponse(q: string): SolveResult | null {
  const kind = /\b(step|impulse) response\b/i.exec(q)?.[1].toLowerCase();
  if (!kind || /closed|feedback|overshoot|settling|rise|peak|ramp|magnitude|amplitude/i.test(q)) return null;
  const G = ratio(q, 'G');
  if (!G || G.num.length >= G.den.length) return null;
  const value = (p: number[], x: number) => p.reduce((s, c) => s * x + c, 0);
  const slope = G.den.slice(0, -1).map((c, i) => c * (G.den.length - 1 - i));
  const found = roots(G.den);
  if (found.some(([re, im]) => Math.abs(im) > 1e-6 || Math.abs(re) < 1e-9)) return null;
  const poles = found.map(([re]) => re).sort((a, b) => b - a);
  if (poles.some((p, i) => i && Math.abs(p - poles[i - 1]) < 1e-4)) return null;
  const step = kind === 'step';
  const terms: [number, number][] = poles.map((p) => [value(G.num, p) / (value(slope, p) * (step ? p : 1)), p]);
  const dc = step ? value(G.num, 0) / value(G.den, 0) : 0;
  const size = (c: number) => n(Math.abs(c));
  let y = dc ? n(dc) : '';
  for (const [c, p] of terms) {
    if (Math.abs(c) < 1e-9) continue;
    const k = size(c) === '1' ? '' : size(c), r = n(p) === '1' ? '' : n(p) === '-1' ? '-' : n(p);
    y += `${y ? (c < 0 ? ' - ' : ' + ') : c < 0 ? '-' : ''}${k}e^{${r}t}`;
  }
  const parts = terms.map(([c, p]) => `\\dfrac{${n(c)}}{s ${p < 0 ? '+' : '-'} ${n(Math.abs(p))}}`);
  return answer(`y(t) = ${y.replace(/[{}]/g, '')}`, [
    `**1. Output:** $Y(s) = ${step ? '\\dfrac{G(s)}{s}' : 'G(s)'}$, since the input is a unit ${kind}.`,
    `**2. Partial fractions:** $Y(s) = ${[...(dc ? [`\\dfrac{${n(dc)}}{s}`] : []), ...parts].join(' + ').replace(/\+ \\dfrac\{-/g, '- \\dfrac{')}$`,
    `**3. Inverse Laplace**, term by term, for $t \\ge 0$.`,
  ], `y(t) = ${y}`, poles.every((p) => p < 0) ? (step ? `The output settles at ${n(dc)}.` : 'The response dies away to zero.') : 'A positive pole makes the output grow without limit.');
}

function steadyState(q: string): SolveResult | null {
  if (!/steady[\s-]*state error/i.test(q) || !/unity/i.test(q) || /positive/i.test(q)) return null;
  const input = /\b(step|ramp|parabolic)\b/i.exec(q)?.[1].toLowerCase();
  const g = /G\s*\(\s*s\s*\)\s*=\s*(.+?)(?=\s*(?:,|\.(?!\d)|\?|$|\b(?:find|determine|with|for|and|calculate)\b))/i.exec(q)?.[1];
  if (!input || !g || !g.includes('/')) return null;
  const cut = g.indexOf('/');
  const strip = (x: string) => x.trim().replace(/^\(((?:[^()]|\([^()]*\))*)\)$/, '$1');
  const top = atOrigin(strip(g.slice(0, cut))), bottom = atOrigin(strip(g.slice(cut + 1)));
  if (!top || !bottom || !bottom[1]) return null;
  const type = bottom[0] - top[0], K = top[1] / bottom[1];
  if (type < 0 || K <= 0) return null;
  const order = { step: 0, ramp: 1, parabolic: 2 }[input as 'step' | 'ramp' | 'parabolic'];
  const name = ['K_p', 'K_v', 'K_a'][order];
  const amp = Number(new RegExp(`${input} (?:input )?of (?:magnitude |amplitude |slope )?${NUM}`, 'i').exec(q)?.[1] ?? 1);
  const constant = type > order ? Infinity : type < order ? 0 : K;
  const ess = order === 0 ? amp / (1 + constant) : amp / constant;
  const show = (x: number) => (x === Infinity ? '\\infty' : n(x));
  return answer(`ess = ${ess === Infinity ? 'infinite' : n(ess)}`, [
    `**Given:** unity feedback, ${input} input of size ${n(amp)}.`,
    `**1. System type:** ${type} (poles of $G(s)$ at $s = 0$).`,
    `**2. Error constant:** $${name} = \\lim_{s\\to 0} s^{${order}}G(s) = ${show(constant)}$`,
    `**3. Error:** $e_{ss} = ${order === 0 ? `\\dfrac{${n(amp)}}{1+K_p}` : `\\dfrac{${n(amp)}}{${name}}`} = ${show(ess)}$`,
  ], `${name} = ${show(constant)},\\quad e_{ss} = ${show(ess)}`, 'This assumes the closed loop is stable.');
}

function gainRange(q: string): SolveResult | null {
  if (!/range|values? of\s+K/i.test(q) || !/stab/i.test(q)) return null;
  const m = /s\^3\s*\+\s*(\d*\.?\d*)\s*s\^2\s*\+\s*(\d*\.?\d*)\s*s\s*\+\s*K(\s*=\s*0)?(?!\s*[+\-*/\dA-Za-z(])/.exec(q);
  if (!m || /\d\s*s\^3/.test(q)) return null;
  const a = Number(m[1] || 1), b = Number(m[2] || 1), limit = a * b;
  if (!(a > 0 && b > 0)) return null;
  return answer(`0 < K < ${n(limit)}`, [
    `**Given:** $s^3 + ${n(a)}s^2 + ${n(b)}s + K = 0$`,
    `**1. Routh first column:** $1,\\ ${n(a)},\\ \\dfrac{${n(limit)} - K}{${n(a)}},\\ K$`,
    `**2. Stable when every entry is positive:** $K > 0$ and $${n(limit)} - K > 0$.`,
  ], `0 < K < ${n(limit)}`, `At K = ${n(limit)} the system oscillates at ${n(Math.sqrt(b))} rad/s.`);
}

/* --------------------------- communications --------------------------- */

function comms(q: string): SolveResult | null {
  if (/nyquist (?:rate|frequency)|sampling rate/i.test(q) && /nyquist/i.test(q)) {
    const fm = only(q, 'Hz');
    if (fm === undefined || !/max|highest|bandlimited|band[\s-]limited/i.test(q)) return null;
    return answer(`Nyquist rate = ${n(2 * fm)} Hz`, [`**Formula:** $f_s = 2f_{max} = 2 \\times ${n(fm)} = ${n(2 * fm)}$ Hz`], `f_s = ${n(2 * fm)}\\,\\text{Hz}`, 'Sample at least this fast to avoid aliasing.');
  }
  if (/\bAM\b|amplitude modulat/.test(q)) {
    const mGiven = new RegExp(`modulation (?:index|depth)\\s*(?:=|is|of)?\\s*${NUM}(\\s*%)?`, 'i').exec(q);
    const ac = read(q, 'carrier amplitude|carrier voltage', 'V'), am = read(q, 'message amplitude|modulating amplitude|message voltage|modulating voltage', 'V');
    const m = mGiven ? Number(mGiven[1]) / (mGiven[2] ? 100 : 1) : ac && am ? am / ac : undefined;
    if (m === undefined || !(m > 0)) return null;
    const pc = read(q, 'carrier power', 'W');
    if (/power/i.test(q)) {
      if (pc === undefined) return null;
      const pt = pc * (1 + m * m / 2);
      return answer(`Pt = ${n(pt)} W, sideband power = ${n(pt - pc)} W`, [
        `**Given:** $P_c = ${n(pc)}$ W, $m = ${n(m)}$`,
        `**1. Total power:** $P_t = P_c\\left(1 + \\dfrac{m^2}{2}\\right) = ${n(pt)}$ W`,
        `**2. Sidebands:** $P_t - P_c = ${n(pt - pc)}$ W (${n((pt - pc) / 2)} W each)`,
      ], `P_t = ${n(pt)}\\,\\text{W},\\quad P_{SB} = ${n(pt - pc)}\\,\\text{W}`, 'Only the sidebands carry the message.');
    }
    if (mGiven || !/modulation (?:index|depth)/i.test(q)) return null;
    return answer(`m = ${n(m)}`, [`**Formula:** $m = \\dfrac{A_m}{A_c} = \\dfrac{${n(am!)}}{${n(ac!)}} = ${n(m)}$`], `m = ${n(m)}`, m > 1 ? 'Above 1 the signal is over-modulated and distorts.' : 'At or below 1 there is no over-modulation.');
  }
  if (/\bFM\b|frequency modulat/.test(q)) {
    const dev = read(q, 'frequency deviation|deviation', 'Hz'), fm = read(q, 'modulating frequency|modulating signal frequency|message frequency', 'Hz');
    if (!dev || !fm || !/index|bandwidth|carson/i.test(q)) return null;
    const beta = dev / fm, bw = 2 * (dev + fm);
    return answer(`β = ${n(beta)}, bandwidth = ${n(bw)} Hz`, [
      `**1. Modulation index:** $\\beta = \\dfrac{\\Delta f}{f_m} = ${n(beta)}$`,
      `**2. Carson's rule:** $B = 2(\\Delta f + f_m) = ${n(bw)}$ Hz`,
    ], `\\beta = ${n(beta)},\\quad B = ${n(bw)}\\,\\text{Hz}`, 'Carson’s rule covers about 98% of the signal power.');
  }
  if (/channel capacity|shannon/i.test(q)) {
    const B = only(q, 'Hz'), db = new RegExp(`${NUM}\\s*dB(?![A-Za-z])`).exec(q);
    const linear = new RegExp(`(?:SNR|signal[\\s-]to[\\s-]noise ratio)\\s*(?:=|is|of)\\s*${NUM}(?!\\.?\\d|\\s*dB)`, 'i').exec(q);
    const snr = db ? 10 ** (Number(db[1]) / 10) : linear ? Number(linear[1]) : undefined;
    if (!B || snr === undefined || !(snr > 0)) return null;
    const C = B * Math.log2(1 + snr);
    return answer(`C = ${n(C)} bit/s`, [
      ...(db ? [`**1. SNR as a ratio:** $10^{${db[1]}/10} = ${n(snr)}$`] : []),
      `**Shannon:** $C = B\\log_2(1 + SNR) = ${n(B)}\\log_2(${n(1 + snr)}) = ${n(C)}$ bit/s`,
    ], `C = ${n(C)}\\,\\text{bit/s}`, 'No error-free scheme can send faster than this on this channel.');
  }
  if (/\bPCM\b/.test(q) && /bit ?rate|bits per second/i.test(q)) {
    const fs = only(q, 'Hz'), bits = /(\d+)\s*bits?(?:\s*per\s*|\s*\/\s*)sample/i.exec(q);
    if (!fs || !bits) return null;
    const R = fs * Number(bits[1]);
    return answer(`R = ${n(R)} bit/s`, [`**Formula:** $R = f_s \\times n = ${n(fs)} \\times ${bits[1]} = ${n(R)}$ bit/s`], `R = ${n(R)}\\,\\text{bit/s}`, 'This is the raw bit rate, before any coding overhead.');
  }
  return null;
}

/* ---------------------------- electronics ---------------------------- */

function electronics(q: string): SolveResult | null {
  if (/rectifier/i.test(q)) {
    const full = /full[\s-]?wave|bridge/i.test(q), half = /half[\s-]?wave/i.test(q);
    if (full === half) return null;
    if (/ripple voltage/i.test(q) && !/factor/i.test(q)) {
      const I = only(q, 'A'), C = only(q, 'F'), f = only(q, 'Hz');
      if (!I || !C || !f) return null;
      const k = full ? 2 : 1, v = I / (k * f * C);
      return answer(`Vr = ${n(v)} V peak-to-peak`, [`**Formula:** $V_r = \\dfrac{I_L}{${k === 2 ? '2' : ''}fC} = \\dfrac{${n(I)}}{${k === 2 ? '2 \\times ' : ''}${n(f)} \\times ${n(C)}} = ${n(v)}$ V`], `V_r = ${n(v)}\\,\\text{V}`, 'A bigger capacitor gives less ripple.');
    }
    const vm = read(q, 'peak (?:input|voltage|input voltage|secondary voltage)', 'V');
    if (vm && /(?:dc|average) (?:output )?voltage/i.test(q) && !/capacitor|diode drop|0\.7/i.test(q)) {
      const k = full ? 2 : 1, v = (k * vm) / Math.PI;
      return answer(`Vdc = ${n(v)} V`, [`**Ideal diodes:** $V_{dc} = \\dfrac{${k === 2 ? '2' : ''}V_m}{\\pi} = ${n(v)}$ V`], `V_{dc} = ${n(v)}\\,\\text{V}`, 'Real diodes drop about 0.7 V each, which lowers this slightly.');
    }
    return null;
  }
  if (/zener/i.test(q) && /zener current/i.test(q)) {
    const vin = read(q, 'Vin|V_in|input voltage|supply', 'V'), vz = read(q, 'Vz|V_z|zener voltage', 'V');
    const rs = read(q, 'series resistance|series resistor|Rs|R_s', OHM);
    const rl = read(q, 'load resistance|load resistor|load|RL|R_L', OHM);
    if (vin === undefined || vz === undefined || !rs || !rl) return null;
    if ((vin * rl) / (rs + rl) <= vz) return null;
    const is = (vin - vz) / rs, il = vz / rl, iz = is - il;
    return answer(`Iz = ${n(iz * 1000)} mA`, [
      `**1. Series current:** $I_S = \\dfrac{V_{in} - V_Z}{R_S} = ${n(is * 1000)}$ mA`,
      `**2. Load current:** $I_L = \\dfrac{V_Z}{R_L} = ${n(il * 1000)}$ mA`,
      `**3. Zener current:** $I_Z = I_S - I_L = ${n(iz * 1000)}$ mA`,
    ], `I_Z = ${n(iz * 1000)}\\,\\text{mA}`, 'The zener takes whatever current the load does not.');
  }
  if (/\b555\b/.test(q) && /astable/i.test(q) && !/diode/i.test(q)) {
    const r1 = read(q, 'R1|R_1|RA|R_A', OHM), r2 = read(q, 'R2|R_2|RB|R_B', OHM), C = read(q, 'C1?', 'F');
    if (!r1 || !r2 || !C) return null;
    const hi = Math.LN2 * (r1 + r2) * C, lo = Math.LN2 * r2 * C, f = 1 / (hi + lo), D = (100 * hi) / (hi + lo);
    return answer(`f = ${n(f)} Hz, duty cycle = ${n(D)}%`, [
      `**1. High time:** $t_H = \\ln 2\\,(R_1+R_2)C = ${n(hi)}$ s`,
      `**2. Low time:** $t_L = \\ln 2\\,R_2C = ${n(lo)}$ s`,
      `**3.** $f = \\dfrac{1}{t_H+t_L} = ${n(f)}$ Hz, duty $= \\dfrac{t_H}{t_H+t_L} = ${n(D)}\\%$`,
    ], `f = ${n(f)}\\,\\text{Hz},\\quad D = ${n(D)}\\%`, 'Textbooks often round 1/ln 2 to 1.44, so the last digit may differ slightly.');
  }
  return null;
}

/* ------------------------------ machines ------------------------------ */

function machines(q: string): SolveResult | null {
  if (/back[\s-]*e\.?m\.?f/i.test(q) && /\b(shunt|separately excited|series)\b/i.test(q) && !/brush|field (?:current|resistance)/i.test(q)) {
    const V = read(q, 'supplied at|supply(?: voltage)?|terminal voltage|connected to', 'V');
    const Ia = read(q, 'armature current', 'A'), Ra = read(q, 'armature resistance', OHM);
    if (V === undefined || Ia === undefined || Ra === undefined || /series (?:motor|wound|field)/i.test(q)) return null;
    const E = V - Ia * Ra;
    return answer(`Eb = ${n(E)} V`, [`**Motor equation:** $E_b = V - I_aR_a = ${n(V)} - ${n(Ia)} \\times ${n(Ra)} = ${n(E)}$ V`], `E_b = ${n(E)}\\,\\text{V}`, 'For a generator the sign flips: E = V + IaRa.');
  }
  if (/synchronous|alternator/i.test(q) && /frequency/i.test(q)) {
    const P = /(\d+)[\s-]*poles?\b/i.exec(q), N = only(q, '(?:rpm|r/min)');
    if (!P || !N) return null;
    const f = (Number(P[1]) * N) / 120;
    return answer(`f = ${n(f)} Hz`, [`**Formula:** $f = \\dfrac{PN}{120} = \\dfrac{${P[1]} \\times ${n(N)}}{120} = ${n(f)}$ Hz`], `f = ${n(f)}\\,\\text{Hz}`, 'P is the total number of poles, not pole pairs.');
  }
  if (/transformer/i.test(q) && /efficiency/i.test(q) && !/half|fraction|all[\s-]day|kVA/i.test(q)) {
    const out = read(q, 'output power|output', 'W'), fe = read(q, 'iron loss(?:es)?|core loss(?:es)?', 'W'), cu = read(q, 'copper loss(?:es)?', 'W');
    if (out === undefined || fe === undefined || cu === undefined) return null;
    const eta = (100 * out) / (out + fe + cu);
    return answer(`Efficiency = ${n(eta)}%`, [
      `**1. Input:** $P_{in} = P_{out} + P_{Fe} + P_{Cu} = ${n(out + fe + cu)}$ W`,
      `**2. Efficiency:** $\\eta = \\dfrac{P_{out}}{P_{in}} \\times 100 = ${n(eta)}\\%$`,
    ], `\\eta = ${n(eta)}\\%`, 'Iron loss stays fixed; copper loss changes with load.');
  }
  return null;
}

function basics(q: string): SolveResult | null {
  if (/\bADC\b|analog[\s-]to[\s-]digital/i.test(q) && /resolution|step size/i.test(q)) {
    const bits = /(\d+)[\s-]*bits?\b/i.exec(q), ref = only(q, 'V');
    if (!bits || !ref || Number(bits[1]) > 32) return null;
    const levels = 2 ** Number(bits[1]), step = ref / levels;
    return answer(`Resolution = ${n(step * 1000)} mV`, [`**Formula:** $\\Delta = \\dfrac{V_{ref}}{2^n} = \\dfrac{${n(ref)}}{${levels}} = ${n(step * 1000)}$ mV`], `\\Delta = ${n(step * 1000)}\\,\\text{mV}`, 'Some books divide by 2^n − 1 instead; use your course convention.');
  }
  if (/wavelength/i.test(q) && /antenna|radio|electromagnetic|carrier|signal/i.test(q) && !/medium|cable|line|permittivity|velocity|dipole/i.test(q)) {
    const fr = only(q, 'Hz');
    if (!fr) return null;
    const l = 3e8 / fr;
    return answer(`Wavelength = ${n(l)} m`, [`**Formula:** $\\lambda = \\dfrac{c}{f} = \\dfrac{3\\times10^8}{${n(fr)}} = ${n(l)}$ m`], `\\lambda = ${n(l)}\\,\\text{m}`, 'This uses c = 3×10^8 m/s in free space.');
  }
  return null;
}

function everyday(q: string): SolveResult | null {
  if (/time constant/i.test(q) && /\b(RC|RL)\b/.test(q) && !/parallel|series with|\bR[12]\b|two/i.test(q)) {
    const R = only(q, OHM), C = only(q, 'F'), L = only(q, 'H');
    if (!R || (!C && !L) || (C && L)) return null;
    const tau = C ? R * C : L! / R;
    return answer(`τ = ${n(tau)} s`, [
      `**Formula:** $\\tau = ${C ? 'RC' : 'L/R'} = ${n(tau)}$ s`,
      `**Settling:** about $5\\tau = ${n(5 * tau)}$ s to finish charging or decaying.`,
    ], `\\tau = ${n(tau)}\\,\\text{s}`, 'After one time constant the change is about 63% complete.');
  }
  if (/\b(BJT|transistor)\b/i.test(q) && /collector current/i.test(q) && !/biased?\b|V_?CC|resistor|saturat/i.test(q)) {
    const beta = new RegExp(`(?:beta|β|h_?FE)\\s*(?:=|is|of)?\\s*${NUM}`, 'i').exec(q), ib = read(q, 'base current|I_?B', 'A');
    if (!beta || ib === undefined) return null;
    const ic = Number(beta[1]) * ib, ie = ic + ib;
    return answer(`Ic = ${n(ic * 1000)} mA, Ie = ${n(ie * 1000)} mA`, [
      `**1. Collector current:** $I_C = \\beta I_B = ${n(ic * 1000)}$ mA`,
      `**2. Emitter current:** $I_E = I_C + I_B = ${n(ie * 1000)}$ mA`,
    ], `I_C = ${n(ic * 1000)}\\,\\text{mA},\\quad I_E = ${n(ie * 1000)}\\,\\text{mA}`, 'This assumes the transistor is in its active region.');
  }
  if (/power factor/i.test(q) && !/correct|improve|capacitor|raise/i.test(q)) {
    const P = only(q, 'W'), Q = only(q, '(?:VAR|VAr|var)');
    if (!P || Q === undefined) return null;
    const S = Math.hypot(P, Q), pf = P / S;
    return answer(`power factor = ${n(pf)}, S = ${n(S)} VA`, [
      `**1. Apparent power:** $S = \\sqrt{P^2 + Q^2} = ${n(S)}$ VA`,
      `**2. Power factor:** $\\text{pf} = \\dfrac{P}{S} = ${n(pf)}$`,
    ], `\\text{pf} = ${n(pf)},\\quad S = ${n(S)}\\,\\text{VA}`, 'Lagging for an inductive load, leading for a capacitive one.');
  }
  if (/induction/i.test(q) && /rotor (?:current )?frequency/i.test(q) && !/torque|power|loss/i.test(q)) {
    const P = /(\d+)[\s-]*poles?\b/i.exec(q), f = only(q, 'Hz');
    const pct = /slip\s*(?:=|is|of)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(q), rpm = only(q, '(?:rpm|r/min)');
    if (!P || !f) return null;
    const ns = (120 * f) / Number(P[1]);
    const s = pct ? Number(pct[1]) / 100 : rpm !== undefined ? (ns - rpm) / ns : undefined;
    if (s === undefined || s < 0 || s > 1) return null;
    const N = ns * (1 - s);
    return answer(`Ns = ${n(ns)} rpm, rotor speed = ${n(N)} rpm, slip = ${n(100 * s)}%, rotor frequency = ${n(s * f)} Hz`, [
      `**1. Synchronous speed:** $N_s = \\dfrac{120f}{P} = ${n(ns)}$ rpm`,
      `**2. Rotor speed:** $N = N_s(1 - s) = ${n(N)}$ rpm, with $s = ${n(s)}$`,
      `**3. Rotor frequency:** $f_r = sf = ${n(s * f)}$ Hz`,
    ], `N = ${n(N)}\\,\\text{rpm},\\quad f_r = ${n(s * f)}\\,\\text{Hz}`, 'Rotor currents alternate at the slip frequency.');
  }
  return null;
}

/* Laplace transforms from the table, written the way a textbook writes them */
function laplaceTable(q: string): SolveResult | null {
  if (/inverse/i.test(q)) return null;
  const m = /laplace(?: transform)?(?: of)?\s*:?\s*(?:f\s*\(\s*t\s*\)\s*=\s*)?([^=]+?)\s*[.?]?\s*$/i.exec(q);
  if (!m) return null;
  const t = m[1].replace(/[\s*]/g, '').replace(/\u2212/g, '-');
  const f = /^(\d+)?(t(?:\^(\d))?)?(?:e\^\(?(-?\d*)t\)?)?(?:(sin|cos)\(?(\d*)t\)?)?$/.exec(t);
  if (!f || (!f[2] && f[4] === undefined && !f[5]) || (f[2] && f[5])) return null;
  const A = Number(f[1] ?? 1), power = f[2] ? Number(f[3] ?? 1) : 0, w = Number(f[6] || 1);
  const a = f[4] === undefined ? 0 : f[4] === '' ? 1 : f[4] === '-' ? -1 : Number(f[4]);
  const shift = (v: string) => (a === 0 ? v : `(${v} ${a < 0 ? '+' : '-'} ${Math.abs(a)})`);
  const den = (v: string) => (f[5] ? `${shift(v)}^2 + ${w * w}` : `${shift(v)}${power ? `^${power + 1}` : ''}`);
  let fact = 1;
  for (let i = 2; i <= power; i++) fact *= i;
  const top = f[5] === 'sin' ? String(A * w) : f[5] === 'cos' ? `${A === 1 ? '' : A}${shift('s')}` : String(A * fact);
  const bare = (x: string) => x.replace(/^\((.*)\)$/, '$1');
  const topText = bare(top), denText = den('s').replace(/^\(([^()]*)\)$/, '$1');
  const pair = f[5] ? `\\mathcal{L}\\{\\${f[5]}\\,\\omega t\\} = \\dfrac{${f[5] === 'sin' ? '\\omega' : 's'}}{s^2+\\omega^2}` : `\\mathcal{L}\\{t^n\\} = \\dfrac{n!}{s^{n+1}}`;
  const F = `\\dfrac{${topText}}{${denText}}`;
  const plainTop = /[ +-]/.test(topText) ? `(${topText})` : topText;
  const plainDen = /^s(\^\d+)?$/.test(denText) ? denText : `(${denText})`;
  const steps = [`**1. Table pair:** $${pair}$${f[5] ? `, with $\\omega = ${w}$` : `, with $n = ${power}$`}.`];
  if (a) steps.push(`**2. Shift:** multiplying by $e^{${a === 1 ? '' : a === -1 ? '-' : a}t}$ replaces $s$ with $${bare(shift('s'))}$.`);
  return answer(`F(s) = ${plainTop}/${plainDen}`, steps, `F(s) = ${F}`, a ? 'The exponential only shifts s; the shape of the transform stays the same.' : 'This is a standard pair worth memorising.');
}

export function solveCore(query: string): SolveResult | null {
  const q = query.trim();
  if (q.length > 500) return null;
  for (const run of [timeResponse, steadyState, gainRange, comms, electronics, machines, basics, everyday, laplaceTable]) {
    const r = run(q);
    if (r) return asksMore(q, r.answer) ? null : r;
  }
  return null;
}
