import { describe, expect, it } from 'vitest';
import { solveRoots } from '../rootSolve';

const PRE = 'For exercises without a specified accuracy, report the root to six decimal places and state your stopping criterion. Use radians in all trigonometric functions. Show f, f\u2032, the iteration formula, the starting value and an iteration table.: ';
const root = (q: string) => { const r = solveRoots(q); expect(r, q).not.toBeNull(); return r!; };

describe('root finding: the four exam questions as the app pastes them', () => {
  it('1. Newton-Raphson on 3x2 - ex = 0 from 3.5 (superscripts flattened)', () => {
    const r = root(PRE + 'Apply Newton\u2013Raphson to 3x2 \u2212ex = 0 with x0 = 3.5.');
    expect(r.answer).toBe('x = 3.733079');
    expect(r.steps.join(' ')).toContain('Stopping criterion');
  });
  it('1. same question typed with proper powers', () => expect(root('Apply Newton-Raphson to 3x^2 - e^x = 0 with x0 = 3.5').answer).toBe('x = 3.733079'));
  it('2. x log10 x = 1.2, four decimal places, domain', () => {
    const r = root(PRE + 'Solve x log10 x = 1.2, correct to four decimal places. State the domain and differentiate log10 x correctly.');
    expect(r.answer).toMatch(/^x = 2\.7\d{3}$/);
    expect(r.steps.join(' ')).toContain('Domain');
    expect(r.steps.join(' ')).toContain('\\ln 10');
  });
  it('3. 3x = cosx+1', () => expect(root(PRE + 'Find the real root of 3x = cosx+1.').answer).toBe('x = 0.607102'));
  it('4. x sin x + cos x = 0 near pi, three decimal places', () => expect(root(PRE + 'Find a root of x sin x + cos x = 0, correct to three decimal places, assuming the root is near x = \u03C0.').answer).toMatch(/^x = 2\.798$/));
});

describe('other methods and forms', () => {
  it('bisection with an interval', () => expect(root('Use the bisection method to solve x^3 - x - 2 = 0 in [1, 2] correct to 4 decimal places').answer).toBe('x = 1.5214'));
  it('secant method', () => expect(root('Use the secant method to solve cos x = x with x0 = 0 and x1 = 1, to 6 decimal places').answer).toBe('x = 0.739085'));
  it('several roots when no start is given', () => { const r = root('Find the real roots of 3x^2 = e^x correct to 3 decimal places'); expect(r.answer).toContain('-0.459'); expect(r.answer).toContain('0.910'); expect(r.answer).toContain('3.733'); });
  it('the headline is the last row of the table', () => {
    const r = root('Apply Newton-Raphson to x^2 - 2 = 0 with x0 = 1');
    expect(r.answer).toBe('x = 1.414214');
  });
});

describe('questions this engine must leave alone', () => {
  for (const q of ['Solve x^2 - 5x + 6 = 0', 'Find the Thevenin equivalent of this circuit with R1 = 4 ohm', 'Explain the Newton-Raphson method', 'What is the root mean square value of a sine wave?', 'Solve the equation 2x + 3 = 7'])
    it(q, () => expect(solveRoots(q)).toBeNull());
});

import { _internals as T } from '../rootSolve';
import { texSafe } from '../texSafe';

describe('symbolic derivatives agree with numerical ones', () => {
  const exprs = ['3x^2 - e^x', 'x log10 x - 1.2', 'x sin x + cos x', '3x - cos x - 1', 'x^3 - x - 2', 'e^(-x) - x', 'ln(x) + x^2', 'sqrt(x) - 1/x', 'x^x - 2', 'sin(3x) - x/2', '2^x - 5x', 'tan x - 2x', 'x e^x - 2'];
  for (const text of exprs) it(text, () => {
    const f = T.simp(T.parseExpr(text)!), df = T.simp(T.d(f));
    for (const x of [0.7, 1.3, 2.2]) {
      const h = 1e-6, numeric = (T.ev(f, x + h) - T.ev(f, x - h)) / (2 * h);
      expect(T.ev(df, x)).toBeCloseTo(numeric, 4);
    }
  });
  it('writes 3x^2 as 6x, not 32x', () => { const t = T.tex(T.simp(T.d(T.simp(T.parseExpr('3x^2 - e^x')!)))); expect(t).toContain('6'); expect(t).not.toContain('32'); });
});

describe('scientific notation inside formulas', () => {
  it('rewrites 5e-7 in maths only', () => expect(texSafe('tolerance $|x| < 5e-7$ and the text 5e-7 stays, $$f = 1.5e+5$$')).toBe('tolerance $|x| < 5 \\times 10^{-7}$ and the text 5e-7 stays, $$f = 1.5 \\times 10^{5}$$'));
  it('leaves e^x alone', () => expect(texSafe('$3e^{x} - 2e$')).toBe('$3e^{x} - 2e$'));
});
