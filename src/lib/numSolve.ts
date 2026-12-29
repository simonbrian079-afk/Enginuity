// Numerical methods, worked the way a numerical-methods course asks for them: the method is the one named in the
// question, every table is shown, and the headline answer is the last row of the table. Covers integration
// (trapezoidal, Simpson, Romberg, single and double), ODEs (Euler, Heun, midpoint, Runge–Kutta 4), linear systems
// (Gauss, Gauss–Jordan, Gauss–Seidel, Jacobi), interpolation (Lagrange, Newton) and numerical differentiation.
// If a question does not clearly name one of these methods, or a number is missing, it returns null.
import type { SolveResult } from './supabase';
import { done as done0, g } from './engSolve';
import { texSafe } from './texSafe';
import { _internals as T, type Node } from './rootSolve';

const done = (answer: string, steps: string[], formula: string, insight: string) => done0(answer, steps.map(texSafe), texSafe(formula), texSafe(insight));

/* ------------------------------ reading ------------------------------ */

const NUM = '(-?\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?)';
const prep = (q: string) => q.replace(/\u2212|\u2013|\u2014/g, '-').replace(/\u02E3/g, '^x').replace(/\u00B2/g, '^2').replace(/\u00B3/g, '^3').replace(/[\u00D7\u22C5\u00B7]/g, '*').replace(/\u2032|\u2019/g, "'").replace(/\s+/g, ' ').trim();
const toNum = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined;
  const t = s.trim().toLowerCase();
  const m = /^(-?)(\d*\.?\d+)?\s*(?:\u03C0|pi)$/.exec(t);
  if (m) return (m[1] ? -1 : 1) * (m[2] ? Number(m[2]) : 1) * Math.PI;
  const v = Number(t);
  return Number.isFinite(v) ? v : undefined;
};
const L = (v: number, dp = 6) => (Number.isFinite(v) ? (Math.abs(v) < 0.5 * 10 ** -dp ? (0).toFixed(dp) : v.toFixed(dp)) : 'n/a');
const arr = (head: string[], rows: string[][]) => `$$\\begin{array}{${'r'.repeat(head.length)}}\\hline ${head.join(' & ')} \\\\ \\hline ${rows.map((r) => r.join(' & ')).join(' \\\\ ')} \\\\ \\hline \\end{array}$$`;
const mat = (rows: number[][], dp = 4) => `\\begin{bmatrix}${rows.map((r) => r.map((v) => g(Number(v.toFixed(dp)), 6)).join(' & ')).join(' \\\\ ')}\\end{bmatrix}`;
const parseF = (t: string): Node | null => { const e = T.parseExpr(t.replace(/\bdx\b|\bdy\b/gi, '').trim()); return e ? T.simp(e) : null; };
const E = (f: Node, x: number, y = 0) => T.ev(f, x, y);
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const dpOf = (q: string): number | undefined => { const m = /\b(\d+|one|two|three|four|five|six|seven|eight)\s*(?:decimal\s*places?|d\.?p\.?)\b/i.exec(q); return m ? (/^\d+$/.test(m[1]) ? Number(m[1]) : WORDS[m[1].toLowerCase()]) : undefined; };

/* a reference value, so the student can see how close the method got */
const GL5: [number, number][] = [[0, 0.5688888888888889], [-0.5384693101056831, 0.47862867049936647], [0.5384693101056831, 0.47862867049936647], [-0.906179845938664, 0.23692688505618908], [0.906179845938664, 0.23692688505618908]];
function exactIntegral(f: Node, a: number, b: number): number | null {
  const panels = 400, w = (b - a) / panels;
  let s = 0;
  for (let i = 0; i < panels; i++) { const m = a + (i + 0.5) * w; for (const [t, wt] of GL5) s += wt * E(f, m + (t * w) / 2); }
  const v = (s * w) / 2;
  return Number.isFinite(v) ? v : null;
}

/* ------------------------------ integration ------------------------------ */

interface Integral { f: Node; a: number; b: number }
function readIntegral(q: string): Integral | null {
  const tails = (s: string) => s.replace(/\s*d\s*x\s*$/i, '').replace(/^(?:of\s+)?/i, '').replace(/[.,;:]+$/, '').trim();
  const NP = `(${NUM.slice(1, -1)}(?:\\s*(?:\u03C0|pi))?|\u03C0|pi)`;
  const sym = new RegExp(`\u222B\\s*[_\\{\\(]*\\s*${NP}\\s*[\\}\\)]*\\s*\\^?\\s*[\\{\\(]*\\s*${NP}\\s*[\\}\\)]*\\s*(.+?)\\s*d\\s*x\\b`, 'i').exec(q);
  if (sym && toNum(sym[1]) !== undefined && toNum(sym[2]) !== undefined) { const f = parseF(tails(sym[3])); if (f) return { f, a: toNum(sym[1])!, b: toNum(sym[2])! }; }
  const lim = `(?:x\\s*=\\s*)?${NP}`;
  const a = new RegExp(`(?:integral|integrate|integrand)\\s+(?:of\\s+)?(.+?)\\s+(?:from|between|over|in)\\s+${lim}\\s+(?:to|and)\\s+${lim}`, 'i').exec(q);
  if (a && toNum(a[2]) !== undefined && toNum(a[3]) !== undefined) { const f = parseF(tails(a[1])); if (f) return { f, a: toNum(a[2])!, b: toNum(a[3])! }; }
  const b = new RegExp(`(?:integral|integrate)\\s+from\\s+${lim}\\s+to\\s+${lim}\\s+of\\s+(.+?)(?:\\s*d\\s*x|\\s+using|\\s+with|\\s+by|\\s+correct|[,;]|$)`, 'i').exec(q);
  if (b && toNum(b[1]) !== undefined && toNum(b[2]) !== undefined) { const f = parseF(tails(b[3])); if (f) return { f, a: toNum(b[1])!, b: toNum(b[2])! }; }
  return null;
}

const wRow = (n: number, kind: 'T' | 'S') => (kind === 'T' ? Array.from({ length: n + 1 }, (_, i) => (i === 0 || i === n ? 1 : 2)) : Array.from({ length: n + 1 }, (_, i) => (i === 0 || i === n ? 1 : i % 2 ? 4 : 2)));
const trapN = (f: Node, a: number, b: number, n: number) => { const h = (b - a) / n; let s = (E(f, a) + E(f, b)) / 2; for (let i = 1; i < n; i++) s += E(f, a + i * h); return s * h; };

