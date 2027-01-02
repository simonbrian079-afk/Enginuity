// src/lib/pipeline.ts

import { buildCircuitModel, type CircuitModel } from './circuitModel';
import { solveFromModel, isUnsolved } from './solver';
import type { SolveResult, PaperItem } from './supabase';
import { askEnginuity, askEnginuityStream, type ImageInput } from './ask';
import { prepareImage, type Attachment } from './Attachments';
import { cacheKey, getCached, setCached } from './answerCache';
import { looksLikeNetwork, looksLikeCircuit, needsConnection } from './netlistSolve';
import { solveBasicCircuit } from './leanCircuits';
import { looksLikeTheorem, solveWithTheorem } from './theoremSolve';
import { looksLikeAC, solveWithAC } from './acSolve';
import { solveWithDC, enrichBasic } from './dcSolve';
import { solveDigital } from './digitalSolve';
import { solveEngineering } from './engSolve';
import { solveLinearAlgebra } from './linalgSolve';
import { solveODE } from './odeSolve';
import { solveCore } from './coreSolve';
import { solveBasics } from './basicSolve';
import { leavesOut } from './asksMore';
import { chunkQuestions } from './textChunks';
import { solveEM } from './emSolve';
import { solvePhysics } from './physSolve';
import { solveNumerical } from './numSolve';
import { solveRoots } from './rootSolve';
import { looksLikeTheory } from './queryKind';
import { solveComplex } from './complexSolve';
import { solveCalculus } from './calcSolve';
import { looksLikeTransient, solveWithTransient } from './transientSolve';

export interface PipelineResult {
  model: CircuitModel;
  solution: SolveResult;
}

export type ReasoningStep =
  | 'analyzing_input'
  | 'building_model'
  | 'identifying_type'
  | 'applying_principles'
  | 'solving'
  | 'finalizing';

// Short on purpose: the real work happens on the server, so these should never be the wait.
export const REASONING_STEPS: { id: ReasoningStep; label: string; duration: number }[] = [
  { id: 'analyzing_input',      label: 'Analyzing Input',                 duration: 200 },
  { id: 'building_model',       label: 'Building Circuit Model',          duration: 220 },
  { id: 'identifying_type',     label: 'Identifying Circuit Type',        duration: 180 },
  { id: 'applying_principles',  label: 'Applying Engineering Principles', duration: 220 },
  { id: 'solving',              label: 'Solving',                         duration: 200 },
  { id: 'finalizing',           label: 'Finalizing Solution',             duration: 160 },
];


// ── Hard maths: complex analysis and similar ──
// These go straight to the AI with the strongest model and the longest thinking time.
// The local solver only does exact, simple forms and must never see these.
const HARD_MATH =
  /∮|\bcomplex\s+analysis\b|\b(residues?|contour|laurent|cauchy|analytic|holomorphic|singularit\w*|conformal|m[oö]bius|branch\s+cut|harmonic\s+conjugate)\b|\bz\s*[=^()+\-\/]|\bf\s*\(\s*z\s*\)/i;

export function isHardMath(query: string): boolean {
  if (!HARD_MATH.test(query)) return false;
  // Real complex-analysis wording always counts
  if (/∮|\bcomplex\s+analysis\b|\b(?:residues?|contour|laurent|cauchy|analytic|holomorphic|singularit\w*|conformal|m[oö]bius|branch\s+cut|harmonic\s+conjugate)\b/i.test(query)) return true;
  // Otherwise only a lowercase z counts, and not in an electrical problem: "Z = 3 + j4 Ω" is an impedance
  const electrical = /Ω|\bohms?\b|\bimpedance\b|\bphasor\b|\b(?:volt|amp|farad|henr)\w*|\b\d+(?:\.\d+)?\s*[kKmMµu]?[VAFH]\b|\bj\s*\d|\d\s*j\b/.test(query);
  return !electrical && /(?<![A-Za-z0-9])(?:z\s*[=^()+\-\/]|f\s*\(\s*z\s*\))/.test(query);
}

// Inside a paper, only the genuinely heavy questions get the slow, careful treatment.
// A plain "z = ..." or "f(z)" appears in nearly every complex analysis question, so it is not enough.
const PAPER_HARD = /∮|\bresidues?\b|\bcontour\b|\blaurent\b|\bcauchy\b|\bconformal\b|m[oö]bius|\bbranch\s+cut\b/i;

