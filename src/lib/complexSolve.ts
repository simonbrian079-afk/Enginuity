// Complex numbers, roots and the residue theorem, solved exactly (numerically exact to display precision).
import type { SolveResult } from './supabase';
import { done, g } from './engSolve';

type C = [number, number];
const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const abs = (a: C) => Math.hypot(a[0], a[1]);
const arg = (a: C) => Math.atan2(a[1], a[0]);
const clean = (x: number) => (Math.abs(x) < 1e-9 ? 0 : Number(x.toPrecision(10)));
const show = (a: C): string => {
  const re = clean(a[0]), im = clean(a[1]);
  if (im === 0) return String(re);
  if (re === 0) return `${im === 1 ? '' : im === -1 ? '-' : im}i`;
  return `${re} ${im < 0 ? '-' : '+'} ${Math.abs(im) === 1 ? '' : Math.abs(im)}i`;
};
const texC = (a: C) => show(a).replace(/i$/, 'j'.length ? 'i' : 'i');

/* ---------------------------- arithmetic ---------------------------- */

function evalComplex(src: string): C | null {
  const s = src.replace(/\s+/g, '').replace(/[\u2212\u2013]/g, '-').replace(/\u00D7|\u00B7|\*\*/g, (m) => (m === '**' ? '^' : '*')).replace(/\bj\b/g, 'i');
  let i = 0;
  const fail = (): never => { throw new Error('parse'); };
  const expr = (): C => { let a = term(); while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const b = term(); a = op === '+' ? add(a, b) : sub(a, b); } return a; };
  const term = (): C => {
    let a = power();
    while (s[i] === '*' || s[i] === '/' || s[i] === '(' || /[0-9.i]/.test(s[i] ?? '')) {
      if (s[i] === '/') { i++; a = div(a, power()); } else { if (s[i] === '*') i++; a = mul(a, power()); }
    }
    return a;
  };
  const power = (): C => {
    let b = unary();
    if (s[i] === '^') { i++; const neg = s[i] === '-'; if (neg) i++; const m = /^\d+/.exec(s.slice(i)); if (!m) return fail(); i += m[0].length; let n = Number(m[0]); if (n > 200) return fail(); let r: C = [1, 0]; for (let k = 0; k < n; k++) r = mul(r, b); b = neg ? div([1, 0], r) : r; }
    return b;
  };
  const unary = (): C => { if (s[i] === '-') { i++; const v = unary(); return [-v[0], -v[1]]; } if (s[i] === '+') { i++; return unary(); } return atom(); };
  const atom = (): C => {
    if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') return fail(); i++; return v; }
    if (s[i] === '|') { i++; const v = expr(); if (s[i] !== '|') return fail(); i++; return [abs(v), 0]; }
    const m = /^(\d+\.?\d*|\.\d+)(i)?/.exec(s.slice(i));
    if (m) { i += m[0].length; return m[2] ? [0, Number(m[1])] : [Number(m[1]), 0]; }
    if (s[i] === 'i') { i++; return [0, 1]; }
    return fail();
  };
  try { const v = expr(); return i === s.length ? v : null; } catch { return null; }
}

const rootWords: Record<string, number> = { square: 2, cube: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 };

function polar(z: C): string {
  const r = abs(z), th = arg(z);
  return `${g(r)}\\,e^{j${g(th)}} = ${g(r)}\\,(\\cos ${g(th)} + j\\sin ${g(th)})`.replace(/j/g, 'i');
}

