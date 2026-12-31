// Determinant, inverse and eigenvalues of square matrices, with exact fractions.
import { done, roots } from './engSolve';
import type { SolveResult } from './supabase';

type F = [bigint, bigint];
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
const f = (n: bigint, d = 1n): F => { const g = gcd(n, d) * (d < 0n ? -1n : 1n); return [n / g, d / g]; };
const add = (a: F, b: F) => f(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const mul = (a: F, b: F) => f(a[0] * b[0], a[1] * b[1]);
const div = (a: F, b: F) => f(a[0] * b[1], a[1] * b[0]);
const neg = (a: F): F => [-a[0], a[1]];
const num = (a: F) => Number(a[0]) / Number(a[1]);
const tex = (a: F) => (a[1] === 1n ? `${a[0]}` : `${a[0] < 0n ? '-' : ''}\\tfrac{${a[0] < 0n ? -a[0] : a[0]}}{${a[1]}}`);
const str = (a: F) => (a[1] === 1n ? `${a[0]}` : `${a[0]}/${a[1]}`);
const mat = (m: F[][]) => `\\begin{bmatrix}${m.map((r) => r.map(tex).join(' & ')).join(' \\\\ ')}\\end{bmatrix}`;
const exact = (s: string): F => { const [i, d = ''] = s.split('.'); return f(BigInt(i + d), 10n ** BigInt(d.length)); };

export function parseMatrix(q: string): F[][] | null {
  const nested = /\[\s*(\[[^\]]*\](?:\s*[,;]?\s*\[[^\]]*\])+)\s*\]/.exec(q);
  const flat = /\[([^\[\]]*;[^\[\]]*)\]/.exec(q);
  const rows = nested ? [...nested[1].matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]) : flat ? flat[1].split(';') : null;
  if (!rows) return null;
  const cells = rows.map((r) => r.trim().replace(/\u2212/g, '-').split(/[\s,]+/));
  const n = cells.length;
  if (n < 2 || n > 6 || cells.some((r) => r.length !== n || r.some((c) => !/^-?\d+(\.\d+)?$/.test(c)))) return null;
  return cells.map((r) => r.map(exact));
}

/** Row reduction on [A | I]; returns the determinant and, when it exists, the inverse. */
function reduce(A: F[][]) {
  const n = A.length;
  const M = A.map((r, i) => [...r, ...A.map((_, j) => f(i === j ? 1n : 0n))]);
  let det: F = f(1n);
  const ops: string[] = [];
  for (let c = 0; c < n; c++) {
    const p = M.findIndex((r, i) => i >= c && r[c][0] !== 0n);
    if (p < 0) return { det: f(0n), inv: null, ops };
    if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; det = neg(det); ops.push(`Swap $R_${c + 1}$ and $R_${p + 1}$.`); }
    const pivot = M[c][c];
    det = mul(det, pivot);
    M[c] = M[c].map((x) => div(x, pivot));
    for (let i = 0; i < n; i++) {
      if (i === c || M[i][c][0] === 0n) continue;
      const k = M[i][c];
      M[i] = M[i].map((x, j) => add(x, neg(mul(k, M[c][j]))));
    }
    ops.push(`Column ${c + 1}: pivot $${tex(pivot)}$. Scale that row to 1, then clear the rest of the column.`);
  }
  return { det, inv: M.map((r) => r.slice(n)), ops };
}

/** Characteristic polynomial (Faddeev-LeVerrier), highest power first. */
function charPoly(A: F[][]): F[] {
  const n = A.length, c: F[] = [f(1n)];
  let M = A.map((r) => r.map(() => f(0n)));
  for (let k = 1; k <= n; k++) {
    const B = M.map((r, i) => r.map((x, j) => (i === j ? add(x, c[k - 1]) : x)));
    M = A.map((r) => B[0].map((_, j) => r.reduce((s, x, t) => add(s, mul(x, B[t][j])), f(0n))));
    c.push(div(neg(M.reduce((s, r, i) => add(s, r[i]), f(0n))), f(BigInt(k))));
  }
  return c;
}

const dec = (x: number) => String(Number((Math.abs(x) < 1e-9 ? 0 : x).toPrecision(8)));

/** Basis of the solutions of (A - λI)v = 0 for a rational eigenvalue, as whole numbers. */
function eigenvectors(A: F[][], l: F): bigint[][] {
  const M = A.map((r, i) => r.map((x, j) => (i === j ? add(x, neg(l)) : x)));
  const n = A.length, pivots: number[] = [];
  for (let c = 0, row = 0; c < n; c++) {
    const p = M.findIndex((r, i) => i >= row && r[c][0] !== 0n);
    if (p < 0) continue;
    [M[p], M[row]] = [M[row], M[p]];
    M[row] = M[row].map((x) => div(x, M[row][c]));
    for (let i = 0; i < n; i++) if (i !== row) { const k = M[i][c]; M[i] = M[i].map((x, j) => add(x, neg(mul(k, M[row][j])))); }
    pivots.push(c); row++;
  }
  return [...Array(n).keys()].filter((c) => !pivots.includes(c)).map((free) => {
    const v: F[] = Array.from({ length: n }, (_, i) => f(i === free ? 1n : 0n));
    pivots.forEach((c, row) => { v[c] = neg(M[row][free]); });
    const L = v.reduce((m, x) => (m / gcd(m, x[1])) * x[1], 1n);
    return v.map((x) => x[0] * (L / x[1]));
  });
}