// ── Decide whether the local pattern-matcher can confidently handle this ──
//
// Any ONE of these being true means "don't use the local engine, ask the AI."
function needsAiFallback(query: string, model: CircuitModel): boolean {
  // Part of an image could not be read, so the local solver would be working from gaps.
  if (/\[unclear/i.test(query)) return true;

  // Theory and definition questions are always answered by the AI tutor.
  if (model.circuitType === 'theory') return true;

  // Complex analysis and other hard maths.
  if (isHardMath(query)) return true;

  // No numbers at all means nothing for the local solver to calculate.
  if (!/\d/.test(query)) return true;

  // The local engine already gave up and produced a parse error.
  if (model.parseError) return true;

  // It matched nothing recognizable at all.
  if (model.circuitType === 'unknown' && model.confidence < 0.5) return true;

  // Looks like a multi-part document, not a single question.
  const questionMarkers = query.match(/\bquestion\s+\d/gi);
  if (questionMarkers && questionMarkers.length > 1) return true;

  // Very long input is very unlikely to be a single clean circuit query.
  if (query.length > 600) return true;

  return false;
}

// Older safety net: dead-end messages that slipped past the Unsolved marker.
function isCannedConceptual(s: SolveResult): boolean {
  const text = `${s.circuit_type ?? ''} ${s.answer ?? ''} ${s.interpretation ?? ''} ${(s.steps ?? []).join(' ')}`;
  return /conceptual question|Enginuity can explain|provide a specific equation or expression|specify the (integrand|function|expression)|supported methods include|integration request|differentiation request|do not have a reliable solver|unable to determine circuit configuration/i.test(text);
}

// ── Turning the AI's reply into the shape the workspace expects ──

const PLAIN_SYMBOLS: [string, string][] = [
  ['\\cdots', '…'],
  ['\\times', '×'],
  ['\\cdot', '·'],
  ['\\Omega', 'Ω'],
  ['\\omega', 'ω'],
  ['\\mu', 'µ'],
  ['\\pi', 'π'],
  ['\\approx', '≈'],
  ['\\pm', '±'],
  ['\\theta', 'θ'],
  ['\\Delta', 'Δ'],
  ['\\infty', '∞'],
  ['\\leq', '≤'],
  ['\\geq', '≥'],
  ['\\sqrt', '√'],
  ['\\oint', '∮'],
  ['\\int', '∫'],
  ['\\sum', '∑'],
  ['\\partial', '∂'],
  ['\\tau', 'τ'],
  ['\\alpha', 'α'],
  ['\\beta', 'β'],
  ['\\phi', 'φ'],
  ['\\lambda', 'λ'],
  ['\\sigma', 'σ'],
  ['\\neq', '≠'],
  ['\\to', '→'],
  ['\\rightarrow', '→'],
];

// Boxed answers come back as LaTeX; this makes a plain-text version for the headline answer.
function latexToPlain(s: string): string {
  let out = s
    .replace(/\^\{([^{}]*)\}/g, '^$1')
    .replace(/_\{([^{}]*)\}/g, '_$1')
    .replace(/\\(?:mathrm|mathbf|operatorname)\{([^{}]*)\}/g, '$1');

  for (let i = 0; i < 3; i++) {
    out = out.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
  }

  out = out.replace(/\\[,;: ]/g, ' ');
  // function names keep their name (\sin -> sin), and symbols are matched as whole commands
  out = out.replace(/(\w)\\(sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|ln|log|exp|lim|min|max|arg|det)(?![A-Za-z])/g, '$1 $2');
  out = out.replace(/\\(sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|ln|log|exp|lim|min|max|arg|det)(?![A-Za-z])/g, '$1');
  out = out.replace(/\\(?:left|right)(?![A-Za-z])/g, '');
  for (const [tex, sym] of PLAIN_SYMBOLS) {
    out = out.replace(new RegExp(tex.replace(/\\/g, '\\\\') + '(?![A-Za-z])', 'g'), sym);
  }

  return out
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Pulls the contents of every \boxed{...}, however deeply the braces nest inside it.
function extractBoxed(raw: string): string[] {
  const results: string[] = [];
  let idx = 0;
  while ((idx = raw.indexOf('\\boxed{', idx)) !== -1) {
    let depth = 1;
    let i = idx + 7;
    while (i < raw.length && depth > 0) {
      if (raw[i] === '{') depth++;
      else if (raw[i] === '}') depth--;
      i++;
    }
    if (depth === 0) results.push(raw.slice(idx + 7, i - 1));
    idx = i;
  }
  return results;
}

// Keeps a long opening paragraph to a headline-sized length, cutting at a sentence end where possible
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max / 2 ? cut.slice(0, end + 1) : cut.trimEnd() + '…';
}

function parseAiAnswer(raw: string, mode: 'theory' | 'problem'): SolveResult {
  const paragraphs = raw
    .split(/\n\s*\n/)
    .map(s => s.trim())
    .filter(Boolean);

  // Each final result is written as $$\boxed{...}$$
  const boxed = extractBoxed(raw).map(latexToPlain);
  // Decided by how the question was asked, so a worked problem is never mislabelled as theory
  const isCalculation = mode === 'problem';

  if (!isCalculation) {
    // A theory answer: the opening paragraph is the direct answer, the rest is the explanation
    const [first = raw, ...rest] = paragraphs;
    return {
      answer: shorten(first, 700),
      interpretation: '',
      formula: '',
      steps: rest,
      insight: '',
      circuit_type: 'AI Reasoning (theory)',
    };
  }

  // A closing plain-language paragraph explains what the result means
  const last = paragraphs[paragraphs.length - 1] ?? '';
  const lastIsProse =
    paragraphs.length > 1 && !last.includes('\\boxed') && !last.startsWith('$$') && last.length <= 500;

  const steps = lastIsProse ? paragraphs.slice(0, -1) : paragraphs;
  const interpretation = lastIsProse
    ? last
    : 'Reasoned by AI — this went beyond the local solver\'s known patterns.';

  let answer: string;
  if (boxed.length) {
    answer = boxed.join('; ').slice(0, 300);
  } else {
    // No boxed result: use the last short paragraph, else the first
    answer = last.length > 0 && last.length <= 160 ? last : (paragraphs[0] ?? raw);
  }

  return {
    answer,
    interpretation,
    formula: '',
    steps,
    insight: '',
    circuit_type: 'AI Reasoning',
  };
}

async function callAiFallback(
  query: string,
  hint?: 'theory' | 'problem',
  hard = false,
  onPartial?: (partial: SolveResult) => void
): Promise<SolveResult> {
  try {
    const mode = hint ?? (looksLikeTheory(query) ? 'theory' : 'problem');
    const options = { mode, hard: hard && mode === 'problem' };

    // Asked before? Answer instantly, no AI call.
    const key = cacheKey(query, mode, options.hard);
    const cached = getCached(key);
    if (cached) return parseAiAnswer(cached, mode);

    let reply: string;
    if (onPartial) {
      // Show the solution paragraph by paragraph as it is written. The paragraph still being
      // written is held back, so half-finished maths never appears on screen.
      let shown = 0;
      reply = await askEnginuityStream(query, options, {
        onText: (full) => {
          const paragraphs = full.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
          const complete = paragraphs.slice(0, -1);
          if (complete.length !== shown) {
            shown = complete.length;
            if (complete.length) {
              onPartial({
                answer: '',
                interpretation: '',
                formula: '',
                steps: complete,
                insight: '',
                circuit_type: 'AI Reasoning (streaming)',
              });
            }
          }
        },
      });
    } else {
      reply = await askEnginuity(query, options);
    }

    // Only real answers are kept. Errors never reach this line.
    if (reply && reply.trim()) setCached(key, reply);
    return parseAiAnswer(reply || 'No answer returned.', mode);
  } catch (err) {
    console.error('AI fallback failed:', err);
    return {
      answer:
        err instanceof Error && err.message
          ? err.message
          : 'The AI reasoning service is unavailable right now. Try again shortly, or rephrase as a single, specific question.',
      interpretation: '',
      formula: '',
      steps: [],
      insight: '',
      circuit_type: 'AI Reasoning (unavailable)',
    };
  }
}

export interface TextPipelineOptions {
  hint?: 'theory' | 'problem'; // set when the kind of question is already known
  skipLocal?: boolean; // go straight to the AI (theory, logic and similar)
  hard?: boolean; // force the hard-maths setting (defaults to detecting it from the text)
  noSplit?: boolean; // do not split a multi-part question (already split, or a single part)
  onPartial?: (result: PipelineResult) => void; // called as the answer is written or the questions finish, so the page can fill in
}

// Circuit types the lean solver answers. The old solver no longer guesses at these.
const BASIC_TYPES = new Set(['dc_series', 'dc_parallel', 'voltage_divider', 'current_divider', 'power_analysis', 'unknown']);

// Shown instead of a guess when a circuit does not say how its parts are connected
function clarification(): SolveResult {
  return {
    answer: 'The connection is not stated',
    interpretation:
      'The same resistors give different results in series, in parallel or in a larger network, so the answer depends on how they are connected.',
    formula: '',
    steps: [
      'Say how the components are connected, for example "R1 in series with R2 and R3", or attach the circuit diagram, and solve again.',
    ],
    insight: '',
    circuit_type: 'Clarification',
  };
}

export async function runTextPipeline(
  query: string,
  options: TextPipelineOptions = {}
): Promise<PipelineResult> {
  // Several questions in one box: each gets its own answer, one after another
  if (!options.noSplit) {
    const split = splitItems(query);
    if (split) {
      const questions: ExtractedQuestion[] = split.items.map((it) => ({ label: it.label, text: it.text, kind: 'other' }));
      const pending: undefined[] = new Array(questions.length).fill(undefined);
      options.onPartial?.(buildPaperResult('', questions, pending, questions.length, query));
      const solved = await solveQuestions(
        '',
        questions,
        undefined,
        options.onPartial
          ? (soFar) => options.onPartial!(buildPaperResult('', questions, soFar, questions.length, query))
          : undefined
      );
      return buildPaperResult('', questions, solved, questions.length, query);
    }
  }

  const model = buildCircuitModel(query, 'text');

  // Number systems and Boolean logic: truth tables, minterms, Karnaugh-style minimising, base conversion, two's complement.
  // The program solves these exactly, so no AI round trip is needed. Anything it cannot read carries on down the pipeline.
  if (options.hint !== 'theory') {
    const digital = solveDigital(query);
    if (digital) return { model, solution: digital };
    // Op-amps, BJT bias, filters, resonance, transformers, induction motors, three-phase power, control systems
    const matrix = solveLinearAlgebra(query);
    if (matrix) return { model, solution: matrix };
    const ode = solveODE(query);
    if (ode) return { model, solution: ode };
    const core = solveCore(query);
    if (core) return { model, solution: core };
    const basic = solveBasics(query);
    if (basic) return { model, solution: basic };
    const engineering = solveEngineering(query);
    if (engineering && !leavesOut(query, engineering.answer)) return { model, solution: engineering };
    // Coulomb, fields, capacitors, solenoids, Lorentz force, Faraday, waves, transmission lines, power-factor correction, RMS values
    const em = solveEM(query);
    if (em && !leavesOut(query, em.answer)) return { model, solution: em };
    // Numerical methods named in the question (Simpson, Romberg, Euler, Runge–Kutta, Gauss, interpolation): worked with every table
    const numerical = solveNumerical(query);
    if (numerical) return { model, solution: numerical };
    // Statistics, thermodynamics, fluids, mechanics and materials: standard formulas, solved exactly, no model call
    const physics = solvePhysics(query);
    if (physics && !leavesOut(query, physics.answer)) return { model, solution: physics };
    // Roots of equations (Newton–Raphson, bisection, secant): the headline answer is the last row of the table shown
    const roots = solveRoots(query);
    if (roots) return { model, solution: roots };
    // Complex arithmetic, roots of complex numbers, residues and contour integrals
    const complex = solveComplex(query);
    if (complex) return { model, solution: complex };
    // Derivatives, integrals, Laplace transforms, limits, series, equations, gradient, divergence, curl
    const calculus = await solveCalculus(query);
    if (calculus) return { model, solution: calculus };
  }

  const hard = options.hard ?? isHardMath(query);
  const partial = options.onPartial
    ? (solution: SolveResult) => options.onPartial?.({ model, solution })
    : undefined;

  const circuitish = !isHardMath(query) && model.circuitType !== 'theory' && model.circuitType !== 'engineering_math';
  const notTheory = options.hint !== 'theory';

  // Thevenin, Norton, maximum power transfer, superposition, delta-wye: the AI only reads the
  // circuit into JSON and the program computes the answer exactly. This comes before the lean
  // solver so a Thevenin question is never answered as a plain series or parallel circuit.
  if (circuitish && notTheory && looksLikeTheorem(query) && !looksLikeAC(query)) {
    const exact = await solveWithTheorem(query);
    if (exact) return { model, solution: exact };
    // The circuit could not be read exactly. The local solvers and the netlist reader do not know
    // these theorems and could answer a different question, so the AI solves it with the right
    // method straight away (this also saves two wasted round trips).
    return { model, solution: await callAiFallback(query, 'problem', hard, partial) };
  }

  // AC circuits (phasors, impedance, reactance, power factor): the AI only reads the circuit into JSON and
  // the program solves it exactly with complex numbers. If it cannot be read, the AI solves it with its calculator.
  if (circuitish && notTheory && looksLikeAC(query)) {
    const exact = await solveWithAC(query);
    if (exact) return { model, solution: exact };
    return { model, solution: await callAiFallback(query, 'problem', hard, partial) };
  }

  // First-order circuits (RC and RL: charging, discharging, switching at t = 0): the AI only reads the circuit into JSON and
  // the program solves it exactly (initial value, final value, time constant), with a simulation as the check.
  // If it cannot be read or trusted, the question simply carries on down the pipeline.
  if (circuitish && notTheory && looksLikeTransient(query) && !looksLikeAC(query)) {
    const exact = await solveWithTransient(query);
    if (exact) return { model, solution: exact };
  }

  // Resistors and a source, but nothing says how they are joined: ask, never guess
  if (circuitish && notTheory && needsConnection(query)) {
    return { model, solution: clarification() };
  }

  // Circuits with nodes, branches or mixed series/parallel parts: the AI reads the circuit into a
  // netlist and the program solves it exactly. If anything fails, the question carries on as before.
  let netTried = false;
  const tryNetlist = async (): Promise<PipelineResult | null> => {
    netTried = true;
    // The AI reads the circuit into a netlist and the program solves it exactly, with working, diagram, plain words and a check
    const exact = await solveWithDC(query);
    return exact ? { model, solution: exact } : null;
  };

  if (circuitish && notTheory && looksLikeNetwork(query)) {
    const exact = await tryNetlist();
    if (exact) return exact;
  }

  // Everyday circuits (Ohm's Law, series, parallel, divider): short working, and only when the
  // connection is stated in the question. It never guesses how the resistors are joined.
  if (circuitish && notTheory) {
    const basic = solveBasicCircuit(model);
    // Everyday circuits keep their short working and get the plain-words explanation and the independent check added
    if (basic) return { model, solution: enrichBasic(model, basic) };
  }

  if (options.skipLocal || needsAiFallback(query, model)) {
    if (circuitish && notTheory && !netTried && looksLikeCircuit(query)) {
      const exact = await tryNetlist();
      if (exact) return exact;
    }
    return { model, solution: await callAiFallback(query, options.hint, hard, partial) };
  }

  // The old solver still handles RC transients and engineering maths. It no longer touches resistor circuits.
  const local = BASIC_TYPES.has(model.circuitType) ? null : solveFromModel(model);
  if (!local || isUnsolved(local) || isCannedConceptual(local)) {
    if (circuitish && notTheory && !netTried && looksLikeCircuit(query)) {
      const exact = await tryNetlist();
      if (exact) return exact;
    }
    return { model, solution: await callAiFallback(query, options.hint, hard, partial) };
  }

  return { model, solution: local };
}

// ── Attachments: find every question in a file or picture, then solve each one ──

export interface ExtractedQuestion {
  label: string;
  text: string;
  display?: string; // the same question with the maths in LaTeX, for showing on screen
  kind: 'numerical' | 'theory' | 'circuit' | 'logic' | 'other';
}

interface Extraction {
  preamble: string;
  questions: ExtractedQuestion[];
}

const MAX_QUESTIONS = 60;
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
const LETTERS = 'abcdefghijkl'.split('');

export interface SplitResult {
  stem: string;
  items: { label: string; text: string }[];
}

// "Explain the following terms and for each give an example" -> "Explain the following term and give an example"
function singularStem(stem: string): string {
  return stem
    .replace(/\bthe following (terms|items|concepts|definitions|statements|laws|theorems)\b/i, (_m, n: string) => `the following ${n.replace(/s$/, '')}`)
    .replace(/\band for each\s+(give|provide|state|write)\b/i, 'and $1')
    .replace(/\bfor each,?\s+(give|provide|state|write)\b/i, '$1');
}

// Finds the numbered markers (i)(ii)(iii), (a)(b)(c) or 1. 2. 3. that run in order from the start
function findMarkers(t: string, kind: 'roman' | 'letter' | 'digit'): { index: number; end: number; label: string }[] {
  const re =
    kind === 'roman' ? /(?<![A-Za-z0-9])\(?\s*(xii|xi|ix|x|viii|vii|vi|iv|v|iii|ii|i)\s*\)(?=\s)/gi
    : kind === 'letter' ? /(?<![A-Za-z0-9])\(\s*([a-l])\s*\)(?=\s)/g
    : /(?:^|\n)[ \t]*\(?(\d{1,2})[.)][ \t]+/g;
  const sequence = kind === 'roman' ? ROMAN : kind === 'letter' ? LETTERS : Array.from({ length: 12 }, (_, i) => String(i + 1));
  const found: { index: number; end: number; label: string }[] = [];
  for (const m of t.matchAll(re)) {
    const label = m[1].toLowerCase();
    if (label !== sequence[found.length]) continue;
    const index = m.index ?? 0;
    found.push({ index: kind === 'digit' && t[index] === '\n' ? index + 1 : index, end: index + m[0].length, label });
  }
  return found;
}

// Numbered questions run together in one paragraph: "1.A 12 V... 2.Using... 3.Find...".
// The list must start the text, run 1, 2, 3 in order, and each number must start a new sentence,
// so a value such as "2.16 W" in the middle of a sentence is never mistaken for question 2.
function findInlineNumbered(t: string): { index: number; end: number; label: string }[] {
  const found: { index: number; end: number; label: string }[] = [];
  for (const m of t.matchAll(/(\d{1,2})[.)]\s*(?=[A-Za-z(0-9])/g)) {
    const n = Number(m[1]);
    if (n !== found.length + 1) continue;
    const index = m.index ?? 0;
    if (found.length === 0) {
      if (t.slice(0, index).trim() !== '') break; // the list has to start the text
    } else {
      const before = t.slice(0, index);
      const endsSentence = /[.?!)\]:]\s*$/.test(before) || /\n\s*$/.test(before);
      if (!endsSentence || !/\s/.test(before[before.length - 1] ?? '')) continue;
    }
    found.push({ index, end: index + m[0].length, label: String(n) });
  }
  return found;
}