/** "10 angle 30 + 5 angle 60": every phasor is converted, and leftover text means "not sure". */
function polarSum(q: string): SolveResult | null {
  const RE = /(\d+(?:\.\d+)?)\s*(?:\u2220|\bangle\b|@)\s*(-?\d+(?:\.\d+)?)\s*(?:\u00B0|degrees?\b|deg\b)?/gi;
  if (!RE.test(q)) return null;
  let e = q.replace(RE, (_m, r, th) => {
    const t = (Number(th) * Math.PI) / 180;
    return `((${(Number(r) * Math.cos(t)).toFixed(12)})+(${(Number(r) * Math.sin(t)).toFixed(12)})*i)`;
  });
  if (/^add\b/i.test(e)) e = e.replace(/\band\b/gi, '+');
  e = e.replace(/^(?:what is|find|calculate|compute|evaluate|convert|express|add|simplify)\s+/i, '')
    .replace(/\s+(?:to|in|into)\s+(?:rectangular|cartesian)(?:\s+form)?/i, '')
    .replace(/[?.]\s*$/, '');
  const z = evalComplex(e);
  if (!z) return null;
  return done(`z = ${show(z)}`, [
    `Given: $${q.replace(/\$/g, '')}$.`,
    'Write each phasor as $r\\cos\\theta + i\\,r\\sin\\theta$, then combine the real and imaginary parts.',
    `Result: $z = ${show(z)}$.`,
  ], `z = ${show(z)}`, 'Phasors are added in rectangular form: real with real, imaginary with imaginary.');
}

function arithmetic(q: string): SolveResult | null {
  if (/ohm|impedance|current|voltage|circuit|resistor|capacitor|inductor|\u03A9|phasor|admittance|reactance/i.test(q)) return null;
  const wantsPolar = /polar|modulus|magnitude|argument|\barg\b|phase|exponential form|\|z\|/i.test(q);
  const cleaned = q.replace(/\|\s*z\s*\|/gi, ' ').replace(/[A-Za-z]\s*=\s*/g, ' ').replace(/\b[A-Za-z]{2,}\b/g, ' ').replace(/[?,:;]/g, ' ');
  const chunks = (cleaned.match(/[0-9ij+\-*/^().\u2212\u00D7|\s]+/g) ?? []).map((x) => x.trim()).filter((x) => /\d/.test(x) && /[ij]/.test(x));
  const m = chunks.sort((x, y) => y.length - x.length)[0];
  if (!m) return null;
  const alone = cleaned.replace(/\s+/g, '') === m.replace(/\s+/g, '');
  if (!alone && !/complex|polar|modulus|argument|\barg\b|\|z\||simplify|evaluate|compute|calculate|express|conjugate|magnitude/i.test(q)) return null;
  const z = evalComplex(m);
  if (!z) return null;
  const steps = [`Given: $z = ${m.replace(/\*/g, '\\cdot ').replace(/j/g, 'i')}$.`, `Working it out with $i^2 = -1$: $z = ${show(z)}$.`];
  steps.push(`Modulus: $|z| = \\sqrt{a^2 + b^2} = ${g(abs(z))}$. Argument: $\\theta = \\arctan(b/a) = ${g(arg(z))}\\ \\text{rad} = ${g((arg(z) * 180) / Math.PI)}^\\circ$ (in the correct quadrant).`, `Polar form: $z = ${polar(z)}$.`, `Conjugate: $\\bar z = ${show([z[0], -z[1]])}$.`);
  if (/conjugate/i.test(q) && !wantsPolar) {
    const zc: C = [z[0], -z[1]];
    return done(`conj = ${show(zc)}`, [steps[0], `Conjugate: $\\bar z = ${show(zc)}$ (change the sign of the imaginary part).`], `\\bar z = ${show(zc)}`, 'The conjugate is the mirror image of z in the real axis.');
  }
  const ans = wantsPolar ? `|z| = ${g(abs(z))}, arg = ${g((arg(z) * 180) / Math.PI)}\u00B0` : `z = ${show(z)}`;
  return done(ans, steps, wantsPolar ? `|z| = ${g(abs(z))},\\ \\arg z = ${g((arg(z) * 180) / Math.PI)}^\\circ` : `z = ${show(z)}`, 'A complex number is a point in the plane: the modulus is its distance from the origin and the argument is its angle from the real axis.');
}

