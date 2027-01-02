// Exact engines for statistics, thermodynamics, fluids, mechanics and materials.
// Each one reads the numbers it needs from the question, solves with the standard formulas and explains the
// reasoning in plain sentences. If a number is missing or the question is ambiguous it returns null, and the
// question carries on down the pipeline. Nothing here calls a network.
import type { SolveResult } from './supabase';
import { done as done0, g } from './engSolve';
import { texSafe } from './texSafe';
const done = (answer: string, steps: string[], formula: string, insight: string) => done0(answer, steps.map(texSafe), texSafe(formula), texSafe(insight));

/* ---------------------------- reading quantities ---------------------------- */

type Table = Record<string, number>;
const LEN: Table = { mm: 1e-3, cm: 1e-2, m: 1, km: 1e3 };
const MASS: Table = { mg: 1e-6, g: 1e-3, kg: 1, tonnes: 1e3, tonne: 1e3 };
const TIME: Table = { ms: 1e-3, s: 1, sec: 1, min: 60, hours: 3600, hour: 3600, hrs: 3600, hr: 3600, h: 3600 };
const VEL: Table = { 'm/s': 1, 'km/h': 1 / 3.6, 'km/hr': 1 / 3.6, kmh: 1 / 3.6 };
const ACC: Table = { 'm/s²': 1, 'm/s2': 1, 'm/s^2': 1, 'm s^-2': 1 };
const FORCE: Table = { N: 1, kN: 1e3, MN: 1e6 };
const AREA: Table = { 'mm²': 1e-6, mm2: 1e-6, 'mm^2': 1e-6, 'cm²': 1e-4, cm2: 1e-4, 'cm^2': 1e-4, 'm²': 1, m2: 1, 'm^2': 1 };
const VOL: Table = { 'm³': 1, m3: 1, 'm^3': 1, 'cm³': 1e-6, cm3: 1e-6, L: 1e-3, litres: 1e-3, liters: 1e-3, litre: 1e-3, liter: 1e-3, mL: 1e-6, ml: 1e-6 };
const PRESS: Table = { Pa: 1, kPa: 1e3, MPa: 1e6, GPa: 1e9, bar: 1e5, atm: 101325 };
const ENERGY: Table = { J: 1, kJ: 1e3, MJ: 1e6 };
const POWER: Table = { W: 1, kW: 1e3, MW: 1e6 };
const DENS: Table = { 'kg/m³': 1, 'kg/m3': 1, 'kg/m^3': 1, 'g/cm³': 1e3, 'g/cm3': 1e3 };
const VISC: Table = { 'Pa·s': 1, 'Pa.s': 1, 'Pa s': 1, 'N·s/m²': 1, 'N.s/m2': 1, cP: 1e-3, mPas: 1e-3, 'mPa·s': 1e-3 };
const MOD: Table = { Pa: 1, kPa: 1e3, MPa: 1e6, GPa: 1e9 };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
const NUMRE = '([-+]?\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?)';
const prep = (q: string) => q.replace(/\u00B7/g, '·').replace(/\s+/g, ' ').replace(/\u2212/g, '-').replace(/(\d),(\d{3})(?!\d)/g, '$1$2');

