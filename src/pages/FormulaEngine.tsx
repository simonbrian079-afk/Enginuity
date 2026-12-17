import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTheme } from '../lib/theme';
import { supabase } from '../lib/supabase';
import {
  Database,
  Search,
  Filter,
  Loader2,
  AlertCircle,
  BookOpen,
  Globe,
  PenLine,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import katex from 'katex';
import { localEntities } from '../lib/localFormulas';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface Variable {
  symbol: string; // LaTeX preferred, e.g. "I_{\\text{in}}", "\\mu_0"
  definition: string;
  unit?: string;
}

export interface FormulaExample {
  given?: string;
  find?: string;
  steps?: string[];
  result?: string;
}

export interface FormulaForm {
  label: string;
  expression: string; // LaTeX
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface KnowledgeEntity {
  id: string;
  origin?: 'textbook' | 'database' | 'web';
  type?: string;
  discipline?: string;
  title?: string;
  name?: string;
  description?: string;
  definition?: string;
  content?: string;
  formula_label?: string;
  formula_expression?: string;
  differential_form?: string;
  other_forms?: FormulaForm[];
  applications?: string;
  variables?: Variable[];
  siUnits?: string[];
  example?: FormulaExample;
  sources?: SourceLink[];
  [key: string]: any;
}

/* ------------------------------------------------------------------ */
/* Look & feel constants                                               */
/* ------------------------------------------------------------------ */

const HAND_TITLE = "'Caveat', 'Segoe Script', 'Bradley Hand', cursive";
const HAND_BODY = "'Kalam', 'Segoe Print', 'Bradley Hand', cursive";

// Loads KaTeX CSS and the handwriting fonts once.
function useAssets() {
  useEffect(() => {
    const add = (id: string, href: string) => {
      if (document.getElementById(id)) return;
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = href;
      link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    };
    add('katex-css-cdn', 'https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css');
    add(
      'hand-fonts',
      'https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Kalam:wght@300;400;700&display=swap'
    );
  }, []);
}

// Faint ruled-notebook lines behind the formal statement.
const ruled = (isDark: boolean): React.CSSProperties => {
  const line = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
  return {
    backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent 27px, ${line} 27px, ${line} 28px)`,
    lineHeight: '28px',
  };
};

/* ------------------------------------------------------------------ */
/* LaTeX helpers                                                       */
/* ------------------------------------------------------------------ */

const UNICODE_TO_TEX: Record<string, string> = {
  μ: '\\mu ',
  Φ: '\\Phi ',
  φ: '\\varphi ',
  σ: '\\sigma ',
  ρ: '\\rho ',
  ε: '\\varepsilon ',
  Ω: '\\Omega ',
  ω: '\\omega ',
  π: '\\pi ',
  θ: '\\theta ',
  λ: '\\lambda ',
  τ: '\\tau ',
  Δ: '\\Delta ',
  '∇': '\\nabla ',
  '∮': '\\oint ',
  '∑': '\\sum ',
  '∫': '\\int ',
  '·': '\\cdot ',
  '•': '\\cdot ',
  '×': '\\times ',
  '∞': '\\infty ',
  '≈': '\\approx ',
  '≤': '\\leq ',
  '≥': '\\geq ',
  '≠': '\\neq ',
  '→': '\\to ',
  '∂': '\\partial ',
  '−': '-',
  '₀': '_0',
  '₁': '_1',
  '₂': '_2',
  '²': '^2',
  '³': '^3',
};

// Operators: a fraction never swallows what sits on the other side of them.
const OPERATOR_CMDS = new Set(['cdot', 'times', 'pm', 'to', 'approx', 'leq', 'geq', 'neq']);
const FRAC_BREAKS = '=+-,;<>';

// True when the space at s[idx] directly follows a command like \pi (so it belongs to it).
function endsWithCommand(s: string, idx: number): boolean {
  const m = /\\([A-Za-z]+)$/.exec(s.slice(0, idx));
  return !!m && !OPERATOR_CMDS.has(m[1]);
}

// "(a+b)" -> "a+b" when the brackets wrap the whole chunk.
function unwrap(chunk: string): string {
  const c = chunk.trim();
  if (c.length > 1 && (c[0] === '(' || c[0] === '[')) {
    let depth = 0;
    for (let i = 0; i < c.length; i++) {
      if ('([{'.includes(c[i])) depth++;
      else if (')]}'.includes(c[i])) {
        depth--;
        if (depth === 0) return i === c.length - 1 ? c.slice(1, -1) : c;
      }
    }
  }
  return c;
}

// Turns plain-text divisions (a/b) into stacked \frac{a}{b}.
function slashToFrac(input: string): string {
  let s = input;
  let from = 0;
  for (let guard = 0; guard < 60; guard++) {
    const k = s.indexOf('/', from);
    if (k === -1) break;

    // numerator: walk left until a break at bracket depth 0
    let i = k - 1;
    while (i >= 0 && /\s/.test(s[i])) i--;
    const numEnd = i + 1;
    let depth = 0;
    while (i >= 0) {
      const c = s[i];
      if (')]}'.includes(c)) depth++;
      else if ('([{'.includes(c)) {
        if (depth === 0) break;
        depth--;
      } else if (depth === 0 && (/\s/.test(c) ? !endsWithCommand(s, i) : FRAC_BREAKS.includes(c))) break;
      i--;
    }
    const numStart = i + 1;

    // denominator: walk right until a break at bracket depth 0
    let j = k + 1;
    while (j < s.length && /\s/.test(s[j])) j++;
    const denStart = j;
    depth = 0;
    while (j < s.length) {
      const c = s[j];
      if (c === '[' && depth === 0 && j > denStart) break;
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) {
        if (depth === 0) break;
        depth--;
      } else if (depth === 0 && (/\s/.test(c) ? !endsWithCommand(s, j) : FRAC_BREAKS.includes(c))) break;
      j++;
    }

    const num = s.slice(numStart, numEnd).trim();
    const den = s.slice(denStart, j).trim();
    if (!num || !den) {
      from = k + 1;
      continue;
    }

    const frac = `\\frac{${slashToFrac(unwrap(num))}}{${slashToFrac(unwrap(den))}}`;
    s = s.slice(0, numStart) + frac + s.slice(j);
    from = numStart + frac.length;
  }
  return s;
}

/**
 * Turns whatever a row contains into LaTeX.
 * - Anything that already contains a LaTeX command (\frac, \oint ...) is
 *   returned untouched, so correct LaTeX can never be mangled.
 * - Plain-text rows ("§ B•dl = mu_0 I_enc", "P = V^2/R") are converted:
 *   a/b becomes a stacked fraction, x^2 and x^(n+1) become real superscripts.
 */
function toLatex(raw: string): string {
  if (!raw) return '';
  let s = raw.trim().replace(/^\${1,2}|\${1,2}$/g, '').trim();
  if (/\\[a-zA-Z]/.test(s)) return s;

  s = s
    .replace(/§/g, '∮')
    .replace(/\*/g, '\\cdot ')
    .replace(/\bmu_0\b/g, '\\mu_0')
    .replace(/\b(?:eps|epsilon)_0\b|ε_o/g, '\\varepsilon_0')
    .replace(/\b([IQ])_(in|out|enc)\b/g, '$1_{\\text{$2}}')
    .replace(/dΦ_E\/dt/g, '\\frac{d\\Phi_E}{dt}');

  s = s.replace(/[μΦφσρεΩωπθλτΔ∇∮∑∫·•×∞≈≤≥≠→∂−₀₁₂²³]/g, (c) => UNICODE_TO_TEX[c] ?? c);

  // powers and subscripts: always real superscripts, never ^ or ^(...)
  s = s
    .replace(/\^\(([^()]*)\)/g, '^{($1)}')
    .replace(/\^(?!\{)(-?[A-Za-z0-9.]+)/g, '^{$1}')
    .replace(/_\(([^()]*)\)/g, '_{$1}')
    .replace(/_([A-Za-z]{2,})/g, '_{\\text{$1}}')
    .replace(/_([0-9]{2,})/g, '_{$1}');

  s = s
    .replace(/√\(([^()]*)\)/g, '\\sqrt{$1}')
    .replace(/√([A-Za-z0-9.]+)/g, '\\sqrt{$1}');

  // ∫[a,b] -> \int_{a}^{b}
  s = s.replace(/\\(int|oint)\s*\[\s*([^,\]]+?)\s*,\s*([^\]]+?)\s*\]/g, '\\$1_{$2}^{$3}');

  s = slashToFrac(s);

  // drop stray brackets right after a sum or product, then add a thin space before dx
  s = s.replace(/\\(sum|prod)\s*\[([^\]]*)\]/g, '\\$1 $2');
  if (/\\int/.test(s)) s = s.replace(/([)\]}\w])\s*d([xyzt])\b/g, '$1\\,d$2');

  return s
    .replace(/\bB\s*\\cdot\s*dl\b/g, '\\mathbf{B} \\cdot d\\mathbf{l}')
    .replace(/\bE\s*\\cdot\s*dA\b/g, '\\mathbf{E} \\cdot d\\mathbf{A}');
}

// Symbols like "I_in" become I_{\text{in}}; single-letter subscripts stay italic.
function toSymbolLatex(sym: string): string {
  return toLatex(sym).replace(/_([A-Za-z]{2,})\b/g, '_{\\text{$1}}');
}

const KATEX_OPTS = {
  throwOnError: false,
  strict: 'ignore' as const,
  trust: false,
  minRuleThickness: 0.07, // slightly heavier fraction bars, closer to pen weight
};

function Tex({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { ...KATEX_OPTS, displayMode: display });
    } catch {
      return null;
    }
  }, [latex, display]);

  if (html == null) return <span>{latex}</span>;
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

// Text with inline $math$ segments.
function InlineTextWithMath({ text }: { text: string }) {
  if (!text.includes('$')) return <span>{text}</span>;
  const parts = text.split('$');
  return (
    <span>
      {parts.map((part, i) =>
        i % 2 === 0 ? <span key={i}>{part}</span> : <Tex key={i} latex={part} />
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

function Label({
  children,
  hw,
  className = '',
}: {
  children: React.ReactNode;
  hw: boolean;
  className?: string;
}) {
  return (
    <span
      className={`block leading-none ${hw ? 'text-xl font-bold' : 'text-xs font-semibold'} ${className}`}
      style={hw ? { fontFamily: HAND_TITLE } : undefined}
    >
      {children}
    </span>
  );
}

function CopyTex({ latex }: { latex: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(latex);
      setDone(true);
      window.setTimeout(() => setDone(false), 1400);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title="Copy as LaTeX"
      aria-label="Copy formula as LaTeX"
      className="ml-2 inline-flex items-center gap-1 align-middle text-[11px] font-medium opacity-60 transition-opacity hover:opacity-100"
    >
      {done ? <Check size={11} /> : <Copy size={11} />}
      {done ? 'Copied' : 'LaTeX'}
    </button>
  );
}

function FormulaDisplay({
  expression,
  isDark,
  hw,
  label,
}: {
  expression: string;
  isDark: boolean;
  hw: boolean;
  label?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && (
        <Label hw={hw} className={isDark ? 'text-slate-400' : 'text-slate-500'}>
          {label}<CopyTex latex={toLatex(expression)} />
        </Label>
      )}
      <div
        className={`px-4 py-4 rounded-xl border overflow-x-auto flex justify-center items-center ${
          isDark
            ? 'bg-black/20 border-white/10 text-slate-100'
            : 'bg-slate-50/80 border-slate-200 text-slate-900'
        }`}
      >
        {/* The wobble filter is a faint pen-drawn warp; turn it off with the toggle */}
        <div className="text-[1.3rem]" style={hw ? { filter: 'url(#pen-wobble)' } : undefined}>
          <Tex latex={toLatex(expression)} display />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Textbook reference entries (verified LaTeX)                         */
/* ------------------------------------------------------------------ */

const CANONICAL_TEXTBOOK_ENTITIES: KnowledgeEntity[] = [
  {
    id: 'ohms-law',
    origin: 'textbook',
    type: 'Law',
    discipline: 'Circuits',
    title: "Ohm's Law",
    definition:
      'The current through a conductor is directly proportional to the voltage across it and inversely proportional to its resistance.',
    formula_label: 'Circuit form',
    formula_expression: 'V = I R',
    differential_form: '\\mathbf{J} = \\sigma \\mathbf{E}',
    applications: 'Circuit design, power calculations, component sizing.',
    variables: [
      { symbol: 'V', definition: 'Voltage (potential difference)', unit: 'V' },
      { symbol: 'I', definition: 'Current', unit: 'A' },
      { symbol: 'R', definition: 'Resistance', unit: 'Ω' },
      { symbol: '\\mathbf{J}', definition: 'Current density', unit: 'A/m²' },
      { symbol: '\\sigma', definition: 'Conductivity', unit: 'S/m' },
      { symbol: '\\mathbf{E}', definition: 'Electric field', unit: 'V/m' },
    ],
    example: {
      given: 'A resistor with $R = 47\\ \\Omega$ carries $I = 0.2$ A',
      find: 'The voltage $V$ across it',
      steps: ['Applying Ohm\'s law: $V = IR$', 'Substituting: $V = 0.2 \\times 47$'],
      result: '$V = 9.4\\ \\text{V}$',
    },
  },
  {
    id: 'kcl',
    origin: 'textbook',
    type: 'Law',
    discipline: 'Circuits',
    title: "Kirchhoff's Current Law (KCL)",
    definition:
      'The algebraic sum of the currents at any node is zero. Equivalently, the total current flowing into a node equals the total current flowing out of it.',
    formula_label: 'Entering = leaving',
    formula_expression: '\\sum I_{\\text{in}} = \\sum I_{\\text{out}}',
    other_forms: [{ label: 'Algebraic sum', expression: '\\sum_{k=1}^{n} I_k = 0' }],
    applications: 'Nodal analysis, PCB trace layout, power distribution.',
    variables: [
      { symbol: 'I_{\\text{in}}', definition: 'Current entering the node', unit: 'A' },
      { symbol: 'I_{\\text{out}}', definition: 'Current leaving the node', unit: 'A' },
      { symbol: 'I_k', definition: 'Current in branch k (entering positive, leaving negative)', unit: 'A' },
    ],
    example: {
      given: '$3$ A and $5$ A enter a node. $2$ A leaves through one branch and $I_3$ through another',
      find: 'The current $I_3$',
      steps: ['Applying KCL: $3 + 5 = 2 + I_3$', 'Solving: $I_3 = 8 - 2$'],
      result: '$I_3 = 6\\ \\text{A}$ (leaving the node)',
    },
  },
  {
    id: 'ampere-law',
    origin: 'textbook',
    type: 'Law',
    discipline: 'Electromagnetics',
    title: "Ampère's Circuital Law",
    definition:
      'For steady currents, the line integral of the magnetic field B around any closed loop equals μ₀ times the total current enclosed by the loop.',
    formula_label: 'Integral form',
    formula_expression: '\\oint \\mathbf{B} \\cdot d\\mathbf{l} = \\mu_0 I_{\\text{enc}}',
    differential_form: '\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J}',
    other_forms: [
      {
        label: 'Ampère–Maxwell, integral (time-varying fields)',
        expression:
          '\\oint \\mathbf{B} \\cdot d\\mathbf{l} = \\mu_0 I_{\\text{enc}} + \\mu_0 \\varepsilon_0 \\frac{d\\Phi_E}{dt}',
      },
      {
        label: 'Ampère–Maxwell, differential',
        expression:
          '\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t}',
      },
    ],
    applications:
      'Electromagnets, solenoids, toroids, and the magnetic field of any current distribution with enough symmetry.',
    variables: [
      { symbol: '\\mathbf{B}', definition: 'Magnetic field', unit: 'T' },
      { symbol: 'd\\mathbf{l}', definition: 'Differential path element along the loop', unit: 'm' },
      { symbol: 'I_{\\text{enc}}', definition: 'Current enclosed by the loop', unit: 'A' },
      { symbol: '\\mu_0', definition: 'Permeability of free space, 4π × 10⁻⁷', unit: 'H/m' },
      { symbol: '\\mathbf{J}', definition: 'Current density', unit: 'A/m²' },
      { symbol: '\\varepsilon_0', definition: 'Permittivity of free space, 8.854 × 10⁻¹²', unit: 'F/m' },
      { symbol: '\\Phi_E', definition: 'Electric flux through the surface', unit: 'V·m' },
    ],
    example: {
      given: 'An infinite straight wire carries $I = 5$ A. Take a point at $r = 0.1$ m',
      find: 'The magnetic field $B$',
      steps: [
        'Applying Ampère\'s law on a circle of radius $r$ (by symmetry $B$ is constant and parallel to $d\\mathbf{l}$): $\\oint \\mathbf{B}\\cdot d\\mathbf{l} = B(2\\pi r)$',
        'So $B(2\\pi r) = \\mu_0 I$',
        'Solving: $B = \\dfrac{\\mu_0 I}{2\\pi r}$',
      ],
      result:
        '$B = \\dfrac{4\\pi\\times10^{-7}\\times 5}{2\\pi\\times 0.1} = 1.0\\times10^{-5}\\ \\text{T} = 10\\ \\mu\\text{T}$',
    },
  },
  {
    id: 'gauss-law-electrostatics',
    origin: 'textbook',
    type: 'Law',
    discipline: 'Electromagnetics',
    title: "Gauss's Law for Electrostatics",
    definition:
      'The net electric flux through any closed surface equals the total charge enclosed by that surface divided by the permittivity of free space, ε₀.',
    formula_label: 'Integral form',
    formula_expression: '\\oint \\mathbf{E} \\cdot d\\mathbf{A} = \\frac{Q_{\\text{enc}}}{\\varepsilon_0}',
    differential_form: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}',
    applications:
      'Fields of point charges, infinite planes, charged spheres and cylindrical shells.',
    variables: [
      { symbol: '\\mathbf{E}', definition: 'Electric field', unit: 'V/m' },
      { symbol: 'd\\mathbf{A}', definition: 'Differential area vector, pointing outward', unit: 'm²' },
      { symbol: 'Q_{\\text{enc}}', definition: 'Total enclosed charge', unit: 'C' },
      { symbol: '\\varepsilon_0', definition: 'Permittivity of free space, 8.854 × 10⁻¹²', unit: 'F/m' },
      { symbol: '\\rho', definition: 'Volume charge density', unit: 'C/m³' },
    ],
    example: {
      given: 'A point charge $Q = 2\\ \\text{nC}$. Take a point at $r = 0.3$ m',
      find: 'The electric field $E$',
      steps: [
        'Applying Gauss\'s law on a sphere of radius $r$: $E(4\\pi r^2) = \\dfrac{Q}{\\varepsilon_0}$',
        'Solving: $E = \\dfrac{Q}{4\\pi\\varepsilon_0 r^2}$',
        'Substituting: $E = \\dfrac{(8.99\\times10^{9})(2\\times10^{-9})}{(0.3)^2}$',
      ],
      result: '$E \\approx 2.0\\times10^{2}\\ \\text{V/m}$',
    },
  },
  {
    id: 'faraday-law',
    origin: 'textbook',
    type: 'Law',
    discipline: 'Electromagnetics',
    title: "Faraday's Law of Induction",
    definition:
      'The induced EMF around a closed loop equals the negative rate of change of the magnetic flux through it. The minus sign is Lenz\'s law: the induced current opposes the change in flux.',
    formula_label: 'Integral form',
    formula_expression: '\\oint_C \\mathbf{E} \\cdot d\\mathbf{l} = -\\frac{d\\Phi_B}{dt}',
    differential_form: '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}',
    other_forms: [
      { label: 'EMF in an N-turn coil', expression: '\\mathcal{E} = -N \\frac{d\\Phi_B}{dt}' },
    ],
    applications: 'Generators, transformers, inductors, eddy-current braking.',
    variables: [
      { symbol: '\\mathcal{E}', definition: 'Induced electromotive force (EMF)', unit: 'V' },
      { symbol: 'N', definition: 'Number of turns in the coil', unit: 'dimensionless' },
      { symbol: '\\Phi_B', definition: 'Magnetic flux through one turn', unit: 'Wb' },
      { symbol: '\\mathbf{E}', definition: 'Induced electric field', unit: 'V/m' },
      { symbol: '\\mathbf{B}', definition: 'Magnetic field', unit: 'T' },
    ],
    example: {
      given:
        'A coil of $N = 200$ turns. The flux through each turn falls steadily from $5\\times10^{-4}$ Wb to $1\\times10^{-4}$ Wb in $0.02$ s',
      find: 'The induced EMF $\\mathcal{E}$',
      steps: [
        'Applying $\\mathcal{E} = -N\\dfrac{\\Delta\\Phi_B}{\\Delta t}$',
        'Substituting: $\\mathcal{E} = -200\\times\\dfrac{(1-5)\\times10^{-4}}{0.02}$',
      ],
      result: '$\\mathcal{E} = +4\\ \\text{V}$',
    },
  },
  {
    id: 'taylor-series',
    origin: 'textbook',
    type: 'Theorem',
    discipline: 'Calculus',
    title: 'Taylor Series Expansion',
    definition:
      'A function with derivatives of all orders at a point a can be written as an infinite sum of terms built from those derivatives. The series equals the function inside its interval of convergence.',
    formula_label: 'Taylor series about x = a',
    formula_expression: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}\\,(x-a)^n',
    other_forms: [
      {
        label: 'Maclaurin series (a = 0)',
        expression: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(0)}{n!}\\,x^n',
      },
      {
        label: 'Worked case: e to the x',
        expression: 'e^x = \\sum_{n=0}^{\\infty} \\frac{x^n}{n!} = 1 + x + \\frac{x^2}{2!} + \\frac{x^3}{3!} + \\cdots',
      },
    ],
    applications:
      'Approximating functions, numerical analysis, solving differential equations, linearising circuit models.',
    variables: [
      { symbol: 'f^{(n)}(a)', definition: 'The nth derivative of f, evaluated at a' },
      { symbol: 'n!', definition: 'n factorial, 1 × 2 × … × n (with 0! = 1)' },
      { symbol: 'a', definition: 'The point the series is centred on' },
      { symbol: 'x', definition: 'The point where the function is being approximated' },
    ],
    example: {
      given: 'Approximate $e^{0.1}$ using the first three terms of the series for $e^x$ about $a = 0$',
      find: 'The value of $e^{0.1}$',
      steps: [
        'Applying the Maclaurin series: $e^x \\approx 1 + x + \\dfrac{x^2}{2!}$',
        'Substituting $x = 0.1$: $1 + 0.1 + \\dfrac{(0.1)^2}{2}$',
      ],
      result: '$e^{0.1} \\approx 1.105$',
    },
  },
  {
    id: 'fundamental-theorem-of-calculus',
    origin: 'textbook',
    type: 'Theorem',
    discipline: 'Calculus',
    title: 'Fundamental Theorem of Calculus',
    definition:
      'If f is continuous on [a, b], differentiation and integration are inverse operations. Part 1 says the derivative of the area function is f itself. Part 2 says a definite integral is found from any antiderivative F of f.',
    formula_label: 'Part 1: derivative of an integral',
    formula_expression: '\\frac{d}{dx}\\int_a^x f(t)\\,dt = f(x)',
    other_forms: [
      {
        label: 'Part 2: evaluating a definite integral',
        expression: '\\int_a^b f(x)\\,dx = F(b) - F(a), \\quad F^{\\prime}(x) = f(x)',
      },
    ],
    applications: 'Areas, accumulated change, position from velocity, charge from current.',
    variables: [
      { symbol: 'f', definition: 'A function that is continuous on [a, b]' },
      { symbol: 'F', definition: 'An antiderivative of f, so that F′ = f' },
      { symbol: 'a, b', definition: 'Lower and upper limits of integration' },
      { symbol: 't', definition: 'Dummy variable of integration' },
    ],
    example: {
      given: 'Evaluate $\\int_1^3 2x\\,dx$',
      find: 'The value of the integral',
      steps: [
        'An antiderivative of $2x$ is $F(x) = x^2$',
        'Applying Part 2: $F(3) - F(1) = 3^2 - 1^2$',
      ],
      result: '$\\int_1^3 2x\\,dx = 8$',
    },
  },
];

/* ------------------------------------------------------------------ */
/* Web lookup helpers                                                  */
/* ------------------------------------------------------------------ */

const normalizeString = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// The verified textbook entries first, then everything in the local formula library that they do not already cover
const LOCAL_LIBRARY: KnowledgeEntity[] = (() => {
  const key = (s: string) => normalizeString(s).replace(/(law|theorem|equation)$/, '');
  const seen = new Set(CANONICAL_TEXTBOOK_ENTITIES.map((c) => key(c.title || '')));
  return [...CANONICAL_TEXTBOOK_ENTITIES, ...(localEntities as KnowledgeEntity[]).filter((e) => !seen.has(key(e.title || '')))];
})();

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// Cleans up whatever the formula-lookup edge function returns.
function normalizeWebEntity(raw: any, sources: any, grounded = true): KnowledgeEntity {
  const str = (v: any) => (typeof v === 'string' ? v.trim() : '');
  const arr = (v: any): any[] => (Array.isArray(v) ? v : []);

  const safeSources: SourceLink[] = arr(sources)
    .filter((s) => typeof s?.url === 'string' && /^https?:\/\//i.test(s.url))
    .slice(0, 5)
    .map((s) => ({ title: str(s.title) || hostOf(s.url), url: s.url }));

  const ex = raw?.example;

  return {
    id: `web-${normalizeString(str(raw?.title)) || 'result'}`,
    origin: 'web',
    unverified: !grounded,
    type: str(raw?.type) || 'Formula',
    discipline: str(raw?.discipline),
    title: str(raw?.title) || 'Untitled',
    definition: str(raw?.definition),
    formula_expression: str(raw?.formula_expression),
    differential_form: str(raw?.differential_form),
    other_forms: arr(raw?.other_forms)
      .map((f) => ({ label: str(f?.label), expression: str(f?.expression) }))
      .filter((f) => f.expression),
    applications: str(raw?.applications),
    variables: arr(raw?.variables)
      .map((v) => ({
        symbol: str(v?.symbol),
        definition: str(v?.definition),
        unit: str(v?.unit) || undefined,
      }))
      .filter((v) => v.symbol),
    example: ex
      ? {
          given: str(ex.given),
          find: str(ex.find),
          steps: arr(ex.steps).map(str).filter(Boolean),
          result: str(ex.result),
        }
      : undefined,
    sources: safeSources,
  };
}

/* ------------------------------------------------------------------ */
/* Entity card (used for library results and web results)              */
/* ------------------------------------------------------------------ */

function EntityCard({ item, isDark, hw, compact = false }: { item: KnowledgeEntity; isDark: boolean; hw: boolean; compact?: boolean }) {
  const title = item.title || item.name || 'Untitled Entity';
  const bodyContent = item.definition || item.description || item.content;
  const variables: Variable[] = Array.isArray(item.variables) ? item.variables : [];
  const otherForms: FormulaForm[] = Array.isArray(item.other_forms) ? item.other_forms : [];
  const sources: SourceLink[] = Array.isArray(item.sources) ? item.sources : [];
  const example = item.example;
  const [showEx, setShowEx] = useState(false);
  const [open, setOpen] = useState(!compact);
  const hasMore = !!(bodyContent || variables.length > 0 || (example && (example.steps?.length || example.result)));

  const body: React.CSSProperties | undefined = hw ? { fontFamily: HAND_BODY } : undefined;
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';
  const text = isDark ? 'text-slate-300' : 'text-slate-700';
  const ink = isDark ? 'text-slate-100' : 'text-slate-800';
  const panel = isDark ? 'bg-white/[0.025] border-white/[0.07]' : 'bg-white/60 border-slate-200';

  const primaryLabel = item.formula_label || (item.differential_form ? 'Integral form' : undefined);

  return (
    <div
      className={`p-6 rounded-2xl border flex flex-col justify-between space-y-4 ${
        isDark
          ? 'bg-white/[0.03] border-white/[0.08] backdrop-blur-md text-slate-200'
          : 'bg-white/75 border-slate-200 backdrop-blur-md text-slate-800'
      }`}
    >
      <div className="space-y-4">
        {/* Badges */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {item.type && (
            <span
              className={`px-2.5 py-1 rounded-md border font-semibold ${
                isDark
                  ? 'bg-white/[0.06] text-slate-300 border-white/15'
                  : 'bg-slate-100 text-slate-700 border-slate-300'
              }`}
            >
              {item.type}
            </span>
          )}
          {item.discipline && (
            <span className={muted} style={body}>
              {item.discipline}
            </span>
          )}
          {item.origin === 'web' && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border ${
                isDark ? 'border-white/10 text-slate-300' : 'border-slate-200 text-slate-600'
              }`}
            >
              {item.unverified ? <><AlertCircle size={12} /> Not checked online, verify before using</> : <><Globe size={12} /> From the web</>}
            </span>
          )}
        </div>

        {/* Title with a hand-drawn underline */}
        <div>
          <h3
            className={`font-bold leading-tight ${hw ? 'text-3xl' : 'text-lg'} ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
            style={hw ? { fontFamily: HAND_TITLE } : undefined}
          >
            {title}
          </h3>
          {hw && (
            <svg
              width="110"
              height="8"
              viewBox="0 0 110 8"
              fill="none"
              aria-hidden="true"
              className={isDark ? 'text-slate-400' : 'text-slate-500'}
            >
              <path
                d="M2 5 C 12 0, 18 8, 28 4 S 46 1, 56 5 S 76 8, 88 3 S 102 3, 108 5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        {/* Equations */}
        <div className="space-y-3">
          {item.formula_expression && (
            <FormulaDisplay expression={item.formula_expression} isDark={isDark} hw={hw} label={primaryLabel} />
          )}
          {item.differential_form && (
            <FormulaDisplay
              expression={item.differential_form}
              isDark={isDark}
              hw={hw}
              label="Differential form"
            />
          )}
          {otherForms.map((f, i) => (
            <FormulaDisplay key={i} expression={f.expression} isDark={isDark} hw={hw} label={f.label} />
          ))}
        </div>

        {hasMore && (
          <button type="button" className="fe-more" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? 'Hide details' : 'Show details'}
          </button>
        )}
        {open && (
          <>
        {/* Formal statement on ruled paper */}
        {bodyContent && (
          <div className={`px-4 pt-3 pb-2 rounded-xl border space-y-1 ${panel}`}>
            <Label hw={hw} className={muted}>
              Formal statement
            </Label>
            <p className={`text-[15px] ${text}`} style={{ ...body, ...(hw ? ruled(isDark) : { lineHeight: 1.6 }) }}>
              <InlineTextWithMath text={bodyContent} />
            </p>
          </div>
        )}

        {/* Variables */}
        {variables.length > 0 && (
          <div className={`rounded-xl border p-4 space-y-2.5 ${panel}`}>
            <Label hw={hw} className={muted}>
              Variables and constants
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
              {variables.map((v, i) => (
                <div key={i} className="flex items-baseline gap-2.5">
                  <span className={`w-14 shrink-0 text-base ${ink}`}>
                    <Tex latex={toSymbolLatex(v.symbol)} />
                  </span>
                  <span className={`text-[14px] leading-snug ${muted}`} style={body}>
                    {v.definition}
                    {v.unit ? <span className="opacity-75"> ({v.unit})</span> : null}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Worked example */}
        {example && (example.steps?.length || example.result) && (
          <button
            type="button"
            onClick={() => setShowEx((v) => !v)}
            aria-expanded={showEx}
            className={`text-sm underline underline-offset-4 ${isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}
            style={body}
          >
            {showEx ? 'Hide worked example' : 'Show worked example'}
          </button>
        )}
        {example && showEx && (example.steps?.length || example.result) && (
          <div className={`rounded-xl border p-4 space-y-2 ${panel}`}>
            <Label hw={hw} className={muted}>
              Worked example
            </Label>
            {example.given && (
              <p className={`text-[14px] ${text}`} style={body}>
                <span className={`${hw ? 'text-lg' : 'font-semibold'} ${ink}`} style={hw ? { fontFamily: HAND_TITLE } : undefined}>
                  Given:{' '}
                </span>
                <InlineTextWithMath text={example.given} />
              </p>
            )}
            {example.find && (
              <p className={`text-[14px] ${text}`} style={body}>
                <span className={`${hw ? 'text-lg' : 'font-semibold'} ${ink}`} style={hw ? { fontFamily: HAND_TITLE } : undefined}>
                  Find:{' '}
                </span>
                <InlineTextWithMath text={example.find} />
              </p>
            )}
            {example.steps?.map((s, i) => (
              <p
                key={i}
                className={`text-[14px] pl-3 border-l-2 ${text} ${
                  isDark ? 'border-white/20' : 'border-slate-300'
                }`}
                style={body}
              >
                <InlineTextWithMath text={s} />
              </p>
            ))}
            {example.result && (
              <div
                className={`inline-block mt-1 px-3 py-1.5 border-2 text-[15px] ${
                  isDark ? 'border-slate-300 text-slate-100' : 'border-slate-700 text-slate-900'
                }`}
                style={{ borderRadius: '14px 10px 16px 9px / 10px 15px 9px 14px', ...body }}
              >
                <span className="mr-1.5 text-lg" style={hw ? { fontFamily: HAND_TITLE } : undefined}>
                  Therefore,
                </span>
                <InlineTextWithMath text={example.result} />
              </div>
            )}
          </div>
        )}
          </>
        )}
      </div>

      {/* Footer: applications and sources */}
      {(item.applications || sources.length > 0) && (
        <div className={`pt-3 border-t space-y-2 ${isDark ? 'border-white/5' : 'border-slate-100'}`}>
          {item.applications && (
            <p className={`text-[14px] ${muted}`} style={body}>
              <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Used for: </span>
              <InlineTextWithMath text={item.applications} />
            </p>
          )}
          {sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className={muted} style={body}>
                Sources:
              </span>
              {sources.map((s, i) => (
                <a
                  key={i}
                  href={/^https:\/\//i.test(s.url) ? s.url : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 underline underline-offset-2 ${
                    isDark ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {s.title}
                  <ExternalLink size={11} />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export const FormulaEngine: React.FC = () => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  useAssets();

  const [formulas, setFormulas] = useState<KnowledgeEntity[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDiscipline, setSelectedDiscipline] = useState('All');
  const [hw, setHw] = useState(false); // handwritten styling on/off; typeset by default

  const [webResult, setWebResult] = useState<KnowledgeEntity | null>(null);
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);
  const webReqId = useRef(0);
  const [webDetail, setWebDetail] = useState<string | null>(null);
  const webCache = useRef<Map<string, KnowledgeEntity>>(new Map());
  const searchRef = useRef<HTMLInputElement>(null);
  // press / anywhere on the page to jump to the search box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Library search: textbook entries first, then database rows
  useEffect(() => {
    let cancelled = false;

    async function fetchEntities() {
      setLoading(true);
      setError(null);

      const q = searchQuery.toLowerCase().trim();
      const localFiltered = LOCAL_LIBRARY.filter((item) => {
        const matchesDiscipline = selectedDiscipline === 'All' || item.discipline === selectedDiscipline;
        const hay = [item.title, item.definition, item.discipline, item.id, item.topic, item.formula_expression, ...(Array.isArray(item.tags) ? item.tags : [])]
          .join(' ')
          .toLowerCase()
          .replace(/['\u2019]/g, '');
        const matchesSearch = !q || q.replace(/['\u2019]/g, '').split(/\s+/).every((w) => hay.includes(w));
        return matchesDiscipline && matchesSearch;
      });

      try {
        let query = supabase.from('knowledge_entities').select('*', { count: 'exact' });

        if (selectedDiscipline !== 'All') {
          query = query.eq('discipline', selectedDiscipline);
        }
        if (q) {
          query = query.textSearch('fts', searchQuery.trim(), { config: 'english', type: 'websearch' });
        }

        const { data, error: dbError } = await query.limit(1000);
        if (cancelled) return;

        if (dbError || !data || data.length === 0) {
          setFormulas(localFiltered);
          return;
        }

        // Textbook entries override any database row describing the same law
        const dbRows = data
          .filter((dbItem: KnowledgeEntity) => {
            const dbTitle = normalizeString(dbItem.title || dbItem.name || '');
            return !LOCAL_LIBRARY.some((c) => {
              const cTitle = normalizeString(c.title || '');
              return cTitle === dbTitle || (cTitle.includes(dbTitle) && dbTitle.length > 5);
            });
          })
          .map((dbItem: KnowledgeEntity) => ({ ...dbItem, origin: 'database' as const }));

        setFormulas([...localFiltered, ...dbRows]);
      } catch {
        if (!cancelled) setFormulas(localFiltered);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    const t = setTimeout(fetchEntities, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [searchQuery, selectedDiscipline]);

  // A new search clears the previous web result
  useEffect(() => {
    webReqId.current++;
    setWebResult(null);
    setWebError(null);
    setWebDetail(null);
    setWebLoading(false);
  }, [searchQuery]);

  const lookupWeb = async () => {
    const topic = searchQuery.trim();
    if (!topic) return;

    const cacheKey = `${normalizeString(topic)}|${selectedDiscipline}`;
    const cached = webCache.current.get(cacheKey);
    if (cached) {
      setWebError(null);
      setWebDetail(null);
      setWebResult(cached);
      return;
    }

    const id = ++webReqId.current;
    setWebLoading(true);
    setWebError(null);
    setWebDetail(null);
    setWebResult(null);

    try {
      const { data, error: fnError } = await supabase.functions.invoke('formula-lookup', {
        body: { topic, discipline: selectedDiscipline !== 'All' ? selectedDiscipline : undefined },
      });
      if (id !== webReqId.current) return;
      if (fnError) throw fnError;

      const entity = data?.found ? normalizeWebEntity(data.entity, data.sources, data.grounded !== false) : null;
      if (!entity || !entity.formula_expression) {
        setWebError(
          'No reliable source found for that. Try the exact name, for example "Ampère–Maxwell law" or "Thevenin\'s theorem".'
        );
        return;
      }
      webCache.current.set(cacheKey, entity);
      setWebResult(entity);
    } catch (err: any) {
      if (id !== webReqId.current) return;
      let detail: string = err?.message ?? '';
      const res = err?.context;
      if (res && typeof res.text === 'function') {
        try {
          detail = `${res.status}: ${await res.text()}`;
        } catch {
          /* keep the message */
        }
      }
      console.error('Formula web lookup error:', err, detail);
      setWebError('The web lookup failed.');
      setWebDetail(detail.slice(0, 400));
    } finally {
      if (id === webReqId.current) setWebLoading(false);
    }
  };

  // Nothing in the library? Search the web automatically after a short pause.
  useEffect(() => {
    const q = searchQuery.trim();
    if (loading || q.length < 4 || formulas.length > 0 || webLoading || webResult || webError) return;
    const t = setTimeout(lookupWeb, 900);
    return () => clearTimeout(t);
  }, [searchQuery, selectedDiscipline, loading, formulas.length, webLoading, webResult, webError]);

  const disciplines = [
    'All',
    ...Array.from(new Set(['Calculus', 'Electromagnetics', 'Physics', 'Circuits', 'Thermodynamics', ...LOCAL_LIBRARY.map((d) => d.discipline || '')])).filter(Boolean),
  ];
  const hasQuery = searchQuery.trim().length > 0;
  const showWebArea = webLoading || !!webResult || !!webError;

  return (
    <div className="fe-root p-6 space-y-6 max-w-7xl mx-auto">
      {/* Hidden SVG filter: a faint pen-wobble for the handwritten look */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
          <filter id="pen-wobble" x="-2%" y="-5%" width="104%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="3" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <Database className={`w-6 h-6 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
            <h1 className={`text-2xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Formula & Knowledge Engine
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
            <BookOpen size={13} /> Quick Reference Library{!loading && formulas.length > 0 ? ` · ${formulas.length} ${formulas.length === 1 ? 'entry' : 'entries'}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setHw((v) => !v)}
          aria-pressed={hw}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm ${
            isDark
              ? 'bg-white/[0.04] border-white/10 text-slate-300 backdrop-blur-md'
              : 'bg-white/80 border-slate-200 text-slate-700 backdrop-blur-md'
          }`}
        >
          <PenLine size={14} className={isDark ? 'text-slate-400' : 'text-slate-600'} />
          {hw ? 'Handwritten' : 'Typeset'}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Notice</p>
            <p className="text-xs text-red-300 mt-1">{error}</p>
          </div>
        </div>
      )}

      {/* Search bar, discipline filter, web search */}
      <div className="sticky top-0 z-20 -mx-6 px-6 py-3 flex flex-col sm:flex-row gap-3 backdrop-blur-xl border-b border-white/5" style={{ background: isDark ? 'rgba(8,8,10,0.55)' : 'rgba(255,255,255,0.7)' }}>
        <div
          className={`relative flex-1 rounded-xl border ${
            isDark ? 'bg-white/[0.04] border-white/10 backdrop-blur-md' : 'bg-white/80 border-slate-200 backdrop-blur-md'
          }`}
        >
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            ref={searchRef}
            placeholder="Search formulas, laws, or theorems"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') lookupWeb();
            }}
            className={`w-full pl-10 pr-4 py-2.5 bg-transparent text-sm outline-none rounded-xl ${
              isDark ? 'text-white placeholder-slate-500' : 'text-slate-900 placeholder-slate-400'
            }`}
          />
        </div>

        <div
          className={`flex items-center space-x-2 px-3 py-2 rounded-xl border ${
            isDark ? 'bg-white/[0.04] border-white/10 text-slate-300 backdrop-blur-md' : 'bg-white/80 border-slate-200 text-slate-700 backdrop-blur-md'
          }`}
        >
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={selectedDiscipline}
            onChange={(e) => setSelectedDiscipline(e.target.value)}
            className="bg-transparent text-sm outline-none cursor-pointer"
          >
            {disciplines.map((d) => (
              <option key={d} value={d} className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}>
                {d === 'All' ? 'All Disciplines' : d}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={lookupWeb}
          disabled={!hasQuery || webLoading}
          className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed ${
            isDark ? 'bg-white/10 border border-white/15 text-slate-100' : 'bg-slate-900 text-white'
          }`}
        >
          {webLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
          Search the web
        </button>
      </div>

      <div className="fe-chips" role="tablist" aria-label="Disciplines">
        {disciplines.map((d) => (
          <button key={d} type="button" role="tab" aria-selected={selectedDiscipline === d} onClick={() => setSelectedDiscipline(d)} className="fe-chip">
            {d}
          </button>
        ))}
        {!loading && <span className="fe-count">{formulas.length} {formulas.length === 1 ? 'result' : 'results'}</span>}
      </div>

      {!hasQuery && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400" style={hw ? { fontFamily: HAND_BODY } : undefined}>Try</span>
          {["Ohm's law", 'Kirchhoff', 'Faraday', 'Gauss', 'Taylor series', "Thevenin's theorem", 'Laplace transform'].map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setSearchQuery(term)}
              className={`px-3 py-1.5 rounded-full border text-xs backdrop-blur-md transition-colors ${isDark ? 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10' : 'border-slate-200 bg-white/70 text-slate-700 hover:bg-white'}`}
            >
              {term}
            </button>
          ))}
        </div>
      )}

      {/* Web result */}
      {showWebArea && (
        <div className="max-w-3xl mx-auto space-y-3">
          {webLoading && (
            <div className="flex items-center justify-center gap-2 py-10 text-slate-400">
              <Loader2 className={`w-5 h-5 animate-spin ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
              <span className="text-sm" style={hw ? { fontFamily: HAND_BODY } : undefined}>
                Reading sources and checking the formula...
              </span>
            </div>
          )}
          {webError && !webLoading && (
            <div
              className={`p-4 rounded-xl border text-sm ${
                isDark ? 'bg-white/[0.04] border-white/10 text-slate-300 backdrop-blur-md' : 'bg-white/80 border-slate-200 text-slate-700 backdrop-blur-md'
              }`}
              style={hw ? { fontFamily: HAND_BODY } : undefined}
            >
              {webError}
              {webDetail && <p className="mt-2 text-xs opacity-70 break-words">{webDetail}</p>}
            </div>
          )}
          {webResult && !webLoading && <EntityCard item={webResult} isDark={isDark} hw={hw} />}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-20 text-slate-400 space-x-2">
          <Loader2 className={`w-5 h-5 animate-spin ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
          <span className="text-sm">Loading formulas...</span>
        </div>
      )}

      {/* Library results */}
      {!loading && formulas.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {formulas.map((item) => (
            <EntityCard key={item.id} item={item} isDark={isDark} hw={hw} compact={formulas.length > 2} />
          ))}
        </div>
      )}

      {/* Empty state: the web search starts by itself after a short pause */}
      {!loading && formulas.length === 0 && hasQuery && !showWebArea && (
        <p
          className={`text-center py-12 text-lg ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
          style={hw ? { fontFamily: HAND_BODY } : undefined}
        >
          Nothing in the library for "{searchQuery.trim()}" yet.
        </p>
      )}
    </div>
  );
};

export default FormulaEngine;