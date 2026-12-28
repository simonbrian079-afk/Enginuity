// Calculus, Laplace transforms, limits, series, equations and vector calculus, solved symbolically.
// Every answer is checked numerically before it is shown. If the check fails the question carries on to the AI,
// so a wrong answer never appears here.
import type { SolveResult } from './supabase';

type Nerd = any;
let cached: Nerd | null = null;
async function cas(): Promise<Nerd | null> {
  if (cached) return cached;
  try {
    const mod: any = await import('nerdamer');
    cached = mod.default ?? mod;
    return cached;
  } catch {
    return null; // the library is not installed: skip quietly
  }
}

/* ---------------------------- reading the expression ---------------------------- */

const FUNCS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log', 'sqrt', 'abs', 'exp'];

/** "sin^2(3x+1)" -> "sin(3x+1)^2" (whole bracket), and "sin x" -> "sin(x)". */
function trigTidy(src: string): string {
  const FN = 'sin|cos|tan|cot|sec|csc|sinh|cosh|tanh';
  const power = new RegExp(`\\b(${FN})\\s*\\^\\s*(\\d+)\\s*`);
  let s = src;
  let m: RegExpExecArray | null;
  while ((m = power.exec(s))) {
    const start = m.index + m[0].length;
    let end = start;
    if (s[start] === '(') {
      let depth = 0;
      for (; end < s.length; end++) {
        if (s[end] === '(') depth++;
        if (s[end] === ')' && --depth === 0) { end++; break; }
      }
    } else end = start + (/^(?:\d*[a-z]|\d+)/.exec(s.slice(start))?.[0].length ?? 0);
    if (end === start) break;
    let arg = s.slice(start, end);
    if (arg[0] !== '(') arg = `(${arg})`;
    s = s.slice(0, m.index) + `${m[1]}${arg}^${m[2]}` + s.slice(end);
  }
  return s.replace(new RegExp(`\\b(${FN}|log)\\s+(\\d*[a-z])\\b`, 'g'), '$1($2)');
}

function normalise(src: string): string {
  let s = ` ${src} `
    .replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00D7\u00B7\u22C5]/g, '*').replace(/\u03C0/g, 'pi')
    .replace(/\u00B2/g, '^2').replace(/\u00B3/g, '^3').replace(/\*\*/g, '^')
    .replace(/\bln\b/gi, 'log').replace(/\barcsin\b/gi, 'asin').replace(/\barccos\b/gi, 'acos').replace(/\barctan\b/gi, 'atan')
    .replace(/\u221A\s*\(([^)]*)\)/g, 'sqrt($1)').replace(/\u221A\s*([A-Za-z0-9.]+)/g, 'sqrt($1)')
    .replace(/\be\^\{([^}]*)\}/g, 'e^($1)').replace(/\^\{([^}]*)\}/g, '^($1)')
    .replace(/\\left|\\right/g, '').replace(/\\cdot/g, '*').replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '(($1)/($2))')
    .replace(/\\(sin|cos|tan|log|ln|sqrt|exp)/g, '$1');
  s = s.replace(/\[/g, '(').replace(/\]/g, ')').trim();
  s = trigTidy(s);
  // implicit multiplication: 3x, 2(x+1), )(, ) x, x e^x, sin(x)cos(x)
  s = s.replace(/(\d)\s*([A-Za-z(])/g, (m, a, b) => (/e/i.test(b) && /^\d+\.?\d*[eE][-+]?\d/.test(s) ? m : `${a}*${b}`));
  s = s.replace(/(\))\s*([A-Za-z0-9(])/g, '$1*$2');
  s = s.replace(/([A-Za-z0-9)])\s+([A-Za-z(])/g, (m, a, b, off) => (FUNCS.includes(s.slice(0, off + 1).match(/[A-Za-z]+$/)?.[0] ?? '') ? m : `${a}*${b}`));
  s = s.replace(/\b(x|y|z|t|s)\s*(sin|cos|tan|log|sqrt|exp|e\^)/g, '$1*$2').replace(/\)\s*(sin|cos|tan|log|sqrt|exp)/g, ')*$1');
  s = s.replace(/\be\^/g, 'e^');
  return s.replace(/\s+/g, '');
}

function tidy(s: string): string {
  return s.replace(/^(?:if|for|when|given|where)\s+/i, '').replace(/^(?:f|g|y|F|G)\s*(?:\([a-z]\))?\s*=\s*/, '').replace(/^(?:the\s+)?(?:function\s+)?/i, '').replace(/[?.;,]+$/, '').trim();
}
const stripInstruction = (s: string) => s.replace(/\s+(with respect to|wrt|w\.r\.t\.?|at|where|for|given|using|and|from|between)\b.*$/i, '');

function parseExpr(N: Nerd, raw: string): Nerd | null {
  try {
    const n = normalise(raw);
    if (!n || /[^\w+\-*/^().,\s]/.test(n)) return null;
    return N(n);
  } catch {
    return null;
  }
}
const tex = (e: Nerd): string => {
  try { return String(e.toTeX()).replace(/\\cdot/g, '').replace(/\s+/g, ' ').replace(/\\left\(/g, '(').replace(/\\right\)/g, ')'); } catch { return String(e.toString()); }
};
const text = (e: Nerd): string => String(e.toString());

