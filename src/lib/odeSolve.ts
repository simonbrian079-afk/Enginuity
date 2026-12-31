// Linear differential equations with constant coefficients and a constant right-hand side.
import { done } from './engSolve';
import type { SolveResult } from './supabase';

const n = (x: number) => String(Number((Math.abs(x) < 1e-10 ? 0 : x).toPrecision(6)));
/** "c * body", tidied: 1*e^x -> e^x, -1*e^x -> -e^x, 0 -> dropped */
const term = (c: number, body: string) => (Math.abs(c) < 1e-10 ? '' : !body ? n(c) : n(c) === '1' ? body : n(c) === '-1' ? `-${body}` : `${n(c)}${body}`);
const join = (parts: string[]) => parts.filter(Boolean).join(' + ').replace(/\+ -/g, '- ') || '0';
const exp = (r: number, v: string) => (Math.abs(r) < 1e-10 ? '' : `e^{${term(r, v)}}`);

export function solveODE(query: string): SolveResult | null {
  let q = query.replace(/\u2212/g, '-').replace(/[\u2032\u2019]/g, "'").replace(/\u2033/g, "''");
  const v = /d[a-z]\s*\/\s*dt|d(?:\^2|²)[a-z]\s*\/\s*dt|\([ ]*t[ ]*\)/.test(q) ? 't' : 'x';
  q = q.replace(/d(?:\^2|²)\s*y\s*\/\s*d[xt](?:\^2|²)/g, "y''").replace(/dy\s*\/\s*d[xt]/g, "y'");
  if (!/y'/.test(q)) return null;
  const eq = /((?:[+-]?\s*(?:\d+(?:\.\d+)?)?\s*\*?\s*y(?:''|')?\s*)(?:[+-]\s*(?:\d+(?:\.\d+)?)?\s*\*?\s*y(?:''|')?\s*)*)=\s*(-?\d+(?:\.\d+)?)(?![\d.]|\s*[a-z*^(\/])/.exec(q);
  if (!eq) return null;
  // only an instruction word or punctuation may come before the equation, so nothing like "x y'" is half-read
  if (!/(?:^|[:,.]|\b(?:solve|equation|ode|given|that|of))\s*$/i.test(q.slice(0, eq.index))) return null;
  const coef = [0, 0, 0];
  for (const m of eq[1].matchAll(/([+-]?)\s*(\d+(?:\.\d+)?)?\s*\*?\s*y(''|')?/g)) coef[m[3]?.length ?? 0] += (m[1] === '-' ? -1 : 1) * Number(m[2] ?? 1);
  const [c, b, a] = coef, k = Number(eq[2]);
  const order = a ? 2 : b ? 1 : 0;
  if (!order) return null;
  const y0 = /\by\s*\(\s*0\s*\)\s*=\s*(-?\d+(?:\.\d+)?)/.exec(q), d0 = /\by'\s*\(\s*0\s*\)\s*=\s*(-?\d+(?:\.\d+)?)/.exec(q);
  // initial conditions at another point, or an incomplete set, are not handled here
  if (/\by'?\s*\(\s*-?[1-9]/.test(q)) return null;
  const ic = order === 1 ? (y0 ? [Number(y0[1])] : null) : y0 && d0 ? [Number(y0[1]), Number(d0[1])] : null;
  if (!ic && (y0 || d0)) return null;
  if (c === 0 && k !== 0) return null;

  const yp = c ? k / c : 0;
  const lhs = join([term(a, "y''"), term(b, "y'"), term(c, 'y')]);
  const steps = [`**Given:** $${lhs} = ${n(k)}$${ic ? `, with $y(0) = ${n(ic[0])}$${order === 2 ? `, $y'(0) = ${n(ic[1])}$` : ''}` : ''}`];
  let y: string;
  if (order === 1) {
    const r = -c / b, C = ic ? ic[0] - yp : NaN;
    steps.push(`**1. Homogeneous part:** $${join([term(b, 'r'), term(c, '')])} = 0$, so $r = ${n(r)}$.`);
    if (k) steps.push(`**2. Steady part:** set $y' = 0$, giving $y_p = ${n(yp)}$.`);
    if (ic) steps.push(`**${k ? 3 : 2}. Use $y(0)$:** $C = ${n(ic[0])} - ${n(yp)} = ${n(C)}$.`);
    y = join([ic ? term(C, exp(r, v) || '') : `C${exp(r, v)}`, term(yp, '')]);
  } else {
    const disc = b * b - 4 * a * c;
    steps.push(`**1. Characteristic equation:** $${join([term(a, 'r^2'), term(b, 'r'), term(c, '')])} = 0$`);
    let h: string;
    const rhs = ic ? [ic[0] - yp, ic[1]] : [0, 0];
    let C1 = 'C_1', C2 = 'C_2', x1 = NaN, x2 = NaN;
    if (disc > 1e-10) {
      const r1 = (-b + Math.sqrt(disc)) / (2 * a), r2 = (-b - Math.sqrt(disc)) / (2 * a);
      steps.push(`**2. Roots:** $r_1 = ${n(r1)}$, $r_2 = ${n(r2)}$ (real and different).`);
      if (ic) { x1 = (rhs[1] - r2 * rhs[0]) / (r1 - r2); x2 = rhs[0] - x1; }
      h = join(ic ? [term(x1, exp(r1, v)), term(x2, exp(r2, v))] : [`${C1}${exp(r1, v)}`, `${C2}${exp(r2, v)}`]);
    } else if (disc > -1e-10) {
      const r = -b / (2 * a);
      steps.push(`**2. Roots:** $r = ${n(r)}$ (repeated).`);
      if (ic) { x1 = rhs[0]; x2 = rhs[1] - r * x1; C1 = n(x1); C2 = n(x2); }
      const inside = join(ic ? [term(x1, ''), term(x2, v)] : [C1, `${C2}${v}`]);
      h = !exp(r, v) ? inside : ic && !x1 && !x2 ? '0' : `(${inside})${exp(r, v)}`;
    } else {
      const re = -b / (2 * a), w = Math.sqrt(-disc) / Math.abs(2 * a);
      steps.push(`**2. Roots:** $r = ${n(re)} \\pm j${n(w)}$ (complex, so the response oscillates).`);
      if (ic) { x1 = rhs[0]; x2 = (rhs[1] - re * x1) / w; }
      const arg = `(${term(w, v)})`;
      const inside = join(ic ? [term(x1, `\\cos${arg}`), term(x2, `\\sin${arg}`)] : [`C_1\\cos${arg}`, `C_2\\sin${arg}`]);
      h = !exp(re, v) || inside === '0' ? inside : `${exp(re, v)}(${inside})`;
    }
    let s = 3;
    if (k) steps.push(`**${s++}. Steady part:** set the derivatives to zero, giving $y_p = ${n(yp)}$.`);
    if (ic) steps.push(`**${s}. Use the initial conditions:** $C_1 = ${n(x1)}$, $C_2 = ${n(x2)}$.`);
    y = join([h === '0' ? '' : h, term(yp, '')]);
  }
  const plain = `y(${v}) = ${y.replace(/\\(cos|sin)/g, '$1').replace(/[{}]/g, '')}`;
  return done(plain, steps, `y(${v}) = ${y}`, ic ? 'This satisfies both the equation and the starting values.' : 'This is the general solution. Give the initial conditions to fix the constants.');
}