function singleIntegral(q: string): SolveResult | null {
  if (!/trapez|simpson|romberg|mid-?point rule/i.test(q) || /double|\u222C|\u222B[^]*\u222B|dx\s*dy|dy\s*dx|\[[^\]]+\]\s*[x*]\s*\[/i.test(q)) return null;
  const I = readIntegral(q);
  if (!I || !(I.b > I.a)) return null;
  const { f, a, b } = I;
  const exact = exactIntegral(f, a, b);
  const fT = T.tex(f);
  const hGiven = /\bh\s*=\s*(\d*\.?\d+)/i.exec(q), nGiven = /\bn\s*=\s*(\d+)/i.exec(q) ?? /(\d+)\s*(?:strips|intervals|sub-?intervals|panels)/i.exec(q);
  const steps: string[] = [`We want $I = \\displaystyle\\int_{${g(a)}}^{${g(b)}} ${fT}\\,dx$ by a numerical rule, so we replace the area under the curve by a sum of function values.`];
  const ref = exact !== null ? `For reference, the true value is $${g(exact, 8)}$.` : '';

  if (/romberg/i.test(q)) {
    const ord = /h\s*\^\s*\{?\s*(\d+)\s*\}?/i.exec(q) ?? /order\s*(?:of\s*)?(\d+)/i.exec(q);
    const eps = /(?:accuracy|error|tolerance|\u03B5|epsilon)\s*(?:of|=|<|within)?\s*(\d*\.?\d+)\s*(%)?/i.exec(q);
    let levels = ord ? Math.max(2, Math.round(Number(ord[1]) / 2)) : 4;
    const tolRel = eps ? Number(eps[1]) / (eps[2] ? 100 : 1) : undefined;
    const maxLevels = tolRel !== undefined && !ord ? 8 : levels;
    const R: number[][] = [];
    for (let i = 0; i < maxLevels; i++) {
      const row = [trapN(f, a, b, 2 ** i)];
      for (let j = 1; j <= i; j++) row.push((4 ** j * row[j - 1] - R[i - 1][j - 1]) / (4 ** j - 1));
      R.push(row);
      levels = i + 1;
      if (tolRel !== undefined && !ord && i >= 1) { const rel = Math.abs((row[i] - R[i - 1][i - 1]) / row[i]); if (rel < tolRel) break; }
    }
    const hs = R.map((_, i) => g((b - a) / 2 ** i, 5));
    steps.push(`Romberg integration starts from trapezoidal estimates with $1, 2, 4, 8, \\dots$ strips, $T(h) = h\\left[\\tfrac{f_0 + f_n}{2} + f_1 + \\dots + f_{n-1}\\right]$, and removes the leading error term each time (Richardson extrapolation): $R_{k,j} = \\dfrac{4^{j} R_{k,j-1} - R_{k-1,j-1}}{4^{j} - 1}$. The columns are the estimates with error orders $h^2, h^4, h^6, \\dots$.`);
    steps.push(arr(['h', ...R[R.length - 1].map((_, j) => `h^{${2 * (j + 1)}}`)], R.map((row, i) => [hs[i], ...row.map((v) => L(v))])));
    const last = R[levels - 1][levels - 1];
    if (tolRel !== undefined && !ord) steps.push(`The last two diagonal values differ by ${g(Math.abs((last - R[levels - 2][levels - 2]) / last) * 100, 3)}%, which is inside the required accuracy of ${g(tolRel * 100)}%, so we stop.`);
    if (exact !== null) steps.push(`${ref} The Romberg value is off by ${g(Math.abs(last - exact), 3)}.`);
    return done(`I \u2248 ${L(last)}`, steps, `I \\approx ${L(last)}`, 'Each column of the table cancels another power of the step size, so the bottom-right value is the most accurate.');
  }

  const kind: 'T' | 'S' | 'S38' = /simpson'?s?\s*(?:3\s*\/\s*8|three[- ]eighths)/i.test(q) ? 'S38' : /simpson/i.test(q) ? 'S' : 'T';
  let n = nGiven ? Number(nGiven[1]) : hGiven ? Math.round((b - a) / Number(hGiven[1])) : 4;
  if (!hGiven && !nGiven) steps.push(`No step size is given, so we take $n = ${n}$ strips.`);
  if (kind === 'S' && n % 2) n += 1;
  if (kind === 'S38' && n % 3) n += 3 - (n % 3);
  if (n < 1 || n > 200) return null;
  const h = (b - a) / n;
  const xs = Array.from({ length: n + 1 }, (_, i) => a + i * h), ys = xs.map((x) => E(f, x));
  if (ys.some((v) => !Number.isFinite(v))) return null;
  steps.push(`With $h = \\dfrac{b - a}{n} = \\dfrac{${g(b)} - ${g(a)}}{${n}} = ${g(h)}$ we need the function at $x_i = a + ih$.`);
  const shown = n <= 12 ? xs.map((x, i) => [String(i), L(x, 5), L(ys[i])]) : [...xs.slice(0, 5).map((x, i) => [String(i), L(x, 5), L(ys[i])]), ['\\vdots', '\\vdots', '\\vdots'], [String(n), L(xs[n], 5), L(ys[n])]];
  steps.push(arr(['i', 'x_i', 'f(x_i)'], shown));
  let I2: number;
  if (kind === 'T') {
    I2 = trapN(f, a, b, n);
    steps.push(`Trapezoidal rule: $I \\approx \\dfrac{h}{2}\\left[f_0 + 2(f_1 + \\dots + f_{n-1}) + f_n\\right] = \\dfrac{${g(h)}}{2}\\left[${L(ys[0])} + 2(${L(ys.slice(1, n).reduce((s, v) => s + v, 0))}) + ${L(ys[n])}\\right] = ${L(I2)}$.`);
  } else if (kind === 'S') {
    const w = wRow(n, 'S');
    I2 = (h / 3) * ys.reduce((s, v, i) => s + w[i] * v, 0);
    const odd = ys.filter((_, i) => i % 2 === 1).reduce((s, v) => s + v, 0), even = ys.filter((_, i) => i > 0 && i < n && i % 2 === 0).reduce((s, v) => s + v, 0);
    steps.push(`Simpson's 1/3 rule needs an even number of strips (here ${n}): $I \\approx \\dfrac{h}{3}\\left[f_0 + 4(f_1 + f_3 + \\dots) + 2(f_2 + f_4 + \\dots) + f_n\\right] = \\dfrac{${g(h)}}{3}\\left[${L(ys[0] + ys[n])} + 4(${L(odd)}) + 2(${L(even)})\\right] = ${L(I2)}$.`);
  } else {
    let s = ys[0] + ys[n];
    for (let i = 1; i < n; i++) s += (i % 3 === 0 ? 2 : 3) * ys[i];
    I2 = ((3 * h) / 8) * s;
    steps.push(`Simpson's 3/8 rule needs the number of strips to be a multiple of 3 (here ${n}): $I \\approx \\dfrac{3h}{8}\\left[f_0 + 3f_1 + 3f_2 + 2f_3 + \\dots + f_n\\right] = ${L(I2)}$.`);
  }
  if (exact !== null) steps.push(`${ref} The error is ${g(Math.abs(I2 - exact), 3)} (${g(Math.abs((I2 - exact) / exact) * 100, 3)}%).`);
  return done(`I \u2248 ${L(I2)}`, steps, `I \\approx ${L(I2)}`, kind === 'T' ? 'The trapezoidal rule joins the points with straight lines, so it slightly overestimates where the curve bends upward.' : "Simpson's rule fits parabolas through groups of points, which is why it is far more accurate than the trapezoidal rule for smooth curves.");
}

