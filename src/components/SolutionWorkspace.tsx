import React, { useEffect, useRef, useState } from 'react';
import { BlockMath, InlineMath } from 'react-katex';
import 'katex/dist/katex.min.css';
import { mathToLatex } from '../lib/mathToLatex';
import { answerDocx, answerText, printAnswer, type Figure } from '../lib/exportAnswer';
import { snapshotSvg } from '../lib/snapshot';
import { plainToLatex, looksLikeEquation, inlineFormulas, parseResults } from '../lib/Plainmath.ts';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Lightbulb,
  Send,
  Loader2,
  Printer,
  Copy,
  Check,
} from 'lucide-react';
import CircuitModelCard from './CircuitModelCard';
import CircuitGraph from './CircuitGraph';
import type { PipelineResult } from '../lib/pipeline';
import type { PaperItem, SolveDiagram, SolveResult } from '../lib/supabase';
import { useTheme } from '../lib/theme';
import { askEnginuity, type ChatMessage } from '../lib/ask';
import { equationToLatex } from '../lib/theoremMath';

interface Props {
  query: string;
  pipelineResult: PipelineResult;
  onBack: () => void;
}

// A step from the AI starts with a label like "Given:" or "Question 2:".
// The label is shown on its own line and the rest of the paragraph follows it.
const AI_LABEL =
  /^(Question\s+\w+|Part\s+\w+|Given|Applying|Substituting|Therefore|Definition|Intuition|Key properties|Key ideas|Conditions|Example|Why it matters|Common mistakes|Derivation|Proof|Note|Summary)\s*[:.]\s*([\s\S]*)$/i;

// The line older saved papers put under a question that was still being solved.
const PENDING_NOTE = 'Working on this one…';

const isPendingGroup = (g: { paragraphs: string[] }) =>
  g.paragraphs.length === 1 && g.paragraphs[0].trim() === PENDING_NOTE;

// Results from the exact circuit solvers are written as "name = value | name = value" lines
// Circuit theorems (Thevenin, Norton, ...): solved exactly, with typeset working and diagrams
const THEOREM_TYPES = new Set([
  "Thevenin's Theorem",
  "Norton's Theorem",
  'Maximum Power Transfer',
  'Superposition Theorem',
  'Delta–Wye Transformation',
  'Wye–Delta Transformation',
]);

// AC steady-state circuits (phasors, impedance, power): solved exactly with complex numbers
const AC_TYPES = new Set(['AC Circuit Analysis', 'DC Circuit Analysis', 'Transient Analysis']);

// Answers that come with a plain-words explanation and an independent check (the two fields are written for that)
const RICH_TYPES = new Set([...THEOREM_TYPES, ...AC_TYPES]);
// ...and so do everyday circuits whose short working was kept and given the same two extras (marked by the pipeline)
const isRich = (s: { circuit_type?: string }) => RICH_TYPES.has(s.circuit_type ?? '') || (s as any).plainWords === true;

const EXACT_CIRCUIT = new Set([
  ...THEOREM_TYPES,
  ...AC_TYPES,
  'Series',
  'Parallel',
  'Series-Parallel',
  'Voltage Divider',
  "Ohm's Law",
  'Power',
  'Nodal Analysis',
]);

// ── KaTeX layout guard ──────────────────────────────────────────────────────
// KaTeX positions fractions and superscripts with a handful of layout rules. If any
// other stylesheet or a browser setting overrides one of them, stacked parts collapse
// onto each other. These are KaTeX's own rules, pinned so nothing can override them.
const KATEX_GUARD_CSS = `
.katex .vlist-t{display:inline-table!important;table-layout:fixed!important;border-collapse:collapse!important}
.katex .vlist-r{display:table-row!important}
.katex .vlist{display:table-cell!important;vertical-align:bottom!important;position:relative!important}
.katex .vlist>span{display:block!important;height:0!important;position:relative!important}
.katex .vlist>span>span{display:inline-block!important}
.katex .vlist>span>.pstrut{overflow:hidden!important;width:0!important}
.katex .vlist-t2{margin-right:-2px!important}
.katex .vlist-s{display:table-cell!important;vertical-align:bottom!important;font-size:1px!important;width:2px!important;min-width:2px!important}
.katex .base{position:relative!important;display:inline-block!important;white-space:nowrap!important;width:min-content!important}
.katex .strut{display:inline-block!important}
.katex .mfrac .frac-line{display:inline-block!important;width:100%!important;border-bottom-style:solid!important}
.katex .sizing,.katex .fontsize-ensurer{display:inline-block!important}
.katex{line-height:1.2!important;text-indent:0!important;letter-spacing:normal!important;word-spacing:normal!important;text-transform:none!important}
`;

// Final answers are written as \boxed{...} by the AI. The box itself is never drawn: this removes
// the wrapper and keeps the maths inside it.
function stripBoxed(latex: string): { math: string; boxed: boolean } {
  let out = '';
  let boxed = false;
  let i = 0;
  while (i < latex.length) {
    if (latex.startsWith('\\boxed{', i)) {
      let depth = 1;
      let j = i + 7;
      while (j < latex.length && depth > 0) {
        if (latex[j] === '{') depth++;
        else if (latex[j] === '}') depth--;
        j++;
      }
      if (depth === 0) {
        out += latex.slice(i + 7, j - 1);
        boxed = true;
        i = j;
        continue;
      }
    }
    out += latex[i];
    i++;
  }
  return { math: out, boxed };
}

// ── Look: handwriting for labels, ink colour for equations ──
const HAND = "'Caveat', 'Segoe Script', 'Bradley Hand', cursive";

function useHandFont() {
  useEffect(() => {
    if (document.getElementById('hand-fonts')) return;
    const link = document.createElement('link');
    link.id = 'hand-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Kalam:wght@300;400;700&display=swap';
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }, []);
}