/**
 * Splits a question that has several parts or items into one question per part.
 * Handles "1. 2. 3." (even run together in one paragraph), "- bullets", "• bullets",
 * (i)(ii)(iii), (a)(b)(c) and one item per line after a colon.
 * The shared opening ("Explain the following terms...") is kept with every part.
 */
export function splitItems(text: string): SplitResult | null {
  const t = text.trim();

  const build = (stem: string, parts: { label: string; body: string }[]): SplitResult | null => {
    const cleanStem = singularStem(stem.replace(/[:：\s]+$/, '').trim());
    const items = parts
      .map((p) => ({ label: p.label, body: p.body.replace(/^[\s,;.]+|[\s,;.]+$/g, '').trim() }))
      .filter((p) => p.body.length >= 3);
    if (items.length < 2) return null;
    return {
      stem: cleanStem,
      items: items.map((p) => ({ label: p.label, text: cleanStem ? `${cleanStem}: ${p.body}.` : `${p.body}.` })),
    };
  };

  // 0. a numbered list that starts the text, on separate lines or run together in one paragraph
  const inline = findInlineNumbered(t);
  if (inline.length >= 2) {
    const parts = inline.map((mk, i) => ({ label: mk.label, body: t.slice(mk.end, inline[i + 1]?.index ?? t.length) }));
    const split = build('', parts);
    if (split) return split;
  }

  // 1. bullets after a colon or at the start of a line
  const bullet = t.match(/(?::\s*|\n\s*)[-–•*]\s+(?=\S)/);
  if (bullet && bullet.index !== undefined) {
    const stem = t.slice(0, bullet.index);
    const rest = t.slice(bullet.index).replace(/^(?::\s*|\n\s*)/, '');
    const bodies = rest.split(/(?:^|\n)\s*[-–•*]\s+|\s+[–•]\s+|\s+-\s+(?=[A-Z])/).filter((b) => b.trim());
    const split = build(stem, bodies.map((body, i) => ({ label: ROMAN[i] ?? String(i + 1), body })));
    if (split) return split;
  }

  // 2. (i)(ii)(iii), then (a)(b)(c), then 1. 2. 3.
  for (const kind of ['roman', 'letter', 'digit'] as const) {
    const marks = findMarkers(t, kind);
    if (marks.length < 2) continue;
    const parts = marks.map((mk, i) => ({ label: mk.label, body: t.slice(mk.end, marks[i + 1]?.index ?? t.length) }));
    const split = build(t.slice(0, marks[0].index), parts);
    if (split) return split;
  }

  // 3. one item per line after a colon
  const colon = t.match(/:[ \t]*\n/);
  if (colon && colon.index !== undefined) {
    const lines = t.slice(colon.index + colon[0].length).split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2 && lines.every((l) => l.length <= 120 && !/[.?!]\s+[A-Z]/.test(l))) {
      const split = build(t.slice(0, colon.index), lines.map((body, i) => ({ label: ROMAN[i] ?? String(i + 1), body })));
      if (split) return split;
    }
  }

  return null;
}