/* tabulated data: "x: -2, -1.5, ... f(x): 0.05, ..." */
function dataTable(q: string): { x: number[]; y: number[] } | null {
  const lists = [...q.matchAll(/(?<![A-Za-z0-9])(x|f\s*\(\s*x\s*\)|y)\s*(?:values|=|:)\s*([-\d.,;\s]+)/gi)].map((m) => ({ name: m[1].toLowerCase().replace(/\s/g, ''), v: (m[2].match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number) }));
  const xs = lists.find((l) => l.name === 'x'), ys = lists.find((l) => l.name !== 'x');
  if (xs && ys && xs.v.length === ys.v.length && xs.v.length >= 3) return { x: xs.v, y: ys.v };
  return null;
}
function tableIntegral(q: string): SolveResult | null {
  if (!/trapez|simpson|romberg/i.test(q)) return null;
  const d = dataTable(q);
  if (!d) return null;
  const { x, y } = d, n = x.length - 1, h = (x[n] - x[0]) / n;
  if (!x.every((v, i) => i === 0 || Math.abs(v - x[i - 1] - h) < 1e-9 * Math.max(1, Math.abs(h)))) return null;
  const steps = [`The values are tabulated at equal spacing $h = ${g(h)}$ with $n = ${n}$ strips, so we apply the rule directly to the table.`, arr(['i', 'x_i', 'f(x_i)'], x.map((v, i) => [String(i), g(v), g(y[i])]))];
  const T1 = (h / 2) * (y[0] + 2 * y.slice(1, n).reduce((s, v) => s + v, 0) + y[n]);
  const S = n % 2 === 0 ? (h / 3) * y.reduce((s, v, i) => s + wRow(n, 'S')[i] * v, 0) : null;
  const outs: string[] = [];
  if (/trapez|romberg/i.test(q) || !S) { steps.push(`Trapezoidal: $I \\approx \\dfrac{h}{2}[f_0 + 2(f_1 + \\dots + f_{n-1}) + f_n] = ${L(T1, 6)}$.`); outs.push(`trapezoidal = ${L(T1)}`); }
  if (S !== null && /simpson/i.test(q)) { steps.push(`Simpson's 1/3: $I \\approx \\dfrac{h}{3}[f_0 + 4(f_1 + f_3 + \\dots) + 2(f_2 + f_4 + \\dots) + f_n] = ${L(S, 6)}$.`); outs.push(`Simpson = ${L(S)}`); }
  if (/romberg/i.test(q) && n >= 2 && (n & (n - 1)) === 0) {
    const R: number[][] = [];
    for (let k = 0, step = n; step >= 1; k++, step = step / 2) {
      const hk = (x[n] - x[0]) / (n / step), idx = Array.from({ length: n / step + 1 }, (_, i) => i * step);
      const t = (hk / 2) * (y[idx[0]] + 2 * idx.slice(1, -1).reduce((s, i) => s + y[i], 0) + y[idx[idx.length - 1]]);
      const row = [t];
      for (let j = 1; j <= k; j++) row.push((4 ** j * row[j - 1] - R[k - 1][j - 1]) / (4 ** j - 1));
      R.push(row);
    }
    steps.push(arr(['h', ...R[R.length - 1].map((_, j) => `h^{${2 * (j + 1)}}`)], R.map((row, i) => [g((x[n] - x[0]) / 2 ** i), ...row.map((v) => L(v))])));
    outs.push(`Romberg = ${L(R[R.length - 1][R.length - 1])}`);
  }
  return done(outs.join(', '), steps, outs.join(',\\ '), 'The data points are joined by straight lines (trapezoidal) or fitted with parabolas (Simpson) to estimate the area under the tabulated curve.');
}

/* ------------------------------ double integrals ------------------------------ */

