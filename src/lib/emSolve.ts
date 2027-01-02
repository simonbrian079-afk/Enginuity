// Electromagnetics and a few circuit-theory extras (power-factor correction, RMS values, delta-wye numbers).
import type { SolveResult } from './supabase';
import { done, g, grab, plain, tex, withUnit } from './engSolve';

const MU0 = 4 * Math.PI * 1e-7, EPS0 = 8.854187817e-12, K = 8.9875517923e9, C0 = 299792458, QE = 1.602176634e-19;
const ME = 9.1093837e-31, MP = 1.67262192e-27;

/** A length written in m, cm or mm. */
function length(q: string, labels: string[]): number | undefined {
  const names = labels.join('|');
  const m = new RegExp(`(?:^|[^A-Za-z0-9_])(?:${names})\\s*(?:=|:|\\bis\\b|\\bof\\b)?\\s*([-+]?\\d+(?:\\.\\d+)?(?:e[-+]?\\d+)?)\\s*(mm|cm|m|km)\\b`, 'i').exec(q)
    ?? /(\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(mm|cm|km|m)\b/.exec(q);
  if (!m) return undefined;
  return Number(m[1]) * ({ mm: 1e-3, cm: 1e-2, m: 1, km: 1e3 } as Record<string, number>)[m[2].toLowerCase()];
}
const area = (q: string): number | undefined => {
  const m = /(\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(mm|cm|m)\s*(?:\^2|\u00B2|2)\b/.exec(q);
  return m ? Number(m[1]) * ({ mm: 1e-6, cm: 1e-4, m: 1 } as Record<string, number>)[m[2]] : undefined;
};
const charges = (q: string) => withUnit(q, 'C');

function coulomb(q: string): SolveResult | null {
  if (!/coulomb|force between|electrostatic force|two (?:point )?charges/i.test(q)) return null;
  const qs = charges(q);
  const r = length(q, ['r', 'd', 'distance', 'apart', 'separation']);
  if (qs.length < 2 || r === undefined || r <= 0) return null;
  const F = (K * Math.abs(qs[0] * qs[1])) / (r * r);
  const rep = qs[0] * qs[1] > 0;
  return done(`F = ${plain(F, 'N')} (${rep ? 'repulsive' : 'attractive'})`, [
    `Given: charges $q_1 = ${tex(qs[0], 'C')}$ and $q_2 = ${tex(qs[1], 'C')}$ separated by $r = ${tex(r, 'm')}$.`,
    `Coulomb's law: $F = \\dfrac{k\\,|q_1 q_2|}{r^2}$ with $k = 8.99\\times10^{9}\\ \\text{N m}^2/\\text{C}^2$.`,
    `$F = \\dfrac{8.99\\times10^{9} \\times ${g(Math.abs(qs[0]))} \\times ${g(Math.abs(qs[1]))}}{(${g(r)})^2} = ${tex(F, 'N')}$.`,
  ], `F = ${tex(F, 'N')}`, `The force is ${rep ? 'repulsive because the charges have the same sign' : 'attractive because the charges have opposite signs'}. Doubling the distance cuts it to a quarter.`);
}

function pointField(q: string): SolveResult | null {
  if (!/electric field|\be[- ]?field|field strength|electric potential|potential (?:due to|at|from)|potential.*point charge/i.test(q) || !/charge/i.test(q)) return null;
  if (/magnetic|plate|capacit|line charge|sheet|surface|sphere|shell|ring|disc|disk|density|permittivity|dielectric|work done/i.test(q)) return null;
  const qs = charges(q);
  const r = length(q, ['r', 'd', 'distance', 'from']);
  if (qs.length !== 1 || r === undefined || r <= 0) return null;
  const E = (K * Math.abs(qs[0])) / (r * r), V = (K * qs[0]) / r;
  return done(`E = ${plain(E, 'V/m')}, V = ${plain(V, 'V')}`, [
    `Given: a point charge $q = ${tex(qs[0], 'C')}$ and a point $r = ${tex(r, 'm')}$ away.`,
    `Electric field: $E = \\dfrac{k|q|}{r^2} = \\dfrac{8.99\\times10^{9}\\times ${g(Math.abs(qs[0]))}}{(${g(r)})^2} = ${tex(E, 'V/m')}$, pointing ${qs[0] > 0 ? 'away from' : 'toward'} the charge.`,
    `Potential: $V = \\dfrac{kq}{r} = ${tex(V, 'V')}$.`,
  ], `E = ${tex(E, 'V/m')},\\ V = ${tex(V, 'V')}`, 'The field falls with the square of the distance, the potential only with the distance.');
}

function plates(q: string): SolveResult | null {
  if (!/parallel[- ]plate|capacitor.*plates?|plates?.*capacitor/i.test(q)) return null;
  const A = area(q), d = length(q, ['d', 'separation', 'apart', 'gap']);
  const er = grab(q, ['\u03B5r', 'er', 'epsilon_r', 'dielectric constant', 'relative permittivity'], '') ?? 1;
  const V = grab(q, ['V', 'voltage'], '(?:V|volts?)') ?? withUnit(q, 'V')[0];
  if (A === undefined || d === undefined || d <= 0) return null;
  const C = (EPS0 * er * A) / d;
  const steps = [`Given: plate area $A = ${tex(A, 'm')}^2$, separation $d = ${tex(d, 'm')}$${er !== 1 ? `, relative permittivity $\\varepsilon_r = ${g(er)}$` : ''}.`, `Capacitance: $C = \\dfrac{\\varepsilon_0\\varepsilon_r A}{d} = \\dfrac{8.854\\times10^{-12}\\times ${g(er)}\\times ${g(A)}}{${g(d)}} = ${tex(C, 'F')}$.`];
  let ans = `C = ${plain(C, 'F')}`, boxed = `C = ${tex(C, 'F')}`;
  if (V !== undefined) { const W = 0.5 * C * V * V; steps.push(`At $V = ${tex(V, 'V')}$: charge $Q = CV = ${tex(C * V, 'C')}$, field $E = V/d = ${tex(V / d, 'V/m')}$, stored energy $W = \\tfrac12 CV^2 = ${tex(W, 'J')}$.`); ans += `, Q = ${plain(C * V, 'C')}, W = ${plain(W, 'J')}`; boxed += `,\\ Q = ${tex(C * V, 'C')},\\ W = ${tex(W, 'J')}`; }
  return done(ans, steps, boxed, 'A larger plate area, a smaller gap, or a higher-permittivity dielectric all increase the capacitance.');
}

function wireField(q: string): SolveResult | null {
  if (!/magnetic field|flux density/i.test(q) || !/wire|conductor|straight|cable/i.test(q)) return null;
  const I = grab(q, ['I', 'current'], 'A') ?? withUnit(q, 'A')[0];
  const r = length(q, ['r', 'd', 'distance', 'from', 'away']);
  if (I === undefined || r === undefined || r <= 0) return null;
  const B = (MU0 * I) / (2 * Math.PI * r);
  return done(`B = ${plain(B, 'T')}`, [
    `Given: a long straight wire carrying $I = ${tex(I, 'A')}$, and a point $r = ${tex(r, 'm')}$ from it.`,
    `Apply Amp\u00E8re's law on a circle of radius $r$ around the wire: $B(2\\pi r) = \\mu_0 I$.`,
    `$B = \\dfrac{\\mu_0 I}{2\\pi r} = \\dfrac{4\\pi\\times10^{-7}\\times ${g(I)}}{2\\pi\\times ${g(r)}} = ${tex(B, 'T')}$.`,
  ], `B = ${tex(B, 'T')}`, 'The field circles the wire (right-hand rule) and falls off as 1/r. For comparison, the Earth\u2019s field is about 50 \u00B5T.');
}

function solenoid(q: string): SolveResult | null {
  if (!/solenoid|toroid|coil/i.test(q) || !/magnetic field|flux density|inductance|\bB\b/i.test(q)) return null;
  const I = grab(q, ['I', 'current'], 'A') ?? withUnit(q, 'A')[0];
  // an iron core changes the answer and is not handled here
  if (/permeab|\u03BCr|\bmu_?r\b|iron|ferr/i.test(q)) return null;
  const per = /(\d+(?:\.\d+)?)\s*turns\s*(?:per\s*|\/\s*)(unit\s*length|metres?|meters?|cm|mm|m)\b/i.exec(q);
  if (per) {
    if (I === undefined || /inductance/i.test(q)) return null;
    const unit = per[2].toLowerCase();
    const nPer = Number(per[1]) * (unit === 'cm' ? 100 : unit === 'mm' ? 1000 : 1);
    const Bn = MU0 * nPer * I;
    return done(`B = ${plain(Bn, 'T')}`, [
      `Given: $n = ${g(nPer)}$ turns per metre, carrying $I = ${tex(I, 'A')}$.`,
      `Inside a long solenoid: $B = \\mu_0 n I = 4\\pi\\times10^{-7}\\times ${g(nPer)}\\times ${g(I)} = ${tex(Bn, 'T')}$.`,
    ], `B = ${tex(Bn, 'T')}`, 'The field depends only on the turns per metre and the current.');
  }
  const N = /(\d+)\s*turns/i.exec(q)?.[1] ?? grab(q, ['N'], '')?.toString();
  const l = length(q, ['l', 'length']);
  if (I === undefined || N === undefined || l === undefined || l <= 0) return null;
  const n = Number(N), B = (MU0 * n * I) / l;
  const steps = [`Given: a solenoid with $N = ${n}$ turns over a length $l = ${tex(l, 'm')}$, carrying $I = ${tex(I, 'A')}$.`, `Inside a long solenoid the field is uniform: $B = \\mu_0 \\dfrac{N}{l} I = 4\\pi\\times10^{-7}\\times\\dfrac{${n}}{${g(l)}}\\times ${g(I)} = ${tex(B, 'T')}$.`];
  const A = area(q);
  let ans = `B = ${plain(B, 'T')}`, boxed = `B = ${tex(B, 'T')}`;
  if (A !== undefined && /inductance/i.test(q)) { const L = (MU0 * n * n * A) / l; steps.push(`Inductance: $L = \\dfrac{\\mu_0 N^2 A}{l} = ${tex(L, 'H')}$.`); ans += `, L = ${plain(L, 'H')}`; boxed += `,\\ L = ${tex(L, 'H')}`; }
  return done(ans, steps, boxed, 'The field depends on turns per metre and the current, not on the solenoid\u2019s diameter.');
}

function lorentz(q: string): SolveResult | null {
  if (!(/magnetic (?:field|force)|lorentz|\d\s*(?:m|\u00B5|u)?T\b/i.test(q) && /electron|proton|charge|particle|ion/i.test(q) && /force|radius|path|orbit/i.test(q))) return null;
  const B = grab(q, ['B'], 'T') ?? (() => { const m = /(\d+(?:\.\d+)?)\s*(m|\u00B5|u)?T\b/.exec(q); return m ? Number(m[1]) * (m[2] === 'm' ? 1e-3 : m[2] ? 1e-6 : 1) : undefined; })();
  const v = grab(q, ['v', 'speed', 'velocity'], '(?:m/s)') ?? (() => { const m = /(\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(k)?m\/s/i.exec(q); return m ? Number(m[1]) * (m[2] ? 1e3 : 1) : undefined; })();
  if (B === undefined || v === undefined) return null;
  const electron = /electron/i.test(q), proton = /proton/i.test(q);
  const qc = charges(q)[0] ?? (electron || proton ? QE : undefined);
  if (qc === undefined) return null;
  const mass = electron ? ME : proton ? MP : (() => { const m = /(\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(?:kg)/i.exec(q); return m ? Number(m[1]) : undefined; })();
  const th = (/(\d+(?:\.\d+)?)\s*(?:\u00B0|degrees?)/.exec(q)?.[1]) ? Number(/(\d+(?:\.\d+)?)\s*(?:\u00B0|degrees?)/.exec(q)?.[1]) : 90;
  const F = Math.abs(qc) * v * B * Math.sin((th * Math.PI) / 180);
  const steps = [`Given: a charge $q = ${tex(Math.abs(qc), 'C')}$ moving at $v = ${tex(v, 'm/s')}$ in a field $B = ${tex(B, 'T')}$${th !== 90 ? ` at ${th}\u00B0` : ' at right angles'}.`, `Magnetic force: $F = qvB\\sin\\theta = ${tex(F, 'N')}$.`];
  let ans = `F = ${plain(F, 'N')}`, boxed = `F = ${tex(F, 'N')}`;
  if (mass !== undefined && th === 90) { const r = (mass * v) / (Math.abs(qc) * B); steps.push(`The force is always sideways, so the charge moves in a circle. Setting $\\dfrac{mv^2}{r} = qvB$ gives $r = \\dfrac{mv}{qB} = ${tex(r, 'm')}$.`); ans += `, r = ${plain(r, 'm')}`; boxed += `,\\ r = ${tex(r, 'm')}`; }
  return done(ans, steps, boxed, 'The magnetic force does no work: it bends the path but never changes the speed.');
}

function faraday(q: string): SolveResult | null {
  if (!/induced emf|faraday|motional emf|emf induced/i.test(q)) return null;
  const N = Number(/(\d+)\s*turns/i.exec(q)?.[1] ?? grab(q, ['N'], '') ?? 1);
  const dphi = grab(q, ['\u0394\u03A6', 'dPhi', 'change in flux', 'flux'], '(?:Wb)') ?? withUnit(q, 'Wb')[0];
  const dt = grab(q, ['\u0394t', 'dt', 'time'], '(?:s)') ?? withUnit(q, 's')[0];
  if (dphi !== undefined && dt !== undefined && dt > 0) {
    const emf = (N * dphi) / dt;
    return done(`EMF = ${plain(Math.abs(emf), 'V')}`, [`Given: $N = ${N}$ turns and a flux change of $${tex(dphi, 'Wb')}$ in $${tex(dt, 's')}$.`, `Faraday's law: $|\\mathcal{E}| = N\\dfrac{\\Delta\\Phi}{\\Delta t} = ${N}\\times\\dfrac{${g(dphi)}}{${g(dt)}} = ${tex(Math.abs(emf), 'V')}$.`], `|\\mathcal{E}| = ${tex(Math.abs(emf), 'V')}`, 'The minus sign in Lenz\u2019s law means the induced current opposes the change in flux that caused it.');
  }
  const swing = /\bfrom\s+(\d+(?:\.\d+)?)\s*(m?T)?\s+to\s+(\d+(?:\.\d+)?)\s*(m?T)\b/i.exec(q);
  const tm = /\bin\s+(\d+(?:\.\d+)?)\s*(ms|s)\b/i.exec(q);
  const A = area(q);
  if (swing && tm && A !== undefined) {
    const scale = (u: string) => (u.startsWith('m') ? 1e-3 : 1);
    const dB = Math.abs(Number(swing[3]) * scale(swing[4]) - Number(swing[1]) * scale(swing[2] ?? swing[4]));
    const t = Number(tm[1]) * (tm[2].toLowerCase() === 'ms' ? 1e-3 : 1);
    if (t > 0) {
      const emf = (N * dB * A) / t;
      return done(`EMF = ${plain(emf, 'V')}`, [
        `Given: $N = ${N}$ turns, area $${g(A)}\\ \\text{m}^2$, field change $\\Delta B = ${g(dB)}\\ \\text{T}$ in $${g(t)}\\ \\text{s}$.`,
        `Faraday's law: $|\\mathcal{E}| = N\\dfrac{\\Delta B\\,A}{\\Delta t} = ${tex(emf, 'V')}$.`,
      ], `|\\mathcal{E}| = ${tex(emf, 'V')}`, 'The faster the flux changes, the larger the induced voltage.');
    }
  }
  const B = grab(q, ['B'], 'T'), l = length(q, ['l', 'length']), v = grab(q, ['v', 'speed'], '(?:m/s)');
  if (B !== undefined && l !== undefined && v !== undefined) {
    const emf = B * l * v;
    return done(`EMF = ${plain(emf, 'V')}`, [`Given: a conductor of length $l = ${tex(l, 'm')}$ moving at $v = ${tex(v, 'm/s')}$ across a field $B = ${tex(B, 'T')}$.`, `Motional EMF: $\\mathcal{E} = Blv = ${g(B)}\\times ${g(l)}\\times ${g(v)} = ${tex(emf, 'V')}$.`], `\\mathcal{E} = ${tex(emf, 'V')}`, 'This is how a generator works: a conductor cutting field lines has a voltage induced along it.');
  }
  return null;
}

function wave(q: string): SolveResult | null {
  if (!/wavelength|plane wave|intrinsic impedance|skin depth|phase velocity/i.test(q)) return null;
  const f = grab(q, ['f', 'frequency'], 'Hz') ?? withUnit(q, 'Hz')[0];
  if (f === undefined || f <= 0) return null;
  const er = grab(q, ['\u03B5r', 'er', 'epsilon_r'], '') ?? 1, mr = grab(q, ['\u03BCr', 'mur', 'mu_r'], '') ?? 1;
  const sigma = grab(q, ['\u03C3', 'sigma', 'conductivity'], '(?:S/m)');
  const steps = [`Given: frequency $f = ${tex(f, 'Hz')}$${er !== 1 || mr !== 1 ? `, $\\varepsilon_r = ${g(er)}$, $\\mu_r = ${g(mr)}$` : ' in free space'}.`];
  if (/skin depth/i.test(q) && sigma !== undefined) {
    const d = 1 / Math.sqrt(Math.PI * f * MU0 * mr * sigma);
    steps.push(`Skin depth: $\\delta = \\dfrac{1}{\\sqrt{\\pi f \\mu \\sigma}} = ${tex(d, 'm')}$, with $\\sigma = ${tex(sigma, 'S/m')}$.`);
    return done(`\u03B4 = ${plain(d, 'm')}`, steps, `\\delta = ${tex(d, 'm')}`, 'Above this depth current in a conductor has fallen to 37%, which is why high-frequency current flows only near the surface.');
  }
  const v = C0 / Math.sqrt(er * mr), lam = v / f, eta = 376.730313 * Math.sqrt(mr / er);
  steps.push(`Wave speed: $v = \\dfrac{c}{\\sqrt{\\varepsilon_r\\mu_r}} = ${tex(v, 'm/s')}$.`, `Wavelength: $\\lambda = \\dfrac{v}{f} = ${tex(lam, 'm')}$.`, `Intrinsic impedance: $\\eta = 377\\sqrt{\\mu_r/\\varepsilon_r} = ${g(eta)}\\ \\Omega$.`);
  return done(`\u03BB = ${plain(lam, 'm')}, v = ${plain(v, 'm/s')}, \u03B7 = ${g(eta)} \u03A9`, steps, `\\lambda = ${tex(lam, 'm')},\\ \\eta = ${g(eta)}\\ \\Omega`, 'A denser medium (larger \u03B5r) slows the wave and shortens the wavelength at the same frequency.');
}

function line(q: string): SolveResult | null {
  if (!/reflection coefficient|vswr|standing wave|transmission line|return loss/i.test(q)) return null;
  const ohms = [...q.matchAll(/(\d+(?:\.\d+)?)\s*(k|M)?\s*(?:\u03A9|ohms?)/gi)].map((m) => ({ v: Number(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'M' ? 1e6 : 1), at: m.index ?? 0 }));
  let z0 = grab(q, ['Z0', 'Z_0', 'Zo', 'characteristic impedance'], '(?:\\u03A9|ohms?)');
  let zl = grab(q, ['ZL', 'Z_L', 'load'], '(?:\\u03A9|ohms?)');
  if ((z0 === undefined || zl === undefined) && ohms.length === 2) {
    const pl = q.search(/\bload\b/i) >= 0 ? q.search(/\bload\b/i) : q.search(/terminat/i);
    const [a, b] = ohms;
    // "50 ohm line terminated in 100 ohm": the load is the value written after "terminated in"
    const end = /terminat\w*\s+(?:in|with|by)\b/i.exec(q);
    const after = end ? ohms.find((o) => o.at > end.index && o.at - end.index < 30) : undefined;
    const aIsLoad = after ? after === a : pl >= 0 && Math.abs(a.at - pl) < Math.abs(b.at - pl);
    zl = (aIsLoad ? a : b).v;
    z0 = (aIsLoad ? b : a).v;
  }
  if (z0 === undefined || zl === undefined || z0 <= 0) return null;
  const gam = (zl - z0) / (zl + z0), ag = Math.abs(gam);
  const vswr = ag >= 1 ? Infinity : (1 + ag) / (1 - ag);
  const rl = ag === 0 ? Infinity : -20 * Math.log10(ag);
  return done(`\u0393 = ${g(gam)}, VSWR = ${g(vswr)}`, [
    `Given: a line with $Z_0 = ${tex(z0, '\u03A9')}$ ending in a load $Z_L = ${tex(zl, '\u03A9')}$.`,
    `Reflection coefficient: $\\Gamma = \\dfrac{Z_L - Z_0}{Z_L + Z_0} = \\dfrac{${g(zl)} - ${g(z0)}}{${g(zl)} + ${g(z0)}} = ${g(gam)}$.`,
    `Standing wave ratio: $\\text{VSWR} = \\dfrac{1+|\\Gamma|}{1-|\\Gamma|} = ${g(vswr)}$.`,
    `Return loss: $-20\\log_{10}|\\Gamma| = ${g(rl)}\\ \\text{dB}$; the fraction of power reflected is $|\\Gamma|^2 = ${g(ag * ag * 100, 3)}\\%$.`,
  ], `\\Gamma = ${g(gam)},\\ \\text{VSWR} = ${g(vswr)}`, ag === 0 ? 'The load is matched, so nothing is reflected.' : 'The further the load is from Z0, the more power bounces back along the line.');
}

/* ---------------------------- circuit extras ---------------------------- */

function pfCorrection(q: string): SolveResult | null {
  if (!/power factor (?:correction|improve|improvement)|improve the power factor|raise the power factor|correct the power factor|power factor.*\bto be (?:corrected|improved|raised)/i.test(q)) return null;
  const P = withUnit(q, 'W')[0], V = withUnit(q, 'V')[0], f = withUnit(q, 'Hz')[0] ?? 50;
  const pf = [...q.matchAll(/(0?\.\d+)/g)].map((m) => Number(m[1])).filter((x) => x > 0 && x <= 1);
  if (P === undefined || V === undefined || pf.length < 2) return null;
  const [p1, p2] = pf;
  const t1 = Math.tan(Math.acos(p1)), t2 = Math.tan(Math.acos(p2));
  const Qc = P * (t1 - t2), w = 2 * Math.PI * f, C = Qc / (w * V * V);
  return done(`C = ${plain(C, 'F')}, Qc = ${plain(Qc, 'var')}`, [
    `Given: a load of $P = ${tex(P, 'W')}$ at $V = ${tex(V, 'V')}$ and $${tex(f, 'Hz')}$, with power factor $${g(p1)}$ to be raised to $${g(p2)}$.`,
    `Reactive power now: $Q_1 = P\\tan\\varphi_1 = ${tex(P * t1, 'var')}$. Wanted: $Q_2 = P\\tan\\varphi_2 = ${tex(P * t2, 'var')}$.`,
    `The capacitor must supply the difference: $Q_c = Q_1 - Q_2 = ${tex(Qc, 'var')}$.`,
    `Capacitance: $C = \\dfrac{Q_c}{\\omega V^2} = \\dfrac{${g(Qc)}}{2\\pi\\times ${g(f)}\\times ${g(V)}^2} = ${tex(C, 'F')}$.`,
  ], `C = ${tex(C, 'F')}`, 'The capacitor supplies the reactive power the load would otherwise draw from the supply, so the line current falls while the real power stays the same.');
}

function rms(q: string): SolveResult | null {
  if (!/(?:rms|average|mean|root mean square)\s*(?:value|voltage)|root mean square|form factor/i.test(q) || !/wave|sine|sinusoid|square|triangle|sawtooth|rectified/i.test(q) || /circuit|impedance|resistor|inductor|capacitor|current|load/i.test(q)) return null;
  const Vp = grab(q, ['Vp', 'Vm', 'Vpeak', 'peak', 'amplitude', 'V_m', 'V_p'], '(?:V|volts?)') ?? withUnit(q, 'V')[0];
  if (Vp === undefined) return null;
  const kinds: [RegExp, string, number, number, string][] = [
    [/half[- ]wave/i, 'half-wave rectified sine', 0.5, 1 / Math.PI, 'V_p/2 and V_p/\\pi'],
    [/full[- ]wave|rectified/i, 'full-wave rectified sine', 1 / Math.SQRT2, 2 / Math.PI, 'V_p/\\sqrt{2} and 2V_p/\\pi'],
    [/square/i, 'square wave', 1, 1, 'V_p and V_p'],
    [/triangle|triangular|sawtooth/i, 'triangular wave', 1 / Math.sqrt(3), 0.5, 'V_p/\\sqrt{3} and V_p/2'],
    [/sin/i, 'sine wave', 1 / Math.SQRT2, 2 / Math.PI, 'V_p/\\sqrt{2} and 2V_p/\\pi'],
  ];
  const hit = kinds.find(([re]) => re.test(q)) ?? kinds[kinds.length - 1];
  const [, name, kr, ka] = hit;
  const vr = Vp * kr, va = Vp * ka;
  return done(`Vrms = ${plain(vr, 'V')}, Vavg = ${plain(va, 'V')}`, [
    `Given: a ${name} with peak value $V_p = ${tex(Vp, 'V')}$.`,
    `For this waveform $V_{rms} = ${tex(vr, 'V')}$ and the average over a half-cycle is $V_{avg} = ${tex(va, 'V')}$ (the standard factors are ${hit[4]}).`,
    `Form factor: $V_{rms}/V_{avg} = ${g(vr / va)}$.`,
  ], `V_{rms} = ${tex(vr, 'V')},\\ V_{avg} = ${tex(va, 'V')}`, 'The RMS value is the DC voltage that would heat a resistor equally. It is the number a mains voltmeter reports.');
}

function deltaNumbers(q: string): SolveResult | null {
  if (!/delta|\u0394|wye|star|y-?\u0394|y-delta/i.test(q) || !/convert|equivalent|transform/i.test(q)) return null;
  const vals = [...q.matchAll(/(\d+(?:\.\d+)?)\s*(k)?\s*(?:\u03A9|ohms?)/gi)].map((m) => Number(m[1]) * (m[2] ? 1e3 : 1));
  if (vals.length !== 3) return null;
  const toDelta = /wye|star|\bY\b/i.test(q.split(/to|into|->|\u2192/i)[0] ?? '') && /delta|\u0394/i.test(q.split(/to|into|->|\u2192/i)[1] ?? '');
  const [a, b, c] = vals;
  if (toDelta) {
    const T = a * b + b * c + c * a;
    return done(`Rab = ${plain(T / c, '\u03A9')}, Rbc = ${plain(T / a, '\u03A9')}, Rca = ${plain(T / b, '\u03A9')}`, [`Given: a wye with arms $R_a = ${tex(a, '\u03A9')}$, $R_b = ${tex(b, '\u03A9')}$, $R_c = ${tex(c, '\u03A9')}$.`, `Sum of pair products: $R_aR_b+R_bR_c+R_cR_a = ${g(T)}$.`, `$R_{ab} = ${tex(T / c, '\u03A9')}$, $R_{bc} = ${tex(T / a, '\u03A9')}$, $R_{ca} = ${tex(T / b, '\u03A9')}$.`], `R_{ab} = ${tex(T / c, '\u03A9')},\\ R_{bc} = ${tex(T / a, '\u03A9')},\\ R_{ca} = ${tex(T / b, '\u03A9')}`, 'Each delta side is the pair-product sum divided by the wye arm opposite it.');
  }
  const S = a + b + c;
  return done(`Ra = ${plain((a * c) / S, '\u03A9')}, Rb = ${plain((a * b) / S, '\u03A9')}, Rc = ${plain((b * c) / S, '\u03A9')}`, [`Given: a delta with $R_{ab} = ${tex(a, '\u03A9')}$, $R_{bc} = ${tex(b, '\u03A9')}$, $R_{ca} = ${tex(c, '\u03A9')}$.`, `Sum of the delta resistors: $${g(S)}\\ \\Omega$.`, `$R_a = \\dfrac{R_{ab}R_{ca}}{\\Sigma} = ${tex((a * c) / S, '\u03A9')}$, $R_b = \\dfrac{R_{ab}R_{bc}}{\\Sigma} = ${tex((a * b) / S, '\u03A9')}$, $R_c = \\dfrac{R_{bc}R_{ca}}{\\Sigma} = ${tex((b * c) / S, '\u03A9')}$.`], `R_a = ${tex((a * c) / S, '\u03A9')},\\ R_b = ${tex((a * b) / S, '\u03A9')},\\ R_c = ${tex((b * c) / S, '\u03A9')}`, 'Each wye arm is the product of the two delta resistors that meet at its node, divided by the sum of all three.');
}

export function solveEM(query: string): SolveResult | null {
  const q = query.trim();
  if (q.length > 500 || /\n.*\n/.test(q)) return null;
  for (const run of [coulomb, pointField, plates, wireField, solenoid, lorentz, faraday, wave, line, pfCorrection, rms, deltaNumbers]) {
    try {
      const r = run(q);
      if (r) return r;
    } catch {
      /* quiet when the question cannot be read */
    }
  }
  return null;
}