function roots(q: string): SolveResult | null {
  let n: number | undefined, target: string | undefined;
  const w = /(square|cube|fourth|fifth|sixth|seventh|eighth)\s+roots?\s+of\s+(.+?)[?.]?$/i.exec(q);
  const nth = /(\d+)(?:st|nd|rd|th)\s+roots?\s+of\s+(.+?)[?.]?$/i.exec(q);
  const eq = /z\s*\^\s*(\d+)\s*=\s*(.+?)[?.]?$/i.exec(q);
  if (w) { n = rootWords[w[1].toLowerCase()]; target = w[2]; } else if (nth) { n = Number(nth[1]); target = nth[2]; } else if (eq) { n = Number(eq[1]); target = eq[2]; }
  if (!n || n < 2 || n > 12 || !target) return null;
  const z = evalComplex(target);
  if (!z) return null;
  const r = abs(z), th = arg(z);
  const out: C[] = Array.from({ length: n }, (_, k) => { const m = Math.pow(r, 1 / n), a = (th + 2 * Math.PI * k) / n; return [m * Math.cos(a), m * Math.sin(a)]; });
  return done(out.map(show).join(';  '), [
    `Given: find all ${n} roots of $w^{${n}} = ${show(z)}$.`,
    `Write the right-hand side in polar form: $${show(z)} = ${g(r)}\\,e^{i${g(th)}}$.`,
    `De Moivre: $w_k = ${g(Math.pow(r, 1 / n))}\\,e^{i(${g(th)} + 2\\pi k)/${n}}$ for $k = 0, 1, \\dots, ${n - 1}$.`,
    ...out.map((o, k) => `$k = ${k}$: $w = ${show(o)}$ (angle $${g(((arg(o) * 180) / Math.PI))}^\\circ$).`),
  ], out.map((o, k) => `w_${k} = ${show(o)}`).join(',\\ '), `The ${n} roots sit evenly on a circle of radius ${g(Math.pow(r, 1 / n))}, ${g(360 / n)}\u00B0 apart.`);
}

/* ---------------------------- residues ---------------------------- */

type P = number[]; // coefficients, lowest power first
const padd = (a: P, b: P): P => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));
const pmul = (a: P, b: P): P => { const o = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y; })); return o; };

function parsePolyZ(src: string, v: string): P | null {
  const s = src.replace(/\s+/g, '').replace(/[\u2212\u2013]/g, '-').replace(/\u00B7|\u00D7/g, '*').replace(/\*\*/g, '^').replace(new RegExp(`(\\d|\\))(${v}|\\()`, 'g'), '$1*$2').replace(new RegExp(`(${v})(\\()`, 'g'), '$1*$2').replace(/\)(\()/g, ')*$1').replace(new RegExp(`\\)(${v})`, 'g'), ')*$1');
  let i = 0;
  const fail = (): never => { throw new Error('parse'); };
  const expr = (): P => { let a = term(); while (s[i] === '+' || s[i] === '-') { const neg = s[i++] === '-'; const b = term(); a = padd(a, neg ? b.map((x) => -x) : b); } return a; };
  const term = (): P => { let a = pow(); while (s[i] === '*') { i++; a = pmul(a, pow()); } return a; };
  const pow = (): P => { let b = un(); if (s[i] === '^') { i++; const m = /^\d+/.exec(s.slice(i)); if (!m) return fail(); i += m[0].length; let r: P = [1]; for (let k = 0; k < Number(m[0]); k++) r = pmul(r, b); b = r; } return b; };
  const un = (): P => { if (s[i] === '-') { i++; return un().map((x) => -x); } if (s[i] === '+') { i++; return un(); } return at(); };
  const at = (): P => {
    if (s[i] === '(') { i++; const v2 = expr(); if (s[i] !== ')') return fail(); i++; return v2; }
    if (s[i] === v) { i++; return [0, 1]; }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (m) { i += m[0].length; return [Number(m[0])]; }
    return fail();
  };
  try { const p = expr(); return i === s.length && p.length <= 9 ? p : null; } catch { return null; }
}
const peval = (p: P, z: C): C => p.reduceRight((acc: C, c) => add(mul(acc, z), [c, 0]), [0, 0] as C);
const pder = (p: P): P => (p.length <= 1 ? [0] : p.slice(1).map((c, i) => c * (i + 1)));