function doubleIntegral(q: string): SolveResult | null {
  if (!/trapez|simpson/i.test(q)) return null;
  let f: Node | null = null, xa = 0, xb = 0, ya = 0, yb = 0;
  const rect = new RegExp(`\\[\\s*${NUM}\\s*,\\s*${NUM}\\s*\\]\\s*[x*]\\s*\\[\\s*${NUM}\\s*,\\s*${NUM}\\s*\\]`, 'i').exec(q);
  const nested = new RegExp(`\u222B\\s*[_\\{]*\\s*${NUM}\\s*\\}?\\s*\\^?\\s*\\{?\\s*${NUM}\\s*\\}?\\s*\u222B\\s*[_\\{]*\\s*${NUM}\\s*\\}?\\s*\\^?\\s*\\{?\\s*${NUM}\\s*\\}?\\s*(.+?)\\s*d\\s*([xy])\\s*d\\s*([xy])`, 'i').exec(q);
  const words = new RegExp(`x\\s*(?:from|=)\\s*${NUM}\\s*to\\s*${NUM}[^]*?y\\s*(?:from|=)\\s*${NUM}\\s*to\\s*${NUM}`, 'i').exec(q);
  if (nested) {
    const [o1, o2, i1, i2] = [Number(nested[1]), Number(nested[2]), Number(nested[3]), Number(nested[4])];
    if (nested[6].toLowerCase() === 'x') { xa = i1; xb = i2; ya = o1; yb = o2; } else { ya = i1; yb = i2; xa = o1; xb = o2; }
    f = parseF(nested[5].trim());
  } else {
    const lim = rect ?? words;
    if (!lim) return null;
    xa = Number(lim[1]); xb = Number(lim[2]); ya = Number(lim[3]); yb = Number(lim[4]);
    const m = /(?:integral|integrate)\s+(?:of\s+)?(.+?)\s+(?:over|on|where|with|taking|using|by)\b/i.exec(q) ?? /(?:evaluate|find|compute)\s+(?:the\s+)?(?:double\s+)?(?:integral\s+)?(?:of\s+)?(.+?)\s+(?:over|on|by|using|taking)\b/i.exec(q);
    if (!m) return null;
    f = parseF(m[1].replace(/\s*d\s*x\s*d\s*y|\s*d\s*y\s*d\s*x/i, '').trim());
  }
  if (!f || !(xb > xa) || !(yb > ya)) return null;
  const hk = /\bh\s*=\s*k\s*=\s*(\d*\.?\d+)/i.exec(q), h1 = /\bh\s*=\s*(\d*\.?\d+)/i.exec(q), k1 = /\bk\s*=\s*(\d*\.?\d+)/i.exec(q);
  const h = hk ? Number(hk[1]) : h1 ? Number(h1[1]) : undefined, k = hk ? Number(hk[1]) : k1 ? Number(k1[1]) : undefined;
  if (!h || !k) return null;
  const n = Math.round((xb - xa) / h), m2 = Math.round((yb - ya) / k);
  if (n < 1 || m2 < 1 || n > 40 || m2 > 40) return null;
  const xs = Array.from({ length: n + 1 }, (_, i) => xa + i * h), ys = Array.from({ length: m2 + 1 }, (_, j) => ya + j * k);
  const F = ys.map((y) => xs.map((x) => E(f!, x, y)));
  if (F.some((r) => r.some((v) => !Number.isFinite(v)))) return null;
  const steps = [`We want $\\displaystyle\\iint ${T.tex(f)}\\,dx\\,dy$ over $x \\in [${g(xa)}, ${g(xb)}]$, $y \\in [${g(ya)}, ${g(yb)}]$. A double integral is done as one rule inside another: apply the rule along each row of the grid, then apply it to the row results.`,
    `With $h = ${g(h)}$ and $k = ${g(k)}$ there are ${n} strips in $x$ and ${m2} in $y$. The values of $f(x, y)$ on the grid are:`,
    arr(['y \\backslash x', ...xs.map((x) => g(Number(x.toFixed(6)))) ], ys.map((y, j) => [g(Number(y.toFixed(6))), ...F[j].map((v) => L(v))]))];
  const row = (w: number[], r: number[]) => r.reduce((s, v, i) => s + w[i] * v, 0);
  const results: string[] = [];
  const doRule = (kind: 'T' | 'S', label: string) => {
    if (kind === 'S' && (n % 2 || m2 % 2)) { steps.push(`Simpson's rule needs an even number of strips in each direction (here ${n} and ${m2}), so it cannot be used with these step sizes.`); return; }
    const wx = wRow(n, kind), wy = wRow(m2, kind), div = kind === 'T' ? 4 : 9;
    const sums = F.map((r) => row(wx, r)), total = row(wy, sums), val = (h * k * total) / div;
    steps.push(`${label}: the weights along $x$ are ${wx.join(', ')} and along $y$ are ${wy.join(', ')}. The weighted row sums are ${sums.map((s) => L(s)).join(', ')}, and the weighted total of those is ${L(total)}.`);
    steps.push(`$I \\approx \\dfrac{hk}{${div}} \\times ${L(total)} = \\dfrac{${g(h)} \\times ${g(k)}}{${div}} \\times ${L(total)} = ${L(val)}$.`);
    results.push(`${kind === 'T' ? 'trapezoidal' : 'Simpson'} = ${L(val)}`);
  };
  if (/trapez/i.test(q)) doRule('T', 'Trapezoidal rule');
  if (/simpson/i.test(q)) doRule('S', "Simpson's 1/3 rule");
  if (!results.length) return null;
  const N = 200, hx = (xb - xa) / N, hy = (yb - ya) / N;
  let s = 0;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) s += wRow(N, 'S')[i] * wRow(N, 'S')[j] * E(f, xa + i * hx, ya + j * hy);
  const ref = (hx * hy * s) / 9;
  if (Number.isFinite(ref)) steps.push(`For reference, a very fine grid gives $${g(ref, 7)}$.`);
  return done(results.join(', '), steps, results.join(',\\ '), 'The double integral is the volume under the surface; refining the grid moves the estimate toward the true value.');
}

/* ------------------------------ ODEs ------------------------------ */