export function solveLinearAlgebra(q: string): SolveResult | null {
  const wantDet = /\bdeterminant\b|\bdet\b/i.test(q), wantInv = /\binverse\b/i.test(q), wantVec = /\beigen\s*-?\s*vectors?\b/i.test(q);
  const wantEig = wantVec || /\beigen\s*-?\s*values?\b/i.test(q);
  if (!(wantDet || wantInv || wantEig)) return null;
  const A = parseMatrix(q);
  if (!A) return null;
  const steps = [`Given: $A = ${mat(A)}$`];
  const answers: string[] = [], boxed: string[] = [];
  if (wantDet || wantInv) {
    const { det, inv, ops } = reduce(A);
    if (A.length === 2) steps.push(`$\\det A = ad - bc = (${tex(A[0][0])})(${tex(A[1][1])}) - (${tex(A[0][1])})(${tex(A[1][0])}) = ${tex(det)}$`);
    else steps.push('Row-reduce $A$ (the determinant is the product of the pivots, with a sign change per row swap):', ...ops, `$\\det A = ${tex(det)}$`);
    if (wantDet) { answers.push(`det(A) = ${str(det)}`); boxed.push(`\\det A = ${tex(det)}`); }
    if (wantInv) {
      if (!inv) { answers.push('No inverse (det = 0)'); boxed.push('\\text{No inverse, since } \\det A = 0'); }
      else {
        steps.push('Applying the same row operations to the identity matrix gives $A^{-1}$.');
        answers.push(`A^-1 = [${inv.map((r) => r.map(str).join(' ')).join('; ')}]`);
        boxed.push(`A^{-1} = ${mat(inv)}`);
      }
    }
  }
  if (wantEig) {
    const c = charPoly(A), n = A.length;
    const poly = c.map((x, i) => (x[0] === 0n ? '' : `${x[0] < 0n ? '-' : i ? '+' : ''} ${i && x[0] * x[0] === x[1] * x[1] && i < n ? '' : tex(x[0] < 0n ? neg(x) : x)}${n - i > 1 ? `\\lambda^{${n - i}}` : n - i === 1 ? '\\lambda' : ''}`)).filter(Boolean).join(' ');
    const values = roots(c.map(num)).map(([re, im]) => (Math.abs(im) < 1e-7 ? dec(re) : `${dec(re)} ${im < 0 ? '-' : '+'} j${dec(Math.abs(im))}`));
    steps.push(`Characteristic equation, $\\det(\\lambda I - A) = 0$: $${poly} = 0$`, `Its roots are the eigenvalues: $\\lambda = ${values.join(',\\ ')}$`);
    answers.push(`λ = ${values.join(', ')}`);
    boxed.push(`\\lambda = ${values.join(',\\ ')}`);
    if (wantVec) {
      // exact eigenvectors need whole-number or fraction eigenvalues; otherwise leave the question to someone else
      const found = new Map<string, F>();
      for (const [re, im] of roots(c.map(num))) {
        if (Math.abs(im) > 1e-5) return null;
        let l: F | null = null;
        for (let d = 1; d <= 1000 && !l; d++) if (Math.abs(re * d - Math.round(re * d)) < 1e-5 * d) l = f(BigInt(Math.round(re * d)), BigInt(d));
        if (!l || c.reduce((s, x) => add(mul(s, l!), x), f(0n))[0] !== 0n) return null;
        found.set(str(l), l);
      }
      for (const [name, l] of found) {
        const vs = eigenvectors(A, l);
        steps.push(`For $\\lambda = ${tex(l)}$, solve $(A - \\lambda I)v = 0$: ${vs.map((v) => `$v = [${v.join(',\\ ')}]^T$`).join(', ')}`);
        answers.push(`λ=${name}: ${vs.map((v) => `v = [${v.join(', ')}]`).join(', ')}`);
        boxed.push(`\\lambda = ${tex(l)}: ${vs.map((v) => `[${v.join(',\\ ')}]^T`).join(',\\ ')}`);
      }
    }
  }
  return done(answers.join('; '), steps, boxed.join(',\\quad '), wantEig && !wantDet && !wantInv ? 'Check: the eigenvalues add up to the trace of A.' : 'Worked with exact fractions, so there is no rounding.');
}