interface Hit { v: number; raw: number; unit: string; at: number; end: number }
function all(q: string, table: Table): Hit[] {
  const units = Object.keys(table).sort((a, b) => b.length - a.length).map(esc).join('|');
  const re = new RegExp(`${NUMRE}\\s*(${units})(?![A-Za-z0-9²³^]|\\s?/\\s?[A-Za-z])`, 'g');
  return [...q.matchAll(re)].map((m) => ({ raw: Number(m[1]), unit: m[2], v: Number(m[1]) * table[m[2]], at: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
}
/** The number-with-unit closest to a label: just after it ("diameter of 50 mm", "d = 50 mm") or just before it ("50 mm diameter"). */
function near(q: string, labels: string, table: Table, reach = 40): Hit | undefined {
  const hits = all(q, table);
  if (!hits.length) return undefined;
  const lab = new RegExp(`(?:${labels})`, 'gi');
  let best: { hit: Hit; d: number } | undefined;
  for (const m of q.matchAll(lab)) {
    const s = m.index ?? 0, e = s + m[0].length;
    for (const h of hits) {
      const d = h.at >= e ? h.at - e : h.end <= s ? (s - h.end) * 1.6 : Infinity;
      if (d <= reach && (!best || d < best.d)) best = { hit: h, d };
    }
  }
  return best?.hit;
}
/** A plain number after a label: "n = 10", "p = 0.3", "f = 0.02". */
function val(q: string, labels: string, bare = false): number | undefined {
  const sep = bare ? '(?:=|:|\\bis\\b|\\bof\\b|\\bequals\\b)?' : '(?:=|:|\\bis\\b|\\bof\\b|\\bequals\\b)';
  const m = new RegExp(`(?:^|[^A-Za-z0-9_])(?:${labels})\\s*${sep}\\s*${NUMRE}(?![A-Za-z/])`, 'i').exec(q);
  return m ? Number(m[1]) : undefined;
}
const kelvin = (h: { raw: number; unit: string }) => (h.unit === 'K' ? h.raw : h.raw + 273.15);
function temps(q: string): { raw: number; unit: string; at: number; end: number }[] {
  return [...q.matchAll(/([-+]?\d+(?:\.\d+)?)\s*(?:°\s*C|\u00BAC|degrees? C(?:elsius)?|celsius|K\b|kelvin)/gi)].map((m) => ({
    raw: Number(m[1]), unit: /K|kelvin/i.test(m[0].replace(/[\d\s.+-]/g, '')) && !/C/i.test(m[0].replace(/[\d\s.+-]/g, '')) ? 'K' : 'C', at: m.index ?? 0, end: (m.index ?? 0) + m[0].length,
  }));
}
const T = (v: number, unit: string) => `${g(v)}\\,\\text{${unit}}`;
const pct = (v: number) => `${g(v * 100, 4)}\\%`;

/* ---------------------------- statistics ---------------------------- */

const phi = (z: number): number => {
  const x = Math.abs(z) / Math.SQRT2;
  let erf: number;
  if (x < 4) {
    let sum = x, term = x;
    for (let n = 1; n < 120; n++) { term *= (-x * x) / n; sum += term / (2 * n + 1); }
    erf = (2 / Math.sqrt(Math.PI)) * sum;
  } else {
    const t = Math.abs(z);
    const tail = (Math.exp(-t * t / 2) / (t * Math.sqrt(2 * Math.PI))) * (1 - 1 / (t * t) + 3 / t ** 4 - 15 / t ** 6);
    return z > 0 ? 1 - tail : tail;
  }
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
};

function dataSet(q: string): number[] | null {
  const m = /(-?\d+(?:\.\d+)?)(?:\s*(?:,|;|and|&|\s)\s*-?\d+(?:\.\d+)?){2,}/.exec(q.replace(/(\d),(\d{3})(?!\d)/g, '$1$2'));
  if (!m) return null;
  const nums = m[0].match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  return nums.length >= 3 ? nums : null;
}

function descriptive(q: string): SolveResult | null {
  if (!/\b(mean|average|median|mode|variance|standard deviation|std\.? dev|range|data set|dataset|sample)\b/i.test(q)) return null;
  if (/normal(?:ly)? distribut|binomial|probability|P\(/i.test(q)) return null;
  const xs = dataSet(q);
  if (!xs) return null;
  const n = xs.length, mean = xs.reduce((s, v) => s + v, 0) / n;
  const ss = xs.reduce((s, v) => s + (v - mean) ** 2, 0);
  const sorted = [...xs].sort((a, b) => a - b);
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const counts = new Map<number, number>();
  xs.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const top = Math.max(...counts.values());
  const modes = [...counts].filter(([, c]) => c === top).map(([v]) => v);
  const population = /population/i.test(q), sample = /sample|s\.d\.|estimate/i.test(q) || !population;
  const varP = ss / n, varS = n > 1 ? ss / (n - 1) : NaN;
  const want = (re: RegExp) => re.test(q);
  const askAll = !want(/mean|average|median|mode|variance|standard deviation|std|range/i) || (want(/data set|dataset/i) && !want(/\b(find|calculate|determine|what is)\b/i));
  const steps = [`The data set has ${n} values: ${xs.map((v) => g(v)).join(', ')}.`];
  const parts: string[] = [];
  if (askAll || want(/mean|average/i)) { steps.push(`The mean is the sum divided by the count: $\\bar{x} = \\dfrac{${g(mean * n)}}{${n}} = ${g(mean)}$.`); parts.push(`mean = ${g(mean)}`); }
  if (askAll || want(/median/i)) { steps.push(`Put the values in order (${sorted.map((v) => g(v)).join(', ')}). ${n % 2 ? 'The middle one' : 'The two middle ones are averaged, which'} gives a median of ${g(median)}.`); parts.push(`median = ${g(median)}`); }
  if (askAll || want(/\bmode\b/i)) { steps.push(top === 1 ? 'No value repeats, so there is no mode.' : `The value${modes.length > 1 ? 's' : ''} that appear${modes.length > 1 ? '' : 's'} most often (${top} times): ${modes.map((v) => g(v)).join(', ')}.`); parts.push(top === 1 ? 'no mode' : `mode = ${modes.map((v) => g(v)).join(', ')}`); }
  if (askAll || want(/range/i)) { const r = sorted[n - 1] - sorted[0]; steps.push(`The range is the largest minus the smallest: $${g(sorted[n - 1])} - ${g(sorted[0])} = ${g(r)}$.`); parts.push(`range = ${g(r)}`); }
  if (askAll || want(/variance|standard deviation|std/i)) {
    steps.push(`The squared deviations from the mean add up to $\\sum (x - \\bar{x})^2 = ${g(ss)}$.`);
    if (sample && n > 1) { steps.push(`For a sample we divide by $n - 1 = ${n - 1}$: variance $s^2 = ${g(varS)}$ and standard deviation $s = ${g(Math.sqrt(varS))}$.`); parts.push(`variance = ${g(varS)}`, `standard deviation = ${g(Math.sqrt(varS))}`); }
    if (population || !sample) { steps.push(`For a whole population we divide by $n = ${n}$: variance $\\sigma^2 = ${g(varP)}$ and standard deviation $\\sigma = ${g(Math.sqrt(varP))}$.`); parts.push(`population variance = ${g(varP)}`, `population standard deviation = ${g(Math.sqrt(varP))}`); }
    else if (!population && !/sample/i.test(q)) steps.push(`If these values are the whole population rather than a sample, divide by $n$ instead: variance ${g(varP)}, standard deviation ${g(Math.sqrt(varP))}.`);
  }
  return done(parts.join(', '), steps, parts.join(',\\ '), 'The mean says where the data is centred, the median is not pulled around by outliers, and the standard deviation says how widely the values spread around the mean.');
}

function normalDist(q: string): SolveResult | null {
  if (!/normal(?:ly)?[- ]distribut|\bnormal\b.*\b(?:mean|\u03BC|mu)\b/i.test(q)) return null;
  const mu = val(q, 'mean|\u03BC|mu|average', true), sd = val(q, 'standard deviation|std|\u03C3|sigma|sd|s\\.d\\.', true);
  if (mu === undefined || sd === undefined || sd <= 0) return null;
  const N = '(-?\\d+(?:\\.\\d+)?)';
  const bt = new RegExp(`between\\s+${N}\\s*(?:and|&|to)\\s*${N}`, 'i').exec(q) ?? new RegExp(`P\\(\\s*${N}\\s*<=?\\s*X\\s*<=?\\s*${N}\\s*\\)`, 'i').exec(q);
  const gt = new RegExp(`(?:greater than|more than|exceeds?|above|over|at least|P\\(\\s*X\\s*>=?)\\s*${N}`, 'i').exec(q);
  const lt = new RegExp(`(?:less than|fewer than|below|under|at most|no more than|P\\(\\s*X\\s*<=?)\\s*${N}`, 'i').exec(q);
  const z = (x: number) => (x - mu) / sd;
  const steps = [`The variable is normally distributed with mean $\\mu = ${g(mu)}$ and standard deviation $\\sigma = ${g(sd)}$, so we standardise with $z = \\dfrac{x - \\mu}{\\sigma}$ and read the area from the standard normal curve.`];
  let p: number, label: string;
  if (bt) {
    const [a, b] = [Number(bt[1]), Number(bt[2])].sort((x, y) => x - y);
    steps.push(`The lower limit gives $z_1 = \\dfrac{${g(a)} - ${g(mu)}}{${g(sd)}} = ${g(z(a))}$ and the upper limit gives $z_2 = \\dfrac{${g(b)} - ${g(mu)}}{${g(sd)}} = ${g(z(b))}$.`);
    p = phi(z(b)) - phi(z(a)); label = `P(${g(a)} < X < ${g(b)})`;
    steps.push(`The probability is the area between them: $\\Phi(${g(z(b))}) - \\Phi(${g(z(a))}) = ${g(phi(z(b)), 5)} - ${g(phi(z(a)), 5)} = ${g(p, 5)}$.`);
  } else if (gt && !(lt && lt.index! < gt.index!)) {
    const a = Number(gt[1]); p = 1 - phi(z(a)); label = `P(X > ${g(a)})`;
    steps.push(`$z = \\dfrac{${g(a)} - ${g(mu)}}{${g(sd)}} = ${g(z(a))}$. We want the area to the right, so $P = 1 - \\Phi(${g(z(a))}) = 1 - ${g(phi(z(a)), 5)} = ${g(p, 5)}$.`);
  } else if (lt) {
    const a = Number(lt[1]); p = phi(z(a)); label = `P(X < ${g(a)})`;
    steps.push(`$z = \\dfrac{${g(a)} - ${g(mu)}}{${g(sd)}} = ${g(z(a))}$. The area to the left is $P = \\Phi(${g(z(a))}) = ${g(p, 5)}$.`);
  } else return null;
  return done(`${label} = ${g(p, 4)} (${pct(p).replace('\\%', '%')})`, steps, `${label} = ${g(p, 4)}`, `About ${(p * 100).toFixed(2)}% of values fall in that range.`);
}

function binomial(q: string): SolveResult | null {
  if (!/binomial|trials?|\bsuccess/i.test(q)) return null;
  const n = val(q, 'n|trials'), p = val(q, 'p|probability of success|success probability');
  if (n === undefined || p === undefined || !Number.isInteger(n) || n < 1 || n > 1000 || p < 0 || p > 1) return null;
  const N = '(\\d+)';
  const pmf = (k: number) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c * p ** k * (1 - p) ** (n - k); };
  const cdf = (k: number) => { let s = 0; for (let i = 0; i <= Math.min(k, n); i++) s += pmf(i); return s; };
  const exact = new RegExp(`(?:exactly|P\\(\\s*X\\s*=)\\s*${N}`, 'i').exec(q);
  const atLeast = new RegExp(`(?:at least|P\\(\\s*X\\s*>=)\\s*${N}`, 'i').exec(q);
  const atMost = new RegExp(`(?:at most|no more than|P\\(\\s*X\\s*<=)\\s*${N}`, 'i').exec(q);
  const more = new RegExp(`(?:more than|P\\(\\s*X\\s*>)\\s*${N}`, 'i').exec(q);
  const fewer = new RegExp(`(?:fewer than|less than|P\\(\\s*X\\s*<)\\s*${N}`, 'i').exec(q);
  const steps = [`There are $n = ${n}$ independent trials, each with success probability $p = ${g(p)}$, so the number of successes $X$ is binomial: $P(X = k) = \\binom{n}{k} p^k (1-p)^{n-k}$.`];
  let r: number, label: string;
  if (exact) { const k = Number(exact[1]); r = pmf(k); label = `P(X = ${k})`; steps.push(`For exactly ${k}: $\\binom{${n}}{${k}} (${g(p)})^{${k}} (${g(1 - p)})^{${n - k}} = ${g(r, 5)}$.`); }
  else if (atLeast) { const k = Number(atLeast[1]); r = 1 - cdf(k - 1); label = `P(X \u2265 ${k})`; steps.push(`"At least ${k}" is easiest as the complement: $1 - P(X \\le ${k - 1}) = 1 - ${g(cdf(k - 1), 5)} = ${g(r, 5)}$.`); }
  else if (atMost) { const k = Number(atMost[1]); r = cdf(k); label = `P(X \u2264 ${k})`; steps.push(`Add the probabilities for 0 up to ${k} successes: $P(X \\le ${k}) = ${g(r, 5)}$.`); }
  else if (more) { const k = Number(more[1]); r = 1 - cdf(k); label = `P(X > ${k})`; steps.push(`"More than ${k}" means ${k + 1} or more, so $P = 1 - P(X \\le ${k}) = 1 - ${g(cdf(k), 5)} = ${g(r, 5)}$.`); }
  else if (fewer) { const k = Number(fewer[1]); r = cdf(k - 1); label = `P(X < ${k})`; steps.push(`"Fewer than ${k}" means at most ${k - 1}, so $P = ${g(r, 5)}$.`); }
  else return null;
  const mean = n * p, sd = Math.sqrt(n * p * (1 - p));
  steps.push(`For reference, the mean number of successes is $np = ${g(mean)}$ and the standard deviation is $\\sqrt{np(1-p)} = ${g(sd)}$.`);
  return done(`${label} = ${g(r, 4)}`, steps, `${label} = ${g(r, 4)}`, `There is a ${(r * 100).toFixed(2)}% chance of that outcome.`);
}

/* ---------------------------- thermodynamics ---------------------------- */

const R_GAS = 8.314462618;

function carnot(q: string): SolveResult | null {
  if (!/carnot|heat engine|maximum (?:possible |theoretical )?efficiency|ideal (?:heat )?engine/i.test(q)) return null;
  const ts = temps(q);
  let th: number | undefined, tc: number | undefined;
  const lab = (re: RegExp) => { const m = re.exec(q); if (!m) return undefined; return ts.filter((t) => Math.abs(t.at - (m.index ?? 0)) < 60).sort((a, b) => Math.abs(a.at - m.index!) - Math.abs(b.at - m.index!))[0]; };
  const hot = lab(/hot|source|high(?:er)?[- ]temperature|boiler/i), cold = lab(/cold|sink|low(?:er)?[- ]temperature|exhaust|surroundings/i);
  if (hot && cold && hot !== cold) { th = kelvin(hot); tc = kelvin(cold); }
  else if (ts.length === 2) { const k = ts.map(kelvin); th = Math.max(...k); tc = Math.min(...k); }
  if (th === undefined || tc === undefined || tc <= 0 || th <= tc) return null;
  const eta = 1 - tc / th;
  const steps = [`A Carnot engine is the best any engine can do between two reservoirs, and its efficiency depends only on their absolute temperatures. The hot reservoir is at ${g(th)} K and the cold one at ${g(tc)} K (temperatures in Celsius are first converted by adding 273.15).`,
    `$\\eta = 1 - \\dfrac{T_c}{T_h} = 1 - \\dfrac{${g(tc)}}{${g(th)}} = ${g(eta)}$, which is ${(eta * 100).toFixed(2)}%.`];
  const qin = near(q, 'heat (?:input|supplied|absorbed|taken)|Q_?h|absorbs?|takes?|supplied', ENERGY, 50);
  let answer = `Carnot efficiency = ${(eta * 100).toFixed(2)}%`, boxed = `\\eta = ${pct(eta)}`;
  if (qin) {
    const w = eta * qin.v, qout = qin.v - w;
    steps.push(`With ${g(qin.v)} J of heat taken in, the work out is $W = \\eta Q_h = ${g(w)}$ J and the heat rejected is $Q_c = Q_h - W = ${g(qout)}$ J.`);
    answer += `, work = ${g(w)} J, heat rejected = ${g(qout)} J`; boxed += `,\\ W = ${g(w)}\\,\\text{J}`;
  }
  return done(answer, steps, boxed, 'No real engine working between these temperatures can beat this figure; real engines fall well short because of friction and heat losses.');
}

function idealGas(q: string): SolveResult | null {
  if (!/ideal gas|PV\s*=\s*nRT|gas law|moles? of (?:an? )?(?:ideal )?gas|\bgas\b/i.test(q)) return null;
  const p = near(q, 'pressure|\\bP\\b', PRESS), vol = near(q, 'volume|\\bV\\b', VOL);
  const nHit = /(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*(mol|moles?|kmol|mmol)\b/i.exec(q) ?? new RegExp(`\\bn\\s*=\\s*${NUMRE}\\s*(mol)?`, 'i').exec(q);
  const nMol = nHit ? Number(nHit[1]) * (/kmol/i.test(nHit[2] ?? '') ? 1e3 : /mmol/i.test(nHit[2] ?? '') ? 1e-3 : 1) : undefined;
  const ts = temps(q);
  const tK = ts.length ? kelvin(ts[0]) : undefined;
  const known = [p?.v, vol?.v, nMol, tK].filter((x) => x !== undefined).length;
  if (known !== 3) return null;
  const find = p ? (vol ? (nMol !== undefined ? 'T' : 'n') : 'V') : 'P';
  const steps = [`For an ideal gas the pressure, volume, amount and temperature are tied together by $PV = nRT$, with $R = 8.314\\ \\text{J/(mol·K)}$. Everything must be in SI units: pressure in pascals, volume in cubic metres and temperature in kelvin.`];
  let answer: string, boxed: string;
  if (find === 'P') { const v = (nMol! * R_GAS * tK!) / vol!.v; steps.push(`Solving for pressure: $P = \\dfrac{nRT}{V} = \\dfrac{${g(nMol!)} \\times 8.314 \\times ${g(tK!)}}{${g(vol!.v)}} = ${g(v)}$ Pa, which is ${g(v / 1000)} kPa.`); answer = `P = ${g(v)} Pa (${g(v / 1000)} kPa)`; boxed = `P = ${g(v)}\\,\\text{Pa}`; }
  else if (find === 'V') { const v = (nMol! * R_GAS * tK!) / p!.v; steps.push(`Solving for volume: $V = \\dfrac{nRT}{P} = \\dfrac{${g(nMol!)} \\times 8.314 \\times ${g(tK!)}}{${g(p!.v)}} = ${g(v)}$ m³, which is ${g(v * 1000)} litres.`); answer = `V = ${g(v)} m³ (${g(v * 1000)} L)`; boxed = `V = ${g(v)}\\,\\text{m}^3`; }
  else if (find === 'T') { const v = (p!.v * vol!.v) / (nMol! * R_GAS); steps.push(`Solving for temperature: $T = \\dfrac{PV}{nR} = \\dfrac{${g(p!.v)} \\times ${g(vol!.v)}}{${g(nMol!)} \\times 8.314} = ${g(v)}$ K, which is ${g(v - 273.15)} °C.`); answer = `T = ${g(v)} K (${g(v - 273.15)} °C)`; boxed = `T = ${g(v)}\\,\\text{K}`; }
  else { const v = (p!.v * vol!.v) / (R_GAS * tK!); steps.push(`Solving for the amount of gas: $n = \\dfrac{PV}{RT} = \\dfrac{${g(p!.v)} \\times ${g(vol!.v)}}{8.314 \\times ${g(tK!)}} = ${g(v)}$ mol.`); answer = `n = ${g(v)} mol`; boxed = `n = ${g(v)}\\,\\text{mol}`; }
  return done(answer, steps, boxed, 'The ideal gas law works well for gases at moderate pressure and well above their condensation temperature.');
}

function sensibleHeat(q: string): SolveResult | null {
  if (!/specific heat|heat (?:needed|required|absorbed|released|gained|lost|energy)|Q\s*=\s*mc|how much heat|calorimet/i.test(q)) return null;
  const m = near(q, 'mass|of (?:water|copper|aluminium|aluminum|iron|steel)|\\bm\\b', MASS, 45) ?? all(q, MASS)[0];
  const cm = new RegExp(`${NUMRE}\\s*(kJ|J)\\s*(?:/|per)\\s*(kg|g)\\s*[\u00B7. ]?\\s*(?:K|°\\s*C|\u00BAC|C)\\b`, 'i').exec(q);
  const c = cm ? Number(cm[1]) * (/^k/i.test(cm[2]) ? 1e3 : 1) / (/^k/i.test(cm[3]) ? 1 : 1e-3) : /\bwater\b/i.test(q) ? 4186 : undefined;
  const ts = temps(q);
  let dT: number | undefined = ts.length >= 2 ? ts[1].raw - ts[0].raw : undefined;
  if (dT !== undefined && ts[0].unit !== ts[1].unit) dT = kelvin(ts[1]) - kelvin(ts[0]);
  const dm = /(?:rises?|increases?|raised|changes?|drops?|falls?)\s*(?:by)?\s*(\d+(?:\.\d+)?)\s*(?:°\s*C|K|degrees)/i.exec(q);
  if (dT === undefined && dm) dT = (/drops?|falls?/i.test(dm[0]) ? -1 : 1) * Number(dm[1]);
  if (!m || c === undefined || dT === undefined) return null;
  const Q = m.v * c * dT;
  const steps = [`The heat needed to change the temperature of a mass is $Q = mc\\,\\Delta T$.`,
    `The mass is ${g(m.v)} kg, the specific heat capacity is ${g(c)} J/(kg·K)${!cm ? ' (the value for water)' : ''} and the temperature changes by $\\Delta T = ${g(dT)}$ K.`,
    `So $Q = ${g(m.v)} \\times ${g(c)} \\times ${g(dT)} = ${g(Q)}$ J, which is ${g(Q / 1000)} kJ.`];
  return done(`Q = ${g(Q)} J (${g(Q / 1000)} kJ)`, steps, `Q = ${g(Q / 1000)}\\,\\text{kJ}`, `${Q >= 0 ? 'That much heat must be supplied.' : 'That much heat is given out as the substance cools.'}`);
}

function conduction(q: string): SolveResult | null {
  if (!/conduction|thermal conductivity|heat (?:flow|transfer|loss) through|W\/\(?m\s*[·.]?\s*K/i.test(q)) return null;
  const km = new RegExp(`${NUMRE}\\s*W\\s*/\\s*\\(?\\s*m\\s*[\u00B7. ]?\\s*(?:K|°\\s*C)\\)?`, 'i').exec(q);
  const k = km ? Number(km[1]) : undefined;
  const A = near(q, 'area|\\bA\\b|surface', AREA);
  const L = near(q, 'thickness|thick|length|\\bL\\b|wall', LEN);
  const ts = temps(q);
  const dT = ts.length >= 2 ? Math.abs(kelvin(ts[0]) - kelvin(ts[1])) : (() => { const d = /(?:temperature difference|\u0394T|difference)\s*(?:of|=)?\s*(\d+(?:\.\d+)?)/i.exec(q); return d ? Number(d[1]) : undefined; })();
  if (k === undefined || !A || !L || dT === undefined || L.v <= 0) return null;
  const Qd = (k * A.v * dT) / L.v;
  const steps = [`Fourier's law says the heat flow through a flat layer is $\\dot{Q} = \\dfrac{kA\\,\\Delta T}{L}$.`,
    `With $k = ${g(k)}$ W/(m·K), $A = ${g(A.v)}$ m², $\\Delta T = ${g(dT)}$ K and $L = ${g(L.v)}$ m: $\\dot{Q} = \\dfrac{${g(k)} \\times ${g(A.v)} \\times ${g(dT)}}{${g(L.v)}} = ${g(Qd)}$ W.`];
  return done(`Heat flow = ${g(Qd)} W`, steps, `\\dot{Q} = ${g(Qd)}\\,\\text{W}`, 'A thicker layer or a lower conductivity cuts the heat loss in direct proportion.');
}

function firstLaw(q: string): SolveResult | null {
  if (!/first law|internal energy|\u0394U|dU\b/i.test(q)) return null;
  const Qh = near(q, 'heat (?:added|supplied|absorbed|transferred|input)|\\bQ\\b|absorbs?|supplied', ENERGY, 45);
  const W = near(q, 'work (?:done|by|on)|\\bW\\b|does|performs?', ENERGY, 45);
  if (!Qh || !W || Qh.at === W.at) return null;
  const onGas = /work (?:is )?done on|work on the (?:gas|system)/i.test(q);
  const w = onGas ? -W.v : W.v;
  const dU = Qh.v - w;
  const steps = [`The first law says energy is conserved: the change in internal energy equals the heat added to the system minus the work the system does, $\\Delta U = Q - W$.`,
    `Heat added is ${g(Qh.v)} J and the work done ${onGas ? 'on' : 'by'} the system is ${g(W.v)} J${onGas ? ', so the work done by the system is negative' : ''}.`,
    `$\\Delta U = ${g(Qh.v)} - (${g(w)}) = ${g(dU)}$ J.`];
  return done(`\u0394U = ${g(dU)} J`, steps, `\\Delta U = ${g(dU)}\\,\\text{J}`, dU >= 0 ? 'The internal energy of the system rises.' : 'The internal energy of the system falls.');
}

/* ---------------------------- fluids ---------------------------- */

const G = 9.81;
const rhoOf = (q: string): number | undefined => near(q, 'density|\u03C1|rho|of (?:oil|mercury|fluid|liquid)', DENS, 40)?.v ?? (/\bmercury\b/i.test(q) ? 13600 : /sea ?water/i.test(q) ? 1025 : /\bwater\b/i.test(q) ? 1000 : /\boil\b/i.test(q) ? undefined : undefined);

function hydrostatic(q: string): SolveResult | null {
  if (!/hydrostatic|pressure (?:at|due to|exerted)|gauge pressure|depth|submerged|below the surface/i.test(q)) return null;
  if (/bernoulli|reynolds|flow rate|velocity|pipe/i.test(q)) return null;
  const h = near(q, 'depth|deep|height|column|below', LEN, 45);
  const rho = rhoOf(q);
  if (!h || rho === undefined) return null;
  const P = rho * G * h.v;
  const steps = [`Pressure in a still fluid grows with depth because of the weight of the fluid above: $P = \\rho g h$.`,
    `With $\\rho = ${g(rho)}$ kg/m³, $g = 9.81$ m/s² and $h = ${g(h.v)}$ m: $P = ${g(rho)} \\times 9.81 \\times ${g(h.v)} = ${g(P)}$ Pa, which is ${g(P / 1000)} kPa (gauge).`];
  const atm = /absolute|total pressure/i.test(q);
  let answer = `P = ${g(P)} Pa (${g(P / 1000)} kPa gauge)`, boxed = `P = ${g(P / 1000)}\\,\\text{kPa}`;
  if (atm) { steps.push(`Absolute pressure also includes the atmosphere: $P_{abs} = P + 101325 = ${g(P + 101325)}$ Pa.`); answer += `; absolute = ${g((P + 101325) / 1000)} kPa`; boxed = `P_{abs} = ${g((P + 101325) / 1000)}\\,\\text{kPa}`; }
  return done(answer, steps, boxed, 'Pressure depends only on depth and density, not on the shape of the container.');
}

const circle = (d: number) => (Math.PI * d * d) / 4;
function continuity(q: string): SolveResult | null {
  if (!/continuity|flow rate|discharge|volumetric flow|flows? (?:through|in) a pipe|pipe (?:narrows|diameter|carries)|water (?:flows|moves)/i.test(q)) return null;
  if (/reynolds|bernoulli|head loss|darcy/i.test(q)) return null;
  const ds = all(q, LEN).filter((h) => /diameter|dia\b|\bd\b|pipe|bore/i.test(q.slice(Math.max(0, h.at - 30), h.end + 25)));
  const vs = all(q, VEL);
  if (ds.length >= 2 && vs.length === 1) {
    const [d1, d2] = ds, A1 = circle(d1.v), A2 = circle(d2.v), v2 = (A1 * vs[0].v) / A2;
    const steps = [`The fluid cannot pile up or vanish, so the volume flowing past each section per second is the same: $A_1 v_1 = A_2 v_2$.`,
      `The areas are $A_1 = \\dfrac{\\pi d_1^2}{4} = ${g(A1)}$ m² and $A_2 = \\dfrac{\\pi d_2^2}{4} = ${g(A2)}$ m².`,
      `So $v_2 = \\dfrac{A_1 v_1}{A_2} = \\dfrac{${g(A1)} \\times ${g(vs[0].v)}}{${g(A2)}} = ${g(v2)}$ m/s. The flow rate is $Q = A_1 v_1 = ${g(A1 * vs[0].v)}$ m³/s, which is ${g(A1 * vs[0].v * 1000)} L/s.`];
    return done(`v2 = ${g(v2)} m/s, Q = ${g(A1 * vs[0].v)} m³/s`, steps, `v_2 = ${g(v2)}\\,\\text{m/s},\\quad Q = ${g(A1 * vs[0].v)}\\,\\text{m}^3/\\text{s}`, 'Where the pipe narrows the fluid has to speed up, in proportion to the area ratio.');
  }
  if (ds.length === 1 && vs.length === 1) {
    const A = circle(ds[0].v), Qv = A * vs[0].v;
    const steps = [`The volume flow rate is the cross-sectional area times the mean velocity: $Q = Av$.`, `The area is $A = \\dfrac{\\pi d^2}{4} = \\dfrac{\\pi (${g(ds[0].v)})^2}{4} = ${g(A)}$ m².`, `So $Q = ${g(A)} \\times ${g(vs[0].v)} = ${g(Qv)}$ m³/s, which is ${g(Qv * 1000)} litres per second.`];
    return done(`Q = ${g(Qv)} m³/s (${g(Qv * 1000)} L/s)`, steps, `Q = ${g(Qv)}\\,\\text{m}^3/\\text{s}`, 'Doubling the pipe diameter would carry four times the flow at the same speed.');
  }
  return null;
}

function reynolds(q: string): SolveResult | null {
  if (!/reynolds/i.test(q)) return null;
  const rho = rhoOf(q) ;
  const v = near(q, 'velocity|speed|flows? at|\\bv\\b', VEL), D = near(q, 'diameter|pipe|\\bD\\b|bore', LEN);
  let mu = near(q, 'viscosity|\u03BC|mu', VISC)?.v;
  const nu = /kinematic viscosity\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(?:m\u00B2\/s|m2\/s)/i.exec(q);
  if (!v || !D) return null;
  let Re: number, how: string;
  if (nu) { Re = (v.v * D.v) / Number(nu[1]); how = `$Re = \\dfrac{vD}{\\nu} = \\dfrac{${g(v.v)} \\times ${g(D.v)}}{${g(Number(nu[1]))}}`; }
  else { if (mu === undefined && /\bwater\b/i.test(q)) mu = 1.0e-3; if (mu === undefined || rho === undefined) return null; Re = (rho * v.v * D.v) / mu; how = `$Re = \\dfrac{\\rho v D}{\\mu} = \\dfrac{${g(rho)} \\times ${g(v.v)} \\times ${g(D.v)}}{${g(mu)}}`; }
  const regime = Re < 2300 ? 'laminar' : Re <= 4000 ? 'transitional' : 'turbulent';
  const steps = [`The Reynolds number compares inertial forces to viscous forces, and it tells us whether the flow is smooth or chaotic.`, `${how} = ${g(Re)}$.`,
    `For flow in a pipe, below about 2300 the flow is laminar and above about 4000 it is turbulent, with a transition in between. At ${g(Re)} the flow is ${regime}.`];
  return done(`Re = ${g(Re)}, ${regime} flow`, steps, `Re = ${g(Re)}\\ (${regime})`, regime === 'laminar' ? 'The fluid moves in smooth layers, so friction loss grows only in direct proportion to speed.' : regime === 'turbulent' ? 'The flow is chaotic and mixes strongly, so friction losses are much larger.' : 'The flow could flip between smooth and turbulent, so avoid designing on this value.');
}

function torricelli(q: string): SolveResult | null {
  if (!/torricelli|efflux|(?:hole|orifice|opening|outlet).{0,40}(?:tank|vessel|reservoir)|(?:tank|vessel|reservoir).{0,60}(?:hole|orifice|opening|outlet|drain)/i.test(q)) return null;
  const h = near(q, 'depth|height|head|below the (?:surface|water level)|deep|above', LEN, 45);
  if (!h) return null;
  const v = Math.sqrt(2 * G * h.v);
  const steps = [`Water leaving a small opening at depth $h$ below the surface comes out as fast as an object that fell through the same height, which follows from Bernoulli's equation: $v = \\sqrt{2gh}$ (Torricelli's law).`, `With $h = ${g(h.v)}$ m: $v = \\sqrt{2 \\times 9.81 \\times ${g(h.v)}} = ${g(v)}$ m/s.`];
  let answer = `v = ${g(v)} m/s`;
  const d = near(q, 'diameter|opening|hole|orifice', LEN, 35);
  if (d && d.v < h.v) { const Qv = circle(d.v) * v; steps.push(`For an opening of diameter ${g(d.v)} m the area is ${g(circle(d.v))} m², so the ideal discharge is $Q = Av = ${g(Qv)}$ m³/s (${g(Qv * 1000)} L/s). A real opening gives a little less because the jet contracts.`); answer += `, Q = ${g(Qv)} m³/s`; }
  return done(answer, steps, `v = ${g(v)}\\,\\text{m/s}`, 'The speed depends only on the depth, not on the amount of liquid in the tank.');
}

function bernoulli(q: string): SolveResult | null {
  if (!/bernoulli/i.test(q)) return null;
  const rho = rhoOf(q);
  const ps = all(q, PRESS), vs = all(q, VEL);
  const v1 = near(q, 'inlet|point 1|section 1|upstream|v_?1|first|wide', VEL, 45) ?? vs[0], v2 = near(q, 'outlet|point 2|section 2|downstream|v_?2|second|narrow|throat', VEL, 45) ?? vs[1];
  const p1 = near(q, 'inlet|point 1|section 1|upstream|p_?1|first|pressure', PRESS, 45) ?? ps[0];
  if (rho === undefined || !v1 || !v2 || !p1 || v1.at === v2.at) return null;
  const z1 = near(q, 'z_?1|height at (?:point )?1|elevation', LEN, 30)?.v ?? 0, z2 = near(q, 'z_?2|height at (?:point )?2', LEN, 30)?.v ?? 0;
  const p2 = p1.v + 0.5 * rho * (v1.v ** 2 - v2.v ** 2) + rho * G * (z1 - z2);
  const steps = [`Bernoulli's equation says that along a streamline, pressure energy, kinetic energy and potential energy per unit volume add up to a constant: $P_1 + \\tfrac12 \\rho v_1^2 + \\rho g z_1 = P_2 + \\tfrac12 \\rho v_2^2 + \\rho g z_2$.`,
    `Rearranged for the second point: $P_2 = P_1 + \\tfrac12 \\rho (v_1^2 - v_2^2) + \\rho g (z_1 - z_2)$.`,
    `Using $\\rho = ${g(rho)}$, $v_1 = ${g(v1.v)}$, $v_2 = ${g(v2.v)}$, $P_1 = ${g(p1.v)}$ Pa${z1 || z2 ? `, $z_1 = ${g(z1)}$, $z_2 = ${g(z2)}$` : ' and no change in height'}: $P_2 = ${g(p2)}$ Pa, which is ${g(p2 / 1000)} kPa.`];
  return done(`P2 = ${g(p2)} Pa (${g(p2 / 1000)} kPa)`, steps, `P_2 = ${g(p2 / 1000)}\\,\\text{kPa}`, p2 < p1.v ? 'The fluid speeds up, so its pressure drops. This is how a venturi meter measures flow.' : 'The fluid slows down, so its pressure rises.');
}

function darcy(q: string): SolveResult | null {
  if (!/darcy|head loss|friction factor|pressure drop|pressure loss/i.test(q)) return null;
  const f = val(q, 'f|friction factor|\u03BB|lambda');
  const L = near(q, 'length|long|\\bL\\b', LEN, 40), D = near(q, 'diameter|\\bD\\b|bore', LEN, 40), v = near(q, 'velocity|speed|\\bv\\b|flows? at', VEL, 40);
  if (f === undefined || !L || !D || !v) return null;
  const hf = (f * L.v * v.v ** 2) / (2 * G * D.v);
  const steps = [`The Darcy–Weisbach equation gives the head lost to friction in a straight pipe: $h_f = f\\,\\dfrac{L}{D}\\,\\dfrac{v^2}{2g}$.`,
    `$h_f = ${g(f)} \\times \\dfrac{${g(L.v)}}{${g(D.v)}} \\times \\dfrac{${g(v.v)}^2}{2 \\times 9.81} = ${g(hf)}$ m of fluid.`];
  let answer = `h_f = ${g(hf)} m`;
  const rho = rhoOf(q);
  if (rho !== undefined) { const dp = rho * G * hf; steps.push(`As a pressure drop: $\\Delta P = \\rho g h_f = ${g(rho)} \\times 9.81 \\times ${g(hf)} = ${g(dp)}$ Pa, which is ${g(dp / 1000)} kPa.`); answer += `, \u0394P = ${g(dp / 1000)} kPa`; }
  return done(answer, steps, `h_f = ${g(hf)}\\,\\text{m}`, 'The loss grows with the square of the speed, so halving the velocity cuts it to a quarter.');
}

/* ---------------------------- mechanics ---------------------------- */

interface Suvat { u?: number; v?: number; a?: number; s?: number; t?: number }
function suvatSolve(k: Suvat): Required<Suvat> | null {
  const s = { ...k };
  for (let pass = 0; pass < 6; pass++) {
    const has = (...n: (keyof Suvat)[]) => n.every((x) => s[x] !== undefined);
    if (has('u', 'a', 't')) { s.v ??= s.u! + s.a! * s.t!; s.s ??= s.u! * s.t! + 0.5 * s.a! * s.t! ** 2; }
    if (has('u', 'v', 't')) { s.a ??= (s.v! - s.u!) / s.t!; s.s ??= ((s.u! + s.v!) * s.t!) / 2; }
    if (has('u', 'v', 'a') && s.a !== 0) { s.t ??= (s.v! - s.u!) / s.a!; s.s ??= (s.v! ** 2 - s.u! ** 2) / (2 * s.a!); }
    if (has('u', 'v', 's') && s.s !== 0) { s.a ??= (s.v! ** 2 - s.u! ** 2) / (2 * s.s!); s.t ??= (2 * s.s!) / (s.u! + s.v!); }
    if (has('u', 'a', 's')) { const d = s.u! ** 2 + 2 * s.a! * s.s!; if (d >= 0) { s.v ??= Math.sqrt(d) * (s.a! < 0 && s.s! > 0 && s.u! > 0 ? 1 : 1); s.t ??= s.a !== 0 ? (s.v! - s.u!) / s.a! : s.s! / s.u!; } }
    if (has('v', 'a', 't')) { s.u ??= s.v! - s.a! * s.t!; s.s ??= s.v! * s.t! - 0.5 * s.a! * s.t! ** 2; }
    if (has('v', 'a', 's')) { const d = s.v! ** 2 - 2 * s.a! * s.s!; if (d >= 0) s.u ??= Math.sqrt(d); }
    if (has('a', 's', 't') && s.t !== 0) { s.u ??= (s.s! - 0.5 * s.a! * s.t! ** 2) / s.t!; }
    if (has('v', 's', 't') && s.t !== 0) { s.u ??= (2 * s.s!) / s.t! - s.v!; }
  }
  const out = s as Required<Suvat>;
  return [out.u, out.v, out.a, out.s, out.t].every((x) => Number.isFinite(x)) ? out : null;
}

function kinematics(q: string): SolveResult | null {
  if (!/accelerat|decelerat|brak|uniform(?:ly)? (?:motion|acceleration)|constant (?:speed|acceleration)|from rest|comes? to rest|falls? freely|free fall|dropped/i.test(q)) return null;
  if (/projectile|angle|torque|force|mass|kinetic|potential/i.test(q) && !/acceleration of/i.test(q)) { if (/projectile|angle|launch/i.test(q)) return null; }
  const k: Suvat = {};
  const why: string[] = [];
  const acc = all(q, ACC)[0];
  if (acc) { const slowing = /decelerat|retard|slow(?:s|ing)? down|brak/i.test(q) && acc.v > 0; k.a = (slowing ? -1 : 1) * acc.v; if (slowing) why.push(`The object is slowing down, so the acceleration is negative: $a = -${g(acc.v)}$ m/s².`); }
  const fromTo = new RegExp(`from\\s+${NUMRE}\\s*(m/s|km/h|km/hr)?\\s*to\\s+${NUMRE}\\s*(m/s|km/h|km/hr)`, 'i').exec(q);
  const vels = all(q, VEL);
  if (fromTo) { const unit = fromTo[4] as string; const f = VEL[unit] ?? VEL[unit.toLowerCase()] ?? 1; k.u = Number(fromTo[1]) * (fromTo[2] ? VEL[fromTo[2]] ?? f : f); k.v = Number(fromTo[3]) * f; }
  else {
    const ini = near(q, 'initial (?:velocity|speed)|starts? (?:at|with)|moving at|travelling at|traveling at|\\bu\\b', VEL, 35), fin = near(q, 'final (?:velocity|speed)|reaches|attains|speed of|\\bv\\b', VEL, 35);
    if (ini) k.u = ini.v; if (fin && fin !== ini) k.v = fin.v;
    if (k.u === undefined && k.v === undefined && vels.length === 1) { if (/brak|decelerat|slow|comes? to rest|stops?/i.test(q)) k.u = vels[0].v; else if (/from rest|starts? from rest|accelerat/i.test(q)) k.v = vels[0].v; }
  }
  if (/from rest|starts? from rest|starting from rest|released from rest|dropped/i.test(q) && k.u === undefined) { k.u = 0; why.push('It starts from rest, so the initial velocity is $u = 0$.'); }
  if (/(?:comes?|brought|bring(?:s|ing)?) to rest|\bstop(?:s|ped|ping)?\b|until it stops|to a (?:halt|stop)/i.test(q) && k.v === undefined) { k.v = 0; why.push('It finishes at rest, so the final velocity is $v = 0$.'); }
  if (/free fall|falls? freely|dropped|falls? from/i.test(q) && k.a === undefined) { k.a = G; why.push('Gravity is the only acceleration, so $a = g = 9.81$ m/s² (air resistance is ignored).'); }
  const tm = near(q, 'time|takes?|taking|during|after|for|in', TIME, 25) ?? all(q, TIME)[0];
  if (tm && (!fromTo || tm.at !== fromTo.index)) k.t = tm.v;
  const ds = all(q, LEN);
  const dist = near(q, 'distance|displacement|covers?|travels?|height|stopping distance|over|through', LEN, 40) ?? (ds.length === 1 ? ds[0] : undefined);
  if (dist) k.s = dist.v;
  const count = Object.values(k).filter((x) => x !== undefined).length;
  if (count < 3) return null;
  const out = suvatSolve(k);
  if (!out) return null;
  const names: Record<string, string> = { u: 'initial velocity u', v: 'final velocity v', a: 'acceleration a', s: 'displacement s', t: 'time t' };
  const units: Record<string, string> = { u: 'm/s', v: 'm/s', a: 'm/s²', s: 'm', t: 's' };
  const known = (['u', 'v', 'a', 's', 't'] as const).filter((x) => k[x] !== undefined), found = (['u', 'v', 'a', 's', 't'] as const).filter((x) => k[x] === undefined);
  const steps = [`The motion has constant acceleration, so the standard equations of motion apply: $v = u + at$, $s = ut + \\tfrac12 at^2$, $s = \\tfrac{(u+v)t}{2}$ and $v^2 = u^2 + 2as$.`,
    `${why.length ? why.join(' ') + ' ' : ''}Putting that together, we know ${known.map((x) => `${names[x]} = ${g(k[x]!)} ${units[x]}`).join(', ')}. ${found.length ? `We need ${found.map((x) => names[x]).join(' and ')}, so we pick the equation that links what we know to what we want.` : ''}`];
  const eqFor = (x: string): string => {
    const kk = known.join('');
    if (x === 'v' && kk.includes('u') && kk.includes('a') && kk.includes('t')) return `$v = u + at = ${g(k.u!)} + ${g(k.a!)} \\times ${g(k.t!)} = ${g(out.v)}$ m/s`;
    if (x === 's' && kk.includes('u') && kk.includes('a') && kk.includes('t')) return `$s = ut + \\tfrac12 at^2 = ${g(k.u!)} \\times ${g(k.t!)} + \\tfrac12 \\times ${g(k.a!)} \\times ${g(k.t!)}^2 = ${g(out.s)}$ m`;
    if (x === 'a' && kk.includes('u') && kk.includes('v') && kk.includes('s')) return `$a = \\dfrac{v^2 - u^2}{2s} = \\dfrac{${g(k.v!)}^2 - ${g(k.u!)}^2}{2 \\times ${g(k.s!)}} = ${g(out.a)}$ m/s²`;
    if (x === 'a' && kk.includes('u') && kk.includes('v') && kk.includes('t')) return `$a = \\dfrac{v - u}{t} = \\dfrac{${g(k.v!)} - ${g(k.u!)}}{${g(k.t!)}} = ${g(out.a)}$ m/s²`;
    if (x === 's' && kk.includes('u') && kk.includes('v') && kk.includes('a')) return `$s = \\dfrac{v^2 - u^2}{2a} = \\dfrac{${g(k.v!)}^2 - ${g(k.u!)}^2}{2 \\times ${g(k.a!)}} = ${g(out.s)}$ m`;
    if (x === 't' && kk.includes('u') && kk.includes('v') && kk.includes('a')) return `$t = \\dfrac{v - u}{a} = \\dfrac{${g(k.v!)} - ${g(k.u!)}}{${g(k.a!)}} = ${g(out.t)}$ s`;
    if (x === 'v' && kk.includes('u') && kk.includes('a') && kk.includes('s')) return `$v = \\sqrt{u^2 + 2as} = \\sqrt{${g(k.u!)}^2 + 2 \\times ${g(k.a!)} \\times ${g(k.s!)}} = ${g(out.v)}$ m/s`;
    if (x === 't' && kk.includes('u') && kk.includes('a') && kk.includes('s')) return `$t = \\dfrac{v - u}{a} = ${g(out.t)}$ s, using the final velocity found above`;
    return `${names[x]} = ${g(out[x as 'u'])} ${units[x]}`;
  };
  found.forEach((x) => steps.push(`${eqFor(x)}.`));
  const answer = found.map((x) => `${x} = ${g(out[x])} ${units[x]}`).join(', ');
  const boxed = found.map((x) => `${x} = ${g(out[x])}\\,\\text{${units[x]}}`).join(',\\ ');
  return done(answer, steps, boxed, 'Positive acceleration speeds the object up in the direction of motion; a negative value means it is slowing down.');
}

function projectile(q: string): SolveResult | null {
  if (!/projectile|launch|thrown|kicked|fired|shot|hit at|ball|cannon|arrow/i.test(q)) return null;
  const ang = /(\d+(?:\.\d+)?)\s*(?:°|\u00BA|degrees?)/i.exec(q);
  const v = near(q, 'speed|velocity|with|at', VEL, 40) ?? all(q, VEL)[0];
  if (!ang || !v || /cliff|building|tower|height of \d/i.test(q)) return null;
  const th = (Number(ang[1]) * Math.PI) / 180, v0 = v.v;
  const T_ = (2 * v0 * Math.sin(th)) / G, R = (v0 ** 2 * Math.sin(2 * th)) / G, H = (v0 ** 2 * Math.sin(th) ** 2) / (2 * G);
  const steps = [`Split the launch velocity into a horizontal part $v_0\\cos\\theta = ${g(v0 * Math.cos(th))}$ m/s, which never changes, and a vertical part $v_0\\sin\\theta = ${g(v0 * Math.sin(th))}$ m/s, which gravity changes at 9.81 m/s² (air resistance is ignored).`,
    `Time of flight: the projectile lands when the vertical motion returns to the start, $T = \\dfrac{2 v_0 \\sin\\theta}{g} = ${g(T_)}$ s.`,
    `Maximum height: $H = \\dfrac{v_0^2 \\sin^2\\theta}{2g} = ${g(H)}$ m.`, `Horizontal range: $R = \\dfrac{v_0^2 \\sin 2\\theta}{g} = ${g(R)}$ m.`];
  return done(`Time of flight = ${g(T_)} s, maximum height = ${g(H)} m, range = ${g(R)} m`, steps, `T = ${g(T_)}\\,\\text{s},\\quad H = ${g(H)}\\,\\text{m},\\quad R = ${g(R)}\\,\\text{m}`, 'For a given speed, the range is greatest at 45°, and angles that add up to 90° give the same range.');
}

function newton(q: string): SolveResult | null {
  if (!/newton|net force|resultant force|accelerat|force|mass/i.test(q)) return null;
  if (/stress|strain|pressure|buoyan|torque|moment|kinetic|potential|work|energy|power|friction|incline|spring/i.test(q)) return null;
  const F = near(q, 'force|pushes?|pulls?|\\bF\\b|net', FORCE, 35), m = near(q, 'mass|\\bm\\b|weighs?|body|object|block|car|trolley', MASS, 35) ?? all(q, MASS)[0], a = all(q, ACC)[0];
  const have = [F, m, a].filter(Boolean).length;
  if (have !== 2) return null;
  const steps = [`Newton's second law links the net force on an object to its mass and acceleration: $F = ma$.`];
  let answer: string, boxed: string;
  if (!F) { const f = m!.v * a!.v; steps.push(`$F = ma = ${g(m!.v)} \\times ${g(a!.v)} = ${g(f)}$ N.`); answer = `F = ${g(f)} N`; boxed = `F = ${g(f)}\\,\\text{N}`; }
  else if (!m) { const mm = F.v / a!.v; steps.push(`Rearranged, $m = \\dfrac{F}{a} = \\dfrac{${g(F.v)}}{${g(a!.v)}} = ${g(mm)}$ kg.`); answer = `m = ${g(mm)} kg`; boxed = `m = ${g(mm)}\\,\\text{kg}`; }
  else { const aa = F.v / m.v; steps.push(`Rearranged, $a = \\dfrac{F}{m} = \\dfrac{${g(F.v)}}{${g(m.v)}} = ${g(aa)}$ m/s².`); answer = `a = ${g(aa)} m/s²`; boxed = `a = ${g(aa)}\\,\\text{m/s}^2`; }
  return done(answer, steps, boxed, 'Acceleration is directly proportional to the net force and inversely proportional to the mass.');
}

function energyWork(q: string): SolveResult | null {
  const m = near(q, 'mass|\\bm\\b|weighs?|body|object|car|ball|block', MASS, 35) ?? all(q, MASS)[0];
  if (/kinetic energy/i.test(q)) {
    const v = near(q, 'speed|velocity|moving|travelling|traveling|at|\\bv\\b', VEL, 35) ?? all(q, VEL)[0];
    if (!m || !v) return null;
    const ke = 0.5 * m.v * v.v ** 2;
    return done(`KE = ${g(ke)} J (${g(ke / 1000)} kJ)`, [`Kinetic energy is the energy of motion: $E_k = \\tfrac12 m v^2$.`, `$E_k = \\tfrac12 \\times ${g(m.v)} \\times ${g(v.v)}^2 = ${g(ke)}$ J, which is ${g(ke / 1000)} kJ.`], `E_k = ${g(ke)}\\,\\text{J}`, 'Kinetic energy grows with the square of the speed, so doubling the speed quadruples it.');
  }
  if (/potential energy|raised|lifted|lifts/i.test(q) && /energy|work/i.test(q)) {
    const h = near(q, 'height|raised|lifted|lifts|above|up', LEN, 35);
    if (!m || !h) return null;
    const pe = m.v * G * h.v;
    return done(`PE = ${g(pe)} J`, [`Gravitational potential energy is the work done against gravity in lifting an object: $E_p = mgh$.`, `$E_p = ${g(m.v)} \\times 9.81 \\times ${g(h.v)} = ${g(pe)}$ J, which is ${g(pe / 1000)} kJ.`], `E_p = ${g(pe)}\\,\\text{J}`, 'This is the energy stored by the height, and it turns into kinetic energy if the object falls.');
  }
  if (/\bpower\b/i.test(q) && /work|energy/i.test(q)) {
    const w = near(q, 'work|energy', ENERGY, 40), t = near(q, 'time|in|over|takes', TIME, 30) ?? all(q, TIME)[0];
    if (!w || !t || t.v <= 0) return null;
    const P = w.v / t.v;
    return done(`P = ${g(P)} W`, [`Power is the rate of doing work: $P = \\dfrac{W}{t}$.`, `$P = \\dfrac{${g(w.v)}}{${g(t.v)}} = ${g(P)}$ W, which is ${g(P / 1000)} kW.`], `P = ${g(P)}\\,\\text{W}`, 'One watt is one joule per second.');
  }
  return null;
}

function moment(q: string): SolveResult | null {
  if (!/\bmoment\b|torque|turning effect|spanner|wrench|lever/i.test(q)) return null;
  const F = near(q, 'force|\\bF\\b|pushes?|pulls?|applied', FORCE, 35) ?? all(q, FORCE)[0], d = near(q, 'distance|arm|from the (?:pivot|hinge|axis)|long|length|\\bd\\b|\\br\\b', LEN, 40) ?? all(q, LEN)[0];
  if (!F || !d) return null;
  const ang = /(\d+(?:\.\d+)?)\s*(?:°|\u00BA|degrees?)/i.exec(q);
  const th = ang ? (Number(ang[1]) * Math.PI) / 180 : Math.PI / 2;
  const M = F.v * d.v * Math.sin(th);
  const steps = [`The moment (torque) of a force about a point is the force times the perpendicular distance to the point: $M = F d \\sin\\theta$.`, `${ang ? `The force makes an angle of ${g(Number(ang[1]))}° with the arm, so` : 'The force is perpendicular to the arm, so $\\sin\\theta = 1$ and'} $M = ${g(F.v)} \\times ${g(d.v)}${ang ? ` \\times \\sin ${g(Number(ang[1]))}°` : ''} = ${g(M)}$ N·m.`];
  return done(`M = ${g(M)} N·m`, steps, `M = ${g(M)}\\,\\text{N·m}`, 'A longer arm gives a bigger turning effect for the same force, which is why a long spanner loosens a stubborn bolt.');
}

/* ---------------------------- materials ---------------------------- */

function materials(q: string): SolveResult | null {
  if (!/stress|strain|young|modulus|elongat|extension|factor of safety|safety factor|expansion|poisson|hoop|thin[- ]walled|tensile|yield/i.test(q)) return null;
  const F = near(q, 'force|load|tension|pull|\\bF\\b|weight', FORCE, 40);
  let A = near(q, 'cross[- ]sectional area|area|\\bA\\b', AREA, 40)?.v;
  const dHit = near(q, 'diameter|\\bd\\b|\\bD\\b|dia', LEN, 35), side = near(q, 'square|side|\\bwide\\b', LEN, 25);
  if (A === undefined && dHit && /rod|bar|wire|cable|shaft|bolt|column|circular|round|cylinder/i.test(q) && !/thin|hoop|pressure|vessel|pipe|boiler/i.test(q)) A = circle(dHit.v);
  if (A === undefined && side && /square/i.test(q)) A = side.v ** 2;
  const L = near(q, 'length|long|originally|original|\\bL\\b|\\bL0\\b', LEN, 40);
  const E = near(q, "young'?s? modulus|modulus of elasticity|modulus|\\bE\\b", MOD, 40);

  // thin-walled pressure vessel
  const pr = near(q, 'pressure|\\bp\\b', PRESS, 35), t = near(q, 'thickness|wall|\\bt\\b', LEN, 35);
  if (/thin[- ]walled|hoop|boiler|pressure vessel|cylinder.{0,30}pressure|pipe.{0,30}pressure/i.test(q) && pr && dHit && t) {
    const hoop = (pr.v * dHit.v) / (2 * t.v), lon = hoop / 2;
    const steps = [`In a thin-walled cylinder the internal pressure tries to split the wall along its length (hoop stress) and to pull the ends off (longitudinal stress).`, `Hoop stress: $\\sigma_h = \\dfrac{pd}{2t} = \\dfrac{${g(pr.v)} \\times ${g(dHit.v)}}{2 \\times ${g(t.v)}} = ${g(hoop)}$ Pa, which is ${g(hoop / 1e6)} MPa.`, `Longitudinal stress is exactly half of that: $\\sigma_L = \\dfrac{pd}{4t} = ${g(lon / 1e6)}$ MPa.`];
    return done(`Hoop stress = ${g(hoop / 1e6)} MPa, longitudinal stress = ${g(lon / 1e6)} MPa`, steps, `\\sigma_h = ${g(hoop / 1e6)}\\,\\text{MPa},\\quad \\sigma_l = ${g(lon / 1e6)}\\,\\text{MPa}`, 'The wall is stressed twice as hard around the circumference as along the axis, so seams are placed to take the hoop stress.');
  }
  // thermal expansion
  const al = /(?:coefficient of (?:linear )?(?:thermal )?expansion|\u03B1|alpha)\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?)\s*(?:[x\u00D7*]\s*10\s*\^?\s*[-\u2212]?\s*(\d+)|e\s*-?(\d+))?/i.exec(q);
  if (/thermal expansion|expansion coefficient|expands?|coefficient of/i.test(q) && al && L) {
    const exp = al[2] ? -Number(al[2]) : al[3] ? -Number(al[3]) : 0;
    const alpha = Number(al[1]) * 10 ** exp;
    const ts = temps(q);
    const dT = ts.length >= 2 ? ts[1].raw - ts[0].raw : (() => { const m = /(?:rises?|increases?|heated|change)[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(?:°\s*C|K)/i.exec(q); return m ? Number(m[1]) : undefined; })();
    if (alpha > 0 && dT !== undefined) {
      const dL = alpha * L.v * dT;
      const steps = [`When a solid is heated it expands in proportion to its length and the temperature rise: $\\Delta L = \\alpha L \\Delta T$.`, `$\\Delta L = ${g(alpha)} \\times ${g(L.v)} \\times ${g(dT)} = ${g(dL)}$ m, which is ${g(dL * 1000)} mm.`];
      let answer = `\u0394L = ${g(dL * 1000)} mm`, boxed = `\\Delta L = ${g(dL * 1000)}\\,\\text{mm}`;
      if (E && /prevented|fixed|restrained|constrained|clamped|rigid|between (?:two )?(?:walls|supports)/i.test(q)) { const s = E.v * alpha * dT; steps.push(`If the ends are held so it cannot expand, the restraint pushes back with a stress $\\sigma = E\\alpha\\Delta T = ${g(s / 1e6)}$ MPa.`); answer += `, restrained stress = ${g(s / 1e6)} MPa`; boxed += `,\\ \\sigma = ${g(s / 1e6)}\\,\\text{MPa}`; }
      return done(answer, steps, boxed, 'Long structures such as rails and bridges need expansion gaps because even small strains add up over a long length.');
    }
  }
  // factor of safety
  if (/factor of safety|safety factor/i.test(q)) {
    const lim = near(q, 'yield|ultimate|failure|strength|maximum stress|allowable', MOD, 45);
    let work = near(q, 'working|applied|actual|operating|acting|subjected', MOD, 45);
    if (work && lim && work.at === lim.at) work = undefined;
    const w = work?.v ?? (F && A ? F.v / A : undefined);
    if (lim && w !== undefined && w > 0) {
      const n = lim.v / w;
      const steps = [`The factor of safety compares the stress that would cause failure with the stress the part actually carries: $n = \\dfrac{\\sigma_{limit}}{\\sigma_{working}}$.`, `${work ? '' : `The working stress is $\\sigma = F/A = ${g(F!.v)} / ${g(A!)} = ${g(w / 1e6)}$ MPa. `}With a limit of ${g(lim.v / 1e6)} MPa: $n = \\dfrac{${g(lim.v / 1e6)}}{${g(w / 1e6)}} = ${g(n)}$.`];
      return done(`Factor of safety = ${g(n)}`, steps, `n = ${g(n)}`, n >= 1 ? `The part can carry ${g(n)} times its working load before reaching the limit.` : 'A factor below 1 means the part is expected to fail under that load.');
    }
  }
  // stress, strain, elongation, modulus
  if (F && A && A > 0) {
    const sigma = F.v / A;
    const steps = [`Stress is the force spread over the cross-section that carries it: $\\sigma = \\dfrac{F}{A}$.`, `${dHit && !near(q, 'cross[- ]sectional area|area', AREA, 40) ? `The cross-section is a circle, so $A = \\dfrac{\\pi d^2}{4} = ${g(A)}$ m². ` : `The area is ${g(A)} m². `}$\\sigma = \\dfrac{${g(F.v)}}{${g(A)}} = ${g(sigma)}$ Pa, which is ${g(sigma / 1e6)} MPa.`];
    let answer = `Stress = ${g(sigma / 1e6)} MPa`, boxed = `\\sigma = ${g(sigma / 1e6)}\\,\\text{MPa}`;
    const ext = near(q, 'elongat|extension|extends?|stretch|increase in length|deform', LEN, 40);
    if (E && L) {
      const eps = sigma / E.v, dL = eps * L.v;
      steps.push(`Within the elastic range Hooke's law links stress and strain through Young's modulus: $\\varepsilon = \\dfrac{\\sigma}{E} = \\dfrac{${g(sigma / 1e6)}\\text{ MPa}}{${g(E.v / 1e9)}\\text{ GPa}} = ${g(eps)}$.`, `The extension is $\\delta = \\varepsilon L = ${g(eps)} \\times ${g(L.v)} = ${g(dL)}$ m, which is ${g(dL * 1000)} mm.`);
      answer += `, strain = ${g(eps)}, extension = ${g(dL * 1000)} mm`; boxed += `,\\ \\delta = ${g(dL * 1000)}\\,\\text{mm}`;
    } else if (ext && L && ext.v < L.v) {
      const eps = ext.v / L.v, Em = sigma / eps;
      steps.push(`Strain is the extension as a fraction of the original length: $\\varepsilon = \\dfrac{\\delta}{L} = \\dfrac{${g(ext.v)}}{${g(L.v)}} = ${g(eps)}$.`, `Young's modulus is stress over strain: $E = \\dfrac{\\sigma}{\\varepsilon} = ${g(Em / 1e9)}$ GPa.`);
      answer += `, strain = ${g(eps)}, E = ${g(Em / 1e9)} GPa`; boxed += `,\\ E = ${g(Em / 1e9)}\\,\\text{GPa}`;
    }
    return done(answer, steps, boxed, 'Stress tells you how hard the material is working; compare it with the yield strength to know whether the part will spring back or be permanently deformed.');
  }
  // strain alone, or modulus from stress and strain
  const sg = near(q, 'stress|\\u03C3|sigma', MOD, 40), ex = near(q, 'elongat|extension|extends?|stretch', LEN, 40);
  if (/strain|modulus/i.test(q) && ex && L && ex.v < L.v && !sg) {
    const eps = ex.v / L.v;
    return done(`Strain = ${g(eps)}`, [`Strain is the extension divided by the original length: $\\varepsilon = \\dfrac{\\delta}{L} = \\dfrac{${g(ex.v)}}{${g(L.v)}} = ${g(eps)}$.`, `That is ${g(eps * 100)}%. Strain has no units because it is a ratio of two lengths.`], `\\varepsilon = ${g(eps)}`, 'Strain measures how much the material has stretched compared with its original size.');
  }
  const sn = val(q, 'strain|\u03B5|epsilon');
  if (sg && sn && sn > 0 && /modulus|young/i.test(q)) {
    const Em = sg.v / sn;
    return done(`E = ${g(Em / 1e9)} GPa`, [`Young's modulus is the slope of the straight part of the stress–strain curve: $E = \\dfrac{\\sigma}{\\varepsilon}$.`, `$E = \\dfrac{${g(sg.v / 1e6)}\\text{ MPa}}{${g(sn)}} = ${g(Em / 1e6)}$ MPa, which is ${g(Em / 1e9)} GPa.`], `E = ${g(Em / 1e9)}\\,\\text{GPa}`, 'A higher modulus means a stiffer material that stretches less under the same stress.');
  }
  return null;
}

/* ---------------------------- entry point ---------------------------- */

const ENGINES: ((q: string) => SolveResult | null)[] = [
  descriptive, normalDist, binomial,
  carnot, idealGas, firstLaw, conduction, sensibleHeat,
  reynolds, bernoulli, darcy, torricelli, hydrostatic, continuity,
  materials,
  projectile, moment, energyWork, kinematics, newton,
];

/** Statistics, thermodynamics, fluids, mechanics and materials. Returns null when the question is not one of these or a number is missing. */
export function solvePhysics(query: string): SolveResult | null {
  const q = prep(query);
  for (const engine of ENGINES) {
    try {
      const r = engine(q);
      if (r) return r;
    } catch {
      /* a reading problem must never break the pipeline: carry on to the next engine */
    }
  }
  return null;
}