// ── Some replies leave LaTeX outside dollar signs. This wraps those stretches so they typeset anyway. ──
const isMathToken = (t: string) =>
  /\\[A-Za-z]+/.test(t) ||
  /[_^]\{/.test(t) ||
  /[A-Za-z0-9)}\]]_[A-Za-z0-9({]/.test(t) ||
  /^[A-Za-z0-9)}]\^[A-Za-z0-9({-]/.test(t);

const isConnector = (t: string) =>
  /^[A-Za-z0-9=+\-*/<>≤≥≈()|,.{}[\]^_'’]+$/.test(t) && !/^[A-Za-z]{2,}[.,;:]?$/.test(t);

function wrapBare(part: string): string {
  if (!/\\[A-Za-z]|[_^]/.test(part)) return part;
  const tokens = part.split(/(\s+)/); // words at even positions, spaces at odd positions
  const words = tokens.map((t, i) => (i % 2 === 0 && t !== '' ? i : -1)).filter((i) => i >= 0);

  const marked = new Array(words.length).fill(false);
  words.forEach((wi, k) => {
    if (!isMathToken(tokens[wi])) return;
    marked[k] = true;
    for (let j = k - 1; j >= 0 && isConnector(tokens[words[j]]); j--) marked[j] = true;
    for (let j = k + 1; j < words.length && isConnector(tokens[words[j]]); j++) marked[j] = true;
  });

  const out = [...tokens];
  let k = 0;
  while (k < words.length) {
    if (!marked[k]) { k++; continue; }
    let end = k;
    while (end + 1 < words.length && marked[end + 1]) end++;
    const first = words[k];
    const last = words[end];
    const span = tokens.slice(first, last + 1).join('');
    const trail = span.match(/[.,;:!?]+$/)?.[0] ?? '';
    const core = trail ? span.slice(0, -trail.length) : span;
    out[first] = `$${core}$${trail}`;
    for (let i = first + 1; i <= last; i++) out[i] = '';
    k = end + 1;
  }
  return out.join('');
}

function autoMath(text: string): string {
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
  return parts.map((p, i) => (i % 2 === 1 ? p : wrapBare(p))).join('');
}

// ── Tall maths never goes inline ──
// Fractions with powers, derivatives, integrals, sums, limits and roots are tall. Inside a line
// of text they crowd the words around them, so they are set as their own centred line instead.
// Short items ($z_0$, $f(x)$, $2x-3$, $\frac{16}{17}$) stay inline.
const SIMPLE_PART = String.raw`(?:[^{}^_\\()]|\\(?:pi|alpha|beta|gamma|delta|theta|omega|Omega|mu|sigma|tau|lambda|phi|infty|sin|cos|tan|ln|exp|log)(?![A-Za-z]))`;
const SIMPLE_FRAC = new RegExp(String.raw`\\d?frac\{${SIMPLE_PART}{1,10}\}\{${SIMPLE_PART}{1,10}\}`, 'g');
const TALL = /\\(?:d?frac|tfrac|partial|binom|begin|overbrace|underbrace)/;

function needsBlock(math: string): boolean {
  const rest = math.replace(SIMPLE_FRAC, 'F');
  return TALL.test(rest) || rest.length > 42;
}

const MATH_SPLIT = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;

// Words that join two equations in one sentence: "..., so ..." / "... and ..."
const JOINER = /^\s*[,;]?\s*(so|and|then|hence|thus)\s*[,;]?\s*$/i;

type Tok =
  | { k: 'text'; v: string }
  | { k: 'inline'; math: string }
  | { k: 'block'; math: string; fromInline: boolean };

// AI text with real maths: $inline$ and $$display$$ are typeset, everything else stays text.
// `compact` tightens the space around equations (used in question titles).
function AiTextPlain({ text, compact = false }: { text: string; compact?: boolean }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const ink = isDark ? 'text-slate-100' : 'text-slate-900';
  const normalised = autoMath(
    text
      .replace(/\*\*/g, '')
      .replace(/\\\[([\s\S]+?)\\\]/g, '$$$$$1$$$$')
      .replace(/\\\(([\s\S]+?)\\\)/g, '$$$1$$')
  );

  // 1. Split into text and maths
  let toks: Tok[] = normalised.split(MATH_SPLIT).map((p): Tok => {
    if (p.length > 4 && p.startsWith('$$') && p.endsWith('$$')) {
      return { k: 'block', math: p.slice(2, -2), fromInline: false };
    }
    if (p.length > 2 && p.startsWith('$') && p.endsWith('$')) {
      const math = p.slice(1, -1);
      return needsBlock(stripBoxed(math).math)
        ? { k: 'block', math: stripBoxed(math).math, fromInline: true }
        : { k: 'inline', math };
    }
    return { k: 'text', v: p };
  });

  // 2. Two tall inline equations joined only by "so" / "and" become one display line
  const merged: Tok[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const joiner = toks[i + 1];
    const after = toks[i + 2];
    if (
      t.k === 'block' && t.fromInline &&
      joiner?.k === 'text' && JOINER.test(joiner.v) &&
      after?.k === 'block' && after.fromInline
    ) {
      const word = joiner.v.replace(/[^A-Za-z]/g, '');
      toks[i + 2] = { k: 'block', fromInline: true, math: `${t.math}\\quad\\text{${word}}\\quad ${after.math}` };
      i += 1; // the joiner word is now inside the equation, so skip it
      continue;
    }
    merged.push(t);
  }
  toks = merged;

  // 3. A full stop or comma right after a block belongs to the equation, not on a line of its own
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const next = toks[i + 1];
    if (t.k === 'block' && !stripBoxedHas(t.math) && next?.k === 'text') {
      const m = next.v.match(/^\s*([.,;:])(?!\d)/);
      if (m) {
        t.math = `${t.math}\\,${m[1]}`;
        next.v = next.v.slice(next.v.indexOf(m[1]) + 1);
      }
    }
  }

  const gap = compact ? 'my-2' : 'my-4';

  return (
    <>
      {toks.map((t, i) => {
        if (t.k === 'text') return <span key={i}>{t.v}</span>;
        if (t.k === 'inline') {
          return (
            <span key={i} className={ink}>
              <InlineMath math={stripBoxed(t.math).math} errorColor="#f87171" />
            </span>
          );
        }
        const { math, boxed } = stripBoxed(t.math);
        if (boxed) {
          const prose = math.match(/^\s*\\text\{([^{}]*)\}\s*$/);
          if (prose) {
            return <div key={i} className={`${gap} text-base leading-8 ${ink}`}>{prose[1]}</div>;
          }
          // A final answer: larger, on its own line, with no box around it
          return (
            <div key={i} className={`${gap} overflow-x-auto text-xl ${ink}`}>
              <InlineMath math={'\\displaystyle ' + math} errorColor="#f87171" />
            </div>
          );
        }
        return (
          <div key={i} className={`${gap} overflow-x-auto py-1 ${ink}`}>
            <BlockMath math={math} errorColor="#f87171" />
          </div>
        );
      })}
    </>
  );
}

const stripBoxedHas = (latex: string) => latex.includes('\\boxed');

// ── Markdown tables ──
// The model sometimes answers with a table ("| a | b |" rows under a "| --- | --- |" line). Those are found
// here and drawn as a real table; every cell still goes through the normal text and maths renderer.
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

// Splits a row into cells at the "|" marks, but never inside $...$ (so $|z|$ stays in one piece)
function splitCells(line: string): string[] {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  let inMath = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '$' && t[i - 1] !== '\\') inMath = !inMath;
    if (ch === '|' && !inMath && t[i - 1] === '\\') cur = cur.slice(0, -1) + '|'; // an escaped bar is part of the cell
    else if (ch === '|' && !inMath) { cells.push(cur.trim()); cur = ''; } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

type TextPiece =
  | { kind: 'text'; v: string }
  | { kind: 'table'; head: string[]; body: string[][]; align: ('left' | 'center' | 'right')[] };

function splitTables(text: string): TextPiece[] {
  const lines = text.split('\n');
  const out: TextPiece[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) out.push({ kind: 'text', v: buf.join('\n') });
    buf = [];
  };
  let i = 0;
  while (i < lines.length) {
    const sep = lines[i + 1];
    if (lines[i].trim().startsWith('|') && sep !== undefined && sep.includes('|') && sep.includes('-') && TABLE_SEPARATOR.test(sep)) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      const head = splitCells(lines[i]);
      const align = splitCells(sep).map((c): 'left' | 'center' | 'right' =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left');
      flush();
      out.push({ kind: 'table', head, body: lines.slice(i + 2, j).map(splitCells), align });
      i = j;
    } else {
      buf.push(lines[i]);
      i++;
    }
  }
  flush();
  return out;
}

function MdTable({ head, body, align }: { head: string[]; body: string[][]; align: ('left' | 'center' | 'right')[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const line = isDark ? 'border-white/10' : 'border-slate-200';
  return (
    <div className={`my-4 overflow-x-auto rounded-xl border ${line}`}>
      <table className="w-full border-collapse text-[15px] leading-7">
        <thead className={isDark ? 'bg-white/5' : 'bg-slate-50'}>
          <tr>
            {head.map((c, k) => (
              <th key={k} className={`px-4 py-2.5 align-top font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`} style={{ textAlign: align[k] ?? 'left' }}>
                <AiTextPlain text={c} compact />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, ri) => (
            <tr key={ri} className={`border-t ${line}`}>
              {head.map((_, k) => (
                <td key={k} className={`px-4 py-2.5 align-top ${isDark ? 'text-slate-200' : 'text-slate-700'}`} style={{ textAlign: align[k] ?? 'left' }}>
                  <AiTextPlain text={row[k] ?? ''} compact />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// AI text with real maths, and with any table drawn as a table
function AiText({ text, compact = false }: { text: string; compact?: boolean }) {
  if (!text.includes('|')) return <AiTextPlain text={text} compact={compact} />;
  const pieces = splitTables(text);
  if (!pieces.some((p) => p.kind === 'table')) return <AiTextPlain text={text} compact={compact} />;
  return (
    <>
      {pieces.map((p, i) =>
        p.kind === 'table' ? (
          <MdTable key={i} head={p.head} body={p.body} align={p.align} />
        ) : p.v.trim() ? (
          <AiTextPlain key={i} text={p.v} compact={compact} />
        ) : null
      )}
    </>
  );
}


// ── Turn the reply into cards: the result up front, the working tucked away ──
interface Group {
  label?: string; // "a", "b", "2"... for a paper
  title?: string; // the question itself
  paragraphs: string[];
}

// Older saved papers have no per-question results, so they are rebuilt from their text
function groupSteps(steps: string[], isPaper: boolean): Group[] {
  if (!isPaper) return [{ paragraphs: steps }];
  const groups: Group[] = [];
  let current: Group | null = null;
  for (const s of steps) {
    const m = s.match(/^Question\s+(\w+(?:\([^)]*\))*)\s*:\s*([\s\S]*)$/i);
    if (m) {
      current = { label: m[1], title: m[2], paragraphs: [] };
      groups.push(current);
    } else if (/^Note:/i.test(s)) {
      groups.push({ paragraphs: [s] });
      current = null;
    } else if (current) {
      current.paragraphs.push(s);
    } else {
      current = { paragraphs: [s] };
      groups.push(current);
    }
  }
  return groups;
}

const CALC_START = /^(Given|Applying|Substituting|Therefore)\b/i;

interface Split {
  isCalc: boolean;
  quick: string[]; // what is shown as the answer
  leads: string[]; // a short lead-in for each quick item ("" when there is none)
  meaning: string; // the closing plain sentence
  detail: string[]; // the working
  check: string; // what the computer confirmed (a closing "Check:" line added by the server), or ''
}

function splitAnswer(paragraphs: string[]): Split {
  const all = paragraphs.map((p) => p.replace(/\*\*/g, '').trim()).filter(Boolean);
  // A closing "Check:" line is written by the server, never by the model, and only when the computer confirmed the working
  const hasCheck = all.length > 1 && /^Check\s*:/i.test(all[all.length - 1]);
  const check = hasCheck ? all[all.length - 1].replace(/^Check\s*:\s*/i, '') : '';
  const clean = hasCheck ? all.slice(0, -1) : all;
  const boxedAt = clean.map((p, i) => (p.includes('\\boxed') ? i : -1)).filter((i) => i >= 0);

  // A calculation with boxed results: the answer is the boxed results themselves, with a short lead-in
  if (boxedAt.length) {
    const quick: string[] = [];
    const leads: string[] = [];
    const longLeads: Record<number, string> = {};

    boxedAt.forEach((idx) => {
      const found: string[] = [];
      let remainder = clean[idx]
        .replace(/\$\$[\s\S]*?\$\$/g, (blk) => {
          if (blk.includes('\\boxed')) { found.push(blk); return ''; }
          return blk;
        })
        .replace(/\$([^$\n]*?\\boxed[^$\n]*?)\$/g, (_m, inner) => { found.push(`$$${inner}$$`); return ''; })
        .trim();

      // "Therefore, the residue at z = -4 is:" becomes the lead-in; the colon is dropped
      const labelled = remainder.match(AI_LABEL);
      if (labelled && /^(Therefore|Answer|Result)$/i.test(labelled[1])) remainder = labelled[2].trim();
      remainder = remainder.replace(/[:：]\s*$/, '').trim();

      const lead = remainder.length <= 160 ? remainder : '';
      if (remainder.length > 160) longLeads[idx] = clean[idx];
      found.forEach((f, k) => { quick.push(f); leads.push(k === 0 ? lead : ''); });
    });

    const rest = clean.filter((_p, i) => !boxedAt.includes(i) || longLeads[i]);
    const last = rest[rest.length - 1];
    const meaning = last && !AI_LABEL.test(last) && !last.startsWith('$$') && last.length <= 400 ? last : '';
    const detail = (meaning ? rest.slice(0, -1) : rest).filter((p) => !/^[A-Za-z ]+:\s*$/.test(p));
    return { isCalc: true, quick, leads, meaning, detail, check };
  }

  // A calculation without boxes: the closing "Therefore" paragraph is the answer
  if (clean.length > 1 && CALC_START.test(clean[0])) {
    let pick = -1;
    clean.forEach((p, i) => { if (/^Therefore\b/i.test(p)) pick = i; });
    if (pick < 0) pick = clean.length - 1;
    const after = clean.slice(pick + 1);
    const meaning = after.length === 1 && !AI_LABEL.test(after[0]) && after[0].length <= 400 ? after[0] : '';
    const detail = clean.filter((_, i) => i !== pick && !(meaning && clean[i] === meaning));
    const labelled = clean[pick].match(AI_LABEL);
    return { isCalc: true, quick: [labelled ? labelled[2] : clean[pick]], leads: [''], meaning, detail, check };
  }

  // Theory: the opening paragraph answers, the rest explains
  const [first, ...rest] = clean;
  return { isCalc: false, quick: first ? [first] : [], leads: [''], meaning: '', detail: rest, check };
}

function Paragraph({ text, isDark }: { text: string; isDark: boolean }) {
  const clean = text.replace(/\*\*/g, '').replace(/^#{1,6}\s*/, '');
  const m = clean.match(AI_LABEL);
  const muted = isDark ? '#9db0cc' : '#5b6b82';
  return (
    <div className={`text-[15.5px] leading-8 whitespace-pre-line ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
      {m && (
        <div className="leading-none mb-1.5" style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700, color: muted }}>
          {m[1]}
        </div>
      )}
      <AiText text={m ? m[2] : clean} />
    </div>
  );
}

// Says how the answer was produced, so the student knows how far to trust it
function MethodChip({ solution }: { solution: SolveResult }) {
  const type = solution.circuit_type ?? '';
  if (type === 'Clarification' || type.includes('unavailable') || type.includes('streaming') || type.includes('paper')) return null;
  const ai = type.startsWith('AI Reasoning') && !type.includes('computed');
  const checked = ai && (solution.steps ?? []).some((s) => /^Check\s*:/i.test(s.trim()));
  const label = ai ? (checked ? 'Reasoned answer · verified by computer' : 'Reasoned answer') : 'Solved exactly by the program';
  const note = ai ? 'Written by a language model, not computed exactly. Check the working before you rely on it.' : 'Computed by Enginuity with exact arithmetic.';
  return <span className="eng-ws-chip" data-kind={ai ? 'ai' : 'exact'} title={note}>{label}</span>;
}

// Copies the solution as readable text (the LaTeX marks are removed)
function CopyAnswer({ text, isDark }: { text: string; isDark: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    const plain = text;
    try {
      await navigator.clipboard.writeText(plain);
      setDone(true);
      window.setTimeout(() => setDone(false), 1600);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };
  return (
    <button type="button" onClick={copy} className={pillClassFor(isDark)}>
      {done ? <Check size={13} /> : <Copy size={13} />}
      {done ? 'Copied' : 'Copy solution'}
    </button>
  );
}

// Card styling shared by every question card
const cardClassFor = (isDark: boolean) =>
  `rounded-2xl border p-5 md:p-7 ${isDark ? 'bg-white/[0.03] border-white/[0.08] backdrop-blur-md' : 'bg-white/75 border-slate-200 backdrop-blur-md'}`;
const badgeClassFor = (isDark: boolean) =>
  `shrink-0 min-w-[2.25rem] h-9 px-2.5 rounded-full flex items-center justify-center whitespace-nowrap ${
    isDark ? 'bg-white/10 text-slate-100' : 'bg-slate-200 text-slate-800'
  }`;
const pillClassFor = (isDark: boolean) =>
  `inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-all duration-200 ${
    isDark
      ? 'border-white/10 text-slate-400 hover:text-primary-300 hover:border-primary-500/40 hover:bg-primary-900/20'
      : 'border-slate-200 text-slate-600 hover:text-primary-700 hover:border-primary-300 hover:bg-primary-50'
  }`;

function AnswerCard({
  group,
  index,
  isDark,
  openAll,
  onMore,
}: {
  group: Group;
  index: number;
  isDark: boolean;
  openAll: boolean;
  onMore: (label?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(openAll);
  }, [openAll]);

  const accent = isDark ? '#cbd5e1' : '#475569';
  const cardClass = cardClassFor(isDark);
  const badgeClass = badgeClassFor(isDark);
  const pill = pillClassFor(isDark);

  // Older saved papers: this question was still being solved
  if (isPendingGroup(group)) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: Math.min(index, 6) * 0.05 }}
        className={cardClass}
      >
        {group.label && (
          <div className="flex flex-wrap items-start gap-x-3 gap-y-3 mb-5 sm:flex-nowrap">
            <span className={badgeClass} style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700 }}>
              {group.label}
            </span>
            <div className={`order-3 w-full min-w-0 pt-1 text-base leading-8 font-medium sm:order-none sm:w-auto sm:flex-1 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
              <AiText text={group.title ?? ''} compact />
            </div>
          </div>
        )}
        <div className={`flex items-center gap-2 text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
          <Loader2 size={14} className="animate-spin" /> Working on this one…
        </div>
      </motion.section>
    );
  }

  const { isCalc, quick, leads, meaning, detail, check } = splitAnswer(group.paragraphs);
  const showDetail = open || quick.length === 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index, 6) * 0.05 }}
      className={cardClass}
    >
      {group.label && (
        <div className="flex flex-wrap items-start gap-x-3 gap-y-3 mb-6 sm:flex-nowrap">
          <span className={badgeClass} style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700 }}>
            {group.label}
          </span>
          <div className={`order-3 w-full min-w-0 pt-1 text-base leading-8 font-medium sm:order-none sm:w-auto sm:flex-1 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
            <AiText text={group.title ?? ''} compact />
          </div>
          <span
            className={`order-2 ml-auto shrink-0 mt-1 text-[11px] px-2 py-0.5 rounded-full sm:order-none sm:ml-0 ${
              isDark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-500'
            }`}
          >
            {isCalc ? 'Calculation' : 'Theory'}
          </span>
        </div>
      )}

      {quick.length > 0 && (
        <div className="flex gap-4">
          <div className={`w-0.5 shrink-0 rounded-full ${isDark ? 'bg-white/20' : 'bg-slate-300'}`} />
          <div className="min-w-0 flex-1">
            <div className="leading-none mb-3" style={{ fontFamily: HAND, fontSize: 26, fontWeight: 700, color: accent }}>
              Answer
            </div>
            {quick.map((q, i) => {
              const items = !isCalc ? splitItemLines(q) : null;
              return (
              <div key={i} className="mb-1">
                {leads[i] && (
                  <div className={`text-base leading-7 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    <AiText text={leads[i]} />
                  </div>
                )}
                {items ? (
                  <ItemList lines={items} isDark={isDark} />
                ) : (
                <div
                  className={`${isCalc ? 'text-base' : 'text-lg whitespace-pre-line'} leading-8 ${
                    isDark ? 'text-slate-50' : 'text-slate-900'
                  }`}
                >
                  <AiText text={q} />
                </div>
                )}
              </div>
              );
            })}
            {meaning && (
              <div className={`flex gap-2 mt-4 text-sm leading-6 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                <Lightbulb size={14} className="mt-1 shrink-0" />
                <div className="min-w-0">
                  <AiText text={meaning} />
                </div>
              </div>
            )}
            {check && (
              <div className="mt-5">
                <PlainAndCheck check={check} label="Checked by computer. " isDark={isDark} />
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mt-6">
        {detail.length > 0 && quick.length > 0 && (
          <button onClick={() => setOpen((o) => !o)} className={pill}>
            <ChevronDown size={13} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            {open ? (isCalc ? 'Hide working' : 'Hide explanation') : isCalc ? 'Show full working' : 'Show full explanation'}
          </button>
        )}
        {!isCalc && (
          <button onClick={() => onMore(group.label)} className={pill}>
            <Send size={13} />
            Explain in more depth
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showDetail && detail.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className={`mt-6 pt-6 border-t space-y-6 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
              {detail.map((p, i) => (
                <Paragraph key={i} text={p} isDark={isDark} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

// The paragraphs of an AI-written result, in the order the answer card expects them
const aiParagraphs = (s: SolveResult): string[] => {
  if (s.circuit_type === 'AI Reasoning (unavailable)') return [s.answer];
  if (s.circuit_type === 'AI Reasoning (theory)') return [s.answer, ...(s.steps ?? [])].filter(Boolean);
  return [...(s.steps ?? []), s.interpretation].filter(Boolean);
};

// ── A circuit that does not say how its parts are connected: a short note, never a guess ──
function ClarifyView({ solution, isDark }: { solution: SolveResult; isDark: boolean }) {
  return (
    <div className="space-y-3">
      <div className={`text-lg font-medium leading-8 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>{solution.answer}</div>
      {solution.interpretation && (
        <p className={`text-[15px] leading-7 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{solution.interpretation}</p>
      )}
      {(solution.steps ?? []).map((s, i) => (
        <p key={i} className={`text-[15px] leading-7 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
          {s}
        </p>
      ))}
    </div>
  );
}

// ── One question of a paper or a multi-question box: the answer first, the working on request ──
function PaperCard({
  item,
  index,
  isDark,
  openAll,
  onMore,
}: {
  item: PaperItem;
  index: number;
  isDark: boolean;
  openAll: boolean;
  onMore: (label?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(openAll);
  }, [openAll]);

  const sol = item.solution;
  const cardClass = cardClassFor(isDark);
  const badgeClass = badgeClassFor(isDark);
  const pill = pillClassFor(isDark);

  const header = (tag?: string) => (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-3 mb-6 sm:flex-nowrap">
      <span className={badgeClass} style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700 }}>
        {item.label}
      </span>
      <div className={`order-3 w-full min-w-0 pt-1 text-base leading-8 font-medium sm:order-none sm:w-auto sm:flex-1 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
        <AiText text={item.title} compact />
      </div>
      {tag && (
        <span
          className={`order-2 ml-auto shrink-0 mt-1 text-[11px] px-2 py-0.5 rounded-full sm:order-none sm:ml-0 ${
            isDark ? 'bg-white/5 text-slate-400' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {tag}
        </span>
      )}
    </div>
  );

  const shell = (children: React.ReactNode) => (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index, 6) * 0.05 }}
      className={cardClass}
    >
      {children}
    </motion.section>
  );

  // Still being solved
  if (item.status === 'pending') {
    return shell(
      <>
        {header()}
        <div className={`flex items-center gap-2 text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
          <Loader2 size={14} className="animate-spin" /> Working on this one…
        </div>
      </>
    );
  }

  // Could not be solved
  if (item.status === 'failed' || !sol) {
    return shell(
      <>
        {header()}
        <p className={`text-[15px] leading-7 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          This one could not be solved just now. Try asking it on its own.
        </p>
      </>
    );
  }

  // The connection was not stated
  if (sol.circuit_type === 'Clarification') {
    return shell(
      <>
        {header()}
        <ClarifyView solution={sol} isDark={isDark} />
      </>
    );
  }

  // Written by the AI tutor: the answer card, with its own "Show full working"
  if (sol.circuit_type?.startsWith('AI Reasoning')) {
    return (
      <>
        <AnswerCard
          group={{ label: item.label, title: item.title, paragraphs: aiParagraphs(sol) }}
          index={index}
          isDark={isDark}
          openAll={openAll}
          onMore={onMore}
        />
        <DiagramFigures diagrams={sol.diagrams} isDark={isDark} />
      </>
    );
  }

  // Solved exactly by the program: a plain answer, the circuit diagram, then the working on request
  const steps = sol.steps ?? [];
  return shell(
    <>
      {header('Calculation')}
      <ResultGrid answer={sol.answer} isDark={isDark} plain={EXACT_CIRCUIT.has(sol.circuit_type ?? '')} />

      {isRich(sol) ? (
        <div className="mt-7">
          <PlainAndCheck plain={sol.interpretation} check={sol.insight} isDark={isDark} />
        </div>
      ) : (
        sol.interpretation && (
          <div className={`flex gap-2 mt-5 text-sm leading-6 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <Lightbulb size={14} className="mt-1 shrink-0" />
            <div className="min-w-0">{sol.interpretation}</div>
          </div>
        )
      )}

      {/* The circuit diagrams sit up front, next to the answer, so the student never has to open the working to see the circuit */}
      {sol.diagrams?.length ? (
        <div className="mt-7">
          <DiagramFigures diagrams={sol.diagrams} isDark={isDark} />
        </div>
      ) : null}

      {steps.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-6">
          <button onClick={() => setOpen((o) => !o)} className={pill}>
            <ChevronDown size={13} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            {open ? 'Hide working' : 'Show full working'}
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {open && steps.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className={`mt-6 pt-6 border-t ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
              {AC_TYPES.has(sol.circuit_type ?? '') ? (
                <AcWorking steps={steps} isDark={isDark} />
              ) : THEOREM_TYPES.has(sol.circuit_type ?? '') ? (
                <TheoremWorking steps={steps} isDark={isDark} />
              ) : (
                <SolverWorking steps={steps} isDark={isDark} />
              )}
              {sol.formula && (
                <div className="mt-6">
                  <FormulaChips formula={sol.formula} isDark={isDark} />
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ── The answer in ordinary words, and the independent check, shown right under the answer ──
function PlainAndCheck({ plain, check, isDark, label = 'Checked a second way. ' }: { plain?: string; check?: string; isDark: boolean; label?: string }) {
  const muted = isDark ? '#9db0cc' : '#5b6b82';
  if (!plain && !check) return null;
  return (
    <div className="space-y-5">
      {plain && (
        <div>
          <div className="leading-none mb-2" style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700, color: muted }}>
            In plain words
          </div>
          <p className={`text-[15.5px] leading-8 whitespace-pre-line ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>{plain}</p>
        </div>
      )}
      {check && (
        <div
          className={`flex gap-3 rounded-xl border px-4 py-3 text-[14.5px] leading-6 ${
            isDark ? 'border-white/10 bg-white/[0.03] text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <CheckCircle2 size={16} className="mt-1 shrink-0 text-primary-400" />
          <div className="min-w-0">
            <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>{label}</span>
            {check}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Circuit theorems: diagrams drawn by the program, and working with typeset equations ──
const safeSvg = (svg: string) => svg.trimStart().startsWith('<svg') && !/<script|\son[a-z]+\s*=|javascript:/i.test(svg);

function DiagramFigures({ diagrams, isDark }: { diagrams?: SolveDiagram[]; isDark: boolean }) {
  const shown = (diagrams ?? []).filter((d) => safeSvg(d.svg));
  if (!shown.length) return null;
  return (
    <div className="space-y-9">
      {shown.map((d, i) => (
        <figure key={i}>
          <figcaption className={`text-xs uppercase tracking-[0.18em] mb-4 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
            {d.title}
          </figcaption>
          <div className={isDark ? 'text-slate-200' : 'text-slate-800'} dangerouslySetInnerHTML={{ __html: d.svg }} />
        </figure>
      ))}
    </div>
  );
}

// The theorem solver writes sentences indented two spaces and equations four, so the equations
// can be typeset properly and the sentences left as plain text.
function TheoremWorking({ steps, isDark }: { steps: string[]; isDark: boolean }) {
  const ink = isDark ? 'text-slate-100' : 'text-slate-900';
  const prose = isDark ? 'text-slate-300' : 'text-slate-700';
  const note = isDark ? 'text-slate-400' : 'text-slate-600';
  const muted = isDark ? '#9db0cc' : '#5b6b82';
  return (
    <div className="space-y-2">
      {steps.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-3" />;
        const indent = raw.length - raw.trimStart().length;
        if (indent >= 4) {
          return (
            <div key={i} className={`overflow-x-auto pl-5 py-0.5 text-[17px] ${ink}`}>
              <InlineMath math={'\\displaystyle ' + equationToLatex(line)} errorColor="#f87171" />
            </div>
          );
        }
        if (indent >= 2) {
          return (
            <div key={i} className={`pl-5 text-[15px] leading-7 ${note}`}>
              {line}
            </div>
          );
        }
        const m = line.match(/^Step\s+(\d+)\s*:\s*([\s\S]*)$/);
        if (m) {
          return (
            <div key={i} className="pt-2">
              <div className="leading-none mb-1.5" style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700, color: muted }}>
                Step {m[1]}
              </div>
              <div className={`text-[15.5px] leading-8 font-medium ${prose}`}>{m[2]}</div>
            </div>
          );
        }
        return (
          <div key={i} className={`text-[15.5px] leading-8 ${prose}`}>
            {line}
          </div>
        );
      })}
    </div>
  );
}

// AC circuits: the equations are already written in LaTeX, so they are typeset exactly as they are
function AcWorking({ steps, isDark }: { steps: string[]; isDark: boolean }) {
  const ink = isDark ? 'text-slate-100' : 'text-slate-900';
  const prose = isDark ? 'text-slate-300' : 'text-slate-700';
  const note = isDark ? 'text-slate-400' : 'text-slate-600';
  const muted = isDark ? '#9db0cc' : '#5b6b82';
  return (
    <div className="space-y-2">
      {steps.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-3" />;
        const indent = raw.length - raw.trimStart().length;
        if (indent >= 4) {
          return (
            <div key={i} className={`overflow-x-auto pl-5 py-0.5 text-[17px] ${ink}`}>
              <InlineMath math={'\\displaystyle ' + line} errorColor="#f87171" />
            </div>
          );
        }
        if (indent >= 2) {
          return (
            <div key={i} className={`pl-5 text-[15px] leading-7 ${note}`}>
              {line}
            </div>
          );
        }
        const m = line.match(/^Step\s+(\d+)\s*:\s*([\s\S]*)$/);
        if (m) {
          return (
            <div key={i} className="pt-2">
              <div className="leading-none mb-1.5" style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700, color: muted }}>
                Step {m[1]}
              </div>
              <div className={`text-[15.5px] leading-8 font-medium ${prose}`}>{m[2]}</div>
            </div>
          );
        }
        return (
          <div key={i} className={`text-[15.5px] leading-8 ${prose}`}>
            {line}
          </div>
        );
      })}
    </div>
  );
}


// ── While the AI is writing: the solution appears paragraph by paragraph ──
function StreamingView({ steps, isDark }: { steps: string[]; isDark: boolean }) {
  return (
    <div className="space-y-6 mb-10">
      {steps.map((p, i) => (
        <Paragraph key={i} text={p} isDark={isDark} />
      ))}
      <div className={`flex items-center gap-2 text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
        <Loader2 size={14} className="animate-spin" /> Writing the solution…
      </div>
    </div>
  );
}

// ── Several definitions in one answer: one clear block per item ──
const TERM_LINE = /^([^:\n]{2,70}?)\s*:\s+([\s\S]+)$/;

const capFirst = (t: string) => t.replace(/^(\s*)([a-z])/, (_m, sp: string, c: string) => sp + c.toUpperCase());

function splitItemLines(text: string): string[] | null {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  return lines.filter((l) => TERM_LINE.test(l)).length >= 2 ? lines : null;
}

function ItemList({ lines, isDark }: { lines: string[]; isDark: boolean }) {
  const muted = isDark ? '#9db0cc' : '#5b6b82';
  return (
    <div className="space-y-6">
      {lines.map((ln, k) => {
        const m = ln.match(TERM_LINE);
        return (
          <div key={k} className={`border-l-2 pl-4 ${isDark ? 'border-white/15' : 'border-slate-300'}`}>
            {m && (
              <div className="text-sm font-semibold tracking-wide mb-1.5" style={{ color: muted }}>
                {m[1]}
              </div>
            )}
            <div className={`text-base leading-8 ${isDark ? 'text-slate-50' : 'text-slate-900'}`}>
              <AiText text={capFirst(m ? m[2] : ln)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Answer labels: a clear italic symbol with a small, clean subscript ──
const MATH_FONT = "KaTeX_Math, 'Times New Roman', serif";
const MAIN_FONT = "KaTeX_Main, 'Times New Roman', serif";

function ResultLabel({ name }: { name: string }) {
  // R_total, I_R1, V_out, P_total, V_ab  →  symbol with a small subscript
  const m = name.match(/^([A-Za-z]+)_\{?([^{}]+)\}?$/);
  if (m) {
    const [, base, sub] = m;
    const isWord = /^[a-z]{3,}$/.test(sub) || ['th', 'eq', 'oc', 'sc'].includes(sub); // total, out, th, eq stay upright; names like R1 or ab keep italic letters
    return (
      <span className="whitespace-nowrap" style={{ fontFamily: MAIN_FONT }}>
        <i style={{ fontFamily: MATH_FONT }}>{base}</i>
        <sub
          style={{
            fontSize: '0.58em',
            lineHeight: 0,
            verticalAlign: '-0.32em',
            marginLeft: '0.06em',
            letterSpacing: '0.01em',
          }}
        >
          {isWord
            ? sub
            : sub
                .split(/(\d+)/)
                .filter(Boolean)
                .map((part, i) =>
                  /^\d+$/.test(part) ? (
                    <span key={i}>{part}</span>
                  ) : (
                    <i key={i} style={{ fontFamily: MATH_FONT }}>
                      {part}
                    </i>
                  )
                )}
        </sub>
      </span>
    );
  }

  // V(1,0): italic symbol, upright brackets
  const p = name.match(/^([A-Za-z]+)(\(.*\))$/);
  if (p) {
    return (
      <span className="whitespace-nowrap" style={{ fontFamily: MAIN_FONT }}>
        <i style={{ fontFamily: MATH_FONT }}>{p[1]}</i>
        {p[2]}
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap" style={{ fontFamily: MAIN_FONT }}>
      <i style={{ fontFamily: MATH_FONT }}>{name}</i>
    </span>
  );
}

// "66.6666666667 Ω" → "66.67 Ω": four significant figures, units kept
function tidyValue(v: string): string {
  const m = v.trim().match(/^(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(.*)$/i);
  if (!m) return v;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return v;
  const text = n === 0 ? '0' : Number(n.toPrecision(4)).toString();
  return m[2] ? `${text} ${m[2]}` : text;
}

// ── The answer as a plain, aligned list: no boxes ──
// `plain` is for the exact circuit solvers, whose results read "name = value | name = value".
function ResultGrid({ answer, isDark, plain = false }: { answer: string; isDark: boolean; plain?: boolean }) {
  const ink = isDark ? 'text-slate-50' : 'text-slate-900';
  const muted = isDark ? 'text-slate-500' : 'text-slate-400';

  const asOneLine = (
    <div className={`overflow-x-auto text-xl ${ink}`}>
      <BlockMath math={mathToLatex(answer)} />
    </div>
  );

  const table = (rows: { label: React.ReactNode; value: React.ReactNode }[]) => (
    <div
      className={`grid items-baseline border-l-2 pl-5 ${isDark ? 'border-white/20' : 'border-slate-300'} ${ink}`}
      style={{ gridTemplateColumns: 'max-content max-content 1fr', columnGap: '0.9rem', rowGap: '0.7rem' }}
    >
      {rows.map((r, i) => (
        <React.Fragment key={i}>
          <div className="text-right text-[1.35rem] leading-9">{r.label}</div>
          <div className={`text-xl leading-9 ${muted}`}>=</div>
          <div className="text-xl leading-9 tabular-nums overflow-x-auto">{r.value}</div>
        </React.Fragment>
      ))}
    </div>
  );

  if (plain) {
    const rows = answer
      .split(/\s*\|\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((item) => {
        const m = item.match(/^(.+?)\s*=\s*(.+)$/);
        if (!m) return null;
        return { label: <ResultLabel name={m[1].trim()} />, value: tidyValue(m[2]) };
      });
    if (!rows.length || rows.some((r) => !r)) return asOneLine;
    return table(rows as { label: React.ReactNode; value: React.ReactNode }[]);
  }

  // Maths results: typeset, in the same aligned list
  let results: ReturnType<typeof parseResults> = null as any;
  try {
    results = parseResults(answer);
  } catch {
    results = null as any;
  }
  if (!results || !results.length) return asOneLine;
  return table(
    results.map((r) => ({
      label: <InlineMath math={r.label} errorColor="#f87171" />,
      value: <InlineMath math={r.value} errorColor="#f87171" />,
    }))
  );
}

// ── Working from the local solver: sentences stay sentences, equations are typeset ──
function SolverWorking({ steps, isDark }: { steps: string[]; isDark: boolean }) {
  const ink = isDark ? 'text-slate-100' : 'text-slate-900';
  const prose = isDark ? 'text-slate-300' : 'text-slate-700';
  const lines = steps.map((l) => l.trim()).filter(Boolean);

  return (
    <div className="space-y-3 [&_.katex-display]:my-0">
      {lines.map((line, i) => {
        const hasTex = /\\[A-Za-z]+/.test(line);

        // Lines that are already LaTeX
        if (hasTex) {
          if (line.includes('\\boxed')) return <AiText key={i} text={`$$${line}$$`} />;
          if (looksLikeEquation(line.replace(/\\[A-Za-z]+/g, 'x'))) {
            return (
              <div key={i} className={`overflow-x-auto py-1 text-[17px] ${ink}`}>
                <BlockMath math={line} errorColor="#f87171" />
              </div>
            );
          }
          return (
            <div key={i} className={`text-[15.5px] leading-8 ${prose}`}>
              <AiText text={line} />
            </div>
          );
        }

        if (looksLikeEquation(line)) {
          return (
            <div key={i} className={`overflow-x-auto py-1 text-[17px] ${ink}`}>
              <BlockMath math={plainToLatex(line)} errorColor="#f87171" />
            </div>
          );
        }
        return (
          <div key={i} className={`text-[15.5px] leading-8 ${prose}`}>
            <AiText text={inlineFormulas(line)} />
          </div>
        );
      })}
    </div>
  );
}

// Formulas as a plain line of text, no chips
function FormulaChips({ formula, isDark }: { formula: string; isDark: boolean }) {
  const parts = formula.split(/\s*\|\s*|\s{3,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className={`flex flex-wrap gap-x-8 gap-y-2 text-base ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
      {parts.map((p, i) => (
        <div key={i}>
          <InlineMath math={/\\[A-Za-z]/.test(p) ? p : plainToLatex(p)} errorColor="#f87171" />
        </div>
      ))}
    </div>
  );
}

export default function SolutionWorkspace({ query, pipelineResult, onBack }: Props) {
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [openAll, setOpenAll] = useState(false);
  const followRef = useRef<HTMLDivElement>(null);
  useHandFont();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== 'Escape' || el?.tagName === 'TEXTAREA' || el?.tagName === 'INPUT') return;
      onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { model, solution } = pipelineResult;

  // AI-fallback answers are prose with LaTeX in $...$ — they get their own
  // rendering path (AiText) instead of being forced through mathToLatex,
  // which garbles plain sentences by spacing out each letter as if it were
  // a separate math variable.
  const isAiReasoning = solution.circuit_type?.startsWith('AI Reasoning');
  const isTheory = solution.circuit_type === 'AI Reasoning (theory)';
  const isPaper = solution.circuit_type === 'AI Reasoning (paper)';
  // The AI is still writing: show the paragraphs as they arrive, then the finished cards replace them
  const isStreaming = solution.circuit_type === 'AI Reasoning (streaming)';
  // The circuit did not say how its parts are connected
  const isClarify = solution.circuit_type === 'Clarification';

  // The word checks are for the local solver's messages. An AI answer can
  // legitimately contain words like "need", so only the "unavailable" marker counts there.
  const isError =
    solution.circuit_type === 'AI Reasoning (unavailable)' ||
    (!isAiReasoning &&
      !isClarify &&
      (solution.answer?.toLowerCase().includes('missing') ||
        solution.answer?.toLowerCase().includes('unable') ||
        solution.answer?.toLowerCase().includes('need')));

  // ── Follow-up conversation ──
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [followUp, setFollowUp] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');

  // A new question starts a fresh conversation
  useEffect(() => {
    setThread([]);
    setFollowUp('');
    setAskError('');
  }, [query]);

  // What the tutor already told the student, so a follow-up has the context
  const solutionText =
    [solution.answer, ...(solution.steps ?? []), solution.interpretation]
      .filter((s) => s && s.trim())
      .join('\n\n') || 'The solution is shown above.';

  // Diagrams drawn on the page (icons are too small to count), made print-ready
  const figures = async (): Promise<Figure[]> => {
    const svgs = [...document.querySelectorAll<SVGSVGElement>('.eng-solution-workspace svg')]
      .filter((s) => !s.closest('.katex') && s.getBoundingClientRect().width > 160 && s.getBoundingClientRect().height > 80);
    const shots = await Promise.all(svgs.map((s) => snapshotSvg(s).catch(() => null)));
    return shots.filter((s): s is NonNullable<typeof s> => s !== null);
  };
  const saveWord = async () => {
    const bytes = answerDocx(query, solution, await figures());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    a.download = 'enginuity-solution.docx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const sendFollowUp = async (text: string) => {
    const message = text.trim();
    if (!message || asking) return;

    const history: ChatMessage[] = [
      { role: 'user', content: query.replace(/^(?:📷|📄)\s*/u, '') },
      { role: 'assistant', content: solutionText },
      ...thread,
      { role: 'user', content: message },
    ];

    setThread((t) => [...t, { role: 'user', content: message }]);
    setFollowUp('');
    setAskError('');
    setAsking(true);
    try {
      const reply = await askEnginuity(history, { mode: 'followup' });
      setThread((t) => [...t, { role: 'assistant', content: reply }]);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setAsking(false);
    }
  };

  // "Explain in more depth": the deeper explanation is asked for on demand, as a follow-up
  const explainMore = (label?: string) => {
    void sendFollowUp(
      label
        ? `Explain question ${label} in more depth: the intuition, why it matters and the common mistakes.`
        : 'Explain this in more depth: the intuition, why it matters and the common mistakes.'
    );
    setTimeout(() => followRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  };

  const groups = groupSteps(
    isTheory
      ? [solution.answer, ...(solution.steps ?? [])]
      : isPaper
        ? solution.steps ?? []
        : [...(solution.steps ?? []), solution.interpretation].filter(Boolean),
    isPaper
  );

  // A paper or a multi-question box: one card per question, each with its own result
  const paperItems = isPaper ? solution.items ?? [] : [];
  const hasItems = paperItems.length > 0;
  const paperTotal = hasItems ? paperItems.length : isPaper ? groups.filter((g) => g.label).length : 0;
  const paperPending = hasItems
    ? paperItems.filter((it) => it.status === 'pending').length
    : isPaper
      ? groups.filter((g) => g.label && isPendingGroup(g)).length
      : 0;
  const paperDone = paperTotal - paperPending;
  const canExpand = hasItems
    ? paperItems.some((it) => it.status === 'done')
    : isPaper && groups.some((g) => g.label);

  // A long pasted list of questions is not printed back in full
  const shownQuery = hasItems && query.length > 120 ? `${paperItems.length} questions` : query;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="eng-solution-workspace min-h-[100svh] pb-16"
    >
      <style>{KATEX_GUARD_CSS}</style>
      {/* Top bar */}
      <div className={`eng-topbar sticky top-0 z-20 px-6 py-3 flex items-center gap-3 border-b backdrop-blur-xl ${
        isDark ? 'bg-black/30 border-white/[0.07]' : 'bg-white/70 border-slate-200'
      }`}>
        <button
          onClick={onBack}
          className={`flex items-center gap-1.5 text-sm font-medium transition-all hover:-translate-x-0.5 ${
            isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowLeft size={15} />
          Back
        </button>
        <div className={`w-px h-4 ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
        <div className="eng-ws-actions flex items-center gap-2">
          <CopyAnswer text={answerText(query, solution)} isDark={isDark} />
          <button type="button" onClick={async () => printAnswer(query, solution, await figures())} className={pillClassFor(isDark)} title="Open the print dialog, then choose Save as PDF">
            <Printer size={13} />
            Save as PDF
          </button>
          <button type="button" onClick={saveWord} className={pillClassFor(isDark)}>
            Save as Word
          </button>
        </div>
        <p className={`text-sm truncate min-w-0 flex-1 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          {shownQuery}
        </p>
      </div>

      {/* Question - Primary Hierarchy */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.05 }}
        className={`text-center py-6 px-6 border-b ${isDark ? 'border-white/4' : 'border-slate-200'}`}
        style={{ maxWidth: '800px', margin: '0 auto' }}
      >
        <p className={`text-sm font-medium uppercase tracking-widest mb-2 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
          {hasItems ? 'Questions' : 'Question'}
        </p>
        <p className={`text-lg leading-8 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
          {shownQuery}
        </p>
      </motion.div>

      <div
        className="mx-auto"
        style={{
          maxWidth: '760px',
          padding: '40px 24px 0',
        }}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
        >
          {/* ── Solution ─────────────────────────────────────────────── */}
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-7">
              <CheckCircle2
                size={16}
                className={isError ? 'text-red-400' : 'text-primary-400'}
              />

              <span
                className={`text-sm font-medium ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {isError ? 'Error' : isPaper ? 'Solutions' : isTheory ? 'Answer' : 'Solution'}
              </span>

              <MethodChip solution={solution} />
              {paperPending > 0 && (
                <span className={`ml-2 flex items-center gap-1.5 text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                  <Loader2 size={12} className="animate-spin" />
                  {paperDone} of {paperTotal} done
                </span>
              )}
            </div>

            {paperPending > 0 && paperTotal > 0 && (
              <div className="eng-ws-progress" aria-hidden="true"><i style={{ width: `${(paperDone / paperTotal) * 100}%` }} /></div>
            )}
            {isStreaming && <StreamingView steps={solution.steps ?? []} isDark={isDark} />}

            {/* A paper or several questions: one card each */}
            {isAiReasoning && !isError && !isStreaming && hasItems && (
              <div className="space-y-8 mb-10">
                {canExpand && (
                  <div className="flex justify-end -mt-2">
                    <button
                      onClick={() => setOpenAll((v) => !v)}
                      className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                        isDark
                          ? 'border-white/10 text-slate-400 hover:text-primary-300'
                          : 'border-slate-200 text-slate-600 hover:text-primary-700'
                      }`}
                    >
                      {openAll ? 'Hide all working' : 'Show all working'}
                    </button>
                  </div>
                )}
                {paperItems.map((it, i) => (
                  <PaperCard
                    key={`${it.label}-${i}`}
                    item={it}
                    index={i}
                    isDark={isDark}
                    openAll={openAll}
                    onMore={explainMore}
                  />
                ))}
                {solution.insight && (
                  <p className={`text-sm leading-6 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>{solution.insight}</p>
                )}
              </div>
            )}

            {/* Older saved papers, and single AI answers */}
            {isAiReasoning && !isError && !isStreaming && !hasItems && (
              <div className="space-y-8 mb-10">
                {canExpand && (
                  <div className="flex justify-end -mt-2">
                    <button
                      onClick={() => setOpenAll((v) => !v)}
                      className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                        isDark
                          ? 'border-white/10 text-slate-400 hover:text-primary-300'
                          : 'border-slate-200 text-slate-600 hover:text-primary-700'
                      }`}
                    >
                      {openAll ? 'Hide all working' : 'Show all working'}
                    </button>
                  </div>
                )}
                {groups.map((g, i) =>
                  g.label || groups.length === 1 ? (
                    <AnswerCard key={i} group={g} index={i} isDark={isDark} openAll={openAll} onMore={explainMore} />
                  ) : (
                    <p key={i} className={`text-sm leading-6 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                      {g.paragraphs.join(' ')}
                    </p>
                  )
                )}
              </div>
            )}

            {/* The connection was not stated */}
            {isClarify && (
              <div className="mb-10">
                <ClarifyView solution={solution} isDark={isDark} />
              </div>
            )}

            {/* Answer */}
            {solution.answer && !(isAiReasoning && !isError) && !isClarify && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="mb-10"
              >
                {isError ? (
                  <div className={`text-lg leading-8 ${isDark ? 'text-red-300' : 'text-red-700'}`}>
                    {solution.answer}
                  </div>
                ) : (
                  <ResultGrid answer={solution.answer} isDark={isDark} plain={EXACT_CIRCUIT.has(solution.circuit_type ?? '')} />
                )}
              </motion.div>
            )}

            {/* In plain words, and the independent check, right under the answer */}
            {!isAiReasoning && !isClarify && !isError && isRich(solution) && (solution.interpretation || solution.insight) && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.03 }}
                className="mb-10"
              >
                <PlainAndCheck plain={solution.interpretation} check={solution.insight} isDark={isDark} />
              </motion.div>
            )}

            {/* Circuit diagrams drawn by the program */}
            {!isClarify && solution.diagrams && solution.diagrams.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.05 }}
                className="mb-10"
              >
                <DiagramFigures diagrams={solution.diagrams} isDark={isDark} />
              </motion.div>
            )}

            {/* Working */}
            {!isAiReasoning && !isClarify && Array.isArray(solution.steps) && solution.steps.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.08 }}
                className="mb-10"
              >
                <div
                  className={`text-xs uppercase tracking-[0.18em] mb-5 ${
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  Working
                </div>
                {AC_TYPES.has(solution.circuit_type ?? '') ? (
                  <AcWorking steps={solution.steps} isDark={isDark} />
                ) : THEOREM_TYPES.has(solution.circuit_type ?? '') ? (
                  <TheoremWorking steps={solution.steps} isDark={isDark} />
                ) : (
                  <SolverWorking steps={solution.steps} isDark={isDark} />
                )}
              </motion.div>
            )}

            {/* Formula */}
            {solution.formula && !isClarify && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35, delay: 0.15 }}
                className="mb-10"
              >
                <div
                  className={`text-xs uppercase tracking-[0.18em] mb-3 ${
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  Formula
                </div>
                <FormulaChips formula={solution.formula} isDark={isDark} />
              </motion.div>
            )}

            {/* Explanation */}
            {!isAiReasoning && !isClarify && !isRich(solution) && (solution.interpretation || solution.insight) && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35, delay: 0.2 }}
                className={`pt-7 border-t ${
                  isDark ? 'border-white/6' : 'border-slate-200'
                }`}
              >
                {solution.interpretation && (
                  <div
                    className={`text-[15px] font-medium leading-7 mb-2 ${
                      isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    {solution.interpretation}
                  </div>
                )}

                {solution.insight && (
                  <div className="flex gap-3 mt-3">
                    <Lightbulb
                      size={15}
                      className={`mt-1 shrink-0 ${
                        isDark ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    />

                    <p
                      className={`text-sm leading-6 ${
                        isDark ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {solution.insight}
                    </p>
                  </div>
                )}
              </motion.div>
            )}
          </div>

          {/* ── Graph ───────────────────────────────────────────────── */}
          {solution.graph && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="mb-10"
            >
              <CircuitGraph graph={solution.graph} />
            </motion.div>
          )}

          {/* ── Follow-up conversation ───────────────────────────────── */}
          {!isError && !isStreaming && !isClarify && paperPending === 0 && (
            <div className="mb-10" ref={followRef}>
              {thread.length > 0 && (
                <div className="space-y-5 mb-6">
                  {thread.map((m, i) =>
                    m.role === 'user' ? (
                      <div key={i} className="flex justify-end">
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-7 whitespace-pre-line ${
                            isDark ? 'bg-primary-900/30 text-primary-200' : 'bg-primary-50 text-primary-800'
                          }`}
                        >
                          {m.content}
                        </div>
                      </div>
                    ) : (
                      <div
                        key={i}
                        className={`space-y-4 text-[15.5px] leading-8 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}
                      >
                        {m.content
                          .split(/\n\s*\n/)
                          .filter((para) => para.trim())
                          .map((para, j) => (
                            <div key={j} className="whitespace-pre-line">
                              <AiText text={para} />
                            </div>
                          ))}
                      </div>
                    )
                  )}
                  {asking && (
                    <div className={`flex items-center gap-2 text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                      <Loader2 size={14} className="animate-spin" /> Thinking…
                    </div>
                  )}
                  {askError && <p className="text-sm text-red-400">{askError}</p>}
                </div>
              )}

              {thread.length === 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {['Explain this step by step', 'Why does this method apply?', 'Give me a similar practice question'].map(
                    (suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => sendFollowUp(suggestion)}
                        className={`text-xs px-3 py-1.5 rounded-full font-medium transition-all duration-200 hover:scale-105 ${
                          isDark
                            ? 'bg-dark-700/60 text-slate-400 border border-white/8 hover:text-primary-300 hover:border-primary-500/30 hover:bg-primary-900/20'
                            : 'bg-white/80 text-slate-600 border border-slate-200 hover:text-primary-700 hover:border-primary-300 hover:bg-primary-50'
                        }`}
                      >
                        {suggestion}
                      </button>
                    )
                  )}
                </div>
              )}

              <div
                className={`flex items-end gap-2 rounded-2xl border px-3 py-2 ${
                  isDark ? 'bg-white/[0.04] border-white/10 backdrop-blur-md' : 'bg-white/80 border-slate-200 backdrop-blur-md'
                }`}
              >
                <textarea
                  value={followUp}
                  onChange={(e) => setFollowUp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendFollowUp(followUp);
                    }
                  }}
                  rows={2}
                  disabled={asking}
                  placeholder="Ask a follow-up, for example why a step works (Enter to send)"
                  className={`flex-1 bg-transparent text-sm leading-6 ${
                    isDark
                      ? 'text-slate-200 placeholder:text-slate-600'
                      : 'text-slate-800 placeholder:text-slate-400'
                  } disabled:opacity-60`}
                  style={{ outline: 'none', resize: 'none', border: 'none' }}
                />
                <button
                  onClick={() => sendFollowUp(followUp)}
                  disabled={!followUp.trim() || asking}
                  className={`flex items-center justify-center w-9 h-9 rounded-xl shrink-0 transition-all duration-200 disabled:cursor-not-allowed ${
                    followUp.trim() && !asking
                      ? 'bg-primary-600 text-white hover:bg-primary-500'
                      : isDark
                        ? 'bg-white/5 text-slate-500'
                        : 'bg-black/5 text-slate-500'
                  }`}
                  title="Send"
                >
                  {asking ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </button>
              </div>
            </div>
          )}

          {/* Collapsible: View Engineering Analysis */}
          <div className="mt-2">
            <button
              onClick={() => setShowAnalysis(prev => !prev)}
              className={`flex items-center gap-2 text-xs font-medium uppercase tracking-widest px-1 py-2 transition-colors ${
                isDark ? 'text-slate-600 hover:text-slate-400' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <Cpu size={12} />
              View Detailed Analysis
              <motion.div
                animate={{ rotate: showAnalysis ? 180 : 0 }}
                transition={{ duration: 0.2 }}
              >
                <ChevronDown size={12} />
              </motion.div>
            </button>

            <AnimatePresence>
              {showAnalysis && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-col gap-3 pt-2">
                    {/* Circuit Model */}
                    <CircuitModelCard model={model} delay={0} />

                    {/* Formula / Reasoning */}
                    {solution.formula && (
                      <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: 0.05 }}
                        className={`rounded-2xl p-4 border ${
                          isDark
                            ? 'bg-dark-700/50 border-white/6 backdrop-blur-sm'
                            : 'bg-white/70 border-slate-200 backdrop-blur-sm shadow-sm'
                        }`}
                      >
                        <span className={`text-xs font-medium uppercase tracking-widest block mb-3 ${
                          isDark ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                          Solver Reasoning
                        </span>
                        <FormulaChips formula={solution.formula} isDark={isDark} />
                      </motion.div>
                    )}

                    {/* Circuit type tag */}
                    <motion.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.1 }}
                      className={`rounded-2xl p-4 border ${
                        isDark
                          ? 'bg-dark-700/50 border-white/6 backdrop-blur-sm'
                          : 'bg-white/70 border-slate-200 backdrop-blur-sm shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-medium uppercase tracking-widest ${
                          isDark ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                          Detected Topology
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          isDark ? 'bg-primary-900/40 text-primary-400' : 'bg-primary-100 text-primary-700'
                        }`}>
                          {solution.circuit_type}
                        </span>
                      </div>
                    </motion.div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}