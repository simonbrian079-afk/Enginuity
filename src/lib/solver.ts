
// src/lib/solver.ts
//
// The local (free, instant) solver. It only answers forms it can solve exactly.
// Anything else returns an "Unsolved" result, which pipeline.ts hands to the AI.
// Theory questions are no longer answered here: the AI tutor handles them.

import type { CircuitModel } from './circuitModel';
import { buildCircuitModel } from './circuitModel';
import type { SolveResult, GraphData } from './supabase';
import { analyzeCircuitGraph } from './circuitAnalysis';

// ═══════════════════════════════════════════════════════════════════════════════
//  SHARED HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function rcGraph(R: number, C: number, V0: number, type: 'charging' | 'discharging'): GraphData {
  const tau = R * C;
  const tMax = 5 * tau;
  const steps = 80;
  const data = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * tMax;
    const value = type === 'charging'
      ? V0 * (1 - Math.exp(-t / tau))
      : V0 * Math.exp(-t / tau);
    return { t: parseFloat(t.toFixed(6)), value: parseFloat(value.toFixed(4)) };
  });
  return {
    type: 'rc_charging',
    label: type === 'charging' ? 'RC Charging Curve' : 'RC Discharging Curve',
    data,
    xLabel: 'Time (s)',
    yLabel: 'Voltage (V)',
    unit: 'V',
  };
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e6 || a < 0.001) return n.toExponential(2);
  if (Number.isInteger(n) || Math.abs(n - Math.round(n)) < 1e-9) return Math.round(n).toString();
  return parseFloat(n.toPrecision(4)).toString();
}

// Every dead end returns this, so the pipeline can hand the question to the AI.
const UNSOLVED = 'Unsolved';

function unsolved(message = 'This form is outside what the local solver can do reliably.'): SolveResult {
  return {
    answer: message,
    interpretation: '',
    formula: '',
    steps: [],
    insight: '',
    circuit_type: UNSOLVED,
  };
}

/** True when the local solver gave up and the AI should answer instead. */
export function isUnsolved(s: SolveResult): boolean {
  return s.circuit_type === UNSOLVED || s.circuit_type === 'Unknown';
}

// ═══════════════════════════════════════════════════════════════════════════════
//  ENGINEERING MATHEMATICS SOLVER
//  Only exact, anchored forms: ODEs, calculus, matrices, simultaneous equations,
//  and basic Laplace/Fourier pairs. Anything else is left to the AI.
// ═══════════════════════════════════════════════════════════════════════════════

type MathSolution = SolveResult;

function mathResult(
  answer: string,
  interpretation: string,
  formula: string,
  steps: string[],
  insight: string,
  circuitType = 'Engineering Mathematics'
): MathSolution {
  return { answer, interpretation, formula, steps, insight, circuit_type: circuitType };
}

