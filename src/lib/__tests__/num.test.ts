import { describe, expect, it } from 'vitest';
import { solveNumerical } from '../numSolve';

const ans = (q: string) => { const r = solveNumerical(q); expect(r, q).not.toBeNull(); return r!.answer; };

describe('integration', () => {
  it("Simpson's 1/3, h = 0.5", () => expect(ans("Use Simpson's rule with h = 0.5 to evaluate the integral of x^2 e^x from 0 to 3")).toContain('98.644186'));
  it('trapezoidal, h = 0.5', () => expect(ans('Use the trapezoidal rule with h = 0.5 to evaluate the integral of x^2 e^x from 0 to 3')).toContain('104.647995'));
  it('Romberg of order h^8 with the integral sign', () => expect(ans('Use Romberg integration of order h^8 to evaluate \u222B_0^3 x^2 e^x dx')).toContain('98.429315'));
  it('Romberg with an accuracy and the order', () => expect(ans('Use order h^8 Romberg integration to evaluate the integral of (2x + 3/x)^2 from 1 to 2 to an accuracy of 0.5%')).toContain('25.833351'));
  it('integral typed as "from a to b of f dx"', () => expect(ans("Evaluate by Simpson's rule with 6 intervals the integral from 0 to 3 of x^2 e^x dx")).toContain('98.644186'));
  it('tabulated data, Simpson and trapezoidal', () => {
    const a = ans("The data below is from a normal distribution. Use (i) Simpson's rule and (ii) the trapezoidal rule to integrate it. x: -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2 f(x): 0.05399, 0.12952, 0.24197, 0.35207, 0.39894, 0.35207, 0.24197, 0.12952, 0.05399");
    expect(a).toContain('0.954410');
  });
});

describe('table headings', () => {
  it('Romberg labels every column', () => {
    const r = solveNumerical('Use Romberg integration of order h^8 to evaluate \u222B_0^3 x^2 e^x dx')!;
    const table = r.steps.find((x) => String(x).includes('begin{array}')) as string;
    for (const col of ['h^{2}', 'h^{4}', 'h^{6}', 'h^{8}']) expect(table).toContain(col);
  });
});

describe('double integrals', () => {
  it('trapezoidal and Simpson, e^(x+y)', () => { const a = ans('Evaluate \u222B_0^1 \u222B_0^1 e^(x+y) dx dy using the trapezoidal and Simpson\'s rules with h = k = 0.5'); expect(a).toContain('3.076274'); expect(a).toContain('2.954484'); });
  it('over a rectangle', () => expect(ans('Evaluate the integral of 1/(x+y) over [1,2]x[1,2] by the trapezoidal rule with h = k = 0.25')).toContain('0.340668'));
});

describe('ordinary differential equations', () => {
  it("Euler's method", () => expect(ans("Use Euler's method with h = 0.1 to solve dy/dx = x + y, y(0) = 1 to find y(0.5)")).toContain('1.721020'));
  it('fourth-order Runge-Kutta', () => expect(ans('Use the fourth-order Runge-Kutta method with h = 0.2 for dy/dx = x + y, y(0) = 1 to find y(0.4)')).toContain('1.583636'));
  it('Heun and midpoint run', () => { expect(solveNumerical('Use the modified Euler method with h = 0.1 for dy/dx = x + y, y(0) = 1 to find y(0.2)')).not.toBeNull(); expect(solveNumerical('Use the midpoint method with h = 0.1 for dy/dx = x + y, y(0) = 1 to find y(0.2)')).not.toBeNull(); });
});

describe('linear systems', () => {
  it('Gauss elimination', () => { const a = ans('Solve the system by Gauss elimination: 2x + y + z = 5, x + 3y + 2z = 10, x + y + 4z = 15'); expect(a).toContain('x = 0.3125'); expect(a).toContain('y = 0.9375'); expect(a).toContain('z = 3.4375'); });
  it('Gauss-Jordan', () => expect(ans('Use Gauss-Jordan elimination to solve 2x + y + z = 5, x + 3y + 2z = 10, x + y + 4z = 15')).toContain('z = 3.4375'));
  it('Gauss-Seidel, three iterations', () => { const a = ans('Use the Gauss-Seidel method to solve 10x + y = 12, x + 10y = 21 with 3 iterations'); expect(a).toContain('x \u2248 1.0000'); expect(a).toContain('y \u2248 2.0000'); });
  it('Jacobi runs', () => expect(solveNumerical('Use the Jacobi method to solve 10x + y = 12, x + 10y = 21 to 4 decimal places')).not.toBeNull());
});

describe('interpolation and differentiation', () => {
  it('Lagrange', () => expect(ans('Use Lagrange interpolation through (0,1), (1,3), (2,2) to estimate f(1.5)')).toContain('2.87500'));
  it('Newton divided differences', () => expect(ans('Use Newton divided difference interpolation through (0,1), (1,3), (2,2) to find f(1.5)')).toContain('2.87500'));
  it('central difference from a table', () => expect(ans("Estimate f'(1) numerically using central differences with f(0.9) = 0.81 and f(1.1) = 1.21")).toContain('2.00000'));
  it('forward difference of a function', () => expect(ans("Estimate f'(1) for f(x) = x^3 using the forward difference with h = 0.1")).toContain('3.31000'));
});

describe('left to the other engines', () => {
  for (const q of ['Apply Newton-Raphson to 3x^2 - e^x = 0 with x0 = 3.5', 'Solve x^2 - 5x + 6 = 0', "Explain Simpson's rule", 'What is the Gauss law?', 'Find the Laplace transform of t e^{-2t}', 'Solve dy/dx = 2y with y(0) = 1', 'Find the determinant of [[1, 2], [3, 4]]', 'Solve the system 2x + y = 5, x - y = 1'])
    it(q, () => expect(solveNumerical(q)).toBeNull());
});