// The extractor is asked to split parts itself; this is the safety net for when it does not.
export function expandSubparts(q: ExtractedQuestion): ExtractedQuestion[] {
  const split = splitItems(q.text);
  if (!split) return [q];
  return split.items.map((it) => ({ label: `${q.label}(${it.label})`, text: it.text, kind: q.kind }));
}

const PARALLEL_QUESTIONS = 5; // gentle on the AI's rate limits; drop to 4 if you see "busy" errors

// The on-screen version of a question. If it looks corrupted, the plain text is used instead.
function cleanDisplay(value: unknown): string | undefined {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s || /[\f\t\b\r]/.test(s)) return undefined;
  return s;
}

function parseExtraction(raw: string): Extraction | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const data = JSON.parse(raw.slice(start, end + 1));
    const questions: ExtractedQuestion[] = (Array.isArray(data?.questions) ? data.questions : [])
      .map((q: any, i: number) => ({
        label: String(q?.label ?? '').trim() || String(i + 1),
        text: String(q?.text ?? '').trim(),
        display: cleanDisplay(q?.display),
        kind: ['numerical', 'theory', 'circuit', 'logic'].includes(q?.kind) ? q.kind : 'other',
      }))
      .filter((q: ExtractedQuestion) => q.text);
    return { preamble: String(data?.preamble ?? '').trim(), questions };
  } catch {
    return null;
  }
}