function rootsOf(p: P): C[] {
  let a = [...p];
  while (a.length > 1 && Math.abs(a[a.length - 1]) < 1e-14) a.pop();
  const n = a.length - 1;
  if (n < 1) return [];
  const lead = a[n];
  const c = a.map((x) => x / lead);
  const r: C[] = Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n + 0.4) * 1.4, Math.sin((2 * Math.PI * k) / n + 0.4) * 1.4]);
  for (let it = 0; it < 500; it++) {
    let delta = 0;
    for (let i = 0; i < n; i++) {
      let den: C = [1, 0];
      for (let j = 0; j < n; j++) if (j !== i) den = mul(den, sub(r[i], r[j]));
      const d = div(peval(c, r[i]), den);
      r[i] = sub(r[i], d);
      delta = Math.max(delta, abs(d));
    }
    if (delta < 1e-13) break;
  }
  return r;
}

interface Pole { z: C; order: number; residue: C }

function poles(N: P, D: P): Pole[] | null {
  const rs = rootsOf(D);
  const used: boolean[] = rs.map(() => false);
  const out: Pole[] = [];
  for (let i = 0; i < rs.length; i++) {
    if (used[i]) continue;
    const group = rs.map((z, j) => (!used[j] && abs(sub(z, rs[i])) < 1e-4 ? j : -1)).filter((j) => j >= 0);
    group.forEach((j) => { used[j] = true; });
    const order = group.length;
    const z0 = group.reduce((acc: C, j) => add(acc, rs[j]), [0, 0] as C).map((x) => x / order) as C;
    const zr: C = [Math.abs(z0[0]) < 1e-9 ? 0 : z0[0], Math.abs(z0[1]) < 1e-9 ? 0 : z0[1]];
    // Q(z) = D(z) / (z - z0)^order, by repeated synthetic division with the (complex) root
    let Q = D.map((x) => [x, 0] as C);
    for (let k = 0; k < order; k++) {
      const hi = Q.length - 1;
      const next: C[] = new Array(hi).fill([0, 0]);
      let carry: C = Q[hi];
      for (let d = hi - 1; d >= 0; d--) { next[d] = carry; carry = add(Q[d], mul(carry, zr)); }
      Q = next;
    }
    const ev = (poly: C[], z: C) => poly.reduceRight((acc: C, c) => add(mul(acc, z), c), [0, 0] as C);
    const dv = (poly: C[]): C[] => (poly.length <= 1 ? [[0, 0]] : poly.slice(1).map((c, i) => mul(c, [i + 1, 0])));
    const Nc: C[] = N.map((x) => [x, 0] as C);
    let res: C;
    if (order === 1) res = div(ev(Nc, zr), ev(Q, zr));
    else if (order === 2) { const n0 = ev(Nc, zr), n1 = ev(dv(Nc), zr), q0 = ev(Q, zr), q1 = ev(dv(Q), zr); res = div(sub(mul(n1, q0), mul(n0, q1)), mul(q0, q0)); }
    else if (order === 3) {
      const n0 = ev(Nc, zr), n1 = ev(dv(Nc), zr), n2 = ev(dv(dv(Nc)), zr), q0 = ev(Q, zr), q1 = ev(dv(Q), zr), q2 = ev(dv(dv(Q)), zr);
      const top = add(sub(sub(mul(n2, mul(q0, q0)), mul([2, 0], mul(n1, mul(q1, q0)))), mul(n0, mul(q2, q0))), mul([2, 0], mul(n0, mul(q1, q1))));
      res = div(div(top, mul(q0, mul(q0, q0))), [2, 0]);
    } else return null;
    out.push({ z: zr, order, residue: res });
  }
  return out;
}