function cleanMathInput(query: string): string {
  return query
    .replace(/[−–—]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove common instruction words before matching exact ODE templates. */
function normalizeODEPrompt(query: string): string {
  return cleanMathInput(query)
    .replace(/^(?:please\s+)?(?:solve|find|determine|calculate)\s+/i, '')
    .replace(/^(?:the\s+)?(?:(?:first|second)[-\s]?order\s+)?differential equation\s+/i, '')
    .replace(/^ode\s*[:,]?\s*/i, '');
}

/** "", "+" -> 1, "-" -> -1, otherwise the number. */
function coef(raw: string | undefined): number {
  if (raw === undefined || raw === '' || raw === '+') return 1;
  if (raw === '-') return -1;
  const v = parseFloat(raw);
  return Number.isFinite(v) ? v : 1;
}

/** The independent variable of an ODE: t when the problem says dt or t, x when it says dx or x. */
function odeVar(q: string): 't' | 'x' {
  if (/dy\/dt|d2y\/dt2|\bt\b/i.test(q)) return 't';
  if (/dy\/dx|d2y\/dx2|\bx\b/i.test(q)) return 'x';
  return 't';
}

/** Exponent text such as "-2t", "t" or "0". */
function expArg(k: number, v: string): string {
  if (Math.abs(k) < 1e-12) return '0';
  const mag = Math.abs(k);
  return `${k < 0 ? '-' : ''}${Math.abs(mag - 1) < 1e-12 ? '' : fmtNum(mag)}${v}`;
}

function signedTerm(value: number, variable: string): string {
  if (Math.abs(value) < 1e-12) return '';
  const sign = value < 0 ? '-' : '+';
  const mag = Math.abs(value);
  if (!variable) return ` ${sign} ${fmtNum(mag)}`;
  const c = Math.abs(mag - 1) < 1e-12 ? '' : fmtNum(mag);
  return ` ${sign} ${c}${variable}`;
}

function term(value: number, variable: string): string {
  if (Math.abs(value) < 1e-12) return '';
  const mag = Math.abs(value);
  const c = variable && Math.abs(mag - 1) < 1e-12 ? '' : fmtNum(mag);
  return `${c}${variable}`;
}

function sumTerms(items: Array<{ value: number; variable: string }>): string {
  const parts: string[] = [];
  for (const item of items) {
    if (Math.abs(item.value) < 1e-12) continue;
    const body = term(item.value, item.variable);
    if (parts.length === 0) {
      parts.push(item.value < 0 ? `-${body}` : body);
    } else {
      parts.push(`${item.value < 0 ? '-' : '+'} ${body}`);
    }
  }
  return parts.join(' ') || '0';
}

/** c·x^p written cleanly, e.g. powTerm(3, 2) = "3x^2", powTerm(1, 1) = "x". */
function powTerm(c: number, p: number): string {
  const variable = p === 0 ? '' : p === 1 ? 'x' : p < 0 ? `x^(${fmtNum(p)})` : `x^${fmtNum(p)}`;
  return sumTerms([{ value: c, variable }]);
}

function formatPolynomial(coeffs: number[], variable = 'x'): string {
  const terms: string[] = [];
  const degree = coeffs.length - 1;

  coeffs.forEach((c, i) => {
    if (Math.abs(c) < 1e-12) return;
    const p = degree - i;
    const sign = c < 0 ? '-' : '+';
    const mag = Math.abs(c);
    const coefText = p === 0 || Math.abs(mag - 1) > 1e-12 ? fmtNum(mag) : '';
    const variablePart = p === 0 ? '' : p === 1 ? variable : `${variable}^${p}`;
    const t = `${coefText}${variablePart}`;

    if (terms.length === 0) terms.push(c < 0 ? `-${t}` : t);
    else terms.push(`${sign} ${t}`);
  });

  return terms.join(' ') || '0';
}

function parseInitialConditions(query: string): { y0?: number; dy0?: number; x0?: number } {
  const q = cleanMathInput(query);

  const y0Match =
    q.match(/y\s*\(\s*([+-]?\d*\.?\d+)\s*\)\s*=\s*([+-]?\d*\.?\d+)/i);

  let x0: number | undefined;
  let y0: number | undefined;

  if (y0Match) {
    x0 = parseFloat(y0Match[1]);
    y0 = parseFloat(y0Match[2]);
  }

  const dy0Match =
    q.match(/y'\s*\(\s*([+-]?\d*\.?\d+)\s*\)\s*=\s*([+-]?\d*\.?\d+)/i) ||
    q.match(/(?:dy\/dx|dy\/dt)\s*\(\s*0\s*\)\s*=\s*([+-]?\d*\.?\d+)/i);

  const dy0 = dy0Match
    ? dy0Match.length >= 3
      ? parseFloat(dy0Match[2])
      : parseFloat(dy0Match[1])
    : undefined;

  return { x0, y0, dy0 };
}

function parseSecondOrderODE(query: string): { a: number; b: number; c: number } | null {
  const cleaned = normalizeODEPrompt(query);
  const equation = cleaned.split(/,\s*(?=y\s*\(|y'\s*\(|dy\/d[xt]\s*\()/i)[0].trim();
  const q = equation.toLowerCase();

  // a y'' + b y' + c y = 0   (coefficients may be omitted when they are 1)
  const match = q.match(
    /^\s*(?:(-?\d*\.?\d+)\s*)?y''\s*([+-])?\s*(\d*\.?\d*)\s*y'\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*0\s*$/i
  );

  if (!match) {
    const noFirst = q.match(
      /^\s*(?:(-?\d*\.?\d+)\s*)?y''\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*0\s*$/i
    );
    if (!noFirst) return null;

    const a = noFirst[1] === undefined || noFirst[1] === '' ? 1 : parseFloat(noFirst[1]);
    const signC = noFirst[2] === '-' ? -1 : 1;
    const c = signC * (noFirst[3] === '' ? 1 : parseFloat(noFirst[3]));
    return { a, b: 0, c };
  }

  const a = match[1] === undefined || match[1] === '' ? 1 : parseFloat(match[1]);
  const signB = match[2] === '-' ? -1 : 1;
  const b = match[2] === undefined ? 0 : signB * (match[3] === '' ? 1 : parseFloat(match[3]));
  const signC = match[4] === '-' ? -1 : 1;
  const c = signC * (match[5] === '' ? 1 : parseFloat(match[5]));

  return { a, b, c };
}

function solveSecondOrderODE(query: string): MathSolution | null {
  const co = parseSecondOrderODE(query);
  if (!co || Math.abs(co.a) < 1e-12) return null;

  const { a: A, b: B, c: C } = co;
  const nb = B / A;
  const nc = C / A;
  const disc = B * B - 4 * A * C;
  const ic = parseInitialConditions(query);
  const y0 = ic.y0;
  const dy0 = ic.dy0;
  const hasIC = y0 !== undefined && dy0 !== undefined;
  const x0 = ic.x0 ?? 0;
  const v = odeVar(query);
  const charEq = `r^2${signedTerm(nb, 'r')}${signedTerm(nc, '')} = 0`;

  const steps: string[] = [
    `Given: ${sumTerms([
      { value: A, variable: "y''" },
      { value: B, variable: "y'" },
      { value: C, variable: 'y' },
    ])} = 0`,
    '',
    'This is a second-order linear homogeneous differential equation with constant coefficients.',
    '',
  ];

  if (Math.abs(A - 1) > 1e-12) {
    steps.push(
      "Divide through by the coefficient of y'':",
      `  y''${signedTerm(nb, "y'")}${signedTerm(nc, 'y')} = 0`,
      ''
    );
  }

  steps.push(
    'Assume a solution of the form:',
    `  y = e^(r${v})`,
    '',
    'Then:',
    `  y' = re^(r${v})`,
    `  y'' = r^2e^(r${v})`,
    '',
    'Substitute into the differential equation:',
    `  r^2e^(r${v})${signedTerm(nb, `re^(r${v})`)}${signedTerm(nc, `e^(r${v})`)} = 0`,
    '',
    `Factor out e^(r${v}), which is never zero, to get the characteristic equation:`,
    `  ${charEq}`,
    '',
    'Using the quadratic formula:',
    `  r = [${fmtNum(-nb)} ± sqrt(${fmtNum(disc / (A * A))})] / 2`,
  );

  let general = '';
  let rootText = '';
  let C1 = 0;
  let C2 = 0;

  if (disc > 1e-12) {
    const sq = Math.sqrt(disc);
    const r1 = (-B + sq) / (2 * A);
    const r2 = (-B - sq) / (2 * A);
    rootText = `${fmtNum(r1)} and ${fmtNum(r2)}`;
    general = `y = C_1e^(${expArg(r1, v)}) + C_2e^(${expArg(r2, v)})`;

    steps.push(
      '',
      'The discriminant is positive, so the roots are real and distinct:',
      `  r_1 = ${fmtNum(r1)}`,
      `  r_2 = ${fmtNum(r2)}`,
      '',
      'Therefore, the general solution is:',
      `  ${general}`
    );

    if (hasIC) {
      const e1 = Math.exp(r1 * x0);
      const e2 = Math.exp(r2 * x0);
      const det = e1 * e2 * (r2 - r1);
      C1 = (y0 * r2 * e2 - dy0 * e2) / det;
      C2 = (dy0 * e1 - y0 * r1 * e1) / det;
      general = `y = ${sumTerms([
        { value: C1, variable: `e^(${expArg(r1, v)})` },
        { value: C2, variable: `e^(${expArg(r2, v)})` },
      ])}`;
    }
  } else if (Math.abs(disc) <= 1e-12) {
    const r = -B / (2 * A);
    rootText = `${fmtNum(r)} (repeated)`;
    general = `y = (C_1 + C_2${v})e^(${expArg(r, v)})`;

    steps.push(
      '',
      'The discriminant is zero, so there is one repeated root:',
      `  r = ${fmtNum(r)}`,
      '',
      'For a repeated root, the general solution is:',
      `  ${general}`
    );

    if (hasIC) {
      const z = Math.exp(r * x0);
      const Y = y0 / z;
      const D = dy0 / z;
      C2 = D - r * Y;
      C1 = Y - C2 * x0;
      const cPart = sumTerms([
        { value: C1, variable: '' },
        { value: C2, variable: v },
      ]);
      general = `y = (${cPart})e^(${expArg(r, v)})`;
    }
  } else {
    const alpha = -B / (2 * A);
    const beta = Math.sqrt(-disc) / (2 * Math.abs(A));
    rootText = `${fmtNum(alpha)} ± j${fmtNum(beta)}`;
    const bv = `${fmtNum(beta)}${v}`;

    general = Math.abs(alpha) <= 1e-12
      ? `y = C_1 cos(${bv}) + C_2 sin(${bv})`
      : `y = e^(${expArg(alpha, v)})[C_1 cos(${bv}) + C_2 sin(${bv})]`;

    steps.push(
      '',
      'The discriminant is negative, so the roots are a complex conjugate pair:',
      `  r = ${rootText}`,
      '',
      'For roots r = α ± jβ, the real-valued solution is:',
      `  y = e^(α${v})[C_1 cos(β${v}) + C_2 sin(β${v})]`,
      '',
      'Therefore:',
      `  ${general}`
    );

    if (hasIC) {
      const z = Math.exp(alpha * x0);
      const theta = beta * x0;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const Y = y0 / z;
      const D = dy0 / z;
      C1 = (Y * (alpha * s + beta * c) - D * s) / beta;
      C2 = (D * c - Y * (alpha * c - beta * s)) / beta;

      const trig = sumTerms([
        { value: C1, variable: `cos(${bv})` },
        { value: C2, variable: `sin(${bv})` },
      ]);
      general = Math.abs(alpha) < 1e-12 ? `y = ${trig}` : `y = e^(${expArg(alpha, v)})[${trig}]`;
    }
  }

  if (hasIC) {
    steps.push(
      '',
      `Apply the initial conditions y(${fmtNum(x0)}) = ${fmtNum(y0)} and y'(${fmtNum(x0)}) = ${fmtNum(dy0)}:`,
      `  C_1 = ${fmtNum(C1)}`,
      `  C_2 = ${fmtNum(C2)}`,
      '',
      'Particular solution:',
      `  ${general}`
    );
  }

  return mathResult(
    general,
    'Second-order linear homogeneous differential equation',
    charEq,
    steps,
    disc > 1e-12
      ? `Two distinct real roots (${rootText}) produce two exponential modes.`
      : Math.abs(disc) <= 1e-12
        ? `The repeated root (${rootText}) produces the additional ${v} multiplier.`
        : `Complex roots (${rootText}) produce oscillatory sine and cosine terms; the real part controls growth or decay.`,
    'Differential Equation'
  );
}

function solveFirstOrderODE(query: string): MathSolution | null {
  // Routing already identified this as an ODE; normalize its instruction prefix only.
  const q = normalizeODEPrompt(query);
  const rawEquation = q.split(/,\s*(?=y\s*\(|y'\s*\(|dy\/d[xt]\s*\()/i)[0].trim();
  // Normalize explicit derivative notation into the y' form used by the exact
  // templates below. Keep the original query for choosing x versus t and for ICs.
  const equation = rawEquation.replace(/\bdy\s*\/\s*d[xt]\b/gi, "y'");
  const v = odeVar(q);
  const ic = parseInitialConditions(q);
  const y0 = ic.y0;
  const x0 = ic.x0 ?? 0;
  const DE = 'Differential Equation';

  // y' + a y = 0
  const hom = equation.match(/^\s*y'\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*0\s*$/i);
  if (hom) {
    const a = (hom[1] === '-' ? -1 : 1) * coef(hom[2]);
    const rate = -a;
    let answer = `y = Ce^(${expArg(rate, v)})`;
    const steps = [
      `Given: y'${signedTerm(a, 'y')} = 0`,
      '',
      'Separate variables:',
      `  dy/y = ${fmtNum(rate)} d${v}`,
      '',
      'Integrate:',
      `  ln|y| = ${fmtNum(rate)}${v} + C`,
      '',
      `Therefore: ${answer}`,
    ];

    if (y0 !== undefined) {
      const C = y0 * Math.exp(-rate * x0);
      answer = `y = ${fmtNum(C)}e^(${expArg(rate, v)})`;
      steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
    }

    return mathResult(
      answer,
      'First-order linear homogeneous differential equation',
      `y'${signedTerm(a, 'y')} = 0`,
      steps,
      rate < 0 ? 'The solution decays exponentially.' : rate > 0 ? 'The solution grows exponentially.' : 'The solution is constant.',
      DE
    );
  }

  // y' = k y
  const sepY = equation.match(/^\s*y'\s*=\s*([+-]?\d*\.?\d*)\s*y\s*$/i);
  if (sepY) {
    const k = coef(sepY[1]);
    let answer = `y = Ce^(${expArg(k, v)})`;
    const steps = [
      `Given: y' = ${fmtNum(k)}y`,
      '',
      'Separate variables:',
      `  dy/y = ${fmtNum(k)} d${v}`,
      '',
      'Integrate:',
      `  ln|y| = ${fmtNum(k)}${v} + C`,
      '',
      `Therefore: ${answer}`,
    ];
    if (y0 !== undefined) {
      const C = y0 * Math.exp(-k * x0);
      answer = `y = ${fmtNum(C)}e^(${expArg(k, v)})`;
      steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
    }
    return mathResult(
      answer,
      'Separable first-order differential equation',
      `dy/y = ${fmtNum(k)}d${v}`,
      steps,
      k < 0 ? 'The solution decays exponentially.' : 'The solution grows exponentially.',
      DE
    );
  }

  // y' = k x
  const linSep = equation.match(/^\s*y'\s*=\s*([+-]?\d*\.?\d*)\s*\*?\s*x\s*$/i);
  if (linSep) {
    const k = coef(linSep[1]);
    let answer = `y = ${fmtNum(k / 2)}x^2 + C`;
    const steps = [
      `Given: y' = ${fmtNum(k)}x`,
      '',
      'Write as:',
      `  dy = ${fmtNum(k)}x dx`,
      '',
      'Integrate both sides:',
      `  ${answer}`,
    ];
    if (y0 !== undefined) {
      const C = y0 - (k / 2) * x0 * x0;
      answer = `y = ${fmtNum(k / 2)}x^2 ${C < 0 ? '-' : '+'} ${fmtNum(Math.abs(C))}`;
      steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
    }
    return mathResult(
      answer,
      'Separable first-order differential equation',
      `dy = ${fmtNum(k)}x dx`,
      steps,
      'The equation separates directly because the derivative depends only on x.',
      DE
    );
  }

  // y' = k x y
  const xy = equation.match(/^\s*y'\s*=\s*([+-]?\d*\.?\d*)\s*\*?\s*x\s*\*?\s*y\s*$/i);
  if (xy) {
    const k = coef(xy[1]);
    let answer = `y = Ce^(${fmtNum(k / 2)}x^2)`;
    const steps = [
      `Given: y' = ${fmtNum(k)}xy`,
      '',
      'Separate variables:',
      `  dy/y = ${fmtNum(k)}x dx`,
      '',
      'Integrate:',
      `  ln|y| = ${fmtNum(k / 2)}x^2 + C`,
      '',
      `Therefore: ${answer}`,
    ];
    if (y0 !== undefined) {
      const C = y0 * Math.exp((-k / 2) * x0 * x0);
      answer = `y = ${fmtNum(C)}e^(${fmtNum(k / 2)}x^2)`;
      steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
    }
    return mathResult(
      answer,
      'Separable first-order differential equation',
      `dy/y = ${fmtNum(k)}x dx`,
      steps,
      'The variable coefficient in x still allows direct separation.',
      DE
    );
  }

  // y' + a y = b   (constant forcing)
  const constF = equation.match(/^\s*y'\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*([+-]?\d*\.?\d+)\s*$/i);
  if (constF) {
    const a = (constF[1] === '-' ? -1 : 1) * coef(constF[2]);
    const b = parseFloat(constF[3]);

    if (Math.abs(a) > 1e-12) {
      const steady = b / a;
      let answer = `y = ${fmtNum(steady)} + Ce^(${expArg(-a, v)})`;
      const steps = [
        `Given: y'${signedTerm(a, 'y')} = ${fmtNum(b)}`,
        '',
        'Integrating factor:',
        `  μ(${v}) = e^(${expArg(a, v)})`,
        '',
        'Multiplying through and integrating gives:',
        `  ${answer}`,
      ];
      if (y0 !== undefined) {
        const C = (y0 - steady) * Math.exp(a * x0);
        answer = `y = ${fmtNum(steady)} ${C < 0 ? '-' : '+'} ${fmtNum(Math.abs(C))}e^(${expArg(-a, v)})`;
        steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
      }
      return mathResult(
        answer,
        'First-order linear nonhomogeneous differential equation',
        `y'${signedTerm(a, 'y')} = ${fmtNum(b)}`,
        steps,
        `The constant term ${fmtNum(steady)} is the steady-state value.`,
        DE
      );
    }
  }

  // y' + a y = m x + c   (linear forcing)
  const polyF = equation.match(
    /^\s*y'\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*([+-]?\d*\.?\d*)\s*\*?\s*x(?:\s*([+-])\s*(\d*\.?\d*))?\s*$/i
  );
  if (polyF) {
    const a = (polyF[1] === '-' ? -1 : 1) * coef(polyF[2]);
    const m = coef(polyF[3]);
    const c = polyF[4] ? (polyF[4] === '-' ? -1 : 1) * (polyF[5] ? parseFloat(polyF[5]) : 0) : 0;

    if (Math.abs(a) > 1e-12) {
      const p = m / a;
      const q0 = c / a - m / (a * a);
      const forcing = `${fmtNum(m)}x ${c >= 0 ? '+' : '-'} ${fmtNum(Math.abs(c))}`;
      const yp = sumTerms([{ value: p, variable: 'x' }, { value: q0, variable: '' }]);
      let answer = `y = ${yp} + Ce^(${expArg(-a, 'x')})`;
      const steps = [
        `Given: y'${signedTerm(a, 'y')} = ${forcing}`,
        '',
        'Use the integrating-factor method, or try a linear particular solution:',
        `  y_p = ${yp}`,
        '',
        `The homogeneous solution is: y_h = Ce^(${expArg(-a, 'x')})`,
        '',
        `Therefore: ${answer}`,
      ];
      if (y0 !== undefined) {
        const C = (y0 - p * x0 - q0) * Math.exp(a * x0);
        answer = `y = ${sumTerms([
          { value: p, variable: 'x' },
          { value: q0, variable: '' },
          { value: C, variable: `e^(${expArg(-a, 'x')})` },
        ])}`;
        steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
      }
      return mathResult(
        answer,
        'First-order linear differential equation with linear forcing',
        `y'${signedTerm(a, 'y')} = ${forcing}`,
        steps,
        'The linear forcing produces a linear particular solution plus the exponential homogeneous term.',
        DE
      );
    }
  }

  // Bernoulli: y' + P y = Q y^n  (constant P, Q)
  const bern = equation.match(
    /^\s*y'\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*([+-]?\d*\.?\d*)\s*y\^([+-]?\d*\.?\d+)\s*$/i
  );
  if (bern) {
    const P = (bern[1] === '-' ? -1 : 1) * coef(bern[2]);
    const Q = coef(bern[3]);
    const n = parseFloat(bern[4]);

    if (Math.abs(n - 1) > 1e-12 && Math.abs(P) > 1e-12 && Math.abs(n) > 1e-12) {
      const zPower = 1 - n;
      const k = P * zPower;
      const particular = Q / P;

      let answer = `y = [${fmtNum(particular)} + Ce^(${expArg(-k, v)})]^(1/${fmtNum(zPower)})`;
      const steps = [
        `Given: y'${signedTerm(P, 'y')} = ${fmtNum(Q)}y^${fmtNum(n)}`,
        '',
        'This is a Bernoulli equation.',
        `Let z = y^(1-n) = y^(${fmtNum(zPower)}).`,
        '',
        'Then the equation becomes the linear equation:',
        `  z'${signedTerm(k, 'z')} = ${fmtNum(Q * zPower)}`,
        '',
        'Solving for z:',
        `  z = ${fmtNum(particular)} + Ce^(${expArg(-k, v)})`,
        '',
        'Return to y:',
        `  ${answer}`,
      ];

      if (y0 !== undefined) {
        const z0 = Math.pow(y0, zPower);
        const C = (z0 - particular) * Math.exp(k * x0);
        answer = `y = [${fmtNum(particular)} ${C < 0 ? '-' : '+'} ${fmtNum(Math.abs(C))}e^(${expArg(-k, v)})]^(1/${fmtNum(zPower)})`;
        steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  C = ${fmtNum(C)}`, '', `Therefore: ${answer}`);
      }

      return mathResult(
        answer,
        'Bernoulli first-order differential equation',
        'z = y^(1-n)',
        steps,
        'The Bernoulli substitution converts the nonlinear equation into a first-order linear equation.',
        DE
      );
    }
  }

  // Logistic: y' = r y (1 - y/K)
  const logi = equation.match(
    /^\s*y'\s*=\s*([+-]?\d*\.?\d+)\s*y\s*\(\s*1\s*-\s*y\s*\/\s*([+-]?\d*\.?\d+)\s*\)\s*$/i
  );
  if (logi) {
    const r = parseFloat(logi[1]);
    const K = parseFloat(logi[2]);

    let answer = `y = ${fmtNum(K)} / [1 + Ce^(${expArg(-r, v)})]`;
    const steps = [
      `Given: y' = ${fmtNum(r)}y(1-y/${fmtNum(K)})`,
      '',
      'Separate variables and use partial fractions:',
      `  ∫ dy/[y(1-y/K)] = ∫ ${fmtNum(r)} d${v}`,
      '',
      'The general logistic solution is:',
      `  ${answer}`,
    ];

    if (y0 !== undefined && Math.abs(y0) > 1e-12) {
      const A = ((K - y0) / y0) * Math.exp(r * x0);
      answer = `y = ${fmtNum(K)} / [1 + ${fmtNum(A)}e^(${expArg(-r, v)})]`;
      steps.push('', `Apply y(${fmtNum(x0)}) = ${fmtNum(y0)}:`, `  A = ${fmtNum(A)}`, '', `Therefore: ${answer}`);
    }

    return mathResult(
      answer,
      'Logistic growth differential equation',
      "y' = ry(1-y/K)",
      steps,
      `The solution approaches the carrying capacity K = ${fmtNum(K)} as ${v} increases when r > 0.`,
      DE
    );
  }

  return null;
}

function solveSimultaneousEquations(query: string): MathSolution | null {
  const q = cleanMathInput(query);
  const equations = q
    .split(/\n|;|\band\b/i)
    .map(s => s.trim())
    .filter(s => /[xy]/i.test(s) && /=/.test(s));

  if (equations.length < 2) return null;

  const parsed: Array<{ a: number; b: number; c: number }> = [];

  for (const eq of equations.slice(0, 2)) {
    const m = eq.match(
      /^\s*([+-]?\d*\.?\d*)\s*x\s*([+-])\s*(\d*\.?\d*)\s*y\s*=\s*([+-]?\d*\.?\d+)\s*$/i
    );
    if (m) {
      const a = coef(m[1]);
      const b = (m[2] === '-' ? -1 : 1) * (m[3] === '' ? 1 : parseFloat(m[3]));
      parsed.push({ a, b, c: parseFloat(m[4]) });
      continue;
    }

    const swapped = eq.match(
      /^\s*([+-]?\d*\.?\d*)\s*y\s*([+-])\s*(\d*\.?\d*)\s*x\s*=\s*([+-]?\d*\.?\d+)\s*$/i
    );
    if (swapped) {
      const b = coef(swapped[1]);
      const a = (swapped[2] === '-' ? -1 : 1) * (swapped[3] === '' ? 1 : parseFloat(swapped[3]));
      parsed.push({ a, b, c: parseFloat(swapped[4]) });
    }
  }

  if (parsed.length < 2) return null;

  const [e1, e2] = parsed;
  const det = e1.a * e2.b - e2.a * e1.b;

  if (Math.abs(det) < 1e-12) {
    return mathResult(
      'No unique solution',
      'Two simultaneous linear equations',
      'ax + by = c',
      [
        'Write the equations in standard form:',
        `  ${fmtNum(e1.a)}x + ${fmtNum(e1.b)}y = ${fmtNum(e1.c)}`,
        `  ${fmtNum(e2.a)}x + ${fmtNum(e2.b)}y = ${fmtNum(e2.c)}`,
        '',
        'The determinant of the coefficient matrix is zero.',
        'Therefore the system has either no solution or infinitely many solutions.',
      ],
      'A zero determinant means the two equations are not independent.',
      'Simultaneous Equations'
    );
  }

  const x = (e1.c * e2.b - e2.c * e1.b) / det;
  const y = (e1.a * e2.c - e2.a * e1.c) / det;

  // Substitution is the most familiar hand method, so the algebra is shown that way.
  let solveFor: 'x' | 'y';
  let substitution: string;
  let reduced: string;
  let remaining: string;

  if (Math.abs(Math.abs(e1.a) - 1) < 1e-12) {
    solveFor = 'x';
    substitution = `x = ${e1.a < 0 ? '-(' : ''}${fmtNum(e1.c)} ${e1.b < 0 ? '+' : '-'} ${fmtNum(Math.abs(e1.b))}y${e1.a < 0 ? ')' : ''}`;
    reduced = `${fmtNum(e2.a)}(${substitution.slice(4)}) ${e2.b < 0 ? '-' : '+'} ${fmtNum(Math.abs(e2.b))}y = ${fmtNum(e2.c)}`;
    remaining = `y = ${fmtNum(y)}`;
  } else if (Math.abs(Math.abs(e1.b) - 1) < 1e-12) {
    solveFor = 'y';
    substitution = `y = ${e1.b < 0 ? '-(' : ''}${fmtNum(e1.c)} ${e1.a < 0 ? '+' : '-'} ${fmtNum(Math.abs(e1.a))}x${e1.b < 0 ? ')' : ''}`;
    reduced = `${fmtNum(e2.a)}x ${e2.b < 0 ? '-' : '+'} ${fmtNum(Math.abs(e2.b))}(${substitution.slice(4)}) = ${fmtNum(e2.c)}`;
    remaining = `x = ${fmtNum(x)}`;
  } else if (Math.abs(Math.abs(e2.a) - 1) < 1e-12) {
    solveFor = 'x';
    substitution = `x = ${e2.a < 0 ? '-(' : ''}${fmtNum(e2.c)} ${e2.b < 0 ? '+' : '-'} ${fmtNum(Math.abs(e2.b))}y${e2.a < 0 ? ')' : ''}`;
    reduced = `${fmtNum(e1.a)}(${substitution.slice(4)}) ${e1.b < 0 ? '-' : '+'} ${fmtNum(Math.abs(e1.b))}y = ${fmtNum(e1.c)}`;
    remaining = `y = ${fmtNum(y)}`;
  } else {
    solveFor = 'y';
    substitution = `y = (${fmtNum(e1.c)} - ${fmtNum(e1.a)}x)/${fmtNum(e1.b)}`;
    reduced = `${fmtNum(e2.a)}x + ${fmtNum(e2.b)}(${substitution.slice(4)}) = ${fmtNum(e2.c)}`;
    remaining = `x = ${fmtNum(x)}`;
  }

  let other: string;
  if (solveFor === 'x') {
    const xExpr = e1.a < 0
      ? `-(${fmtNum(e1.c)} ${e1.b < 0 ? '+' : '-'} ${fmtNum(Math.abs(e1.b))}y)`
      : `${fmtNum(e1.c)} ${e1.b < 0 ? '+' : '-'} ${fmtNum(Math.abs(e1.b))}y`;
    other = `x = ${xExpr} = ${fmtNum(x)}`;
  } else {
    const yExpr = e1.b < 0
      ? `-(${fmtNum(e1.c)} ${e1.a < 0 ? '+' : '-'} ${fmtNum(Math.abs(e1.a))}x)`
      : `(${fmtNum(e1.c)} - ${fmtNum(e1.a)}x)/${fmtNum(e1.b)}`;
    other = `y = ${yExpr} = ${fmtNum(y)}`;
  }

  return mathResult(
    `x = ${fmtNum(x)}, y = ${fmtNum(y)}`,
    'Two simultaneous linear equations — substitution method',
    solveFor === 'x' ? String.raw`x = \frac{c-by}{a}` : String.raw`y = \frac{c-ax}{b}`,
    [
      'Write the equations in standard form:',
      `  ${fmtNum(e1.a)}x ${e1.b < 0 ? '- ' : '+ '}${fmtNum(Math.abs(e1.b))}y = ${fmtNum(e1.c)}`,
      `  ${fmtNum(e2.a)}x ${e2.b < 0 ? '- ' : '+ '}${fmtNum(Math.abs(e2.b))}y = ${fmtNum(e2.c)}`,
      '',
      `Make ${solveFor} the subject:`,
      `  ${substitution}`,
      '',
      'Substitute into the other equation:',
      `  ${reduced}`,
      '',
      'Solve for the remaining variable:',
      `  ${remaining}`,
      '',
      'Substitute back:',
      `  ${other}`,
      '',
      `Therefore: x = ${fmtNum(x)}, y = ${fmtNum(y)}`,
    ],
    'Substitution keeps the algebra visible and is usually the clearest hand-solving method for two simultaneous equations.',
    'Simultaneous Equations'
  );
}

function parseMatrix2x2(query: string): [[number, number], [number, number]] | null {
  const N = String.raw`([+-]?\d*\.?\d+)`;
  const semi = query.match(new RegExp(String.raw`\[\s*${N}\s*,\s*${N}\s*;\s*${N}\s*,\s*${N}\s*\]`));
  const nested = query.match(
    new RegExp(String.raw`\[\s*\[\s*${N}\s*,\s*${N}\s*\]\s*,\s*\[\s*${N}\s*,\s*${N}\s*\]\s*\]`)
  );
  const m = semi || nested;
  if (!m) return null;
  return [
    [parseFloat(m[1]), parseFloat(m[2])],
    [parseFloat(m[3]), parseFloat(m[4])],
  ];
}

function matrixLatex2x2(a: number, b: number, c: number, d: number): string {
  return String.raw`\begin{bmatrix}${fmtNum(a)} & ${fmtNum(b)} \\ ${fmtNum(c)} & ${fmtNum(d)}\end{bmatrix}`;
}

function solveMatrix(query: string): MathSolution | null {
  const q = cleanMathInput(query);
  const A = parseMatrix2x2(q);
  if (!A) return null;

  const [[a, b], [c, d]] = A;
  const det = a * d - b * c;

  if (/\bdet(?:erminant)?\b/i.test(q)) {
    return mathResult(
      `det(A) = ${fmtNum(det)}`,
      'Determinant of a 2 × 2 matrix',
      'det(A) = ad - bc',
      [
        'For',
        `  A = ${matrixLatex2x2(a, b, c, d)}`,
        '',
        'The determinant is:',
        `  det(A) = (${fmtNum(a)})(${fmtNum(d)}) - (${fmtNum(b)})(${fmtNum(c)})`,
        `  det(A) = ${fmtNum(det)}`,
      ],
      det === 0
        ? 'The matrix is singular and has no ordinary inverse.'
        : 'A nonzero determinant means the matrix is invertible.',
      'Linear Algebra'
    );
  }

  if (/\binverse\b/i.test(q)) {
    if (Math.abs(det) < 1e-12) {
      return mathResult(
        'A^(-1) does not exist',
        'Inverse of a 2 × 2 matrix',
        String.raw`A^{-1} = \frac{1}{ad-bc}\begin{bmatrix}d & -b \\ -c & a\end{bmatrix}`,
        [
          `det(A) = ${fmtNum(det)}`,
          '',
          'Because det(A) = 0, the matrix is singular.',
          'Therefore an inverse does not exist.',
        ],
        'Only nonsingular matrices have ordinary inverses.',
        'Linear Algebra'
      );
    }

    const inv = [
      [d / det, -b / det],
      [-c / det, a / det],
    ];

    return mathResult(
      `A^{-1} = ${matrixLatex2x2(inv[0][0], inv[0][1], inv[1][0], inv[1][1])}`,
      'Inverse of a 2 × 2 matrix',
      String.raw`A^{-1} = \frac{1}{ad-bc}\begin{bmatrix}d & -b \\ -c & a\end{bmatrix}`,
      [
        `A = ${matrixLatex2x2(a, b, c, d)}`,
        '',
        `det(A) = (${fmtNum(a)})(${fmtNum(d)}) - (${fmtNum(b)})(${fmtNum(c)})`,
        `det(A) = ${fmtNum(det)}`,
        '',
        'For a 2 × 2 matrix, swap the diagonal entries and change the signs of the off-diagonal entries:',
        String.raw`  A^{-1} = \frac{1}{ad-bc}\begin{bmatrix}d & -b \\ -c & a\end{bmatrix}`,
        '',
        String.raw`\frac{1}{${fmtNum(det)}}${matrixLatex2x2(d, -b, -c, a)}`,
        '',
        `A^{-1} = ${matrixLatex2x2(inv[0][0], inv[0][1], inv[1][0], inv[1][1])}`,
      ],
      'The inverse exists because the determinant is nonzero.',
      'Linear Algebra'
    );
  }

  return null;
}

function solveEigen(query: string): MathSolution | null {
  const q = cleanMathInput(query);
  const A = parseMatrix2x2(q);
  if (!A || !/\beigen(?:value|values|vector|vectors)?\b/i.test(q)) return null;

  const [[a, b], [c, d]] = A;
  const trace = a + d;
  const det = a * d - b * c;
  const disc = trace * trace - 4 * det;

  if (disc < -1e-12) {
    const alpha = trace / 2;
    const beta = Math.sqrt(-disc) / 2;

    return mathResult(
      `λ = ${fmtNum(alpha)} ± j${fmtNum(beta)}`,
      'Eigenvalues of a 2 × 2 matrix',
      'det(A-λI) = 0',
      [
        `A = ${matrixLatex2x2(a, b, c, d)}`,
        '',
        'Form the characteristic equation:',
        `  λ^2 - (${fmtNum(trace)})λ + ${fmtNum(det)} = 0`,
        '',
        `The discriminant is ${fmtNum(disc)}, so the eigenvalues are complex:`,
        `  λ = ${fmtNum(alpha)} ± j${fmtNum(beta)}`,
      ],
      'Complex eigenvalues occur as a conjugate pair for a real 2 × 2 matrix.',
      'Linear Algebra'
    );
  }

  const sqrtDisc = Math.sqrt(Math.max(0, disc));
  const l1 = (trace + sqrtDisc) / 2;
  const l2 = (trace - sqrtDisc) / 2;

  const eigenvector = (lambda: number): string => {
    if (Math.abs(b) > 1e-12) return `v = [${fmtNum(b)}; ${fmtNum(lambda - a)}]`;
    if (Math.abs(c) > 1e-12) return `v = [${fmtNum(lambda - d)}; ${fmtNum(c)}]`;
    return 'A coordinate-axis eigenvector may be chosen.';
  };

  const steps = [
    `A = ${matrixLatex2x2(a, b, c, d)}`,
    '',
    'Form the characteristic equation:',
    `  A - λI = ${matrixLatex2x2(a, b, c, d)} - λI`,
    '  det(A - λI) = 0',
    `  (λ - ${fmtNum(a)})(λ - ${fmtNum(d)}) - (${fmtNum(b)})(${fmtNum(c)}) = 0`,
    `  λ^2 - ${fmtNum(trace)}λ + ${fmtNum(det)} = 0`,
    '',
    `  (λ - ${fmtNum(l1)})(λ - ${fmtNum(l2)}) = 0`,
    `  λ = ${fmtNum(l1)} or λ = ${fmtNum(l2)}`,
    '',
    `Therefore: λ_1 = ${fmtNum(l1)}, λ_2 = ${fmtNum(l2)}`,
  ];

  if (/\beigenvectors?\b/i.test(q)) {
    steps.push(
      '',
      `For λ_1 = ${fmtNum(l1)}: ${eigenvector(l1)}`,
      `For λ_2 = ${fmtNum(l2)}: ${eigenvector(l2)}`
    );
  }

  return mathResult(
    `λ_1 = ${fmtNum(l1)}, λ_2 = ${fmtNum(l2)}`,
    'Eigenvalues of a 2 × 2 matrix',
    'det(A-λI) = 0',
    steps,
    disc === 0
      ? 'The repeated eigenvalue indicates an algebraic multiplicity greater than one.'
      : 'The eigenvalues are the roots of the characteristic polynomial.',
    'Linear Algebra'
  );
}

// ── Calculus, Laplace and Fourier: every pattern is anchored to the WHOLE expression ──
// A fragment match (for example "x^2" inside "x^2 e^(-x)") must never produce an answer.

function solveDifferentiation(query: string): MathSolution | null {
  const q = cleanMathInput(query);
  if (!/\b(?:differentiate|derivative)\b|d\/dx/i.test(q)) return null;

  const expr = q
    .replace(/.*?\b(?:differentiate|derivative\s+of|derivative|find\s+d\/dx\s+of|d\/dx\s+of|d\/dx)\b/i, '')
    .replace(/^\s*(?:of|:)\s*/i, '')
    .replace(/^\s*(?:y|f\(x\))\s*=\s*/i, '')
    .replace(/\bwith respect to x\b/i, '')
    .replace(/[.?]+$/, '');
  const s = expr.replace(/\s+/g, '').toLowerCase();

  const power = s.match(/^([+-]?\d*\.?\d*)\*?x(?:\^\(?([+-]?\d*\.?\d+)\)?)?$/);
  if (power) {
    const a = coef(power[1]);
    const n = power[2] !== undefined ? parseFloat(power[2]) : 1;
    return mathResult(
      `dy/dx = ${powTerm(a * n, n - 1)}`,
      'Derivative using the power rule',
      'd(x^n)/dx = nx^(n-1)',
      [
        `Given: y = ${powTerm(a, n)}`,
        '',
        'Apply the power rule:',
        `  dy/dx = ${fmtNum(a)}(${fmtNum(n)})x^(${fmtNum(n)}-1)`,
        `  dy/dx = ${powTerm(a * n, n - 1)}`,
      ],
      'The power rule multiplies by the exponent and reduces the exponent by one.',
      'Calculus'
    );
  }

  const sin = s.match(/^([+-]?\d*\.?\d*)\*?sin\(([+-]?\d*\.?\d*)x\)$/);
  if (sin) {
    const a = coef(sin[1]);
    const k = coef(sin[2]);
    return mathResult(
      `dy/dx = ${sumTerms([{ value: a * k, variable: `cos(${expArg(k, 'x')})` }])}`,
      'Derivative of a sine function',
      'd[sin(kx)]/dx = k cos(kx)',
      [
        `Given: y = ${sumTerms([{ value: a, variable: `sin(${expArg(k, 'x')})` }])}`,
        '',
        `dy/dx = ${fmtNum(a)}(${fmtNum(k)})cos(${expArg(k, 'x')})`,
        `dy/dx = ${sumTerms([{ value: a * k, variable: `cos(${expArg(k, 'x')})` }])}`,
      ],
      'The chain rule contributes the inner coefficient k.',
      'Calculus'
    );
  }

  const cos = s.match(/^([+-]?\d*\.?\d*)\*?cos\(([+-]?\d*\.?\d*)x\)$/);
  if (cos) {
    const a = coef(cos[1]);
    const k = coef(cos[2]);
    return mathResult(
      `dy/dx = ${sumTerms([{ value: -a * k, variable: `sin(${expArg(k, 'x')})` }])}`,
      'Derivative of a cosine function',
      'd[cos(kx)]/dx = -k sin(kx)',
      [
        `Given: y = ${sumTerms([{ value: a, variable: `cos(${expArg(k, 'x')})` }])}`,
        '',
        `dy/dx = -${fmtNum(a)}(${fmtNum(k)})sin(${expArg(k, 'x')})`,
        `dy/dx = ${sumTerms([{ value: -a * k, variable: `sin(${expArg(k, 'x')})` }])}`,
      ],
      'The chain rule contributes the inner coefficient k, and cosine differentiates to negative sine.',
      'Calculus'
    );
  }

  const exp = s.match(/^([+-]?\d*\.?\d*)\*?e\^\(?([+-]?\d*\.?\d*)x\)?$/);
  if (exp) {
    const a = coef(exp[1]);
    const k = coef(exp[2]);
    return mathResult(
      `dy/dx = ${sumTerms([{ value: a * k, variable: `e^(${expArg(k, 'x')})` }])}`,
      'Derivative of an exponential function',
      'd[e^(kx)]/dx = ke^(kx)',
      [
        `Given: y = ${sumTerms([{ value: a, variable: `e^(${expArg(k, 'x')})` }])}`,
        '',
        `dy/dx = ${fmtNum(a)}(${fmtNum(k)})e^(${expArg(k, 'x')})`,
        `dy/dx = ${sumTerms([{ value: a * k, variable: `e^(${expArg(k, 'x')})` }])}`,
      ],
      'The exponential reproduces itself under differentiation, with the inner coefficient supplied by the chain rule.',
      'Calculus'
    );
  }

  return null;
}

function solveIntegration(query: string): MathSolution | null {
  const t = cleanMathInput(query);
  if (!/\b(?:integrate|integral)\b|∫/i.test(t)) return null;

  // Definite integrals, contours and complex-variable integrals go to the AI.
  if (/\b(?:from|between|limits?|definite|contour|around|residue)\b|∮|\bz\b/i.test(t)) return null;

  const body = t
    .replace(/[∫∮]/g, ' ')
    .replace(/^.*?\b(?:integrate|integral\s+of|integral)\b/i, '')
    .replace(/\bwith respect to \w\b/gi, '')
    .replace(/[.?]+$/, '');
  const s = body.replace(/\s+/g, '').toLowerCase().replace(/dx$/, '');

  if (/^x\^2\*?sin\(x\)$/.test(s)) {
    return mathResult(
      '∫x^2 sin(x) dx = -x^2cos(x) + 2xsin(x) + 2cos(x) + C',
      'Integration by parts',
      '∫u dv = uv - ∫v du',
      [
        'Evaluate:',
        '  ∫x^2 sin(x) dx',
        '',
        'First integration by parts:',
        '  u = x^2,   dv = sin(x)dx',
        '  du = 2x dx,   v = -cos(x)',
        '',
        'Therefore:',
        '  ∫x^2sin(x)dx = -x^2cos(x) + ∫2xcos(x)dx',
        '',
        'Apply integration by parts again:',
        '  ∫2xcos(x)dx = 2xsin(x) + 2cos(x)',
        '',
        'Hence:',
        '  ∫x^2sin(x)dx = -x^2cos(x) + 2xsin(x) + 2cos(x) + C',
      ],
      'Repeated integration by parts reduces the polynomial degree until the remaining integral is elementary.',
      'Calculus'
    );
  }

  const power = s.match(/^([+-]?\d*\.?\d*)\*?x(?:\^\(?([+-]?\d*\.?\d+)\)?)?$/);
  if (power) {
    const a = coef(power[1]);
    const n = power[2] !== undefined ? parseFloat(power[2]) : 1;

    if (Math.abs(n + 1) < 1e-12) {
      return mathResult(
        `∫${powTerm(a, -1)} dx = ${sumTerms([{ value: a, variable: 'ln|x|' }])} + C`,
        'Logarithmic integration rule',
        '∫x^n dx = x^(n+1)/(n+1) + C, n ≠ -1',
        [
          'Here n = -1, so the ordinary power rule does not apply.',
          '',
          'Therefore:',
          `  ∫${powTerm(a, -1)} dx = ${sumTerms([{ value: a, variable: 'ln|x|' }])} + C`,
        ],
        'The logarithmic rule is the special case excluded from the power rule.',
        'Calculus'
      );
    }

    return mathResult(
      `∫${powTerm(a, n)} dx = ${powTerm(a / (n + 1), n + 1)} + C`,
      'Power-rule integration',
      '∫x^n dx = x^(n+1)/(n+1) + C',
      [
        `Given: ∫${powTerm(a, n)} dx`,
        '',
        'Apply the power rule:',
        '  ∫x^n dx = x^(n+1)/(n+1) + C',
        '',
        `  ∫${powTerm(a, n)} dx = ${powTerm(a / (n + 1), n + 1)} + C`,
        '',
        'Verification: differentiating the result returns the original integrand.',
      ],
      'Increase the power by one and divide by the new power.',
      'Calculus'
    );
  }

  const exp = s.match(/^([+-]?\d*\.?\d*)\*?e\^\(?([+-]?\d*\.?\d*)x\)?$/);
  if (exp) {
    const a = coef(exp[1]);
    const k = coef(exp[2]);
    if (Math.abs(k) > 1e-12) {
      const arg = expArg(k, 'x');
      return mathResult(
        `∫${sumTerms([{ value: a, variable: `e^(${arg})` }])} dx = ${sumTerms([{ value: a / k, variable: `e^(${arg})` }])} + C`,
        'Exponential integration',

        '∫e^(kx)dx = e^(kx)/k + C',
        [
          `Given: ∫${sumTerms([{ value: a, variable: `e^(${arg})` }])} dx`,
          '',
          'Use the exponential rule:',
          '  ∫e^(kx)dx = e^(kx)/k + C',
          '',
          `Therefore: ${sumTerms([{ value: a / k, variable: `e^(${arg})` }])} + C`,
        ],
        'The factor 1/k compensates for the derivative of kx.',
        'Calculus'
      );
    }
  }

  const sin = s.match(/^([+-]?\d*\.?\d*)\*?sin\(([+-]?\d*\.?\d*)x\)$/);
  if (sin) {
    const a = coef(sin[1]);
    const k = coef(sin[2]);
    if (Math.abs(k) > 1e-12) {
      const arg = expArg(k, 'x');
      return mathResult(
        `∫${sumTerms([{ value: a, variable: `sin(${arg})` }])} dx = ${sumTerms([{ value: -a / k, variable: `cos(${arg})` }])} + C`,
        'Trigonometric integration',
        '∫sin(kx)dx = -cos(kx)/k + C',
        [
          `Given: ∫${sumTerms([{ value: a, variable: `sin(${arg})` }])} dx`,
          '',
          `Therefore: ${sumTerms([{ value: -a / k, variable: `cos(${arg})` }])} + C`,
        ],
        'The chain-rule factor k requires division by k.',
        'Calculus'
      );
    }
  }

  const cos = s.match(/^([+-]?\d*\.?\d*)\*?cos\(([+-]?\d*\.?\d*)x\)$/);
  if (cos) {
    const a = coef(cos[1]);
    const k = coef(cos[2]);
    if (Math.abs(k) > 1e-12) {
      const arg = expArg(k, 'x');
      return mathResult(
        `∫${sumTerms([{ value: a, variable: `cos(${arg})` }])} dx = ${sumTerms([{ value: a / k, variable: `sin(${arg})` }])} + C`,
        'Trigonometric integration',
        '∫cos(kx)dx = sin(kx)/k + C',
        [
          `Given: ∫${sumTerms([{ value: a, variable: `cos(${arg})` }])} dx`,
          '',
          `Therefore: ${sumTerms([{ value: a / k, variable: `sin(${arg})` }])} + C`,
        ],
        'The chain-rule factor k requires division by k.',
        'Calculus'
      );
    }
  }

  return null;
}

/** "", "-" or the number, for writing a leading coefficient in front of a function. */
function lead(a: number): string {
  return Math.abs(a - 1) < 1e-12 ? '' : Math.abs(a + 1) < 1e-12 ? '-' : fmtNum(a);
}

function solveLaplace(query: string): MathSolution | null {
  const t = cleanMathInput(query).toLowerCase();
  if (!t.includes('laplace') || t.includes('inverse')) return null;

  const s = t
    .replace(/^.*?laplace(?:\s+transform)?(?:\s+of)?/, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, '')
    .replace(/[.?]+$/, '')
    .replace(/^f\(t\)=/, '');

  const lap = (fnTex: string, resultTex: string) => String.raw`\mathcal{L}\{${fnTex}\} = ${resultTex}`;
  const LT = 'Laplace Transform';

  if (s === '1') {
    return mathResult(
      lap('1', String.raw`\frac{1}{s}`),
      'Laplace transform of a constant',
      String.raw`\mathcal{L}\{1\} = \frac{1}{s}`,
      ['Use the standard pair:', '  L{1} = 1/s'],
      'A constant has a single pole at the origin.',
      LT
    );
  }

  if (s === 't') {
    return mathResult(
      lap('t', String.raw`\frac{1}{s^2}`),
      'Laplace transform of a ramp',
      String.raw`\mathcal{L}\{t\} = \frac{1}{s^2}`,
      ['Use the standard pair:', '  L{t} = 1/s^2'],
      'A ramp has a double pole at the origin.',
      LT
    );
  }

  const sin = s.match(/^([+-]?\d*\.?\d*)\*?sin\(([+-]?\d*\.?\d*)t\)$/);
  if (sin) {
    const A = coef(sin[1]);
    const w = coef(sin[2]);
    const fn = `${lead(A)}\\sin(${fmtNum(w)}t)`;
    const res = String.raw`\frac{${fmtNum(A * w)}}{s^2+${fmtNum(w * w)}}`;
    return mathResult(
      lap(fn, res),
      'Laplace transform of a sine function',
      String.raw`\mathcal{L}\{\sin(at)\} = \frac{a}{s^2+a^2}`,
      [
        `Given: f(t) = ${lead(A)}sin(${fmtNum(w)}t)`,
        '',
        String.raw`\mathcal{L}\{\sin(at)\} = \frac{a}{s^2+a^2}`,
        '',
        `Substitute a = ${fmtNum(w)} and multiply by ${fmtNum(A)}:`,
        lap(fn, res),
        '',
        String.raw`\boxed{${lap(fn, res)}}`,
      ],
      'The Laplace transform converts the sinusoid into a rational function in s.',
      LT
    );
  }

  const cos = s.match(/^([+-]?\d*\.?\d*)\*?cos\(([+-]?\d*\.?\d*)t\)$/);
  if (cos) {
    const A = coef(cos[1]);
    const w = coef(cos[2]);
    const fn = `${lead(A)}\\cos(${fmtNum(w)}t)`;
    const res = String.raw`\frac{${fmtNum(A)}s}{s^2+${fmtNum(w * w)}}`;
    return mathResult(
      lap(fn, res),
      'Laplace transform of a cosine function',
      String.raw`\mathcal{L}\{\cos(at)\} = \frac{s}{s^2+a^2}`,
      [
        `Given: f(t) = ${lead(A)}cos(${fmtNum(w)}t)`,
        '',
        String.raw`\mathcal{L}\{\cos(at)\} = \frac{s}{s^2+a^2}`,
        '',
        `Substitute a = ${fmtNum(w)} and multiply by ${fmtNum(A)}:`,
        lap(fn, res),
        '',
        String.raw`\boxed{${lap(fn, res)}}`,
      ],
      'The cosine transform has s in the numerator.',
      LT
    );
  }

  const exp = s.match(/^([+-]?\d*\.?\d*)\*?e\^\(?([+-]?\d*\.?\d*)t\)?$/);
  if (exp) {
    const A = coef(exp[1]);
    const a = coef(exp[2]);
    const fn = `${lead(A)}e^{${expArg(a, 't')}}`;
    const den = a === 0 ? 's' : a > 0 ? `s-${fmtNum(a)}` : `s+${fmtNum(-a)}`;
    const res = String.raw`\frac{${fmtNum(A)}}{${den}}`;
    return mathResult(
      lap(fn, res),
      'Laplace transform of an exponential function',
      String.raw`\mathcal{L}\{e^{at}\} = \frac{1}{s-a}`,
      [
        `Given: f(t) = ${lead(A)}e^(${expArg(a, 't')})`,
        '',
        'Use the standard pair:',
        '  L{e^(at)} = 1/(s-a)',
        '',
        String.raw`\boxed{${lap(fn, res)}}`,
      ],
      `The transform has a pole at s = ${fmtNum(a)}.`,
      LT
    );
  }

  return null;
}

function solveFourier(query: string): MathSolution | null {
  const t = cleanMathInput(query).toLowerCase();
  if (!t.includes('fourier') || /series|inverse/.test(t)) return null;

  const s = t
    .replace(/^.*?fourier(?:\s+transform)?(?:\s+of)?/, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, '')
    .replace(/[.?]+$/, '')
    .replace(/^f\(t\)=/, '');

  const FT = 'Fourier Transform';

  const sin = s.match(/^([+-]?\d*\.?\d*)\*?sin\(([+-]?\d*\.?\d*)t\)$/);
  if (sin) {
    const A = coef(sin[1]);
    const w = coef(sin[2]);
    return mathResult(
      `F{${lead(A)}sin(${fmtNum(w)}t)} = ${lead(A)}jπ[δ(ω+${fmtNum(w)}) - δ(ω-${fmtNum(w)})]`,
      'Fourier transform of a sinusoid',
      'F{f(t)} = ∫_(-∞)^∞ f(t)e^(-jωt)dt',
      [
        `Given: f(t) = ${lead(A)}sin(${fmtNum(w)}t)`,
        '',
        'Use the standard Fourier transform pair:',
        '  F{sin(ω_0t)} = jπ[δ(ω+ω_0) - δ(ω-ω_0)]',
        '',
        `Therefore: F{${lead(A)}sin(${fmtNum(w)}t)} = ${lead(A)}jπ[δ(ω+${fmtNum(w)}) - δ(ω-${fmtNum(w)})]`,
      ],
      'A sinusoid contains spectral components at positive and negative frequencies.',
      FT
    );
  }

  const cos = s.match(/^([+-]?\d*\.?\d*)\*?cos\(([+-]?\d*\.?\d*)t\)$/);
  if (cos) {
    const A = coef(cos[1]);
    const w = coef(cos[2]);
    return mathResult(
      `F{${lead(A)}cos(${fmtNum(w)}t)} = ${lead(A)}π[δ(ω-${fmtNum(w)}) + δ(ω+${fmtNum(w)})]`,
      'Fourier transform of a cosine',
      'F{cos(ω_0t)} = π[δ(ω-ω_0) + δ(ω+ω_0)]',
      [
        `Given: f(t) = ${lead(A)}cos(${fmtNum(w)}t)`,
        '',
        'Use the standard Fourier transform pair:',
        '  F{cos(ω_0t)} = π[δ(ω-ω_0) + δ(ω+ω_0)]',
        '',
        `Therefore: F{${lead(A)}cos(${fmtNum(w)}t)} = ${lead(A)}π[δ(ω-${fmtNum(w)}) + δ(ω+${fmtNum(w)})]`,
      ],
      'A cosine has equal spectral components at positive and negative frequencies.',
      FT
    );
  }

  return null;
}

function parseLinearXY(expr: string): { x: number; y: number; c: number } | null {
  const normalized = expr.replace(/\s+/g, '').replace(/\*/g, '');

  let x = 0;
  let y = 0;
  let c = 0;

  const xMatch = normalized.match(/([+-]?\d*\.?\d*)x/);
  const yMatch = normalized.match(/([+-]?\d*\.?\d*)y/);

  if (xMatch) x = coef(xMatch[1]);
  if (yMatch) y = coef(yMatch[1]);

  const withoutXY = normalized
    .replace(/[+-]?\d*\.?\d*x/g, '')
    .replace(/[+-]?\d*\.?\d*y/g, '');

  if (withoutXY) {
    c = parseFloat(withoutXY);
    if (!Number.isFinite(c)) return null;
  }

  if (!xMatch && !yMatch && !withoutXY) return null;
  return { x, y, c };
}

function solveExactEquation(query: string): MathSolution | null {
  const q = cleanMathInput(query);

  if (!/dx\s*[+-]|dy\s*=|M\(x/i.test(q) || !/dx|dy/i.test(q)) return null;

  const match = q.match(/(.+?)\s*dx\s*([+-])\s*(.+?)\s*dy\s*=\s*0/i);
  if (!match) return null;

  const left = parseLinearXY(match[1]);
  const right = parseLinearXY((match[2] === '-' ? '-' : '') + match[3]);

  if (!left || !right) return null;

  // M = left, N = right. Exactness requires dM/dy = dN/dx.
  if (Math.abs(left.y - right.x) > 1e-12) {
    return mathResult(
      'The equation is not exact in the detected form.',
      'First-order differential equation',
      '∂M/∂y = ∂N/∂x',
      [
        `M = ${formatPolynomial([left.x, left.c], 'x')} ${left.y >= 0 ? '+' : '-'} ${fmtNum(Math.abs(left.y))}y`,
        `N = ${formatPolynomial([right.y, right.c], 'y')} ${right.x >= 0 ? '+' : '-'} ${fmtNum(Math.abs(right.x))}x`,
        '',
        `∂M/∂y = ${fmtNum(left.y)}`,
        `∂N/∂x = ${fmtNum(right.x)}`,
        '',
        'Since the two partial derivatives are different, this equation is not exact.',
      ],
      'Try an integrating factor or another first-order method when the equation is not exact.',
      'Differential Equation'
    );
  }

  const F = sumTerms([
    { value: left.x / 2, variable: 'x^2' },
    { value: left.y, variable: 'xy' },
    { value: left.c, variable: 'x' },
    { value: right.y / 2, variable: 'y^2' },
    { value: right.c, variable: 'y' },
  ]);

  return mathResult(
    `${F} = C`,
    'Exact first-order differential equation',
    '∂M/∂y = ∂N/∂x',
    [
      'Write the equation as:',
      '  M(x,y)dx + N(x,y)dy = 0',
      '',
      `M(x,y) = ${fmtNum(left.x)}x ${left.y >= 0 ? '+' : '-'} ${fmtNum(Math.abs(left.y))}y ${left.c >= 0 ? '+' : '-'} ${fmtNum(Math.abs(left.c))}`,
      `N(x,y) = ${fmtNum(right.x)}x ${right.y >= 0 ? '+' : '-'} ${fmtNum(Math.abs(right.y))}y ${right.c >= 0 ? '+' : '-'} ${fmtNum(right.c)}`,
      '',
      `∂M/∂y = ${fmtNum(left.y)}`,
      `∂N/∂x = ${fmtNum(right.x)}`,
      '',
      'Because the partial derivatives are equal, the equation is exact.',
      '',
      'Integrating M with respect to x gives:',
      `  F(x,y) = ${F}`,
      '',
      'Therefore the implicit solution is:',
      `  ${F} = C`,
    ],
    'Exactness means a potential function F(x,y) exists such that dF = Mdx + Ndy.',
    'Differential Equation'
  );
}

/** Parse a deliberately small linear expression: sums of signed x/y terms and constants.
 * Parentheses, powers, fractions and products of variables are rejected so unsupported
 * algebra is handed to the AI rather than being guessed at locally.
 */
function parseLinearExpression(expression: string): {
  variable: 'x' | 'y' | null;
  coefficient: number;
  constant: number;
} | null {
  const compact = expression.replace(/\s+/g, '').replace(/\*/g, '');
  if (!compact) return null;

  const tokens = compact.match(/[+-]?[^+-]+/g);
  if (!tokens || tokens.join('') !== compact) return null;

  let variable: 'x' | 'y' | null = null;
  let coefficient = 0;
  let constant = 0;

  for (const token of tokens) {
    const sign = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');
    const match = body.match(/^((?:\d+(?:\.\d*)?|\.\d+)?)([xy]?)$/i);
    if (!match) return null;

    const numeric = match[1];
    const symbol = match[2]?.toLowerCase() as 'x' | 'y' | '';
    if (symbol) {
      if (variable && variable !== symbol) return null;
      variable = symbol;
      coefficient += sign * (numeric ? Number(numeric) : 1);
    } else {
      if (!numeric) return null;
      constant += sign * Number(numeric);
    }
  }

  if (!Number.isFinite(coefficient) || !Number.isFinite(constant)) return null;
  return { variable, coefficient, constant };
}

/** Solves only one-variable first-degree equations, with verification by substitution. */
function solveLinearEquation(query: string): MathSolution | null {
  let q = cleanMathInput(query).toLowerCase();
  q = q.replace(
    /^(?:please\s+)?(?:solve|find|determine|calculate)(?:\s+the\s+equation)?(?:\s+(?:for\s+)?[xy])?\s*[:,;-]?\s*/i,
    ''
  );

  if ((q.match(/=/g) ?? []).length !== 1) return null;
  const [leftText, rightText] = q.split('=');
  if (!leftText || !rightText) return null;

  const left = parseLinearExpression(leftText);
  const right = parseLinearExpression(rightText);
  if (!left || !right) return null;

  const variables = [left.variable, right.variable].filter(Boolean);
  if (variables.length === 0) return null;
  if (left.variable && right.variable && left.variable !== right.variable) return null;
  const variable = (left.variable ?? right.variable) as 'x' | 'y';

  const netCoefficient = left.coefficient - right.coefficient;
  const netConstant = right.constant - left.constant;
  const steps = [
    `Given: ${leftText.trim()} = ${rightText.trim()}`,
    '',
    'Collect the variable terms on the left and constants on the right:',
    `  (${fmtNum(left.coefficient)} - (${fmtNum(right.coefficient)}))${variable} = ${fmtNum(right.constant)} - (${fmtNum(left.constant)})`,
    `  ${fmtNum(netCoefficient)}${variable} = ${fmtNum(netConstant)}`,
    '',
  ];

  if (Math.abs(netCoefficient) < 1e-12) {
    if (Math.abs(netConstant) < 1e-12) {
      steps.push('Both sides reduce to the same expression, so the equation is true for every value of the variable.');
      return mathResult(
        'Infinitely many solutions',
        'Linear equation — identity',
        'ax + c = bx + d',
        steps,
        'Both sides are equivalent; every real value of the variable satisfies the equation.',
        'Algebraic Equation'
      );
    }

    steps.push('The variable terms cancel but the constants are unequal, so the equation is inconsistent.');
    return mathResult(
      'No solution',
      'Linear equation — inconsistent',
      'ax + c = bx + d',
      steps,
      'The same variable coefficient appears on both sides, but the constants differ.',
      'Algebraic Equation'
    );
  }

  const value = netConstant / netCoefficient;
  if (!Number.isFinite(value)) return null;
  const leftValue = left.coefficient * value + left.constant;
  const rightValue = right.coefficient * value + right.constant;

  steps.push(
    `Divide both sides by ${fmtNum(netCoefficient)}:`,
    `  ${variable} = ${fmtNum(netConstant)} / ${fmtNum(netCoefficient)}`,
    `  ${variable} = ${fmtNum(value)}`,
    '',
    'Verify by substitution into the original equation:',
    `  Left side = ${fmtNum(left.coefficient)}(${fmtNum(value)}) + (${fmtNum(left.constant)}) = ${fmtNum(leftValue)}`,
    `  Right side = ${fmtNum(right.coefficient)}(${fmtNum(value)}) + (${fmtNum(right.constant)}) = ${fmtNum(rightValue)}`,
    `  ${Math.abs(leftValue - rightValue) < 1e-8 * Math.max(1, Math.abs(leftValue), Math.abs(rightValue)) ? 'Both sides agree ✓' : 'Numerical verification requires review.'}`
  );

  return mathResult(
    `${variable} = ${fmtNum(value)}`,
    'One-variable linear equation',
    `(${fmtNum(left.coefficient)} - (${fmtNum(right.coefficient)}))${variable} = ${fmtNum(right.constant)} - (${fmtNum(left.constant)})`,
    steps,
    'The equation is solved by collecting like terms, isolating the variable, and checking the result in the original equation.',
    'Algebraic Equation'
  );
}


/** Parse a restricted numeric quadratic polynomial without evaluating user code.
 * Supported terms are constants, x/y, and x^2/y^2 with optional numeric
 * coefficients. Parentheses, fractions, products of variables, and higher powers
 * are intentionally rejected and left to the existing fallback.
 */
function parseQuadraticPolynomial(expression: string): {
  variable: 'x' | 'y' | null;
  a: number;
  b: number;
  c: number;
} | null {
  const compact = expression.replace(/[\s*]/g, '');
  if (!compact || /[()\/=]/.test(compact)) return null;

  const tokens = compact.match(/[+-]?[^+-]+/g);
  if (!tokens || tokens.join('') !== compact) return null;

  let variable: 'x' | 'y' | null = null;
  let a = 0;
  let b = 0;
  let c = 0;

  for (const token of tokens) {
    const sign = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');
    const variableTerm = body.match(/^((?:\d+(?:\.\d*)?|\.\d+)?)([xy])(?:\^([12]))?$/i);

    if (variableTerm) {
      const numeric = variableTerm[1];
      const currentVariable = variableTerm[2].toLowerCase() as 'x' | 'y';
      const power = variableTerm[3] ? Number(variableTerm[3]) : 1;
      if (variable && variable !== currentVariable) return null;
      variable = currentVariable;

      const coefficient = sign * (numeric ? Number(numeric) : 1);
      if (power === 2) a += coefficient;
      else b += coefficient;
      continue;
    }

    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(body)) return null;
    c += sign * Number(body);
  }

  if (![a, b, c].every(Number.isFinite)) return null;
  return { variable, a, b, c };
}

function normalizeQuadraticPrompt(query: string): string {
  return cleanMathInput(query)
    .toLowerCase()
    .replace(/²/g, '^2')
    .replace(/\*\*/g, '^')
    .replace(/^(?:please\s+)?(?:solve|find|determine|calculate)\s+/i, '')
    .replace(/^(?:the\s+)?(?:quadratic\s+)?equation\s*[:,]?\s*/i, '')
    .replace(/^for\s+[xy]\s*[:,;-]?\s*/i, '')
    .replace(/^(?:the\s+)?(?:roots?|solutions?)\s+of\s+/i, '')
    .replace(/\s+(?:for|in terms of)\s+[xy]\s*$/i, '')
    .replace(/[?.]+$/, '')
    .trim();
}

/** Solve a single-variable quadratic using the discriminant and quadratic formula. */
function solveQuadraticEquation(query: string): MathSolution | null {
  const q = normalizeQuadraticPrompt(query);
  if ((q.match(/=/g) ?? []).length !== 1) return null;

  const [leftText, rightText] = q.split('=');
  if (!leftText?.trim() || !rightText?.trim()) return null;

  const left = parseQuadraticPolynomial(leftText);
  const right = parseQuadraticPolynomial(rightText);
  if (!left || !right) return null;
  if (left.variable && right.variable && left.variable !== right.variable) return null;

  const variable = (left.variable ?? right.variable) as 'x' | 'y' | null;
  if (!variable) return null;

  const a = left.a - right.a;
  const b = left.b - right.b;
  const c = left.c - right.c;
  // Leave true linear equations to solveLinearEquation below.
  if (Math.abs(a) < 1e-12) return null;

  const standardForm = `${formatPolynomial([a, b, c], variable)} = 0`;
  let discriminant = b * b - 4 * a * c;
  const tolerance = 1e-12 * Math.max(1, b * b, Math.abs(4 * a * c));
  if (Math.abs(discriminant) <= tolerance) discriminant = 0;

  const steps = [
    `Given: ${leftText.trim()} = ${rightText.trim()}`,
    '',
    'Bring all terms to one side and write the equation in standard form:',
    `  ${standardForm}`,
    `  a = ${fmtNum(a)}, b = ${fmtNum(b)}, c = ${fmtNum(c)}`,
    '',
    'Use the discriminant to determine the nature of the roots:',
    `  D = b^2 - 4ac = (${fmtNum(b)})^2 - 4(${fmtNum(a)})(${fmtNum(c)}) = ${fmtNum(discriminant)}`,
    '',
    'Quadratic formula:',
    `  ${variable} = (-b ± √D) / (2a)`,
  ];

  if (discriminant < 0) {
    const realPart = -b / (2 * a);
    const imaginaryPart = Math.sqrt(-discriminant) / Math.abs(2 * a);
    const isIntegerLike = (n: number) => Math.abs(n - Math.round(n)) < 1e-10;
    const approximation = isIntegerLike(realPart) && isIntegerLike(imaginaryPart) ? '=' : '≈';
    steps.push(
      '',
      'Because D < 0, the equation has no real roots; its two roots are a complex-conjugate pair.',
      `  ${variable} ${approximation} ${fmtNum(realPart)} ± ${fmtNum(imaginaryPart)}i`
    );
    return mathResult(
      `${variable} ${approximation} ${fmtNum(realPart)} ± ${fmtNum(imaginaryPart)}i`,
      'Quadratic equation with complex roots',
      'D = b^2 - 4ac; x = (-b ± √D)/(2a)',
      steps,
      'A negative discriminant means the quadratic has no real roots. The displayed pair is expressed using complex numbers.',
      'Quadratic Equation'
    );
  }

  const sqrtD = Math.sqrt(discriminant);
  const roots = discriminant === 0
    ? [-b / (2 * a)]
    : [(-b + sqrtD) / (2 * a), (-b - sqrtD) / (2 * a)];
  const rootText = (root: number) => {
    const exactInteger = Math.abs(root - Math.round(root)) < 1e-10;
    return `${variable} ${exactInteger ? '=' : '≈'} ${fmtNum(root)}`;
  };

  steps.push('');
  if (discriminant === 0) {
    steps.push(
      'Since D = 0, the quadratic has one repeated real root:',
      `  ${variable} = -(${fmtNum(b)}) / (2 × ${fmtNum(a)}) = ${fmtNum(roots[0])}`
    );
  } else {
    steps.push(
      'Substitute the coefficients into the quadratic formula:',
      `  ${variable}_1 = (-(${fmtNum(b)}) + √${fmtNum(discriminant)}) / (2 × ${fmtNum(a)}) = ${fmtNum(roots[0])}`,
      `  ${variable}_2 = (-(${fmtNum(b)}) - √${fmtNum(discriminant)}) / (2 × ${fmtNum(a)}) = ${fmtNum(roots[1])}`
    );
  }

  steps.push('', 'Verification by substitution into the standard-form polynomial:');
  for (const root of roots) {
    let residual = a * root * root + b * root + c;
    if (Math.abs(residual) < 1e-8 * Math.max(1, Math.abs(a * root * root), Math.abs(b * root), Math.abs(c))) {
      residual = 0;
    }
    steps.push(`  f(${fmtNum(root)}) = ${fmtNum(a)}(${fmtNum(root)})^2 + (${fmtNum(b)})(${fmtNum(root)}) + (${fmtNum(c)}) = ${fmtNum(residual)}`);
  }

  return mathResult(
    roots.length === 1
      ? rootText(roots[0])
      : `${rootText(roots[0])} or ${rootText(roots[1])}`,
    discriminant === 0 ? 'Quadratic equation — repeated real root' : 'Quadratic equation — two real roots',
    'x = (-b ± √(b^2 - 4ac)) / (2a)',
    steps,
    discriminant === 0
      ? 'A zero discriminant gives one real root with multiplicity two.'
      : 'The discriminant is positive, so the quadratic has two distinct real roots. Substitution checks both roots against the standard-form equation.',
    'Quadratic Equation'
  );
}

/** Parse a restricted polynomial with real numeric coefficients, up to degree three.
 * Accepts constants and x/y terms such as 2x^3 - x^2 + 4x - 7. Parentheses,
 * fractions, products of variables, and non-numeric coefficients are rejected.
 */
function parseCubicPolynomial(expression: string): {
  variable: 'x' | 'y' | null;
  a: number;
  b: number;
  c: number;
  d: number;
} | null {
  const compact = expression.replace(/[\s*]/g, '');
  if (!compact || /[()\/=]/.test(compact)) return null;
  const tokens = compact.match(/[+-]?[^+-]+/g);
  if (!tokens || tokens.join('') !== compact) return null;

  let variable: 'x' | 'y' | null = null;
  let a = 0, b = 0, c = 0, d = 0;
  for (const token of tokens) {
    const sign = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');
    const variableTerm = body.match(/^((?:\d+(?:\.\d*)?|\.\d+)?)([xy])(?:\^([123]))?$/i);
    if (variableTerm) {
      const numeric = variableTerm[1];
      const currentVariable = variableTerm[2].toLowerCase() as 'x' | 'y';
      const power = variableTerm[3] ? Number(variableTerm[3]) : 1;
      if (variable && variable !== currentVariable) return null;
      variable = currentVariable;
      const coefficient = sign * (numeric ? Number(numeric) : 1);
      if (power === 3) a += coefficient;
      else if (power === 2) b += coefficient;
      else c += coefficient;
      continue;
    }
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(body)) return null;
    d += sign * Number(body);
  }
  if (![a, b, c, d].every(Number.isFinite)) return null;
  return { variable, a, b, c, d };
}

function normalizeCubicPrompt(query: string): string {
  return cleanMathInput(query)
    .toLowerCase()
    .replace(/([xy])\s*³/g, '$1^3')
    .replace(/([xy])\s*²/g, '$1^2')
    .replace(/([xy])\s*\^\s*\{([123])\}/g, '$1^$2')
    .replace(/\*\*/g, '^')
    .replace(/^(?:please\s+)?(?:solve|find|determine|calculate)\s+/i, '')
    .replace(/^(?:the\s+)?(?:(?:cubic|third[- ]degree|polynomial)\s+)?equation\s*[:,]?\s*/i, '')
    .replace(/^for\s+[xy]\s*[:,;-]?\s*/i, '')
    .replace(/^(?:the\s+)?(?:roots?|solutions?)\s+of\s+/i, '')
    .replace(/\s+(?:for|in terms of)\s+[xy]\s*$/i, '')
    .replace(/[?.]+$/, '')
    .trim();
}

function accurateNum(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (Math.abs(n) < 5e-13) return '0';
  if (Number.isInteger(n) && Math.abs(n) < 1e12) return String(n);
  return Number(n.toPrecision(9)).toString();
}

type CubicRoot = { re: number; im: number; multiplicity?: number };

function cubicResidual(a: number, b: number, c: number, d: number, root: CubicRoot): number {
  const { re: x, im: y } = root;
  const x2 = x * x - y * y;
  const y2 = 2 * x * y;
  const x3 = x2 * x - y2 * y;
  const y3 = x2 * y + y2 * x;
  const real = a * x3 + b * x2 + c * x + d;
  const imag = a * y3 + b * y2 + c * y;
  return Math.hypot(real, imag);
}

/** Solve a numeric cubic with Cardano's method and verify every returned root. */
function solveCubicEquation(query: string): MathSolution | null {
  const q = normalizeCubicPrompt(query);
  if ((q.match(/=/g) ?? []).length !== 1) return null;
  const [leftText, rightText] = q.split('=');
  if (!leftText?.trim() || !rightText?.trim()) return null;
  const left = parseCubicPolynomial(leftText);
  const right = parseCubicPolynomial(rightText);
  if (!left || !right) return null;
  if (left.variable && right.variable && left.variable !== right.variable) return null;

  const variable = (left.variable ?? right.variable) as 'x' | 'y' | null;
  if (!variable) return null;
  const a = left.a - right.a;
  const b = left.b - right.b;
  const c = left.c - right.c;
  const d = left.d - right.d;
  if (Math.abs(a) < 1e-14) return null; // let quadratic/linear handlers try it

  const standard = `${formatCubicPolynomial(a, b, c, d, variable)} = 0`;
  const p = (3 * a * c - b * b) / (3 * a * a);
  const qDepressed = (2 * b * b * b - 9 * a * b * c + 27 * a * a * d) / (27 * a * a * a);
  const shift = b / (3 * a);
  let delta = (qDepressed / 2) ** 2 + (p / 3) ** 3;
  const deltaTolerance = 1e-12 * Math.max(1, Math.abs((qDepressed / 2) ** 2), Math.abs((p / 3) ** 3));
  if (Math.abs(delta) <= deltaTolerance) delta = 0;

  const roots: CubicRoot[] = [];
  const steps: string[] = [
    `Given: ${leftText.trim()} = ${rightText.trim()}`,
    '',
    'Bring all terms to one side and write the cubic in standard form:',
    `  ${standard}`,
    `  a = ${accurateNum(a)}, b = ${accurateNum(b)}, c = ${accurateNum(c)}, d = ${accurateNum(d)}`,
    '',
    'Divide by a and remove the squared term using the substitution t = x + b/(3a), so the depressed cubic is t^3 + pt + q = 0.',
    `  p = (3ac - b^2)/(3a^2) = ${accurateNum(p)}`,
    `  q = (2b^3 - 9abc + 27a^2d)/(27a^3) = ${accurateNum(qDepressed)}`,
    `  Original variable = t - b/(3a) = t ${shift >= 0 ? '-' : '+'} ${accurateNum(Math.abs(shift))}`,
    '',
    `Calculate Cardano's discriminant: Δ = (q/2)^2 + (p/3)^3 = ${accurateNum(delta)}.`,
  ];

  if (delta > 0) {
    const sqrtDelta = Math.sqrt(delta);
    const uArgument = -qDepressed / 2 + sqrtDelta;
    const vArgument = -qDepressed / 2 - sqrtDelta;
    // Math.cbrt is essential here: unlike **(1/3), it preserves negative real cube roots.
    const u = Math.cbrt(uArgument);
    const v = Math.cbrt(vArgument);
    const realDepressed = u + v;
    const realRoot = realDepressed - shift;
    const pairReal = -realDepressed / 2 - shift;
    const pairImag = Math.sqrt(3) / 2 * (u - v);
    roots.push({ re: realRoot, im: 0 }, { re: pairReal, im: pairImag }, { re: pairReal, im: -pairImag });
    steps.push(
      '',
      'Because Δ > 0, there is one real root and one complex-conjugate pair.',
      `  u^3 = -q/2 + √Δ = ${accurateNum(uArgument)}`,
      `  u = ∛(${accurateNum(uArgument)}) = ${accurateNum(u)}`,
      `  v^3 = -q/2 - √Δ = ${accurateNum(vArgument)}`,
      `  v = ∛(${accurateNum(vArgument)}) = ${accurateNum(v)}`,
      `  Real root = u + v - b/(3a) = ${accurateNum(u)} + (${accurateNum(v)}) ${shift >= 0 ? '-' : '+'} ${accurateNum(Math.abs(shift))} = ${accurateNum(realRoot)}`,
      `  Complex roots = ${accurateNum(pairReal)} ± ${accurateNum(Math.abs(pairImag))}i`,
    );
  } else if (delta === 0) {
    const u = Math.cbrt(-qDepressed / 2);
    if (Math.abs(u) <= 1e-12) {
      roots.push({ re: -shift, im: 0, multiplicity: 3 });
    } else {
      roots.push({ re: 2 * u - shift, im: 0 }, { re: -u - shift, im: 0, multiplicity: 2 });
    }
    steps.push('', 'Because Δ = 0, the cubic has repeated real root(s).', `  u = ∛(-q/2) = ${accurateNum(u)}`);
    for (const root of roots) {
      steps.push(`  ${variable} = ${accurateNum(root.re)}${root.multiplicity ? ` (multiplicity ${root.multiplicity})` : ''}`);
    }
  } else {
    // Δ < 0 implies p < 0 and yields three distinct real roots via the trigonometric form.
    if (!(p < 0)) return null;
    const radius = 2 * Math.sqrt(-p / 3);
    const acosArg = Math.max(-1, Math.min(1, (3 * qDepressed / (2 * p)) * Math.sqrt(-3 / p)));
    const theta = Math.acos(acosArg) / 3;
    const values = [0, 1, 2].map(k => radius * Math.cos(theta - 2 * Math.PI * k / 3) - shift).sort((x, y) => x - y);
    values.forEach(re => roots.push({ re, im: 0 }));
    steps.push(
      '',
      'Because Δ < 0, the equation has three distinct real roots. Use the trigonometric form of Cardano’s method:',
      `  r = 2√(-p/3) = ${accurateNum(radius)}`,
      `  θ = (1/3) arccos(${accurateNum(acosArg)}) = ${accurateNum(theta)} radians`,
      ...roots.map((root, i) => `  ${variable}${i + 1} = ${accurateNum(root.re)}`),
    );
  }

  // Verification boundary: reject this local result unless every root satisfies the original polynomial.
  const verified = roots.every(root => {
    const residual = cubicResidual(a, b, c, d, root);
    const zMagnitude = Math.hypot(root.re, root.im);
    const bound = Math.max(1, Math.abs(a) * zMagnitude ** 3 + Math.abs(b) * zMagnitude ** 2 + Math.abs(c) * zMagnitude + Math.abs(d));
    return Number.isFinite(residual) && residual <= 1e-7 * bound;
  });

  if (!verified) return null;

  steps.push('', 'Verification by substitution into the original standard-form polynomial:');
  for (const root of roots) {
    const residual = cubicResidual(a, b, c, d, root);
    const bound = Math.max(1, Math.abs(a) * Math.hypot(root.re, root.im) ** 3 + Math.abs(b) * Math.hypot(root.re, root.im) ** 2 + Math.abs(c) * Math.hypot(root.re, root.im) + Math.abs(d));
    steps.push(`  f(${accurateNum(root.re)}${root.im === 0 ? '' : `${root.im < 0 ? ' - ' : ' + '}${accurateNum(Math.abs(root.im))}i`}) residual magnitude = ${residual <= 1e-7 * bound ? 'approximately 0 ✓' : accurateNum(residual)}`);
  }

  let answer: string;
  if (delta > 0) {
    const real = roots[0];
    const pair = roots[1];
    answer = `${variable} ≈ ${accurateNum(real.re)}; ${variable} ≈ ${accurateNum(pair.re)} ± ${accurateNum(Math.abs(pair.im))}i`;
  } else {
    answer = roots.map(root => `${variable} = ${accurateNum(root.re)}${root.multiplicity ? ` (multiplicity ${root.multiplicity})` : ''}`).join('; ');
  }

  return mathResult(
    answer,
    delta > 0 ? 'Cubic equation — one real root and two complex-conjugate roots' : delta === 0 ? 'Cubic equation — repeated real root(s)' : 'Cubic equation — three distinct real roots',
    't^3 + pt + q = 0; Δ = (q/2)^2 + (p/3)^3',
    steps,
    `All ${roots.length} reported root value(s) passed substitution into the original polynomial within a scaled numerical tolerance.`,
    'Cubic Equation'
  );
}

function formatCubicPolynomial(a: number, b: number, c: number, d: number, variable: string): string {
  const terms: { coefficient: number; power: number }[] = [
    { coefficient: a, power: 3 }, { coefficient: b, power: 2 }, { coefficient: c, power: 1 }, { coefficient: d, power: 0 },
  ];
  let out = '';
  for (const term of terms) {
    if (Math.abs(term.coefficient) < 1e-12) continue;
    const negative = term.coefficient < 0;
    const magnitude = Math.abs(term.coefficient);
    const variablePart = term.power === 0 ? '' : term.power === 1 ? variable : `${variable}^${term.power}`;
    const coefficient = term.power > 0 && Math.abs(magnitude - 1) < 1e-12 ? '' : accurateNum(magnitude);
    const body = `${coefficient}${variablePart}`;
    if (!out) out = `${negative ? '-' : ''}${body}`;
    else out += ` ${negative ? '-' : '+'} ${body}`;
  }
  return out || '0';
}

// ── Sums of simple terms: c·x^n, c·e^(kx), c·sin(kx), c·cos(kx) ──
// Derivatives, integrals and definite integrals of these are exact, so they never need the AI.
type CalcTerm = { kind: 'poly' | 'exp' | 'sin' | 'cos'; c: number; n: number };

function parseCalcTerms(expr: string): CalcTerm[] | null {
  const s = expr.replace(/\s+/g, '').replace(/\*/g, '').replace(/²/g, '^2').replace(/³/g, '^3').toLowerCase();
  if (!s) return null;
  const parts = s.split(/(?<![\^(])(?=[+-])/).filter(Boolean);
  const terms: CalcTerm[] = [];
  for (const part of parts) {
    let m: RegExpMatchArray | null;
    if ((m = part.match(/^([+-]?\d*\.?\d*)x(?:\^\(?([+-]?\d*\.?\d+)\)?)?$/))) {
      terms.push({ kind: 'poly', c: coef(m[1]), n: m[2] !== undefined ? parseFloat(m[2]) : 1 });
    } else if ((m = part.match(/^([+-]?\d*\.?\d*)e\^\(?([+-]?\d*\.?\d*)x\)?$/))) {
      terms.push({ kind: 'exp', c: coef(m[1]), n: coef(m[2]) });
    } else if ((m = part.match(/^([+-]?\d*\.?\d*)(sin|cos)\(([+-]?\d*\.?\d*)x\)$/))) {
      terms.push({ kind: m[2] as 'sin' | 'cos', c: coef(m[1]), n: coef(m[3]) });
    } else if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(part)) {
      terms.push({ kind: 'poly', c: parseFloat(part), n: 0 });
    } else {
      return null;
    }
  }
  return terms.length ? terms : null;
}

function termItem(t: CalcTerm): { value: number; variable: string } {
  if (t.kind === 'poly') {
    return { value: t.c, variable: t.n === 0 ? '' : t.n === 1 ? 'x' : t.n < 0 ? `x^(${fmtNum(t.n)})` : `x^${fmtNum(t.n)}` };
  }
  const arg = expArg(t.n, 'x');
  return { value: t.c, variable: t.kind === 'exp' ? `e^(${arg})` : `${t.kind}(${arg})` };
}

function derivTerm(t: CalcTerm): CalcTerm | null {
  if (t.kind === 'poly') return t.n === 0 ? null : { kind: 'poly', c: t.c * t.n, n: t.n - 1 };
  if (t.kind === 'exp') return { kind: 'exp', c: t.c * t.n, n: t.n };
  if (t.kind === 'sin') return { kind: 'cos', c: t.c * t.n, n: t.n };
  return { kind: 'sin', c: -t.c * t.n, n: t.n };
}

type Anti = { term?: CalcTerm; log?: number };

function antiTerm(t: CalcTerm): Anti | null {
  if (t.kind === 'poly') {
    if (Math.abs(t.n + 1) < 1e-12) return { log: t.c };
    return { term: { kind: 'poly', c: t.c / (t.n + 1), n: t.n + 1 } };
  }
  if (Math.abs(t.n) < 1e-12) return null;
  if (t.kind === 'exp') return { term: { kind: 'exp', c: t.c / t.n, n: t.n } };
  if (t.kind === 'sin') return { term: { kind: 'cos', c: -t.c / t.n, n: t.n } };
  return { term: { kind: 'sin', c: t.c / t.n, n: t.n } };
}

const antiText = (a: Anti) =>
  a.term ? sumTerms([termItem(a.term)]) : sumTerms([{ value: a.log ?? 0, variable: 'ln|x|' }]);

function evalCalcTerm(t: CalcTerm, x: number): number {
  if (t.kind === 'poly') return t.c * Math.pow(x, t.n);
  if (t.kind === 'exp') return t.c * Math.exp(t.n * x);
  return t.c * (t.kind === 'sin' ? Math.sin(t.n * x) : Math.cos(t.n * x));
}

function solveSumDifferentiation(query: string): MathSolution | null {
  const q = cleanMathInput(query);
  if (!/\b(?:differentiate|derivative)\b|d\/dx/i.test(q)) return null;
  const expr = q
    .replace(/.*?\b(?:differentiate|derivative\s+of|derivative|find\s+d\/dx\s+of|d\/dx\s+of|d\/dx)\b/i, '')
    .replace(/^\s*(?:of|:)\s*/i, '')
    .replace(/^\s*(?:y|f\(x\))\s*=\s*/i, '')
    .replace(/\bwith respect to x\b/i, '')
    .replace(/[.?]+$/, '');
  const terms = parseCalcTerms(expr);
  if (!terms) return null;
  const pairs = terms.map((t) => ({ t, d: derivTerm(t) }));
  const result = sumTerms(pairs.flatMap((p) => (p.d ? [termItem(p.d)] : [])));
  return mathResult(
    `dy/dx = ${result}`,
    'Derivative, term by term',
    'd(x^n)/dx = nx^(n-1)   |   d(e^(kx))/dx = ke^(kx)   |   d(sin kx)/dx = k cos kx   |   d(cos kx)/dx = -k sin kx',
    [
      `Given: y = ${sumTerms(terms.map(termItem))}`,
      '',
      'The derivative of a sum is the sum of the derivatives, so differentiate each term on its own:',
      ...pairs.map((p) => `  d/dx[${sumTerms([termItem(p.t)])}] = ${p.d ? sumTerms([termItem(p.d)]) : '0'}`),
      '',
      `Therefore: dy/dx = ${result}`,
    ],
    'Each term follows its own rule: the power rule, or the chain rule for the exponential and trigonometric terms.',
    'Calculus'
  );
}

function solveSumIntegration(query: string): MathSolution | null {
  const t0 = cleanMathInput(query);
  if (!/\b(?:integrate|integral)\b|∫/i.test(t0)) return null;
  if (/\b(?:from|between|limits?|definite|contour|around|residue)\b|∮|\bz\b/i.test(t0)) return null;
  const body = t0
    .replace(/[∫∮]/g, ' ')
    .replace(/^.*?\b(?:integrate|integral\s+of|integral)\b/i, '')
    .replace(/\bwith respect to \w\b/gi, '')
    .replace(/^\s*(?:of|:)\s*/i, '')
    .replace(/[.?]+$/, '')
    .replace(/\s*d\s*x\s*$/i, '');
  const terms = parseCalcTerms(body);
  if (!terms) return null;
  const antis = terms.map(antiTerm);
  if (antis.some((a) => a === null)) return null;
  const parts = antis as Anti[];
  const integrand = sumTerms(terms.map(termItem));
  const result = parts.map((a, i) => (i === 0 ? antiText(a) : antiText(a).replace(/^(-?)/, (m) => (m ? '- ' : '+ ')))).join(' ');
  return mathResult(
    `∫(${integrand}) dx = ${result} + C`,
    'Integration, term by term',
    '∫x^n dx = x^(n+1)/(n+1) + C   |   ∫e^(kx) dx = e^(kx)/k + C   |   ∫sin kx dx = -cos kx / k + C   |   ∫cos kx dx = sin kx / k + C',
    [
      `Given: ∫(${integrand}) dx`,
      '',
      'Integrate each term on its own and add one constant of integration:',
      ...terms.map((tm, i) => `  ∫${sumTerms([termItem(tm)])} dx = ${antiText(parts[i])}`),
      '',
      `Therefore: ∫(${integrand}) dx = ${result} + C`,
      '',
      'Check: differentiating the result gives back the original integrand.',
    ],
    'The integral of a sum is the sum of the integrals, with a single constant C for the whole answer.',
    'Calculus'
  );
}

function parseLimit(raw: string): number | null {
  const t = raw.replace(/\s+/g, '').replace(/π/g, 'pi').toLowerCase();
  const m = t.match(/^([+-]?\d*\.?\d*)\*?(pi)?(?:\/(\d*\.?\d+))?$/);
  if (!m) return null;
  if (!m[2] && (m[1] === '' || m[1] === '+' || m[1] === '-')) return null;
  const k = m[2] ? coef(m[1]) : parseFloat(m[1]);
  const v = (k * (m[2] ? Math.PI : 1)) / (m[3] ? parseFloat(m[3]) : 1);
  return Number.isFinite(v) ? v : null;
}

function solveDefiniteIntegral(query: string): MathSolution | null {
  const t = cleanMathInput(query);
  if (!/\b(?:integrate|integral|evaluate)\b|∫/i.test(t) || /∮|\bcontour\b|\bresidue\b/i.test(t)) return null;
  const lim = t.match(/\b(?:from|between)\s+(.+?)\s+(?:to|and)\s+(\S+?)\s*[.?]?\s*$/i);
  if (!lim || lim.index === undefined) return null;
  const a = parseLimit(lim[1]);
  const b = parseLimit(lim[2]);
  if (a === null || b === null) return null;
  const body = t
    .slice(0, lim.index)
    .replace(/∫/g, ' ')
    .replace(/^.*\b(?:integrate|integral\s+of|integral)\b/i, '')
    .replace(/^\s*(?:evaluate|compute|calculate|find)\b/i, '')
    .replace(/\bwith respect to \w\b/gi, '')
    .replace(/^\s*(?:of|:)\s*/i, '')
    .replace(/[.,;:]+\s*$/, '')
    .replace(/\s*d\s*x\s*$/i, '');
  const terms = parseCalcTerms(body);
  if (!terms) return null;
  const antis = terms.map(antiTerm);
  if (antis.some((x) => x === null)) return null;
  const parts = antis as Anti[];
  // a 1/x term has no value when the interval crosses zero
  if (parts.some((x) => x.log !== undefined) && !((a > 0 && b > 0) || (a < 0 && b < 0))) return null;

  const F = (x: number) =>
    parts.reduce((sum, an) => sum + (an.term ? evalCalcTerm(an.term, x) : (an.log ?? 0) * Math.log(Math.abs(x))), 0);
  const Fa = F(a);
  const Fb = F(b);
  const value = Fb - Fa;
  if (!Number.isFinite(value)) return null;

  const num = (v: number) => String(Number(v.toPrecision(8)));
  const sign = Math.abs(value - Math.round(value)) < 1e-9 ? '=' : '≈';
  const integrand = sumTerms(terms.map(termItem));
  const anti = parts.map((x, i) => (i === 0 ? antiText(x) : antiText(x).replace(/^(-?)/, (m) => (m ? '- ' : '+ ')))).join(' ');
  return mathResult(
    `∫ from ${lim[1].trim()} to ${lim[2].trim()} of (${integrand}) dx ${sign} ${num(value)}`,
    'Definite integral by the fundamental theorem of calculus',
    '∫_a^b f(x) dx = F(b) - F(a)',
    [
      `Given: ∫ from ${lim[1].trim()} to ${lim[2].trim()} of (${integrand}) dx`,
      '',
      'Find an antiderivative, term by term:',
      `  F(x) = ${anti}`,
      '',
      'Apply the limits:',
      `  F(${num(b)}) = ${num(Fb)}`,
      `  F(${num(a)}) = ${num(Fa)}`,
      `  F(b) - F(a) = ${num(Fb)} - (${num(Fa)})`,
      '',
      `Therefore: the integral ${sign} ${num(value)}`,
    ],
    'The constant of integration cancels when the two limits are applied, so a definite integral is a single number.',
    'Calculus'
  );
}

function solveInverseLaplace(query: string): MathSolution | null {
  const t = cleanMathInput(query).toLowerCase();
  if (!/inverse\s+laplace/.test(t)) return null;
  const s = t
    .replace(/^.*?inverse\s+laplace(?:\s+transform)?(?:\s+of)?/, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, '')
    .replace(/²/g, '^2')
    .replace(/[.?]+$/, '')
    .replace(/^f\(s\)=/, '');
  const fac = (n: number) => {
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  };
  const done = (fTex: string, resTex: string, rule: string) => {
    const line = String.raw`\mathcal{L}^{-1}\left\{${fTex}\right\} = ${resTex}`;
    return mathResult(
      line,
      'Inverse Laplace transform from the table of standard pairs',
      rule,
      [`Given: F(s) = ${s}`, '', 'Match F(s) with a standard table entry:', rule, '', String.raw`\boxed{${line}}`],
      'Simple rational functions of s invert directly using the standard Laplace pairs.',
      'Inverse Laplace Transform'
    );
  };
  const pw = (n: number) => (n === 1 ? 't' : `t^{${n}}`);
  let m: RegExpMatchArray | null;

  // k/s^n
  if ((m = s.match(/^([+-]?\d*\.?\d*)\/s(?:\^(\d+))?$/))) {
    const k = coef(m[1]);
    const n = m[2] ? parseInt(m[2], 10) : 1;
    if (n < 1 || n > 8) return null;
    const c = k / fac(n - 1);
    const res = n === 1 ? fmtNum(k) : `${lead(c)}${pw(n - 1)}`;
    return done(String.raw`\frac{${fmtNum(k)}}{s${n > 1 ? `^{${n}}` : ''}}`, res, String.raw`\mathcal{L}^{-1}\left\{\frac{1}{s^{n}}\right\} = \frac{t^{n-1}}{(n-1)!}`);
  }

  // k/(s±a)^n
  if ((m = s.match(/^([+-]?\d*\.?\d*)\/\(s([+-])(\d*\.?\d+)\)(?:\^(\d+))?$/))) {
    const k = coef(m[1]);
    const a = parseFloat(m[3]);
    const n = m[4] ? parseInt(m[4], 10) : 1;
    if (n < 1 || n > 8) return null;
    const rate = m[2] === '+' ? -a : a;
    const c = k / fac(n - 1);
    const res = `${lead(c)}${n > 1 ? pw(n - 1) : ''}e^{${expArg(rate, 't')}}`;
    const den = `(s${m[2]}${fmtNum(a)})${n > 1 ? `^{${n}}` : ''}`;
    return done(String.raw`\frac{${fmtNum(k)}}{${den}}`, res, String.raw`\mathcal{L}^{-1}\left\{\frac{1}{(s-a)^{n}}\right\} = \frac{t^{n-1}e^{at}}{(n-1)!}`);
  }

  // k/(s^2+w^2)
  if ((m = s.match(/^([+-]?\d*\.?\d*)\/\(s\^2\+(\d*\.?\d+)\)$/))) {
    const k = coef(m[1]);
    const w = Math.sqrt(parseFloat(m[2]));
    if (!(w > 0)) return null;
    return done(String.raw`\frac{${fmtNum(k)}}{s^2+${fmtNum(w * w)}}`, `${lead(k / w)}\\sin(${fmtNum(w)}t)`, String.raw`\mathcal{L}^{-1}\left\{\frac{\omega}{s^2+\omega^2}\right\} = \sin(\omega t)`);
  }

  // k s/(s^2+w^2)
  if ((m = s.match(/^([+-]?\d*\.?\d*)s\/\(s\^2\+(\d*\.?\d+)\)$/))) {
    const k = coef(m[1]);
    const w = Math.sqrt(parseFloat(m[2]));
    if (!(w > 0)) return null;
    return done(String.raw`\frac{${lead(k)}s}{s^2+${fmtNum(w * w)}}`, `${lead(k)}\\cos(${fmtNum(w)}t)`, String.raw`\mathcal{L}^{-1}\left\{\frac{s}{s^2+\omega^2}\right\} = \cos(\omega t)`);
  }

  return null;
}

function solveMath(query: string): SolveResult {
  const cleaned = cleanMathInput(query);

  // Higher-order ODE detection must happen before first-order detection.
  if (/y''|d2y\/d[tx]2|second[- ]order/i.test(cleaned)) {
    const second = solveSecondOrderODE(cleaned);
    if (second) return second;
  }

  if (/differential equation|dy\/dx|dy\/dt|y'|first[- ]order|bernoulli|logistic/i.test(cleaned)) {
    const first = solveFirstOrderODE(cleaned);
    if (first) return first;
  }

  const attempts = [
    solveCubicEquation,
    solveQuadraticEquation,
    solveLinearEquation,
    solveSimultaneousEquations,
    solveExactEquation,
    solveEigen,
    solveMatrix,
    solveLaplace,
    solveInverseLaplace,
    solveFourier,
    solveDifferentiation,
    solveIntegration,
    solveSumDifferentiation,
    solveSumIntegration,
    solveDefiniteIntegral,
  ];

  for (const attempt of attempts) {
    const result = attempt(cleaned);
    if (result) return result;
  }

  // Not a form the local solver can do exactly: let the AI answer it.
  return unsolved();
}

// ═══════════════════════════════════════════════════════════════════════════════
//  CIRCUIT SOLVER
// ═══════════════════════════════════════════════════════════════════════════════

export function solveFromModel(model: CircuitModel): SolveResult {
  // Theory is answered by the AI tutor, not by canned templates.
  if (model.circuitType === 'theory') {
    return unsolved('Theory questions are answered by the AI tutor.');
  }

  if (model.circuitType === 'engineering_math') {
    return solveMath(model.rawQuery);
  }

  // Validate explicit circuit connectivity when a graph is available.
  const graphAnalysis = analyzeCircuitGraph(model);

  if (!graphAnalysis.valid) {
    return {
      answer: 'The circuit model needs correction before it can be solved.',
      interpretation: 'Circuit connectivity validation failed.',
      formula: '',
      steps: graphAnalysis.errors.map((error) => `Check the circuit model: ${error}`),
      insight: 'Correct the reported connectivity errors and try solving again.',
      circuit_type: 'Circuit Validation',
    };
  }

  const comps = model.components;
  const get = (id: string) => comps.find(c => c.id === id)?.value ?? null;
  const type = model.circuitType;
  const raw = model.rawQuery || '';

  // ── RC time-constant shortcut ──────────────────────────────────────────────
  // Handles concise queries even when the parser did not classify the model as RC.
  if (/\btime\s+constant|tau|τ/i.test(raw)) {
    const rMatch = raw.match(/(\d+(?:\.\d+)?)\s*([kKmM])?\s*(?:Ω|ohms?)/);
    const cMatch = raw.match(/(\d+(?:\.\d+)?)\s*([mMuUµnNpP])?F\b/);
    if (rMatch && cMatch) {
      const rScale = rMatch[2] === 'k' || rMatch[2] === 'K' ? 1e3 : rMatch[2] === 'M' ? 1e6 : rMatch[2] === 'm' ? 1e-3 : 1;
      const cp = cMatch[2] ?? '';
      const cScale =
        cp === 'm' || cp === 'M' ? 1e-3
        : cp === 'u' || cp === 'U' || cp === 'µ' ? 1e-6
        : cp === 'n' || cp === 'N' ? 1e-9
        : cp === 'p' || cp === 'P' ? 1e-12
        : 1;
      const R = parseFloat(rMatch[1]) * rScale;
      const C = parseFloat(cMatch[1]) * cScale;
      const tau = R * C;
      return {
        answer: String.raw`\tau = ${fmtNum(tau)}\,s`,
        interpretation: 'RC circuit — time constant',
        formula: String.raw`\tau = RC`,
        steps: [
          String.raw`Given: R = ${fmtNum(R)}\,\Omega,\quad C = ${fmtNum(C)}\,F`,
          '',
          String.raw`The time constant is: \tau = RC`,
          '',
          String.raw`\tau = (${fmtNum(R)})(${fmtNum(C)})`,
          String.raw`\tau = ${fmtNum(tau)}\,s`,
          '',
          String.raw`\boxed{\tau = ${fmtNum(tau)}\,s}`,
        ],
        insight: 'The RC time constant determines how quickly the capacitor charges or discharges.',
        circuit_type: 'RC',
      };
    }
  }

  // ── Parse error ────────────────────────────────────────────────────────────
  if (model.parseError) {
    return unsolved(model.parseError);
  }

  // ── RC Charging / Discharging ─────────────────────────────────────────────
  if (type === 'rc_charging' || type === 'rc_discharging') {
    const R = comps.find(c => c.type === 'resistor')?.value;
    const C = comps.find(c => c.type === 'capacitor')?.value;
    const V0 = model.sourceVoltage ?? 5;

    if (R !== undefined && C !== undefined) {
      const tau = R * C;
      const kind = type === 'rc_discharging' ? 'discharging' : 'charging';
      const graph = rcGraph(R, C, V0, kind);
      const vAtTau = kind === 'charging' ? V0 * 0.6321 : V0 * 0.3679;
      const Cdisplay = C < 1e-3 ? `${fmtNum(C * 1e6)} µF` : `${fmtNum(C)} F`;
      const Rdisplay = R >= 1e3 ? `${fmtNum(R / 1e3)} kΩ` : `${fmtNum(R)} Ω`;

      const asksTimeConstant = /\btime\s+constant\b|\bcalculate\s+tau\b|\bfind\s+tau\b/i.test(model.rawQuery);
      if (asksTimeConstant) {
        const steps: string[] = [
          `Given: R = ${Rdisplay} and C = ${Cdisplay}.`,
          '',
          'For a series RC circuit, the time constant is:',
          '  τ = RC',
          '',
          'Convert the values to SI units:',
          `  R = ${fmtNum(R)} Ω`,
          `  C = ${fmtNum(C)} F`,
          '',
          'Substitute:',
          `  τ = (${fmtNum(R)})(${fmtNum(C)})`,
          `  τ = ${fmtNum(tau)} s`,
          '',
          `Therefore, τ = ${fmtNum(tau)} s.`,
        ];
        return {
          answer: `τ = ${fmtNum(tau)} s`,
          interpretation: `RC ${kind} circuit — time constant`,
          formula: 'τ = RC',
          steps,
          insight: 'The time constant is the time required for a charging capacitor to reach about 63.2% of its final voltage, or for a discharging capacitor to fall to about 36.8% of its initial voltage.',
          circuit_type: 'RC',
        };
      }

      const steps: string[] = [
        `We are given an RC circuit with R = ${Rdisplay}, C = ${Cdisplay}, and a source voltage V₀ = ${V0} V. The resistor and capacitor are connected in series with the source, so this is a first-order transient circuit. Because the capacitor stores energy in an electric field, its voltage cannot change instantaneously, and so it ${kind === 'charging' ? 'rises' : 'falls'} exponentially toward its final value.`,
        '',
        'The speed of the transient is governed by the time constant τ, defined as:',
        '  τ = R × C',
        `  τ = ${fmtNum(R)} × ${fmtNum(C)} = ${fmtNum(tau)} s`,
        '',
      ];

      if (kind === 'charging') {
        steps.push('While the capacitor charges, its voltage follows:');
        steps.push('  V(t) = V₀[1 − e^(−t/τ)]');
        steps.push('');
        steps.push('Key time points:');
        steps.push(`  At t = τ = ${fmtNum(tau)}s: V = V₀ × 0.632 = ${fmtNum(vAtTau)} V (63.2% charged)`);
        steps.push(`  At t = 2τ: V ≈ ${fmtNum(V0 * 0.8647)} V (86.5% charged)`);
        steps.push(`  At t = 3τ: V ≈ ${fmtNum(V0 * 0.9502)} V (95.0% charged)`);
        steps.push(`  At t = 5τ: V ≈ ${fmtNum(V0 * 0.9933)} V (99.3% charged)`);
        steps.push('');
        steps.push(`After 5τ = ${fmtNum(5 * tau)}s, the capacitor is considered fully charged. Therefore, the time constant τ = ${fmtNum(tau)}s indicates the capacitor reaches approximately 63% of its final value after ${fmtNum(tau)} seconds, and the circuit settles into steady state after about ${fmtNum(5 * tau)} seconds.`);
      } else {
        steps.push('While the capacitor discharges, its voltage follows:');
        steps.push('  V(t) = V₀ × e^(−t/τ)');
        steps.push('');
        steps.push('Key time points:');
        steps.push(`  At t = τ = ${fmtNum(tau)}s: V = V₀ × 0.368 = ${fmtNum(vAtTau)} V (36.8% remaining)`);
        steps.push(`  At t = 2τ: V ≈ ${fmtNum(V0 * 0.1353)} V (13.5% remaining)`);
        steps.push(`  At t = 5τ: V ≈ ${fmtNum(V0 * 0.0067)} V (0.7% remaining)`);
        steps.push('');
        steps.push(`After 5τ = ${fmtNum(5 * tau)}s, the capacitor is considered fully discharged. Therefore, the time constant τ = ${fmtNum(tau)}s indicates the capacitor retains about 37% of its initial charge after ${fmtNum(tau)} seconds, and is effectively empty after about ${fmtNum(5 * tau)} seconds.`);
      }

      return {
        answer: `τ = ${fmtNum(tau)} s  |  V_final = ${V0} V`,
        interpretation: `Series RC ${kind} circuit — transient analysis`,
        formula: kind === 'charging' ? 'V(t) = V₀[1 − e^(−t/τ)]    τ = RC' : 'V(t) = V₀·e^(−t/τ)    τ = RC',
        steps,
        insight: `The time constant τ = ${fmtNum(tau)}s determines the circuit's response speed. Because a larger R or C slows the charging or discharging process, engineers choose these values to set the timing of circuits such as debounce filters, oscillators, and delay networks.`,
        graph,
        circuit_type: 'RC',
      };
    }
  }

  // ── DC Parallel ───────────────────────────────────────────────────────────
  if (type === 'dc_parallel') {
    const resistors = comps.filter(c => c.type === 'resistor');
    if (resistors.length >= 2) {
      const inv = resistors.reduce((acc, r) => acc + 1 / r.value, 0);
      const Rtotal = 1 / inv;
      const V = model.sourceVoltage;
      const Itotal = V !== null ? V / Rtotal : null;
      const branchCurrents = V !== null
        ? resistors.map(r => ({ id: r.id, I: V / r.value }))
        : [];

      const resistorList = resistors.map(r => `${r.id} = ${fmtNum(r.value)} Ω`).join(', ');
      const smallestR = Math.min(...resistors.map(r => r.value));

      const steps: string[] = [
        `We are given a parallel network with ${resistorList}${V !== null ? `, connected across a source of ${V} V` : ''}. Because each resistor shares the same two nodes as the source, every branch sees the full source voltage — this is the defining property of a parallel circuit. Our task is to find the equivalent resistance the source sees, and, when a voltage is given, the current in each branch.`,
        '',
        'Since the resistors are in parallel, conductances add. The equivalent resistance comes from summing the reciprocals:',
        '',
      ];

      if (resistors.length === 2) {
        const r1 = resistors[0].value;
        const r2 = resistors[1].value;
        const rProduct = r1 * r2;
        const rSum = r1 + r2;
        steps.push(`  1/R_total = 1/${fmtNum(r1)} + 1/${fmtNum(r2)}`);
        steps.push(`  1/R_total = ${(1 / r1).toFixed(4)} + ${(1 / r2).toFixed(4)} = ${fmtNum(inv)}`);
        steps.push('');
        steps.push('Alternatively, for two resistors in parallel: R_total = (R₁ × R₂)/(R₁ + R₂)');
        steps.push(`  R_total = (${fmtNum(r1)} × ${fmtNum(r2)})/(${fmtNum(r1)} + ${fmtNum(r2)})`);
        steps.push(`  R_total = ${fmtNum(rProduct)}/${fmtNum(rSum)} = ${fmtNum(Rtotal)} Ω`);
      } else {
        steps.push(`  1/R_total = ${resistors.map(r => `1/${fmtNum(r.value)}`).join(' + ')}`);
        steps.push(`  1/R_total = ${fmtNum(inv)}`);
      }

      steps.push(`  R_total = ${fmtNum(Rtotal)} Ω`);
      steps.push('');

      if (V !== null && Itotal !== null) {
        steps.push("With the source voltage known, the total current follows from Ohm's Law applied to the equivalent resistance:");
        steps.push('  I_total = V / R_total');
        steps.push(`  I_total = ${V} / ${fmtNum(Rtotal)} = ${fmtNum(Itotal)} A`);
        steps.push('');
        steps.push("The total current divides among the branches, and because each branch feels the same voltage, each current is set by that branch's resistance alone:");
        for (const b of branchCurrents) {
          const r = resistors.find(rr => rr.id === b.id)!;
          steps.push(`  Through ${b.id}: I = V/${r.id} = ${V}/${fmtNum(r.value)} = ${fmtNum(b.I)} A`);
        }
        steps.push('');
        steps.push(`Therefore, the source must supply ${fmtNum(Itotal)} A in total, split across the branches so that the smallest resistance carries the largest share of the current.`);
      }

      return {
        answer: `R_total = ${fmtNum(Rtotal)} Ω${Itotal !== null ? `  |  I_total = ${fmtNum(Itotal)} A` : ''}`,
        interpretation: `DC parallel resistor network — ${resistors.length} branches`,
        formula: '1/R_total = Σ(1/R_i)',
        steps,
        insight: `Note that ${fmtNum(Rtotal)} Ω is less than the smallest resistor (${fmtNum(smallestR)} Ω) — this is always true for parallel resistors. The equivalent resistance decreases as more branches are added.`,
        circuit_type: 'Parallel',
      };
    }
  }

  // ── Voltage Divider ───────────────────────────────────────────────────────
  if (type === 'voltage_divider') {
    const r1 = comps.find(c => c.id === 'R1')?.value ?? get('R1');
    const r2 = comps.find(c => c.id === 'R2')?.value ?? get('R2');
    const Vin = model.sourceVoltage;
    if (r1 !== null && r2 !== null && Vin !== null && r1 !== undefined && r2 !== undefined) {
      const Vout = Vin * (r2 / (r1 + r2));
      const ratio = (Vout / Vin * 100).toFixed(1);
      const Rtotal = r1 + r2;
      const current = Vin / Rtotal;

      const steps: string[] = [
        `We are given a voltage divider with V_in = ${Vin} V feeding R₁ = ${fmtNum(r1)} Ω and R₂ = ${fmtNum(r2)} Ω. In a divider, the input voltage distributes itself across the series chain in proportion to each resistor's share of the total resistance, and we take the output across R₂. Because the resistors are in series, the same current flows through both, which lets us relate V_in and V_out through their resistance ratio.`,
        '',
        'First, the total resistance of the series chain is:',
        `  R_total = R₁ + R₂ = ${fmtNum(r1)} + ${fmtNum(r2)} = ${fmtNum(Rtotal)} Ω`,
        '',
        'The current through the divider chain is:',
        `  I = V_in / R_total = ${Vin} / ${fmtNum(Rtotal)} = ${fmtNum(current)} A`,
        '',
        'The output voltage across R₂ is then:',
        `  V_out = I × R₂ = ${fmtNum(current)} × ${fmtNum(r2)} = ${fmtNum(Vout)} V`,
        '',
        'Alternatively, using the voltage divider formula directly:',
        '  V_out = V_in × R₂ / (R₁ + R₂)',
        `  V_out = ${Vin} × ${fmtNum(r2)} / ${fmtNum(Rtotal)}`,
        `  V_out = ${fmtNum(Vout)} V`,
        '',
        `Therefore, ${ratio}% of the input appears across R₂. This ratio depends only on the R₁ : R₂ proportions, so a divider is a simple way to derive a fixed fraction of a known voltage.`,
      ];

      return {
        answer: `V_out = ${fmtNum(Vout)} V  (${ratio}% of V_in)`,
        interpretation: 'Voltage divider — resistive potential division',
        formula: 'V_out = V_in × R₂ / (R₁ + R₂)',
        steps,
        insight: `A voltage divider is a passive circuit — it produces ${ratio}% of V_in across R₂ without any active components. Load it, however, and the drawn current changes the ratio, so dividers are best used for reference voltages feeding high-impedance inputs.`,
        circuit_type: 'Voltage Divider',
      };
    }
  }

  // ── DC Series / Ohm's Law ──────────────────────────────────────────────────
  if (type === 'dc_series' || type === 'unknown') {
    const V = model.sourceVoltage;
    const I = model.sourceCurrent;
    const res = comps.filter(c => c.type === 'resistor');
    const Rtotal = res.length > 1
      ? res.reduce((s, r) => s + r.value, 0)
      : res[0]?.value ?? null;

    if (V !== null && Rtotal !== null) {
      const current = V / Rtotal;
      const power = V * current;
      const voltageDrops = res.map(r => ({
        id: r.id,
        resistance: r.value,
        voltage: current * r.value,
        power: current * current * r.value,
      }));
      const voltageDropSum = voltageDrops.reduce((sum, drop) => sum + drop.voltage, 0);
      const resistorPowerSum = voltageDrops.reduce((sum, drop) => sum + drop.power, 0);

      const steps: string[] = [
        `We are given a ${V} V source and ${res.length > 1 ? `series resistors ${res.map(r => `${r.id} = ${fmtNum(r.value)} Ω`).join(', ')}` : `a resistor of ${fmtNum(res[0].value)} Ω`}. In a series circuit, the same current flows through every resistor. First find the equivalent resistance, then use Ohm's Law to calculate the current and each voltage drop.`,
      ];

      if (res.length > 1) {
        steps.push('');
        steps.push('For series resistors, the equivalent resistance is the sum of the individual resistances:');
        steps.push(`  R_total = ${res.map(r => fmtNum(r.value)).join(' + ')} = ${fmtNum(Rtotal)} Ω`);
      } else {
        steps.push(`  R_total = ${fmtNum(Rtotal)} Ω`);
      }

      steps.push('');
      steps.push("Using Ohm's Law, the circuit current is:");
      steps.push('  I = V / R_total');
      steps.push(`  I = ${V} / ${fmtNum(Rtotal)} = ${fmtNum(current)} A`);

      if (res.length > 0) {
        steps.push('');
        steps.push('The same current flows through each series resistor. Calculate each voltage drop using V_R = I × R:');
        for (const drop of voltageDrops) {
          steps.push(`  V_${drop.id} = I × ${drop.id} = ${fmtNum(current)} × ${fmtNum(drop.resistance)} = ${fmtNum(drop.voltage)} V`);
        }
        if (res.length > 1) {
          steps.push(`  Check (Kirchhoff's Voltage Law): ${voltageDrops.map(drop => fmtNum(drop.voltage)).join(' + ')} = ${fmtNum(voltageDropSum)} V, matching the ${fmtNum(V)} V source.`);
        }
      }

      steps.push('');
      steps.push('The source power is P = V × I. The power dissipated by each resistor is P_R = I² × R:');
      for (const drop of voltageDrops) {
        steps.push(`  P_${drop.id} = I² × ${drop.id} = (${fmtNum(current)})² × ${fmtNum(drop.resistance)} = ${fmtNum(drop.power)} W`);
      }
      steps.push(`  P_total = V × I = ${V} × ${fmtNum(current)} = ${fmtNum(power)} W`);
      if (res.length > 1) {
        steps.push(`  Check: sum of resistor powers = ${fmtNum(resistorPowerSum)} W.`);
      }
      steps.push('');
      steps.push(`Therefore, R_total = ${fmtNum(Rtotal)} Ω and I = ${fmtNum(current)} A${voltageDrops.length ? `, with voltage drops of ${voltageDrops.map(drop => `${drop.id}: ${fmtNum(drop.voltage)} V`).join(', ')}` : ''}. The source delivers ${fmtNum(power)} W, which is dissipated by the resistors.`);

      return {
        answer: `R_total = ${fmtNum(Rtotal)} Ω  |  I = ${fmtNum(current)} A${voltageDrops.length ? `  |  ${voltageDrops.map(drop => `V_${drop.id} = ${fmtNum(drop.voltage)} V`).join('  |  ')}` : ''}${voltageDrops.length ? `  |  ${voltageDrops.map(drop => `P_${drop.id} = ${fmtNum(drop.power)} W`).join('  |  ')}` : ''}  |  P_total = ${fmtNum(power)} W`,
        interpretation: "DC series circuit — Ohm's Law analysis",
        formula: 'R_total = ΣR_i    |    I = V / R_total    |    V_R = I × R    |    P = V × I',
        steps,
        insight: `In a series circuit, current is the same through every resistor and the voltage drops add to the source voltage. The total resistor dissipation is ${fmtNum(resistorPowerSum)} W, equal to the ${fmtNum(power)} W supplied by the source (up to rounding).`,
        circuit_type: "Ohm's Law",
      };
    }

    if (I !== null && Rtotal !== null) {
      const voltage = I * Rtotal;
      const power = voltage * I;

      const steps: string[] = [
        `We are given a current of ${I} A flowing through a total resistance of ${fmtNum(Rtotal)} Ω. Current and resistance are known, and we need the voltage. Ohm's Law again provides the link.`,
        '',
        'The voltage across the resistance is:',
        '  V = I × R',
        `  V = ${I} × ${fmtNum(Rtotal)}`,
        `  V = ${fmtNum(voltage)} V`,
        '',
        'The power delivered to the resistance is:',
        `  P = V × I = ${fmtNum(voltage)} × ${I} = ${fmtNum(power)} W`,
        '',
        `Therefore, a current of ${I} A through ${fmtNum(Rtotal)} Ω produces a ${fmtNum(voltage)} V drop and dissipates ${fmtNum(power)} W as heat.`,
      ];

      return {
        answer: `V = ${fmtNum(voltage)} V  |  P = ${fmtNum(power)} W`,
        interpretation: 'DC circuit — voltage and power from current',
        formula: 'V = I × R    |    P = I² × R',
        steps,
        insight: `A current of ${I}A through ${fmtNum(Rtotal)}Ω produces a ${fmtNum(voltage)}V drop and dissipates ${fmtNum(power)}W.`,
        circuit_type: "Ohm's Law",
      };
    }

    if (V !== null && I !== null) {
      const R2 = V / I;
      const power = V * I;

      const steps: string[] = [
        `We are given ${V} V and ${I} A and need to find the resistance of the load. Ohm's Law rearranges to give R in terms of V and I.`,
        '',
        'Rearranging V = I × R for R:',
        '  R = V / I',
        `  R = ${V} / ${I}`,
        `  R = ${fmtNum(R2)} Ω`,
        '',
        'The power the load consumes is:',
        `  P = V × I = ${V} × ${I} = ${fmtNum(power)} W`,
        '',
        `Therefore, the load presents ${fmtNum(R2)} Ω to the ${V} V source and draws ${fmtNum(power)} W.`,
      ];

      return {
        answer: `R = ${fmtNum(R2)} Ω  |  P = ${fmtNum(power)} W`,
        interpretation: 'DC circuit — resistance and power',
        formula: 'R = V / I    |    P = V × I',
        steps,
        insight: `The load presents ${fmtNum(R2)}Ω to the ${V}V source, consuming ${fmtNum(power)}W.`,
        circuit_type: "Ohm's Law",
      };
    }
  }

  // ── Power Analysis ─────────────────────────────────────────────────────────
  if (type === 'power_analysis') {
    // Word boundaries matter: without them "show 3" would read as "w 3".
    const pm =
      raw.match(/(\d+\.?\d*)\s*(mw|kw|w|watts?)\b/i) ||
      raw.match(/\b(?:power|p)\s*(?:=|:|of)?\s*(\d+\.?\d*)\s*(mw|kw|w|watts?)?\b/i);
    const unit = (pm?.[2] ?? 'w').toLowerCase();
    const P = pm ? parseFloat(pm[1]) * (unit === 'kw' ? 1e3 : unit === 'mw' ? 1e-3 : 1) : null;
    const res = comps.find(c => c.type === 'resistor');

    if (P !== null && res && res.value > 0) {
      const current = Math.sqrt(P / res.value);
      const voltage = current * res.value;

      const steps: string[] = [
        `We are given a resistor of ${fmtNum(res.value)} Ω that must dissipate ${fmtNum(P)} W and need to find the current and voltage across it. The power equation links P to I and R, and Ohm's Law then closes the loop for V.`,
        '',
        'The power in a resistor can be written two ways:',
        '  P = I²R    or equivalently    P = V²/R',
        '',
        'With P and R known, solve for current from P = I²R:',
        '  I² = P/R',
        '  I = √(P/R)',
        `  I = √(${fmtNum(P)}/${fmtNum(res.value)})`,
        `  I = ${fmtNum(current)} A`,
        '',
        "Now find the voltage using Ohm's Law:",
        '  V = I × R',
        `  V = ${fmtNum(current)} × ${fmtNum(res.value)}`,
        `  V = ${fmtNum(voltage)} V`,
        '',
        `Verification: P = V²/R = ${fmtNum(voltage)}²/${fmtNum(res.value)} ≈ ${fmtNum((voltage * voltage) / res.value)} W ✓`,
        '',
        `Therefore, dissipating ${fmtNum(P)} W in ${fmtNum(res.value)} Ω requires ${fmtNum(current)} A to flow, producing a ${fmtNum(voltage)} V drop — the resistor's rating must safely exceed both.`,
      ];

      return {
        answer: `I = ${fmtNum(current)} A  |  V = ${fmtNum(voltage)} V`,
        interpretation: 'Power analysis — solving for current and voltage',
        formula: 'I = √(P/R)    |    V = I × R',
        steps,
        insight: `To dissipate ${fmtNum(P)}W in ${fmtNum(res.value)}Ω requires ${fmtNum(current)}A flowing through, producing a ${fmtNum(voltage)}V drop across the resistor.`,
        circuit_type: 'Power Analysis',
      };
    }
  }

  // ── Fallback ───────────────────────────────────────────────────────────────
  return unsolved('Unable to determine circuit configuration.');
}

// ── Legacy shim ──────────────────────────────────────────────────────────────
export function solve(query: string): ReturnType<typeof solveFromModel> {
  return solveFromModel(buildCircuitModel(query, 'text'));
}