async function extractQuestions(
  source: { text?: string; images?: ImageInput[] },
  note: string
): Promise<Extraction> {
  // A long file is read in pieces: one huge reply gets cut off and the questions in it are lost
  const chunks = source.text ? chunkQuestions(source.text) : [];
  if (chunks.length < 2) return extractPiece(source, note);
  const parts = await mapPool(chunks, 3, (text) => extractPiece({ text }, note));
  return {
    preamble: parts[0].preamble,
    questions: parts.flatMap((p) => p.questions),
  };
}

async function extractPiece(
  source: { text?: string; images?: ImageInput[] },
  note: string
): Promise<Extraction> {
  const parts: string[] = [];
  parts.push(source.text ? `Text from the file:\n\n${source.text}` : 'The questions are in the attached image(s).');
  if (note) parts.push(`The student's note: ${note}`);

  const raw = await askEnginuity(parts.join('\n\n'), { mode: 'extract', images: source.images });
  const parsed = parseExtraction(raw);
  if (parsed) return parsed;

  // The reply was not usable JSON, so treat everything as a single question
  return { preamble: '', questions: [{ label: '1', text: (source.text ?? raw).trim(), kind: 'other' }] };
}

// Runs the jobs a few at a time and keeps the results in order
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// The readable paragraphs of one solved question (kept for follow-up questions and older saved papers)
function bodyParagraphs(s: SolveResult): string[] {
  // The AI could not answer this one: show its message instead of leaving the question empty
  if (s.circuit_type === 'AI Reasoning (unavailable)') return [s.answer];
  if (s.circuit_type === 'AI Reasoning (theory)') return [s.answer, ...(s.steps ?? [])].filter(Boolean);
  if (s.circuit_type?.startsWith('AI Reasoning')) return [...(s.steps ?? []), s.interpretation].filter(Boolean);
  // The local solver: its headline answer first, then its working
  return [s.answer, ...(s.steps ?? []), s.interpretation].filter(Boolean);
}