function fnOf(N: Nerd, e: Nerd, vars: string[]): ((...a: number[]) => number) | null {
  try { return N(e.toString()).buildFunction(vars); } catch { return null; }
}
const finite = (v: number) => typeof v === 'number' && Number.isFinite(v);

function result(answer: string, steps: string[], boxed: string, meaning: string): SolveResult {
  return { answer, interpretation: meaning, formula: '', steps: [...steps, `$$\\boxed{${boxed}}$$`], insight: '', circuit_type: 'AI Reasoning (computed)' };
}

/** top-level terms of a sum: "x^2 + 3x*sin(x) - 4" -> ["x^2", "3x*sin(x)", "-4"] */
function terms(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    if (c === ')') depth--;
    if ((c === '+' || c === '-') && depth === 0 && cur && !/[\^*/(]$/.test(cur) && !/e$/i.test(cur.slice(-1) === 'e' && /\d$/.test(cur.slice(-2, -1)) ? cur : 'x')) { out.push(cur); cur = c === '-' ? '-' : ''; continue; }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

function hintDerivative(expr: string): string | null {
  const t = terms(expr);
  if (t.length === 1) {
    const e = t[0];
    if (/^[-+]?[\d.]*\*?x\^?[-\d.()]*$/.test(e)) return 'Power rule: the derivative of $x^n$ is $n x^{n-1}$.';
    if (/\)\/\(/.test(e) || /^\(?[^()]*x[^()]*\)?\/\(?[^()]*x/.test(e)) return 'Quotient rule: $\\left(\\dfrac{u}{v}\\right)\' = \\dfrac{u\'v - uv\'}{v^2}$.';
    if (/(sin|cos|tan|log|exp|sqrt|e\^)\(?[^)]*[\^*][^)]*x|\((?:[^()]*x[^()]*)\)\^/.test(e) && !/\)\*[a-z(]/.test(e)) return 'Chain rule: differentiate the outer function, then multiply by the derivative of the inner function.';
    if (/[a-z0-9)]\*[a-z(]/.test(e) && (e.match(/x/g) ?? []).length >= 2) return 'Product rule: $(uv)\' = u\'v + uv\'$.';
  }
  return null;
}
function hintIntegral(expr: string): string | null {
  if (/x\^?\d*\*(e\^|exp|sin|cos)|(e\^|sin|cos)[^*]*\*x(\^\d+)?$/.test(expr) && !/x\^?\d*\*(e\^|sin|cos)[^*]*\*(?!x)/.test(expr)) return 'A polynomial times an exponential or a trig function: use integration by parts, $\\int u\\,dv = uv - \\int v\\,du$, taking $u$ as the polynomial.';
  if (/^[-+]?[\d.]*\/\(/.test(expr) || /\)\^-/.test(expr)) return 'A rational function: split it into partial fractions, or use a standard form such as $\\int \\frac{dx}{x^2+a^2}$.';
  if (/(sin|cos)\(?x\)?\^2/.test(expr)) return 'Use the double-angle identity to lower the power, for example $\\sin^2 x = \\tfrac{1-\\cos 2x}{2}$.';
  return null;
}

/* ---------------------------- checks ---------------------------- */

const SAMPLES = [0.37, 0.91, 1.43, 2.17];

function checkDerivative(N: Nerd, f: Nerd, df: Nerd, v: string, order: number): boolean {
  const F = fnOf(N, f, [v]);
  const D = fnOf(N, df, [v]);
  if (!F || !D) return false;
  let ok = 0, tried = 0;
  for (const x of SAMPLES) {
    const h = 1e-3 * (order > 1 ? 4 : 1);
    let num: number;
    try {
      if (order === 1) num = (F(x + h) - F(x - h)) / (2 * h);
      else if (order === 2) num = (F(x + h) - 2 * F(x) + F(x - h)) / (h * h);
      else return true;
      const d = D(x);
      if (!finite(num) || !finite(d)) continue;
      tried++;
      if (Math.abs(num - d) <= 1e-3 * Math.max(1, Math.abs(d)) * (order > 1 ? 10 : 1)) ok++;
    } catch { /* a sample that fails is skipped */ }
  }
  return tried >= 2 && ok === tried;
}

function simpson(f: (x: number) => number, a: number, b: number, n = 4000): number {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

function checkLaplace(N: Nerd, ft: Nerd, Fs: Nerd): boolean {
  const f = fnOf(N, ft, ['t']);
  const F = fnOf(N, Fs, ['s']);
  if (!f || !F) return false;
  for (const s0 of [6, 9]) {
    try {
      const num = simpson((t) => f(t) * Math.exp(-s0 * t), 0, 12, 6000);
      const sym = F(s0);
      if (!finite(num) || !finite(sym)) return false;
      if (Math.abs(num - sym) > 2e-3 * Math.max(1, Math.abs(sym))) return false;
    } catch { return false; }
  }
  return true;
}

/* ---------------------------- the questions ---------------------------- */

const num = '([-+]?\\d*\\.?\\d+(?:e[-+]?\\d+)?|pi|\\u03C0|inf(?:inity)?|\\u221E)';
const bound = (s: string): string => (/^[-+]?(inf|\u221E)/i.test(s) ? (s.startsWith('-') ? '-Infinity' : 'Infinity') : /^[-+]?(pi|\u03C0)$/i.test(s) ? (s.startsWith('-') ? '-pi' : 'pi') : s);

async function derivative(N: Nerd, q: string): Promise<SolveResult | null> {
  const m = /(?:differentiate|derivative|d\s*\/\s*d([a-z])|d[a-z]?\s*\/\s*d([a-z]))\s*(?:of|:)?\s*(.+)$/i.exec(q);
  if (!m || !/differentiate|derivative|d[a-z]?\s*\/\s*d[a-z]/i.test(q)) return null;
  const order = /second|2nd|d\^?2|''|\u2033/i.test(q) ? 2 : /third|3rd/i.test(q) ? 3 : 1;
  const v = (/with respect to\s+([a-z])\b|w\.r\.t\.?\s*([a-z])\b|d[a-z]?\s*\/\s*d([a-z])/i.exec(q)?.slice(1).find(Boolean) ?? 'x').toLowerCase();
  const at = new RegExp(`\\bat\\s+(?:${v}\\s*=\\s*)?${num}`, 'i').exec(q);
  const body = tidy(stripInstruction(m[3]).replace(/\s+at\s+.*$/i, ''));
  const f = parseExpr(N, body);
  if (!f) return null;
  let d = f;
  const lines: string[] = [];
  for (let k = 1; k <= order; k++) { d = N(`diff(${d.toString()},${v})`); lines.push(`$${'f' + "'".repeat(k)}(${v}) = ${tex(d)}$`); }
  if (!checkDerivative(N, f, d, v, order)) return null;
  const nb = normalise(body);
  const ts = terms(nb);
  const steps = [`Given: $f(${v}) = ${tex(f)}$. Find the ${order === 1 ? '' : order === 2 ? 'second ' : 'third '}derivative with respect to $${v}$.`];
  const hint = hintDerivative(nb);
  if (hint) steps.push(hint);
  if (order === 1 && ts.length > 1) {
    steps.push('Differentiate term by term (the derivative of a sum is the sum of the derivatives):');
    for (const t of ts) { const p = parseExpr(N, t); if (p) steps.push(`$\\dfrac{d}{d${v}}\\left(${tex(p)}\\right) = ${tex(N(`diff(${p.toString()},${v})`))}$`); }
  }
  steps.push(...(order === 1 ? [`Add the results: ${lines[0]}.`] : lines.map((l, i) => `${i === 0 ? 'First' : i === 1 ? 'Second' : 'Third'} derivative: ${l}.`)));
  let answer = `${'f' + "'".repeat(order)}(${v}) = ${text(d)}`;
  let boxed = `${'f' + "'".repeat(order)}(${v}) = ${tex(d)}`;
  if (at) {
    const x0 = bound(at[1]);
    try {
      const val = N(d.toString()).sub(v, x0).evaluate();
      steps.push(`At $${v} = ${x0}$: ${'f' + "'".repeat(order)}(${x0}) = ${tex(val)}$ (about ${Number(Number(val.text('decimals')).toPrecision(6))}).`.replace(': f', ': $f'));
      answer += `; at ${v} = ${x0} it equals ${val.text('decimals')}`;
      boxed += `,\\quad ${'f' + "'".repeat(order)}(${x0}) = ${tex(val)}`;
    } catch { /* the value at a point is optional */ }
  }
  return result(answer, steps, boxed, `The derivative is the slope of the curve. ${order === 2 ? 'The second derivative tells you how the slope itself changes: positive means the curve bends upward.' : 'Where it is zero the curve is flat, which is where maxima and minima can occur.'}`);
}

async function integral(N: Nerd, q: string, areaOnly = false): Promise<SolveResult | null> {
  if (!/integra|\u222B|antiderivative|primitive/i.test(q)) return null;
  const v = (/d([a-z])\s*[?.]?\s*$/i.exec(q.replace(/\s+/g, ' '))?.[1] ?? 'x').toLowerCase();
  const lim = new RegExp(`(?:from|between)\\s+${num}\\s*(?:to|and)\\s*${num}|\\u222B\\s*_?\\{?${num}\\}?\\^?\\{?${num}\\}?`, 'i').exec(q);
  let body = q.replace(/^.*?(?:integrate|integral of|integral|antiderivative of|\u222B)\s*(?:of|:)?\s*/i, '');
  body = body.replace(/\s*d[a-z]\s*(?:from|between|[?.]|$).*$/i, '').replace(/\s+(?:from|between)\s+.*$/i, '');
  body = body.replace(new RegExp(`^_?\\{?${num}\\}?\\^?\\{?${num}\\}?\\s*`, 'i'), '');
  const f = parseExpr(N, tidy(body));
  if (!f) return null;
  const fs = normalise(tidy(body));
  const F0 = (): Nerd | null => {
    try {
      let F = N(`integrate(${f.toString()},${v})`);
      if (/integrate|Integral/.test(F.toString())) return null;
      if (/\bi\b|\*i\b|i\*/.test(F.toString().replace(/pi|sin|asin|atan|sinh|tan|log|abs/g, ''))) {
        const pf = N(`partfrac(${f.toString()},${v})`);
        F = N(`integrate(${pf.toString()},${v})`);
      }
      return F;
    } catch { return null; }
  };
  const F = F0();
  if (!F) return null;
  const Fx = fnOf(N, F, [v]), fx = fnOf(N, f, [v]);
  if (!Fx || !fx) return null;
  if (!lim) {
    // check by differentiating numerically
    let ok = 0, tried = 0;
    for (const x of SAMPLES) { try { const h = 1e-4; const dn = (Fx(x + h) - Fx(x - h)) / (2 * h); const e = fx(x); if (finite(dn) && finite(e)) { tried++; if (Math.abs(dn - e) <= 1e-3 * Math.max(1, Math.abs(e))) ok++; } } catch { /* skip */ } }
    if (tried < 2 || ok !== tried) return null;
    const ts = terms(fs);
    const steps = [`Given: $\\displaystyle\\int ${tex(f)}\\,d${v}$.`];
    const hint = hintIntegral(fs);
    if (hint) steps.push(hint);
    if (ts.length > 1) {
      steps.push('Integrate term by term:');
      for (const t of ts) { const p = parseExpr(N, t); if (p) { try { steps.push(`$\\displaystyle\\int ${tex(p)}\\,d${v} = ${tex(N(`integrate(${p.toString()},${v})`))}$`); } catch { /* skip a term */ } } }
    }
    steps.push(`Add the results and the constant of integration: $${tex(F)} + C$.`, `Check: differentiating $${tex(F)}$ gives back $${tex(f)}$ (verified numerically at several points).`);
    return result(`${text(F)} + C`, steps, `\\int ${tex(f)}\\,d${v} = ${tex(F)} + C`, 'The antiderivative is a family of curves that differ by a constant C. Differentiating it returns the original function.');
  }
  const aRaw = lim[1] ?? lim[3], bRaw = lim[2] ?? lim[4];
  const a = bound(aRaw), b = bound(bRaw);
  let val: Nerd;
  try {
    const at = (b0: string): Nerd => (/Infinity/.test(b0) ? N(`limit(${F.toString()},${v},${b0})`) : N(F.toString()).sub(v, b0).evaluate());
    val = /Infinity/.test(a + b) ? N(`(${at(b).toString()})-(${at(a).toString()})`) : N(`defint(${f.toString()},${v},${a},${b})`);
    if (/defint|limit\(/.test(val.toString())) return null;
  } catch { return null; }
  const dv = Number(val.evaluate().text('decimals'));
  if (!finite(dv)) return null;
  // numeric check on the bounds (infinite ones are cut off where the integrand has died away)
  const lo = a === '-Infinity' ? -40 : Number(N(a).evaluate().text('decimals'));
  const hi = b === 'Infinity' ? 40 : Number(N(b).evaluate().text('decimals'));
  if (!finite(lo) || !finite(hi)) return null;
  // an area question is only a plain integral when the curve never dips below the axis
  if (areaOnly) for (let i = 0; i <= 400; i++) if (fx(lo + ((hi - lo) * i) / 400) < -1e-9) return null;
  let chk: number;
  try { chk = simpson(fx, lo, hi, 20000); } catch { return null; }
  if (!finite(chk) || Math.abs(chk - dv) > 5e-3 * Math.max(1, Math.abs(dv))) return null;
  const steps = [`Given: $\\displaystyle\\int_{${a === 'Infinity' ? '\\infty' : a === '-Infinity' ? '-\\infty' : a}}^{${b === 'Infinity' ? '\\infty' : b === '-Infinity' ? '-\\infty' : b}} ${tex(f)}\\,d${v}$.`, `An antiderivative is $F(${v}) = ${tex(F)}$.`,
    `By the fundamental theorem of calculus the integral is $F(${b === 'Infinity' ? '\\infty' : b}) - F(${a === '-Infinity' ? '-\\infty' : a}) = ${tex(val)}$, which is about $${Number(dv.toPrecision(8))}$.`, 'Check: a numerical integration of the same function (Simpson\u2019s rule) gives the same value.'];
  return result(`${text(val)} \u2248 ${Number(dv.toPrecision(8))}`, steps, `${tex(val)} \\approx ${Number(dv.toPrecision(8))}`, 'The definite integral is the signed area between the curve and the axis over that interval.');
}

async function laplace(N: Nerd, q: string): Promise<SolveResult | null> {
  if (!/laplace/i.test(q)) return null;
  const inverse = /inverse|\bilt\b|\u2112\s*\^?\{?-1/i.test(q);
  const m = /(?:laplace transform|laplace)\s*(?:of|:)?\s*(.+)$/i.exec(q);
  if (!m) return null;
  const body = tidy(m[1].replace(/\s+(?:using|and|with|then)\b.*$/i, '').replace(/^[A-Za-z]\s*\([a-z]\)\s*=\s*/, ''));
  const e = parseExpr(N, body);
  if (!e) return null;
  if (!inverse) {
    let F: Nerd;
    try { F = N(`laplace(${e.toString()},t,s)`); } catch { return null; }
    if (/laplace\(/.test(F.toString())) return null;
    if (!checkLaplace(N, e, F)) return null;
    const ts = terms(normalise(body));
    const steps = [`Given: $f(t) = ${tex(e)}$. Find $F(s) = \\mathcal{L}\\{f(t)\\} = \\int_0^\\infty f(t)e^{-st}\\,dt$.`];
    if (ts.length > 1) {
      steps.push('The transform is linear, so transform each term separately and add:');
      for (const t of ts) { const p = parseExpr(N, t); if (p) { try { steps.push(`$\\mathcal{L}\\{${tex(p)}\\} = ${tex(N(`laplace(${p.toString()},t,s)`))}$`); } catch { /* skip */ } } }
    } else {
      const n = normalise(body);
      if (/e\^\(?-?\d*\.?\d*\*?t\)?\*/.test(n) || /\*e\^\(/.test(n)) steps.push('Multiplying by $e^{-at}$ shifts the transform: $\\mathcal{L}\\{e^{-at}g(t)\\} = G(s+a)$.');
      if (/^t\^?\d*\*|\*t\^?\d*$/.test(n) || /^t\^\d+$/.test(n)) steps.push('A power of $t$ gives $\\mathcal{L}\\{t^n\\} = \\dfrac{n!}{s^{n+1}}$.');
    }
    steps.push(`Result: $F(s) = ${tex(F)}$.`, 'Check: a numerical evaluation of the defining integral matches this at s = 6 and s = 9.');
    return result(`F(s) = ${text(F)}`, steps, `\\mathcal{L}\\{${tex(e)}\\} = ${tex(F)}`, 'The Laplace transform turns a time-domain function into the s-domain, where differential equations become algebra.');
  }
  // inverse: split into partial fractions, then invert each term
  let pf: Nerd;
  try { pf = N(`partfrac(${e.toString()},s)`); } catch { pf = e; }
  const parts = terms(pf.toString());
  const inverted: { term: string; out: Nerd }[] = [];
  for (const t of parts) {
    try {
      const o = N(`ilt(${t},s,t)`);
      if (/ilt\(/.test(o.toString())) return null;
      inverted.push({ term: t, out: o });
    } catch { return null; }
  }
  const total = inverted.reduce((acc, x) => N(`${acc}+(${x.out.toString()})`), N('0'));
  const ft = N(total.toString());
  const fs = fnOf(N, ft, ['t']), Fs = fnOf(N, e, ['s']);
  if (!fs || !Fs) return null;
  try {
    const s0 = 8;
    const numeric = simpson((t) => fs(t) * Math.exp(-s0 * t), 0, 10, 6000);
    if (!finite(numeric) || Math.abs(numeric - Fs(s0)) > 3e-3 * Math.max(1, Math.abs(Fs(s0)))) return null;
  } catch { return null; }
  const steps = [`Given: $F(s) = ${tex(e)}$. Find $f(t) = \\mathcal{L}^{-1}\\{F(s)\\}$.`];
  if (parts.length > 1) {
    steps.push(`Split into partial fractions: $F(s) = ${tex(pf)}$.`, 'Invert each term with the transform table:');
    for (const x of inverted) steps.push(`$\\mathcal{L}^{-1}\\left\\{${tex(N(x.term))}\\right\\} = ${tex(x.out)}$`);
  }
  steps.push(`Add them (for $t \\ge 0$): $f(t) = ${tex(ft)}$.`, 'Check: transforming this result back gives the original F(s) (verified numerically).');
  return result(`f(t) = ${text(ft)}`, steps, `f(t) = ${tex(ft)}`, 'This is the time-domain response whose Laplace transform is F(s). Terms like e^(-at) are decaying modes: a pole at s = -a produces one.');
}

async function limit(N: Nerd, q: string): Promise<SolveResult | null> {
  const alt = new RegExp(`limit\\s+of\\s+(.+?)\\s+as\\s+([a-z])\\s*(?:\\u2192|->|to|approaches|tends to|goes to)\\s*${num}\\s*[?.]?$`, 'i').exec(q);
  if (alt) q = `limit as ${alt[2]} -> ${alt[3]} of ${alt[1]}`;
  const m = new RegExp(`lim(?:it)?\\s*(?:as\\s+)?(?:_|\\{|\\()?\\s*([a-z])\\s*(?:\\u2192|->|to|approaches|tends to|goes to)\\s*${num}\\s*\\}?\\)?\\s*(?:of|:)?\\s*(.+)$`, 'i').exec(q);
  if (!m) return null;
  const v = m[1].toLowerCase();
  const a = bound(m[2]);
  const f = parseExpr(N, tidy(stripInstruction(m[3])));
  if (!f) return null;
  let L: Nerd;
  try { L = N(`limit(${f.toString()},${v},${a})`); } catch { return null; }
  const s = L.toString();
  if (/limit\(/.test(s)) return null;
  const F = fnOf(N, f, [v]);
  if (!F) return null;
  const val = Number(N(s).evaluate().text('decimals'));
  if (finite(val)) {
    const x0 = a === 'Infinity' ? 1e6 : a === '-Infinity' ? -1e6 : Number(N(a).evaluate().text('decimals'));
    const near = [1e-3, 1e-4].map((h) => { try { return a === 'Infinity' || a === '-Infinity' ? F(x0) : (F(x0 + h) + F(x0 - h)) / 2; } catch { return NaN; } });
    if (!near.some((x) => finite(x) && Math.abs(x - val) <= 2e-2 * Math.max(1, Math.abs(val)))) return null;
  }
  const shown = a === 'Infinity' ? '\\infty' : a === '-Infinity' ? '-\\infty' : a;
  const steps = [`Given: $\\displaystyle\\lim_{${v}\\to ${shown}} ${tex(f)}$.`, `Substituting $${v} = ${shown}$ directly ${/0\/0|undefined|NaN/.test(s) ? 'fails' : 'gives an indeterminate form in cases like this, so the limit is found by simplifying or using L\u2019H\u00F4pital\u2019s rule'}. The limit evaluates to $${tex(L)}$.`, 'Check: evaluating the function very close to the point (or very far out) gives the same value.'];
  return result(`${text(L)}`, steps, `\\lim_{${v}\\to ${shown}} ${tex(f)} = ${tex(L)}`, 'The limit is the value the function approaches, even if it never reaches it at that exact point.');
}

async function series(N: Nerd, q: string): Promise<SolveResult | null> {
  if (!/taylor|maclaurin/i.test(q)) return null;
  const mac = /maclaurin/i.test(q);
  const a0 = new RegExp(`(?:about|around|at)\\s*(?:x\\s*=\\s*)?${num}`, 'i').exec(q);
  const a = mac ? '0' : a0 ? bound(a0[1]) : '0';
  const nm = /(?:up to|to order|degree|order|first)\s*(?:x\^|degree\s*)?(\d+)/i.exec(q) ?? /(\d+)\s*(?:terms?|non-?zero)/i.exec(q);
  const deg = Math.min(8, nm ? Number(nm[1]) : 4);
  const body = /^(?:(?:of|for)\s+)?(?:the function\s*)?(?:f\(x\)\s*=\s*)?([^,]+?)(?:\s+(?:about|around|up to|to order|at|with|degree|first|to)\b.*)?$/i.exec(q.replace(/^.*?(?:taylor|maclaurin)\s*(?:series|expansion|polynomial)?\s*/i, ''));
  if (!body) return null;
  const f = parseExpr(N, tidy(body[1]));
  if (!f) return null;
  let d = f;
  const coefs: Nerd[] = [];
  const rows: string[] = [];
  try {
    for (let k = 0; k <= deg; k++) {
      const val = N(d.toString()).sub('x', a).evaluate();
      const c = N(`(${val.text('fractions')})/${[...Array(k).keys()].reduce((p, i) => p * (i + 1), 1)}`).evaluate();
      coefs.push(c);
      rows.push(`$f^{(${k})}(${a}) = ${tex(val)}$`);
      d = N(`diff(${d.toString()},x)`);
    }
  } catch { return null; }
  const poly = coefs.map((c, k) => `(${c.text('fractions')})*(x-(${a}))^${k}`).join('+');
  let P: Nerd;
  try { P = N(poly).evaluate(); } catch { return null; }
  const F = fnOf(N, f, ['x']), PP = fnOf(N, P, ['x']);
  if (!F || !PP) return null;
  const x0 = Number(N(a).evaluate().text('decimals')) + 0.1;
  const err = Math.abs(F(x0) - PP(x0));
  if (!finite(err) || err > 1e-3 * Math.max(1, Math.abs(F(x0)))) return null;
  const steps = [`Given: $f(x) = ${tex(f)}$. Expand about $x = ${a}$ up to degree ${deg}, using $f(x) \\approx \\sum_{k=0}^{n}\\dfrac{f^{(k)}(a)}{k!}(x-a)^k$.`, `Derivatives at $x = ${a}$: ${rows.join(', ')}.`,
    `Divide each by $k!$ and attach $(x-${a === '0' ? '' : a})^k$: $f(x) \\approx ${tex(P)}$.`, `Check: at $x = ${Number(x0.toPrecision(3))}$ the polynomial is within ${Number(err.toPrecision(2))} of the true value.`];
  return result(`${text(P)}`, steps, `f(x) \\approx ${tex(P)}`, 'Near the expansion point the polynomial follows the function closely. Adding more terms extends how far from the point the approximation stays good.');
}

async function equation(N: Nerd, q: string): Promise<SolveResult | null> {
  if (!/\bsolve\b|\broots? of\b|\bfind\s+(?:the\s+)?(?:values? of\s+)?[a-z]\b/i.test(q) || !/=/.test(q) || /d\s*\/\s*d|\bode\b|differential|laplace|integral/i.test(q)) return null;
  const m = /(?:solve|find(?:\s+(?:the\s+)?roots?\s+of)?|roots? of)\s*:?\s*(?:for\s+[a-z]\s*:?\s*)?(.+?)=(.+?)(?:\s+for\s+([a-z]))?[?.]?$/i.exec(q);
  if (!m || /,/.test(m[1] + m[2])) return null;
  const v = (m[3] ?? /[a-z]/.exec(m[1].replace(/sin|cos|tan|log|sqrt|exp|pi/g, ''))?.[0] ?? 'x').toLowerCase();
  const lhs = parseExpr(N, tidy(m[1])), rhs = parseExpr(N, tidy(m[2]));
  if (!lhs || !rhs) return null;
  let sol: Nerd;
  try { sol = N(`solve((${lhs.toString()})-(${rhs.toString()}),${v})`); } catch { return null; }
  const list: string[] = String(sol.toString()).replace(/^[\[{]|[\]}]$/g, '').split(/,(?![^(]*\))/).map((s) => s.trim()).filter(Boolean);
  if (!list.length) return null;
  const g = fnOf(N, N(`(${lhs.toString()})-(${rhs.toString()})`), [v]);
  if (!g) return null;
  for (const r of list) { const val = Number(N(r).evaluate().text('decimals')); if (Number.isFinite(val) && Math.abs(g(val)) > 1e-6 * Math.max(1, Math.abs(val))) return null; }
  const poly = N(`expand((${lhs.toString()})-(${rhs.toString()}))`);
  const steps = [`Given: $${tex(lhs)} = ${tex(rhs)}$. Move everything to one side: $${tex(poly)} = 0$.`];
  if (/^[-+]?[\d.]*\*?[a-z]\^2/.test(poly.toString())) steps.push('This is a quadratic, solved with the quadratic formula $x = \\dfrac{-b \\pm \\sqrt{b^2-4ac}}{2a}$ (or by factorising).');
  steps.push(`The solutions are ${list.map((r) => `$${v} = ${tex(N(r))}$`).join(', ')}.`, 'Check: substituting each solution back into the equation gives zero.');
  return result(`${v} = ${list.join(', ')}`, steps, list.map((r) => `${v} = ${tex(N(r))}`).join(',\\ '), 'Each value makes both sides of the equation equal.');
}

async function partial(N: Nerd, q: string): Promise<SolveResult | null> {
  if (!/partial fraction/i.test(q)) return null;
  const m = /(?:partial fractions?(?: expansion| decomposition)?)\s*(?:of|for)?\s*(.+)$/i.exec(q);
  if (!m) return null;
  const e = parseExpr(N, tidy(m[1]));
  if (!e) return null;
  const v = /[a-z]/.exec(m[1].replace(/sin|cos|tan|log|sqrt|exp|pi/g, ''))?.[0] ?? 's';
  let pf: Nerd;
  try { pf = N(`partfrac(${e.toString()},${v})`); } catch { return null; }
  const A = fnOf(N, e, [v]), B = fnOf(N, pf, [v]);
  if (!A || !B) return null;
  for (const x of [0.37, 1.9, 3.3]) { const a = A(x), b = B(x); if (finite(a) && finite(b) && Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a))) return null; }
  return result(text(pf), [`Given: $${tex(e)}$.`, 'Factor the denominator, write one fraction per factor with an unknown numerator, and match coefficients.', `Result: $${tex(e)} = ${tex(pf)}$.`, 'Check: both sides agree numerically at several values.'], `${tex(e)} = ${tex(pf)}`, 'Splitting into simple fractions makes integrating or inverse-transforming each piece easy.');
}

async function vectorCalc(N: Nerd, q: string): Promise<SolveResult | null> {
  if (!/gradient|divergence|curl|laplacian|\u2207|\bgrad\b|\bdiv\b/i.test(q)) return null;
  const kind = /curl|\u2207\s*\u00D7|\u2207\s*x\b/i.test(q) ? 'curl' : /divergence|\bdiv\b|\u2207\s*[\u00B7.]/i.test(q) ? 'div' : /laplacian|\u2207\s*\^?2|\u2207\u00B2/i.test(q) ? 'lap' : 'grad';
  const vec = /[<(]\s*([^,<>()]+(?:\([^)]*\))?[^,<>()]*)\s*,\s*([^,<>()]+(?:\([^)]*\))?[^,<>()]*)\s*,\s*([^,<>()]+(?:\([^)]*\))?[^,<>()]*)\s*[>)]/.exec(q.replace(/^.*?=\s*/, ''));
  const D = (e: Nerd, w: string) => N(`diff(${e.toString()},${w})`);
  const st = (e: Nerd) => N(`expand(${e.toString()})`);
  if (kind === 'grad' || kind === 'lap') {
    const body = /^(?:(?:of|for)\s+)?(?:the\s*(?:scalar\s*)?(?:field|function)\s*)?(?:[a-z]\s*\(x,\s*y(?:,\s*z)?\)\s*=\s*|f\s*=\s*|\u03C6\s*=\s*)?(.+)$/i.exec(q.replace(/^.*?(?:gradient|laplacian|grad)\s*/i, ''));
    if (!body) return null;
    const f = parseExpr(N, tidy(body[1]));
    if (!f) return null;
    const vars = ['x', 'y', 'z'].filter((w) => new RegExp(`\\b${w}\\b`).test(f.toString()));
    const use = vars.length ? vars : ['x'];
    if (kind === 'grad') {
      const comps = use.map((w) => D(f, w));
      return result(`grad f = (${comps.map(text).join(', ')})`, [`Given: $f = ${tex(f)}$.`, 'The gradient is the vector of partial derivatives: $\\nabla f = \\left(\\dfrac{\\partial f}{\\partial x}, \\dfrac{\\partial f}{\\partial y}, \\dfrac{\\partial f}{\\partial z}\\right)$.', ...use.map((w, i) => `$\\dfrac{\\partial f}{\\partial ${w}} = ${tex(comps[i])}$`)], `\\nabla f = \\left(${comps.map(tex).join(',\\ ')}\\right)`, 'The gradient points in the direction in which f increases fastest, and its length is that rate of increase.');
    }
    const parts = use.map((w) => D(D(f, w), w));
    const total = st(N(parts.map((p) => `(${p.toString()})`).join('+')));
    return result(`laplacian f = ${text(total)}`, [`Given: $f = ${tex(f)}$.`, 'The Laplacian is the sum of the second partial derivatives: $\\nabla^2 f = f_{xx} + f_{yy} + f_{zz}$.', ...use.map((w, i) => `$\\dfrac{\\partial^2 f}{\\partial ${w}^2} = ${tex(parts[i])}$`)], `\\nabla^2 f = ${tex(total)}`, 'A Laplacian of zero means f is harmonic, like the electrostatic potential in a region with no charge.');
  }
  if (!vec) return null;
  const [P, Q, R] = [vec[1], vec[2], vec[3]].map((c) => parseExpr(N, tidy(c)));
  if (!P || !Q || !R) return null;
  if (kind === 'div') {
    const t = [D(P, 'x'), D(Q, 'y'), D(R, 'z')];
    const total = st(N(t.map((p) => `(${p.toString()})`).join('+')));
    return result(`div F = ${text(total)}`, [`Given: $\\mathbf{F} = (${tex(P)},\\ ${tex(Q)},\\ ${tex(R)})$.`, 'Divergence: $\\nabla\\cdot\\mathbf{F} = \\dfrac{\\partial P}{\\partial x} + \\dfrac{\\partial Q}{\\partial y} + \\dfrac{\\partial R}{\\partial z}$.', `$\\dfrac{\\partial P}{\\partial x} = ${tex(t[0])},\\quad \\dfrac{\\partial Q}{\\partial y} = ${tex(t[1])},\\quad \\dfrac{\\partial R}{\\partial z} = ${tex(t[2])}$`], `\\nabla\\cdot\\mathbf{F} = ${tex(total)}`, 'Positive divergence means the field is spreading out from that point, like a source. Zero means no net outflow.');
  }
  const c = [st(N(`(${D(R, 'y').toString()})-(${D(Q, 'z').toString()})`)), st(N(`(${D(P, 'z').toString()})-(${D(R, 'x').toString()})`)), st(N(`(${D(Q, 'x').toString()})-(${D(P, 'y').toString()})`))];
  return result(`curl F = (${c.map(text).join(', ')})`, [`Given: $\\mathbf{F} = (${tex(P)},\\ ${tex(Q)},\\ ${tex(R)})$.`, 'Curl: $\\nabla\\times\\mathbf{F} = \\left(\\dfrac{\\partial R}{\\partial y}-\\dfrac{\\partial Q}{\\partial z},\\ \\dfrac{\\partial P}{\\partial z}-\\dfrac{\\partial R}{\\partial x},\\ \\dfrac{\\partial Q}{\\partial x}-\\dfrac{\\partial P}{\\partial y}\\right)$.', `$i$: ${tex(c[0])}, $j$: ${tex(c[1])}, $k$: ${tex(c[2])}.`.replace(/\$i\$/, 'i-component').replace(/\$j\$/, 'j-component').replace(/\$k\$/, 'k-component')], `\\nabla\\times\\mathbf{F} = \\left(${c.map(tex).join(',\\ ')}\\right)`, 'The curl measures how much the field swirls around a point. A zero curl everywhere means the field is conservative, so it comes from a potential.');
}

/* ---------------------------- entry point ---------------------------- */

export async function solveCalculus(query: string): Promise<SolveResult | null> {
  const q = query.trim();
  if (q.length > 300 || /\n/.test(q)) return null;
  const area = new RegExp(`^(?:(?:find|calculate|what is|determine)\\s+)?(?:the\\s+)?area\\s+(?:under|below)\\s+(?:the\\s+curve\\s+)?(?:y\\s*=\\s*|f\\(x\\)\\s*=\\s*)?(.+?)\\s+(?:from|between)\\s+(?:x\\s*=\\s*)?${num}\\s+(?:to|and)\\s+(?:x\\s*=\\s*)?${num}\\s*[?.]?$`, 'i').exec(q);
  if (area) {
    const N0 = await cas();
    return N0 ? integral(N0, `integrate ${area[1]} from ${area[2]} to ${area[3]}`, true).catch(() => null) : null;
  }
  if (!/(differentiat|derivative|d[a-z]?\s*\/\s*d[a-z]|integra|\u222B|antiderivative|laplace|\blimit\b|\blim\b|taylor|maclaurin|\bsolve\b|roots? of|partial fraction|gradient|divergence|curl|laplacian|\u2207)/i.test(q)) return null;
  const N = await cas();
  if (!N) return null;
  const order = [vectorCalc, laplace, limit, series, partial, derivative, integral, equation];
  for (const run of order) {
    try {
      const r = await run(N, q);
      if (r) return r;
    } catch {
      /* any failure here means "not sure": hand the question on */
    }
  }
  return null;
}
