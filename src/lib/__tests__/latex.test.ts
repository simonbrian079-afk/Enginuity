import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { solvePhysics } from '../physSolve';
import { solveRoots } from '../rootSolve';
import { solveNumerical } from '../numSolve';

// every formula an exact engine writes must render, or the student sees raw code
function formulas(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g)) out.push(m[1] ?? m[2]);
  return out;
}
const QUESTIONS = [
  'Apply Newton-Raphson to 3x^2 - e^x = 0 with x0 = 3.5', 'Use the bisection method to solve x^3 - x - 2 = 0 in [1, 2] correct to 4 decimal places',
  'Use the secant method to solve cos x = x with x0 = 0 and x1 = 1, to 6 decimal places', 'Solve x log10 x = 1.2, correct to four decimal places',
  'Find the mean, median and standard deviation of 4, 8, 15, 16, 23, 42', 'A binomial experiment has n = 10 and p = 0.5. Find the probability of at least 8 successes',
  'Heights are normally distributed with mean = 170 and standard deviation = 10. Find P(X > 185)', 'A car travelling at 20 m/s brakes with a deceleration of 4 m/s². Find the stopping distance',
  'A ball is kicked at 20 m/s at an angle of 30°. Find the range', 'Water flows at 2 m/s in a pipe of diameter 50 mm with viscosity 0.001 Pa·s. Find the Reynolds number',
  'A steel rod of diameter 10 mm and length 2 m carries a tensile force of 20 kN. Young\'s modulus is 200 GPa. Find the elongation',
  'A boiler of diameter 2 m and wall thickness 20 mm has an internal pressure of 1.5 MPa. Find the hoop stress', 'A Carnot engine has a source at 500 °C and a sink at 20 °C and absorbs 1000 J of heat. Find the work output',
  "Use Simpson's rule with h = 0.5 to evaluate the integral of x^2 e^x from 0 to 3", 'Use Romberg integration of order h^8 to evaluate \u222B_0^3 x^2 e^x dx',
  'Evaluate \u222B_0^1 \u222B_0^1 e^(x+y) dx dy using the trapezoidal and Simpson\'s rules with h = k = 0.5', "Use Euler's method with h = 0.1 to solve dy/dx = x + y, y(0) = 1 to find y(0.5)",
  'Use the fourth-order Runge-Kutta method with h = 0.2 for dy/dx = x + y, y(0) = 1 to find y(0.4)', 'Solve the system by Gauss elimination: 2x + y + z = 5, x + 3y + 2z = 10, x + y + 4z = 15',
  'Use the Gauss-Seidel method to solve 10x + y = 12, x + 10y = 21 with 3 iterations', 'Use Lagrange interpolation through (0,1), (1,3), (2,2) to estimate f(1.5)', 'Use Newton divided difference interpolation through (0,1), (1,3), (2,2) to find f(1.5)',
  "Estimate f'(1) for f(x) = x^3 using the forward difference with h = 0.1",
];
describe('LaTeX renders', () => {
  for (const q of QUESTIONS) it(q.slice(0, 60), () => {
    const r = solveRoots(q) ?? solveNumerical(q) ?? solvePhysics(q);
    expect(r, q).not.toBeNull();
    const all = [...r!.steps, r!.interpretation ?? '', r!.formula ?? '', r!.insight ?? ''].flatMap((s) => formulas(String(s)));
    expect(all.length).toBeGreaterThan(0);
    for (const f of all) expect(() => katex.renderToString(f, { throwOnError: true, strict: 'ignore' }), f).not.toThrow();
  });
});