// Solves each question (a few at a time) and keeps the results in order.
// onEach is called every time one finishes, with everything solved so far (undefined = still working).
async function solveQuestions(
  preamble: string,
  questions: ExtractedQuestion[],
  onProgress?: (message: string) => void,
  onEach?: (soFar: (PipelineResult | null | undefined)[]) => void
): Promise<(PipelineResult | null)[]> {
  let finished = 0;
  const soFar: (PipelineResult | null | undefined)[] = new Array(questions.length).fill(undefined);
  const report = () =>
    onProgress?.(
      questions.length > 1 ? `Solving ${Math.min(finished + 1, questions.length)} of ${questions.length}…` : 'Solving…'
    );
  report();

  return mapPool(questions, PARALLEL_QUESTIONS, async (q, idx) => {
    const text = `${preamble ? preamble + '\n\n' : ''}${q.text}`;
    // The extractor's label is a guess and changes between runs. Decide from the wording instead
    // (what / define / explain / show that / prove...), so the same question is always handled the same way.
    // A numerical question that names a circuit theorem ("Give the Thevenin equivalent of...") is not theory:
    // the theorem engine solves it, even when it starts with a word like "give" or "verify".
    const theory = q.kind !== 'circuit' && looksLikeTheory(q.text) && !looksLikeTheorem(q.text) && !looksLikeAC(q.text) && !looksLikeTransient(q.text);
    let out: PipelineResult | null = null;
    try {
      const opts: TextPipelineOptions = {
        hint: theory ? 'theory' : 'problem',
        hard: PAPER_HARD.test(q.text),
        skipLocal: q.kind !== 'circuit',
        noSplit: true,
      };
      out = await runTextPipeline(text, opts);
      if (out.solution.circuit_type === 'AI Reasoning (unavailable)') {
        await new Promise((r) => setTimeout(r, 6000));
        out = await runTextPipeline(text, opts);
      }
    } catch (err) {
      console.error('Question failed:', err);
    } finally {
      finished++;
      report();
    }
    soFar[idx] = out;
    onEach?.(soFar);
    return out;
  });
}