function ode(q: string): SolveResult | null {
  const method = /runge|rk\s*-?4|rk4/i.test(q) ? 'rk4' : /heun|modified euler|improved euler|euler.?cauchy|predictor/i.test(q) ? 'heun' : /mid-?point|rk\s*-?2/i.test(q) ? 'mid' : /euler/i.test(q) ? 'euler' : null;
  if (!method || !/d\s*y\s*\/\s*d\s*[xt]|y\s*'/i.test(q)) return null;
  const stopAt = "(?=,|;|\\s+with\\b|\\s+given|\\s+where|\\s+subject|\\s+and\\s+y\\s*\\(|\\s+y\\s*\\(|\\s+using|\\s+taking|\\s+find|\\s+h\\s*=|$)";
  const fm = new RegExp(`d\\s*y\\s*\\/\\s*d\\s*([xt])\\s*=\\s*(.+?)${stopAt}`, 'i').exec(q) ?? new RegExp(`y\\s*'\\s*=\\s*(.+?)${stopAt}`, 'i').exec(q);
  if (!fm) return null;
  let ftext = fm[fm.length - 1];
  if (fm.length === 3 && fm[1].toLowerCase() === 't') ftext = ftext.replace(/\bt\b/gi, 'x');
  const f = parseF(ftext);
  if (!f) return null;
  const ic = new RegExp(`y\\s*\\(\\s*${NUM}\\s*\\)\\s*=\\s*${NUM}`, 'i').exec(q);
  if (!ic) return null;
  const x0 = Number(ic[1]), y0 = Number(ic[2]);
  const hm = /\b(?:h|step(?:\s*(?:size|length))?)\s*(?:=|of|is)?\s*(\d*\.?\d+)/i.exec(q);
  if (!hm) return null;
  const h = Number(hm[1]);
  const targets = [...q.matchAll(new RegExp(`y\\s*\\(\\s*${NUM}\\s*\\)(?!\\s*=)`, 'gi'))].map((m) => Number(m[1]));
  const at = /(?:at|up to|until|to|for)\s*[xt]\s*=\s*(\d*\.?\d+)/i.exec(q), nst = /(\d+)\s*steps?/i.exec(q);
  const target = targets.length ? targets[targets.length - 1] : at ? Number(at[1]) : nst ? x0 + Number(nst[1]) * h : undefined;
  if (target === undefined || !(target > x0) || h <= 0) return null;
  const n = Math.round((target - x0) / h);
  if (n < 1 || n > 40 || Math.abs(x0 + n * h - target) > 1e-9 * Math.max(1, Math.abs(target))) return null;
  const step = (x: number, y: number): { next: number; ks: number[] } => {
    if (method === 'euler') { const k1 = E(f, x, y); return { next: y + h * k1, ks: [k1] }; }
    if (method === 'heun') { const k1 = E(f, x, y), k2 = E(f, x + h, y + h * k1); return { next: y + (h / 2) * (k1 + k2), ks: [k1, k2] }; }
    if (method === 'mid') { const k1 = E(f, x, y), k2 = E(f, x + h / 2, y + (h / 2) * k1); return { next: y + h * k2, ks: [k1, k2] }; }
    const k1 = E(f, x, y), k2 = E(f, x + h / 2, y + (h / 2) * k1), k3 = E(f, x + h / 2, y + (h / 2) * k2), k4 = E(f, x + h, y + h * k3);
    return { next: y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4), ks: [k1, k2, k3, k4] };
  };
  const rows: string[][] = [];
  let x = x0, y = y0;
  for (let i = 0; i < n; i++) { const s = step(x, y); if (!Number.isFinite(s.next)) return null; rows.push([String(i), L(x, 4), L(y), ...s.ks.map((k) => L(k)), L(s.next)]); x = x0 + (i + 1) * h; y = s.next; }
  const kHead = method === 'euler' ? ['f(x_n, y_n)'] : method === 'rk4' ? ['k_1', 'k_2', 'k_3', 'k_4'] : ['k_1', 'k_2'];
  const name = { euler: "Euler's method", heun: 'the modified Euler (Heun) method', mid: 'the midpoint (second-order Runge–Kutta) method', rk4: 'the fourth-order Runge–Kutta method' }[method];
  const formula = { euler: 'y_{n+1} = y_n + h\\,f(x_n, y_n)', heun: 'k_1 = f(x_n, y_n),\\ k_2 = f(x_n + h, y_n + hk_1),\\ y_{n+1} = y_n + \\tfrac{h}{2}(k_1 + k_2)', mid: 'k_1 = f(x_n, y_n),\\ k_2 = f(x_n + \\tfrac h2, y_n + \\tfrac h2 k_1),\\ y_{n+1} = y_n + h k_2', rk4: 'k_1 = f(x_n, y_n),\\ k_2 = f(x_n + \\tfrac h2, y_n + \\tfrac h2 k_1),\\ k_3 = f(x_n + \\tfrac h2, y_n + \\tfrac h2 k_2),\\ k_4 = f(x_n + h, y_n + hk_3),\\ y_{n+1} = y_n + \\tfrac{h}{6}(k_1 + 2k_2 + 2k_3 + k_4)' }[method];
  const steps = [`We solve $\\dfrac{dy}{dx} = ${T.tex(f)}$ with $y(${g(x0)}) = ${g(y0)}$ using ${name} with step $h = ${g(h)}$, which takes ${n} step${n > 1 ? 's' : ''} to reach $x = ${g(target)}$.`,
    `The method advances the solution one step at a time: $${formula}$.`,
    arr(['n', 'x_n', 'y_n', ...kHead, 'y_{n+1}'], rows)];
  let yr = y0, xr = x0;
  const hr = h / 64;
  for (let i = 0; i < n * 64; i++) { const k1 = E(f, xr, yr), k2 = E(f, xr + hr / 2, yr + (hr / 2) * k1), k3 = E(f, xr + hr / 2, yr + (hr / 2) * k2), k4 = E(f, xr + hr, yr + hr * k3); yr += (hr / 6) * (k1 + 2 * k2 + 2 * k3 + k4); xr += hr; }
  if (Number.isFinite(yr)) steps.push(`For reference, solving the same equation with a very small step gives $y(${g(target)}) \\approx ${L(yr)}$, so the error here is ${g(Math.abs(y - yr), 3)}.`);
  return done(`y(${g(target)}) \u2248 ${L(y)}`, steps, `y(${g(target)}) \\approx ${L(y)}`, method === 'euler' ? "Euler's method follows the tangent line at each step, so its error grows with the step size." : 'Using slopes from several points inside each step cancels most of the error that plain Euler makes.');
}

/* ------------------------------ linear systems ------------------------------ */