function residues(q: string): SolveResult | null {
  if (!/residue|contour|cauchy|\u222E|\u2229|around the circle|\|z|unit circle|using the residue|from\s*-?\s*(?:inf|\u221E).*to\s*\+?\s*(?:inf|\u221E)|-\s*\u221E\s*to\s*\u221E/i.test(q)) return null;
  const real = /from\s*-?\s*(?:inf|\u221E)|-\s*\u221E\s*to|-\s*infinity/i.test(q) && /(?:inf|\u221E)/i.test(q);
  const v = real ? 'x' : 'z';
  const fm = new RegExp(`(?:of|f\\s*\\(\\s*${v}\\s*\\)\\s*=|=)\\s*([^,;]*?(?:${v})[^,;]*?)(?:\\s+(?:around|over|on|about|using|from|inside|along|at|dx|dz|d${v})\\b.*|\\s*[?.]?$)`, 'i').exec(q.replace(/\u222E|\u222B[^\u2212\-0-9a-z(]*/g, ' of '));
  const body = fm?.[1]?.replace(/^.*=\s*/, '').trim();
  if (!body) return null;
  const slash = (() => { let d = 0, at = -1; for (let i = 0; i < body.length; i++) { if (body[i] === '(') d++; else if (body[i] === ')') d--; else if (body[i] === '/' && d === 0) at = i; } return at; })();
  const numS = slash >= 0 ? body.slice(0, slash) : '1', denS = slash >= 0 ? body.slice(slash + 1) : body;
  const Np = parsePolyZ(numS.replace(/^\((.*)\)$/, '$1'), v), Dp = parsePolyZ(denS.replace(/^\((.*)\)$/, '$1'), v);
  if (!Np || !Dp || Dp.length < 2) return null;
  const ps = poles(Np, Dp);
  if (!ps || !ps.length) return null;
  const tex = `\\dfrac{${numS.replace(/\*/g, '')}}{${denS.replace(/\*/g, '')}}`;
  const steps: string[] = [`Given: $f(${v}) = ${tex}$.`, `Poles are the zeros of the denominator: ${ps.map((p) => `$${v} = ${show(p.z)}$ (order ${p.order})`).join(', ')}.`];
  steps.push(`Residues: for a simple pole $\\text{Res}(f,z_0) = \\dfrac{N(z_0)}{D'(z_0)}$; for a pole of order $m$ use $\\dfrac{1}{(m-1)!}\\dfrac{d^{m-1}}{dz^{m-1}}\\big[(z-z_0)^m f(z)\\big]$. ${ps.map((p) => `$\\text{Res}_{${v}=${show(p.z)}} = ${show(p.residue)}$`).join(', ')}.`);
  if (real) {
    if (Dp.length - 1 < Np.length - 1 + 2) return null;
    const upper = ps.filter((p) => p.z[1] > 1e-7);
    if (ps.some((p) => Math.abs(p.z[1]) <= 1e-7)) return null;
    const sum = upper.reduce((a: C, p) => add(a, p.residue), [0, 0] as C);
    const val = mul([0, 2 * Math.PI], sum);
    steps.push(`Close the contour with a large semicircle in the upper half-plane. Since the degree of the denominator is at least 2 more than the numerator's, the arc contributes nothing as the radius grows.`, `Only the poles in the upper half-plane count: ${upper.map((p) => `$${show(p.z)}$`).join(', ')}. By the residue theorem $\\displaystyle\\int_{-\\infty}^{\\infty} f(x)\\,dx = 2\\pi i\\sum \\text{Res} = 2\\pi i\\,(${show(sum)}) = ${show(val)}$.`);
    const r = clean(val[0]);
    return done(`${r} ≈ ${g(val[0], 8)}`, steps, `\\int_{-\\infty}^{\\infty} f(x)\\,dx = ${g(val[0], 8)}`, 'A real integral over the whole line has been found by stepping into the complex plane and adding up residues.');
  }
  const cm = /\|\s*z\s*(?:([-+])\s*([0-9.]+(?:\s*[-+]\s*[0-9.]+\s*i)?|[0-9.]*\s*i))?\s*\|\s*=\s*([0-9.]+)/i.exec(q);
  const unit = /unit circle/i.test(q);
  if (!cm && !unit && /contour|around|circle/i.test(q)) return null;
  const at = /\bat\s+z\s*=\s*(.+?)\s*[?.]?$/i.exec(q);
  if (at && !cm && !unit) {
    const target = evalComplex(at[1]);
    if (!target) return null;
    const hit = ps.find((p) => abs(sub(p.z, target)) < 1e-4);
    if (!hit) return null;
    const res: C = [clean(hit.residue[0]), clean(hit.residue[1])];
    return done(`Res = ${show(res)}`, [...steps, `At $z = ${show(hit.z)}$ the residue is $${show(res)}$.`], `\\text{Res}_{z=${show(hit.z)}} = ${show(res)}`, 'A residue is the coefficient of 1/(z - z0) in the Laurent series around that pole.');
  }
  let centre: C = [0, 0], radius = unit ? 1 : cm ? Number(cm[3]) : NaN;
  if (cm && cm[2]) { const cc = evalComplex(cm[2].replace(/\s+/g, '')); if (!cc) return null; centre = cm[1] === '-' ? cc : [-cc[0], -cc[1]]; }
  if (!cm && !unit) return done('Residues: ' + ps.map((p) => `${show(p.z)}: ${show(p.residue)}`).join('; '), steps, ps.map((p) => `\\text{Res}_{${show(p.z)}} = ${show(p.residue)}`).join(',\\ '), 'A residue is the coefficient of 1/(z - z0) in the Laurent series around that pole. It is what the contour integral picks up.');
  if (!(radius > 0)) return null;
  if (ps.some((p) => Math.abs(abs(sub(p.z, centre)) - radius) < 1e-6)) return done('A pole lies on the contour', steps, '\\text{a pole lies on the contour}', 'When a pole sits exactly on the path the integral is not defined in the usual sense.');
  const inside = ps.filter((p) => abs(sub(p.z, centre)) < radius);
  const sum = inside.reduce((a: C, p) => add(a, p.residue), [0, 0] as C);
  const val = mul([0, 2 * Math.PI], sum);
  steps.push(`The contour is the circle $|${v} ${centre[0] || centre[1] ? '-' : ''}${centre[0] || centre[1] ? '(' + show(centre) + ')' : ''}| = ${radius}$. The poles inside it: ${inside.length ? inside.map((p) => `$${show(p.z)}$`).join(', ') : 'none'}.`, `Residue theorem: $\\oint f\\,dz = 2\\pi i \\sum\\text{Res} = 2\\pi i\\,(${show(sum)}) = ${show(val)}$.`);
  return done(`${show([clean(val[0]), clean(val[1])])}`, steps, `\\oint f(z)\\,dz = ${show([clean(val[0]), clean(val[1])])}`, inside.length ? 'Only the poles enclosed by the contour matter; each contributes 2\u03C0i times its residue.' : 'No pole is enclosed, so by Cauchy\u2019s theorem the integral is zero.');
}

export function solveComplex(query: string): SolveResult | null {
  const q = query.trim();
  if (q.length > 300 || /\n/.test(q)) return null;
  for (const run of [residues, roots, polarSum, arithmetic]) {
    try {
      const r = run(q);
      if (r) return r;
    } catch { /* stay quiet */ }
  }
  return null;
}