// Lays the solved questions out as a paper: one card per question, in order.
// Each question keeps its own full result, so the page can show a clean answer first and the
// working on request. A question still being solved (undefined) shows as pending.
function buildPaperResult(
  preamble: string,
  questions: ExtractedQuestion[],
  solved: (PipelineResult | null | undefined)[],
  foundCount: number,
  fallbackText: string
): PipelineResult {
  const items: PaperItem[] = questions.map((q, i) => {
    const title = q.display || q.text;
    const r = solved[i];
    if (r === undefined) return { label: q.label, title, status: 'pending' };
    if (r === null) return { label: q.label, title, status: 'failed' };
    return { label: q.label, title, status: 'done', solution: r.solution };
  });

  // Plain text copy of the paper, used for follow-up questions and for saved history
  const steps: string[] = [];
  questions.forEach((q, i) => {
    steps.push(`Question ${q.label}: ${q.display || q.text}`);
    const result = solved[i];
    if (result) steps.push(...bodyParagraphs(result.solution));
  });

  const truncated =
    foundCount > questions.length
      ? `The file has ${foundCount} questions and the first ${questions.length} were solved. Name the others in the box and attach the file again.`
      : '';

  const solution: SolveResult = {
    answer: `Worked solutions for ${questions.length} question${questions.length === 1 ? '' : 's'}`,
    interpretation: '',
    formula: '',
    steps,
    insight: truncated,
    circuit_type: 'AI Reasoning (paper)',
    items,
  };
  const model = buildCircuitModel(preamble || questions[0]?.text || fallbackText, 'text');
  return { model, solution };
}