/** Reads "2x - 3y" style terms from the start of a string; stops at the first thing that is not a term. */
function sideTerms(str: string): { coef: Record<string, number>; constant: number; used: number } {
  const coef: Record<string, number> = {};
  let constant = 0, pos = 0, any = false;
  const re = /\s*([-+]?)\s*(\d+\.?\d*|\.\d+)?\s*\*?\s*([a-z]\d?)?(?![A-Za-z0-9])/y;
  for (;;) {
    re.lastIndex = pos;
    const m = re.exec(str);
    if (!m || m[0].trim() === '' || (!m[2] && !m[3])) break;
    if (any && !m[1]) break; // two terms must be joined by + or -
    const sign = m[1] === '-' ? -1 : 1, c = m[2] ? Number(m[2]) : 1;
    if (m[3]) coef[m[3]] = (coef[m[3]] ?? 0) + sign * c; else constant += sign * c;
    pos = re.lastIndex; any = true;
  }
  return { coef, constant, used: pos };
}
function readSystem(q: string): { A: number[][]; b: number[]; vars: string[] } | null {
  const parts = q.split(/[;\n]|,(?=\s*[-+]?\s*\d*\.?\d*\s*[a-z]\d?\s*[-+=])|\s+and\s+(?=[-+]?\s*\d*\.?\d*\s*[a-z]\d?\s*[-+=])/i).map((t) => t.trim()).filter((t) => t.includes('='));
  if (parts.length < 2 || parts.length > 5) return null;
  const rows: { coef: Record<string, number>; c: number }[] = [];
  const vars: string[] = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    const lhs = part.slice(0, eq), rhs = part.slice(eq + 1);
    let left: ReturnType<typeof sideTerms> | null = null;
    for (let i = 0; i < lhs.length && !left; i++) {
      if (i > 0 && /[A-Za-z0-9]/.test(lhs[i - 1]) && /[A-Za-z0-9]/.test(lhs[i])) continue;
      const sub = lhs.slice(i), t = sideTerms(sub);
      if (t.used > 0 && sub.slice(t.used).trim() === '' && Object.keys(t.coef).length) left = t;
    }
    const right = sideTerms(rhs);
    if (!left || !right.used) return null;
    const coef: Record<string, number> = { ...left.coef };
    for (const [v, c] of Object.entries(right.coef)) coef[v] = (coef[v] ?? 0) - c;
    for (const v of Object.keys(coef)) if (!vars.includes(v)) vars.push(v);
    rows.push({ coef, c: right.constant - left.constant });
  }
  if (vars.length !== rows.length) return null;
  vars.sort();
  return { A: rows.map((r) => vars.map((v) => r.coef[v] ?? 0)), b: rows.map((r) => r.c), vars };
}

function linearSystem(q: string): SolveResult | null {
  const method = /gauss.?jordan/i.test(q) ? 'gj' : /seidel/i.test(q) ? 'gs' : /jacobi/i.test(q) ? 'jac' : /gauss|elimination/i.test(q) ? 'ge' : null;
  if (!method) return null;
  const sys = readSystem(q);
  if (!sys) return null;
  const n = sys.vars.length, vars = sys.vars;
  let A = sys.A.map((r) => [...r]), b = [...sys.b];
  const P = (v: number) => g(Number(v.toPrecision(8)), 6);
  const eqTex = (i: number) => `${A[i].map((c, j) => (c === 0 ? '' : `${c < 0 ? '-' : (A[i].slice(0, j).some((v) => v !== 0) ? '+' : '')}${Math.abs(c) === 1 ? '' : g(Math.abs(c))}${vars[j]}`)).join('')} = ${g(b[i])}`;
  const steps = [`The system is $${A.map((_, i) => eqTex(i)).join(',\\ ')}$. In matrix form $A\\mathbf{x} = \\mathbf{b}$ with $A = ${mat(A)}$ and $\\mathbf{b} = ${mat(b.map((v) => [v]))}$.`];

  if (method === 'ge' || method === 'gj') {
    const M = A.map((r, i) => [...r, b[i]]);
    steps.push(`Gaussian elimination turns the system into one that can be solved from the bottom up. We work with the augmented matrix $[A \\mid \\mathbf{b}] = ${mat(M)}$.`);
    for (let c = 0; c < n; c++) {
      if (Math.abs(M[c][c]) < 1e-12) { const p = M.findIndex((r, i) => i > c && Math.abs(r[c]) > 1e-12); if (p < 0) return null; [M[c], M[p]] = [M[p], M[c]]; steps.push(`The pivot in column ${c + 1} is zero, so we swap rows ${c + 1} and ${p + 1}.`); }
      const piv = M[c][c];
      if (method === 'gj' && piv !== 1) { M[c] = M[c].map((v) => v / piv); steps.push(`Divide row ${c + 1} by the pivot ${P(piv)} so the pivot becomes 1: $${mat(M)}$.`); }
      for (let r = method === 'gj' ? 0 : c + 1; r < n; r++) {
        if (r === c) continue;
        const mult = M[r][c] / M[c][c];
        if (Math.abs(mult) < 1e-15) continue;
        M[r] = M[r].map((v, j) => v - mult * M[c][j]);
        M[r][c] = 0;
        steps.push(`Clear column ${c + 1} in row ${r + 1} with the multiplier $m = ${P(mult)}$: $R_${r + 1} \\leftarrow R_${r + 1} - (${P(mult)})R_${c + 1}$, giving $${mat(M)}$.`);
      }
    }
    const x = new Array<number>(n).fill(0);
    if (method === 'ge') {
      steps.push('Back substitution: solve the last equation first, then substitute upward.');
      for (let i = n - 1; i >= 0; i--) {
        let s = M[i][n];
        for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
        x[i] = s / M[i][i];
        steps.push(`$${vars[i]} = \\dfrac{${P(M[i][n])}${M[i].slice(i + 1, n).map((v, kk) => (Math.abs(v) < 1e-15 ? '' : ` ${v > 0 ? '-' : '+'} ${P(Math.abs(v))}(${P(x[i + 1 + kk])})`)).join('')}}{${P(M[i][i])}} = ${P(x[i])}$.`);
      }
    } else for (let i = 0; i < n; i++) x[i] = M[i][n];
    const resid = A.map((r, i) => r.reduce((s, v, j) => s + v * x[j], 0) - b[i]);
    steps.push(`Check by substituting back: the residuals are ${resid.map((v) => g(Number(v.toPrecision(2)))).join(', ')}, which are zero to rounding.`);
    return done(vars.map((v, i) => `${v} = ${P(x[i])}`).join(', '), steps, vars.map((v, i) => `${v} = ${P(x[i])}`).join(',\\ '), 'The solution satisfies every equation of the system at the same time.');
  }

  // iterative: Gauss–Seidel and Jacobi
  const dominant = (M: number[][]) => M.every((r, i) => Math.abs(r[i]) >= r.reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0));
  if (!dominant(A)) {
    const perm: number[] = [], used = new Set<number>();
    for (let i = 0; i < n; i++) { const j = A.findIndex((r, kk) => !used.has(kk) && Math.abs(r[i]) >= r.reduce((s, v, c) => (c === i ? s : s + Math.abs(v)), 0)); if (j < 0) { perm.length = 0; break; } perm.push(j); used.add(j); }
    if (perm.length === n) { A = perm.map((i) => A[i]); b = perm.map((i) => b[i]); steps.push(`The equations are not diagonally dominant as written, so we reorder them so each diagonal coefficient is the largest in its row, which makes the iteration converge: $${A.map((_, i) => eqTex(i)).join(',\\ ')}$.`); }
    else steps.push('This system is not diagonally dominant and cannot be reordered to be, so the iteration is not guaranteed to converge.');
  } else steps.push('The coefficient matrix is diagonally dominant (each diagonal entry is at least the sum of the others in its row), so the iteration is guaranteed to converge.');
  const sweeps = /(\d+)\s*iterations?/i.exec(q), dp = dpOf(q);
  const maxIt = sweeps ? Number(sweeps[1]) : 50, tol = dp ? 0.5 * 10 ** -dp : 5e-7;
  const x0m = /x\s*0?\s*=\s*\(?\s*(-?\d*\.?\d+(?:\s*,\s*-?\d*\.?\d+)*)\s*\)?/i.exec(q);
  let x = new Array<number>(n).fill(0);
  if (x0m) { const v = x0m[1].split(',').map(Number); if (v.length === n) x = v; }
  steps.push(`Rearrange each equation for its own unknown: ${vars.map((v, i) => `$${v} = \\dfrac{${g(b[i])}${A[i].map((c, j) => (j === i || c === 0 ? '' : ` ${c < 0 ? '+' : '-'} ${g(Math.abs(c))}${vars[j]}`)).join('')}}{${g(A[i][i])}}$`).join(', ')}. ${method === 'gs' ? 'Gauss–Seidel uses each new value immediately in the equations below it.' : 'Jacobi uses only the values from the previous iteration for every equation.'} The starting guess is $${vars.map((v, i) => `${v}_0 = ${g(x[i])}`).join(',\\ ')}$.`);
  const rows: string[][] = [['0', ...x.map((v) => L(v)), '-']];
  let it = 0, ok = false;
  for (; it < maxIt; it++) {
    const prev = [...x], src = method === 'gs' ? x : prev;
    for (let i = 0; i < n; i++) { let s = b[i]; for (let j = 0; j < n; j++) if (j !== i) s -= A[i][j] * src[j]; x[i] = s / A[i][i]; }
    const diff = Math.max(...x.map((v, i) => Math.abs(v - prev[i])));
    rows.push([String(it + 1), ...x.map((v) => L(v)), g(Number(diff.toPrecision(3)))]);
    if (!Number.isFinite(diff) || diff > 1e12) return null;
    if (!sweeps && diff < tol) { ok = true; it++; break; }
  }
  steps.push(arr(['k', ...vars.map((v) => `${v}^{(k)}`), '\\max|\\Delta|'], rows));
  steps.push(sweeps ? `After the ${it} requested iteration${it > 1 ? 's' : ''} the estimate is ${vars.map((v, i) => `$${v} \\approx ${L(x[i])}$`).join(', ')}.` : ok ? `The largest change fell below $${g(tol)}$ after ${it} iterations, so we stop.` : 'The iteration did not settle within 50 steps.');
  return done(vars.map((v, i) => `${v} \u2248 ${L(x[i], dp ?? 4)}`).join(', '), steps, vars.map((v, i) => `${v} \\approx ${L(x[i], dp ?? 4)}`).join(',\\ '), 'Each pass improves every unknown a little, and with a diagonally dominant system the errors shrink every time.');
}