export async function runAttachmentPipeline(
  attachment: Pick<Attachment, 'name' | 'kind' | 'text' | 'images'>,
  note = '',
  onProgress?: (message: string) => void,
  // Called as the paper fills in: once right after the questions are read, then each time one finishes
  onPartial?: (query: string, result: PipelineResult) => void
): Promise<{ query: string; result: PipelineResult }> {
  onProgress?.('Reading…');
  const { preamble, questions: extracted } = await extractQuestions(
    { text: attachment.text, images: attachment.images },
    note
  );
  const found = extracted.flatMap(expandSubparts);

  if (!found.length) {
    throw new Error('No questions were found in that file. Try a clearer picture, or type the question.');
  }

  const questions = found.slice(0, MAX_QUESTIONS);
  const icon = attachment.kind === 'image' ? '📷' : '📄';
  const heading = preamble || attachment.name;
  const paperQuery = `${icon} ${heading}${questions.length > 1 ? ` — ${questions.length} questions` : ''}`;
  const showPartial = questions.length > 1 && !!onPartial;

  // Open the paper straight away, with every question listed and its answer on the way
  if (showPartial) {
    onPartial!(paperQuery, buildPaperResult(preamble, questions, new Array(questions.length).fill(undefined), found.length, heading));
  }

  const solved = await solveQuestions(
    preamble,
    questions,
    onProgress,
    showPartial
      ? (soFar) => onPartial!(paperQuery, buildPaperResult(preamble, questions, soFar, found.length, heading))
      : undefined
  );

  // One question: show it exactly like a typed one
  if (questions.length === 1 && solved[0]) {
    return { query: `${icon} ${questions[0].text}`, result: solved[0] };
  }

  return {
    query: paperQuery,
    result: buildPaperResult(preamble, questions, solved, found.length, heading),
  };
}

// Kept for any older code that still calls it
export async function runImagePipeline(
  file: File,
  note = ''
): Promise<{ query: string; result: PipelineResult }> {
  const image = await prepareImage(file);
  return runAttachmentPipeline({ name: file.name, kind: 'image', images: [image] }, note);
}