/* ------------------------------ interpolation ------------------------------ */

function interpolation(q: string): SolveResult | null {
  if (!/lagrange|interpolat|divided difference|newton'?s?\s*(?:forward|backward|divided|interpolation)/i.test(q)) return null;
  if (/differentiat|derivative/i.test(q)) return null;
  const pairRe = new RegExp(`\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*\\)`, 'g');
  let pts = [...q.matchAll(pairRe)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  const dt = dataTable(q);
  if (!pts.length && dt) pts = dt.x.map((x, i) => [x, dt.y[i]] as [number, number]);
  if (pts.length < 2 || pts.length > 8 || new Set(pts.map((p) => p[0])).size !== pts.length) return null;
  const rest = q.replace(pairRe, ' ');
  const t = new RegExp(`(?:f|y|p)\\s*\\(\\s*${NUM}\\s*\\)(?!\\s*=)`, 'i').exec(rest) ?? new RegExp(`(?:at|for)\\s*x\\s*=\\s*${NUM}`, 'i').exec(rest);
  const target = t ? Number(t[1]) : undefined;
  if (target === undefined) return null;
  pts.sort((a, b) => a[0] - b[0]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), n = pts.length;
  const steps = [`We have ${n} data points ${pts.map((p) => `$(${g(p[0])}, ${g(p[1])})$`).join(', ')}, so there is exactly one polynomial of degree at most ${n - 1} through all of them. We want its value at $x = ${g(target)}$.`];
  let val: number;
  if (/lagrange/i.test(q)) {
    const ls = xs.map((xi, i) => xs.reduce((p, xj, j) => (j === i ? p : (p * (target - xj)) / (xi - xj)), 1));
    val = ls.reduce((s, l, i) => s + l * ys[i], 0);
    steps.push(`Lagrange's form builds the polynomial from basis polynomials $L_i(x) = \\prod_{j \\ne i} \\dfrac{x - x_j}{x_i - x_j}$, each equal to 1 at its own point and 0 at the others: $P(x) = \\sum y_i L_i(x)$.`);
    ls.forEach((l, i) => steps.push(`$L_${i}(${g(target)}) = ${xs.map((xj, j) => (j === i ? '' : `\\dfrac{${g(target)} - ${g(xj)}}{${g(xs[i])} - ${g(xj)}}`)).filter(Boolean).join(' \\cdot ')} = ${g(Number(l.toPrecision(8)), 6)}$.`));
    steps.push(`$P(${g(target)}) = ${ls.map((l, i) => `(${g(Number(l.toPrecision(6)), 6)})(${g(ys[i])})`).join(' + ')} = ${L(val)}$.`);
  } else {
    const dd: number[][] = [ys];
    for (let kk = 1; kk < n; kk++) dd.push(dd[kk - 1].slice(1).map((v, i) => (v - dd[kk - 1][i]) / (xs[i + kk] - xs[i])));
    steps.push(`Newton's divided-difference form adds one point at a time: $P(x) = f[x_0] + f[x_0, x_1](x - x_0) + f[x_0, x_1, x_2](x - x_0)(x - x_1) + \\dots$ The divided differences are:`);
    steps.push(arr(['x_i', 'f[x_i]', ...Array.from({ length: n - 1 }, (_, kk) => `\\text{order } ${kk + 1}`)], xs.map((x, i) => [g(x), ...dd.map((col) => (col[i] === undefined ? '' : g(Number(col[i].toPrecision(8)), 6)))])));
    let term = 1;
    val = 0;
    const parts: string[] = [];
    for (let kk = 0; kk < n; kk++) { val += dd[kk][0] * term; parts.push(`${g(Number(dd[kk][0].toPrecision(8)), 6)}${kk ? `\\cdot ${Number(term.toPrecision(8))}` : ''}`); term *= target - xs[kk]; }
    steps.push(`Substituting $x = ${g(target)}$: $P(${g(target)}) = ${parts.join(' + ')} = ${L(val)}$.`);
  }
  steps.push(target < xs[0] || target > xs[n - 1] ? 'The point lies outside the data, so this is extrapolation and less reliable.' : 'The point lies inside the range of the data, so this is interpolation.');
  return done(`f(${g(target)}) \u2248 ${L(val, 5)}`, steps, `f(${g(target)}) \\approx ${L(val, 5)}`, 'Both Lagrange and Newton build the same polynomial; they only differ in how it is written.');
}

/* ------------------------------ numerical differentiation ------------------------------ */

function differentiation(q: string): SolveResult | null {
  if (!/numerical(?:ly)?\s*(?:differentiat|derivative)|(?:forward|backward|central)\s*difference|finite difference|estimate\s*(?:the\s*)?(?:first\s*)?derivative|estimate\s*f\s*'/i.test(q)) return null;
  const at = /f\s*'\s*\(\s*(-?\d*\.?\d+)\s*\)|(?:derivative|slope)\s*(?:at|of f at)\s*(?:x\s*=\s*)?(-?\d*\.?\d+)|(?:at|where)\s*x\s*=\s*(-?\d*\.?\d+)/i.exec(q);
  const x0 = at ? Number(at[1] ?? at[2] ?? at[3]) : undefined;
  if (x0 === undefined) return null;
  const pts: Record<string, number> = {};
  for (const m of q.matchAll(new RegExp(`f\\s*\\(\\s*${NUM}\\s*\\)\\s*=\\s*${NUM}`, 'g'))) pts[String(Number(m[1]))] = Number(m[2]);
  const hm = /\bh\s*=\s*(\d*\.?\d+)/i.exec(q);
  const fm = /f\s*\(\s*x\s*\)\s*=\s*(.+?)(?=,|;|\s+at\b|\s+with\b|\s+using|\s+and\b|\s+find|\s+estimate|\s+h\s*=|$)/i.exec(q);
  let val: (x: number) => number | undefined, h: number, fexpr: Node | null = null;
  if (fm && !Object.keys(pts).length) {
    fexpr = parseF(fm[1]);
    if (!fexpr || !hm) return null;
    h = Number(hm[1]);
    const fe = fexpr;
    val = (x) => E(fe, x);
  } else {
    const xsK = Object.keys(pts).map(Number).sort((a, b) => a - b);
    if (xsK.length < 2) return null;
    val = (x) => pts[String(Number(x.toFixed(9)))];
    const lo = xsK.filter((v) => v < x0).pop(), hi = xsK.find((v) => v > x0);
    h = hm ? Number(hm[1]) : lo !== undefined && hi !== undefined && Math.abs(x0 - lo - (hi - x0)) < 1e-9 ? hi - x0 : Math.abs(xsK[1] - xsK[0]);
    if (!h) return null;
  }
  const kind = /backward/i.test(q) ? 'b' : /forward/i.test(q) ? 'f' : 'c';
  const A = val(x0 + h), B = val(x0 - h), C = val(x0);
  const steps = [`The derivative is the slope of the curve, and numerical differentiation estimates it from nearby function values using a small step $h = ${g(h)}$.`];
  let d1: number | undefined;
  if (kind === 'f' && A !== undefined && C !== undefined) { d1 = (A - C) / h; steps.push(`Forward difference: $f'(x_0) \\approx \\dfrac{f(x_0 + h) - f(x_0)}{h} = \\dfrac{${g(A)} - ${g(C)}}{${g(h)}} = ${L(d1)}$.`); }
  else if (kind === 'b' && B !== undefined && C !== undefined) { d1 = (C - B) / h; steps.push(`Backward difference: $f'(x_0) \\approx \\dfrac{f(x_0) - f(x_0 - h)}{h} = \\dfrac{${g(C)} - ${g(B)}}{${g(h)}} = ${L(d1)}$.`); }
  else if (kind === 'c' && A !== undefined && B !== undefined) { d1 = (A - B) / (2 * h); steps.push(`Central difference: $f'(x_0) \\approx \\dfrac{f(x_0 + h) - f(x_0 - h)}{2h} = \\dfrac{${g(A)} - ${g(B)}}{${g(2 * h)}} = ${L(d1)}$, which is more accurate than the one-sided versions because the errors on each side cancel.`); }
  if (d1 === undefined) return null;
  if (fexpr) { const ex = E(T.simp(T.d(fexpr)), x0); steps.push(`For reference, the exact derivative at $x = ${g(x0)}$ is $${g(ex, 7)}$, so the error is ${g(Math.abs(d1 - ex), 3)}.`); }
  return done(`f'(${g(x0)}) \u2248 ${L(d1, 5)}`, steps, `f'(${g(x0)}) \\approx ${L(d1, 5)}`, 'A smaller step reduces the truncation error, until rounding error takes over.');
}

/* ------------------------------ entry point ------------------------------ */

const ENGINES: ((q: string) => SolveResult | null)[] = [doubleIntegral, tableIntegral, singleIntegral, ode, linearSystem, interpolation, differentiation];

/** Questions that name a numerical method. Returns null otherwise, or when a number or the method's inputs are missing. */
export function solveNumerical(query: string): SolveResult | null {
  const q = prep(query);
  if (/raphson|bisection|secant|root/i.test(q) && !/integral|interpol|differenti/i.test(q)) return null;
  for (const engine of ENGINES) {
    try { const r = engine(q); if (r) return r; } catch { /* a reading problem must never break the pipeline */ }
  }
  return null;
}
