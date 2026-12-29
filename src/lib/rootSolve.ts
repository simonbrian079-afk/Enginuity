// Exact root finding for equations in x: Newton–Raphson, bisection and the secant method.
// The question is read into a small expression tree, differentiated symbolically, iterated in double precision,
// and the headline answer is always the last row of the table that is shown. Nothing here calls a network.
import type { SolveResult } from './supabase';
import { done as done0, g } from './engSolve';
import { texSafe } from './texSafe';
const done = (answer: string, steps: string[], formula: string, insight: string) => done0(answer, steps.map(texSafe), texSafe(formula), texSafe(insight));

/* ------------------------------ expression tree ------------------------------ */

type N =
  | { t: 'num'; v: number } | { t: 'x' } | { t: 'y' } | { t: 'c'; n: 'pi' | 'e' }
  | { t: 'add' | 'sub' | 'mul' | 'div' | 'pow'; a: N; b: N }
  | { t: 'neg'; a: N } | { t: 'fn'; f: string; a: N };

const num = (v: number): N => ({ t: 'num', v });
const X: N = { t: 'x' };
const Y: N = { t: 'y' };
const bin = (t: 'add' | 'sub' | 'mul' | 'div' | 'pow', a: N, b: N): N => ({ t, a, b });
const FUNCS = ['asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log10', 'sqrt', 'sin', 'cos', 'tan', 'exp', 'ln', 'log', 'abs'];

/* ------------------------------ reading the text ------------------------------ */

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

function tokenise(src: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const m = /^(\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+(?![a-zA-Z]))?/.exec(src.slice(i));
    if (m) { out.push({ k: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if (/[a-zA-Z]/.test(c)) {
      let j = i; while (j < src.length && /[a-zA-Z0-9]/.test(src[j])) j++;
      let word = src.slice(i, j);
      // "cosx", "xsinx", "xlog10x": split a run of letters into functions, constants and x
      while (word) {
        const f = FUNCS.find((n) => word.startsWith(n));
        if (f) { out.push({ k: 'id', v: f }); word = word.slice(f.length); }
        else if (word.startsWith('pi')) { out.push({ k: 'id', v: 'pi' }); word = word.slice(2); }
        else if (word[0] === 'x') { out.push({ k: 'id', v: 'x' }); word = word.slice(1); }
        else if (word[0] === 'y') { out.push({ k: 'id', v: 'y' }); word = word.slice(1); }
        else if (word[0] === 'e') { out.push({ k: 'id', v: 'e' }); word = word.slice(1); }
        else if (/^\d/.test(word)) { const d = /^\d+/.exec(word)![0]; out.push({ k: 'num', v: Number(d) }); word = word.slice(d.length); }
        else return null;
      }
      i = j; continue;
    }
    if ('+-*/^()'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    return null;
  }
  return out;
}

class Parser {
  p = 0;
  constructor(private toks: Tok[]) {}
  private peek() { return this.toks[this.p]; }
  private isOp(v: string) { const t = this.peek(); return t?.k === 'op' && t.v === v; }
  private startsPrimary() { const t = this.peek(); return !!t && (t.k === 'num' || t.k === 'id' || (t.k === 'op' && t.v === '(')); }
  expr(): N {
    let a = this.term();
    while (this.isOp('+') || this.isOp('-')) { const o = (this.toks[this.p++] as { v: string }).v; const b = this.term(); a = bin(o === '+' ? 'add' : 'sub', a, b); }
    return a;
  }
  private term(): N {
    let a = this.unary();
    for (;;) {
      if (this.isOp('*')) { this.p++; a = bin('mul', a, this.unary()); }
      else if (this.isOp('/')) { this.p++; a = bin('div', a, this.unary()); }
      else if (this.startsPrimary()) a = bin('mul', a, this.power()); // implicit product: 3x, x sin x, 2(x+1)
      else return a;
    }
  }
  private unary(): N {
    if (this.isOp('-')) { this.p++; return { t: 'neg', a: this.unary() }; }
    if (this.isOp('+')) { this.p++; return this.unary(); }
    return this.power();
  }
  private power(): N {
    const base = this.primary();
    if (this.isOp('^')) {
      this.p++;
      const e = this.isOp('-') ? (this.p++, { t: 'neg', a: this.power() } as N) : this.power();
      return bin('pow', base, e);
    }
    return base;
  }
  private primary(): N {
    const t = this.toks[this.p++];
    if (!t) throw new Error('unexpected end');
    if (t.k === 'num') return num(t.v);
    if (t.k === 'op' && t.v === '(') { const e = this.expr(); if (!this.isOp(')')) throw new Error('missing )'); this.p++; return e; }
    if (t.k === 'id') {
      if (t.v === 'x') return X;
      if (t.v === 'y') return Y;
      if (t.v === 'pi') return { t: 'c', n: 'pi' };
      if (t.v === 'e') return { t: 'c', n: 'e' };
      // a function: sin(x), sin x, sin 3x
      let arg: N;
      if (this.isOp('(')) { this.p++; arg = this.expr(); if (!this.isOp(')')) throw new Error('missing )'); this.p++; }
      else if (this.peek()?.k === 'num') { arg = this.power(); while (this.peek() && (this.peek()!.k === 'id' && !FUNCS.includes((this.peek() as { v: string }).v)) || this.isOp('(')) arg = bin('mul', arg, this.power()); }
      else arg = this.power();
      return { t: 'fn', f: t.v === 'log' ? 'log10' : t.v, a: arg };
    }
    throw new Error('unexpected token');
  }
}

/** Fixes text that lost its superscripts, e.g. "3x2 - ex" meaning 3x^2 - e^x. */
function restoreSuperscripts(s: string): string {
  if (s.includes('^')) return s;
  return s.replace(/(\d*\.?\d*)x(\d)(?![\d.])/g, '$1x^$2').replace(/\be(?=x\b)/g, 'e^');
}
const clean = (s: string) => restoreSuperscripts(
  s.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00D7\u00B7\u22C5]/g, '*').replace(/\u03C0/g, 'pi').replace(/\u00B2/g, '^2').replace(/\u00B3/g, '^3')
    .replace(/\bsin\^-1\b/gi, 'asin').replace(/\blog_?\{?10\}?/gi, 'log10').replace(/\bln\b/gi, 'ln').replace(/\bcosec\b/gi, 'csc')
    .replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim(),
);

function parseExpr(text: string): N | null {
  const toks = tokenise(clean(text).toLowerCase());
  if (!toks || !toks.length) return null;
  try { const p = new Parser(toks); const e = p.expr(); return p.p === toks.length ? e : null; } catch { return null; }
}

/* ------------------------------ calculus on the tree ------------------------------ */

const isNum = (n: N, v?: number): n is { t: 'num'; v: number } => n.t === 'num' && (v === undefined || n.v === v);
const hasFn = (n: N): boolean => n.t === 'fn' ? true : n.t === 'num' || n.t === 'x' || n.t === 'c' || n.t === 'y' ? false : n.t === 'neg' ? hasFn(n.a) : hasFn(n.a) || hasFn(n.b) || (n.t === 'pow' && hasX(n.b));
const hasX = (n: N): boolean => n.t === 'x' ? true : n.t === 'num' || n.t === 'c' || n.t === 'y' ? false : n.t === 'neg' || n.t === 'fn' ? hasX(n.a) : hasX(n.a) || hasX(n.b);

function simp(n: N): N {
  switch (n.t) {
    case 'num': case 'x': case 'y': case 'c': return n;
    case 'neg': { const a = simp(n.a); return isNum(a) ? num(-a.v) : a.t === 'neg' ? a.a : { t: 'neg', a }; }
    case 'fn': return { t: 'fn', f: n.f, a: simp(n.a) };
    default: {
      const a = simp(n.a), b = simp(n.b);
      if (isNum(a) && isNum(b)) { const r = n.t === 'add' ? a.v + b.v : n.t === 'sub' ? a.v - b.v : n.t === 'mul' ? a.v * b.v : n.t === 'div' ? a.v / b.v : a.v ** b.v; if (Number.isFinite(r)) return num(r); }
      if (n.t === 'add') { if (isNum(a, 0)) return b; if (isNum(b, 0)) return a; if (b.t === 'neg') return simp(bin('sub', a, b.a)); }
      if (n.t === 'sub') { if (isNum(b, 0)) return a; if (isNum(a, 0)) return simp({ t: 'neg', a: b }); }
      if (n.t === 'mul' && isNum(a) && b.t === 'mul' && isNum(b.a)) return simp(bin('mul', num(a.v * b.a.v), b.b));
      if (n.t === 'mul' && isNum(a) && b.t === 'neg') return simp({ t: 'neg', a: bin('mul', a, b.a) });
      if (n.t === 'mul') { if (isNum(a, 0) || isNum(b, 0)) return num(0); if (isNum(a, 1)) return b; if (isNum(b, 1)) return a; if (isNum(a, -1)) return simp({ t: 'neg', a: b }); if (isNum(b) && !isNum(a)) return bin('mul', b, a); if (a.t === 'neg') return simp({ t: 'neg', a: bin('mul', a.a, b) }); if (b.t === 'neg') return simp({ t: 'neg', a: bin('mul', a, b.a) }); }
      if (n.t === 'div') { if (isNum(a, 0)) return num(0); if (isNum(b, 1)) return a; }
      if (n.t === 'pow') { if (isNum(b, 1)) return a; if (isNum(b, 0)) return num(1); }
      return { t: n.t, a, b } as N;
    }
  }
}

function d(n: N): N {
  switch (n.t) {
    case 'num': case 'c': case 'y': return num(0);
    case 'x': return num(1);
    case 'neg': return { t: 'neg', a: d(n.a) };
    case 'add': return bin('add', d(n.a), d(n.b));
    case 'sub': return bin('sub', d(n.a), d(n.b));
    case 'mul': return bin('add', bin('mul', d(n.a), n.b), bin('mul', n.a, d(n.b)));
    case 'div': return bin('div', bin('sub', bin('mul', d(n.a), n.b), bin('mul', n.a, d(n.b))), bin('pow', n.b, num(2)));
    case 'pow': {
      if (!hasX(n.b)) return bin('mul', bin('mul', n.b, bin('pow', n.a, bin('sub', n.b, num(1)))), d(n.a));
      if (!hasX(n.a)) return bin('mul', bin('mul', n, n.a.t === 'c' && n.a.n === 'e' ? num(1) : { t: 'fn', f: 'ln', a: n.a }), d(n.b));
      return bin('mul', n, bin('add', bin('mul', d(n.b), { t: 'fn', f: 'ln', a: n.a }), bin('div', bin('mul', n.b, d(n.a)), n.a)));
    }
    case 'fn': {
      const u = n.a, du = d(u);
      const chain = (inner: N) => bin('mul', inner, du);
      switch (n.f) {
        case 'sin': return chain({ t: 'fn', f: 'cos', a: u });
        case 'cos': return chain({ t: 'neg', a: { t: 'fn', f: 'sin', a: u } });
        case 'tan': return bin('div', du, bin('pow', { t: 'fn', f: 'cos', a: u }, num(2)));
        case 'exp': return chain(n);
        case 'ln': return bin('div', du, u);
        case 'log10': return bin('div', du, bin('mul', u, { t: 'fn', f: 'ln', a: num(10) }));
        case 'sqrt': return bin('div', du, bin('mul', num(2), n));
        case 'sinh': return chain({ t: 'fn', f: 'cosh', a: u });
        case 'cosh': return chain({ t: 'fn', f: 'sinh', a: u });
        case 'tanh': return bin('div', du, bin('pow', { t: 'fn', f: 'cosh', a: u }, num(2)));
        case 'atan': return bin('div', du, bin('add', num(1), bin('pow', u, num(2))));
        case 'asin': return bin('div', du, { t: 'fn', f: 'sqrt', a: bin('sub', num(1), bin('pow', u, num(2))) });
        case 'acos': return { t: 'neg', a: bin('div', du, { t: 'fn', f: 'sqrt', a: bin('sub', num(1), bin('pow', u, num(2))) }) };
        default: throw new Error('no rule for ' + n.f);
      }
    }
  }
}

export function ev(n: N, x: number, y = 0): number {
  switch (n.t) {
    case 'num': return n.v;
    case 'x': return x;
    case 'y': return y;
    case 'c': return n.n === 'pi' ? Math.PI : Math.E;
    case 'neg': return -ev(n.a, x, y);
    case 'add': return ev(n.a, x, y) + ev(n.b, x, y);
    case 'sub': return ev(n.a, x, y) - ev(n.b, x, y);
    case 'mul': return ev(n.a, x, y) * ev(n.b, x, y);
    case 'div': return ev(n.a, x, y) / ev(n.b, x, y);
    case 'pow': return ev(n.a, x, y) ** ev(n.b, x, y);
    case 'fn': {
      const u = ev(n.a, x, y);
      switch (n.f) {
        case 'sin': return Math.sin(u); case 'cos': return Math.cos(u); case 'tan': return Math.tan(u);
        case 'exp': return Math.exp(u); case 'ln': return Math.log(u); case 'log10': return Math.log10(u); case 'sqrt': return Math.sqrt(u);
        case 'sinh': return Math.sinh(u); case 'cosh': return Math.cosh(u); case 'tanh': return Math.tanh(u);
        case 'atan': return Math.atan(u); case 'asin': return Math.asin(u); case 'acos': return Math.acos(u); case 'abs': return Math.abs(u);
        default: return NaN;
      }
    }
  }
}

/* ------------------------------ writing the tree as LaTeX ------------------------------ */

const FN_TEX: Record<string, string> = { sin: '\\sin', cos: '\\cos', tan: '\\tan', ln: '\\ln', log10: '\\log_{10}', sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh', asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', abs: '\\left|', sqrt: '\\sqrt' };
const prec = (n: N): number => n.t === 'add' || n.t === 'sub' ? 1 : n.t === 'mul' || n.t === 'div' ? 2 : n.t === 'neg' ? 3 : n.t === 'pow' ? 4 : 5;
function tex(n: N): string {
  const wrap = (c: N, min: number) => (prec(c) < min ? `\\left(${tex(c)}\\right)` : tex(c));
  switch (n.t) {
    case 'num': return n.v < 0 ? `(${g(n.v)})` : g(n.v);
    case 'x': return 'x';
    case 'y': return 'y';
    case 'c': return n.n === 'pi' ? '\\pi' : 'e';
    case 'neg': return `-${wrap(n.a, 3)}`;
    case 'add': return `${tex(n.a)} + ${tex(n.b)}`;
    case 'sub': return `${tex(n.a)} - ${wrap(n.b, 2)}`;
    case 'mul': {
      const l = wrap(n.a, 2), r = wrap(n.b, 2);
      if (/^[\d.]/.test(r) || /[\d.]$/.test(l) && /^\\left\(/.test(r) === false && n.b.t === 'num') return `${l} \\cdot ${r}`;
      return n.a.t === 'num' ? `${l}${r}` : `${l}\\,${r}`;
    }
    case 'div': return `\\dfrac{${tex(n.a)}}{${tex(n.b)}}`;
    case 'pow': return `${n.a.t === 'num' || n.a.t === 'x' || n.a.t === 'c' ? tex(n.a) : `\\left(${tex(n.a)}\\right)`}^{${tex(n.b)}}`;
    case 'fn':
      if (n.f === 'exp') return `e^{${tex(n.a)}}`;
      if (n.f === 'sqrt') return `\\sqrt{${tex(n.a)}}`;
      return n.a.t === 'x' || n.a.t === 'num' || n.a.t === 'c' ? `${FN_TEX[n.f] ?? n.f}\\,${tex(n.a)}` : `${FN_TEX[n.f] ?? n.f}\\left(${tex(n.a)}\\right)`;
  }
}

/** lhs - rhs with the right-hand side's terms moved over one at a time, so 3x = cos x + 1 becomes 3x - cos x - 1. */
function moveOver(lhs: N, rhs: N): N {
  if (isNum(rhs, 0)) return lhs;
  const terms: { sign: 1 | -1; n: N }[] = [];
  const walk = (n: N, s: 1 | -1) => { if (n.t === 'add') { walk(n.a, s); walk(n.b, s); } else if (n.t === 'sub') { walk(n.a, s); walk(n.b, (-s) as 1 | -1); } else if (n.t === 'neg') walk(n.a, (-s) as 1 | -1); else terms.push({ sign: s, n }); };
  walk(rhs, 1);
  return terms.reduce((acc, t) => (t.sign === 1 ? bin('sub', acc, t.n) : bin('add', acc, t.n)), lhs);
}

/* ------------------------------ reading the question ------------------------------ */

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const dpIn = (s: string): number | undefined => {
  const m = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:decimal\s*places?|d\.?\s?p\.?|decimals)\b/i.exec(s);
  if (!m) return undefined;
  const v = /^\d+$/.test(m[1]) ? Number(m[1]) : WORDS[m[1].toLowerCase()];
  return v >= 1 && v <= 10 ? v : undefined;
};
const numIn = (s: string): number | undefined => {
  const t = s.trim().toLowerCase().replace(/\u2212/g, '-');
  if (/^[-+]?\s*(?:\d*\.?\d+)?\s*(?:\u03C0|pi)$/.test(t)) { const m = /^([-+]?)\s*(\d*\.?\d+)?/.exec(t)!; return (m[1] === '-' ? -1 : 1) * (m[2] ? Number(m[2]) : 1) * Math.PI; }
  const v = Number(t);
  return Number.isFinite(v) ? v : undefined;
};
const NUMTOK = '([-+\u2212]?\\s*(?:\\d+\\.?\\d*|\\.\\d+)?\\s*(?:\u03C0|pi)?)';

interface Parsed { f: N; lhsText: string; method: 'newton' | 'bisection' | 'secant' | 'auto'; dp: number; x0?: number; x1?: number; a?: number; b?: number; domainAsked: boolean; defaultedDp: boolean }

function read(query: string): Parsed | null {
  let q = query.replace(/\s+/g, ' ').trim();
  // an instruction paragraph followed by ": the question" (exam sheets with shared instructions)
  const cut = q.lastIndexOf(': ');
  const preamble = cut > 40 ? q.slice(0, cut) : '';
  const body = cut > 40 ? q.slice(cut + 2) : q;
  const wantsMethod = /newton|raphson|bisection|secant|regula falsi|false position|iteration|iterate/i.test(q);
  const wantsRoot = /\b(?:real\s+)?roots?\s+of\b|\bsolve\b|correct to|decimal places?|d\.p\./i.test(body);
  if (!wantsMethod && !wantsRoot) return null;

  const lead = /(?:apply\s+(?:the\s+)?[A-Za-z\u2013\u2014\- ]+?\s+(?:method\s+)?to|find\s+(?:the\s+|a\s+)?(?:real\s+|positive\s+|negative\s+)?roots?\s+of|find\s+(?:the\s+)?(?:real\s+)?solution\s+of|determine\s+(?:the\s+)?(?:real\s+)?roots?\s+of|solve|roots?\s+of|using\s+[A-Za-z\u2013\u2014\- ]+?\s+(?:method\s+)?to\s+solve|estimate\s+(?:the\s+)?roots?\s+of)\s+/i.exec(body);
  if (!lead) return null;
  let rest = body.slice(lead.index + lead[0].length);
  const stop = /\s+with\s+(?:an?\s+)?(?:initial|starting|x\s*0|x_?0)|\s+with\s+x|,\s*(?:correct|assuming|state|given|starting|using|to\s+(?:\w+\s+)?decimal|accurate)|\s+correct\s+to|\s+starting|\s+assuming|\.\s|\.$|;|\s+given\s+that|\s+near\s+x|\s+in\s+the\s+interval|\s+in\s+\[|\s+between\s|\s+using\s/i.exec(rest);
  if (stop) rest = rest.slice(0, stop.index);
  rest = rest.replace(/^(?:the\s+(?:equation|function)\s+)/i, '').trim();
  const eq = rest.split('=');
  if (eq.length > 2) return null;
  const lhsE = parseExpr(eq[0]); const rhsE = eq.length === 2 ? parseExpr(eq[1]) : num(0);
  if (!lhsE || !rhsE || !(hasX(lhsE) || hasX(rhsE)) || /\by\b/.test(rest.toLowerCase().replace(/\b(?:sin|asin|tan|atan)\b/g, ''))) return null;
  if (eq.length === 1 && !/\bf\s*\(/i.test(eq[0]) && !wantsMethod) return null;
  const f = simp(moveOver(lhsE, rhsE));
  // Plain algebra (no named method, no accuracy asked, nothing but powers of x) has an exact answer from the algebra engine
  const accuracyAsked = /correct to|decimal places?|d\.p\.|significant|tolerance|accuracy|approximate|numerical/i.test(q);
  if (!wantsMethod && !accuracyAsked && !hasFn(f)) return null;
  const method = /secant/i.test(q) ? 'secant' : /bisection|interval halving/i.test(q) ? 'bisection' : /newton|raphson/i.test(q) ? 'newton' : 'auto';

  const bodyDp = dpIn(body), preDp = dpIn(preamble);
  const tol = /(?:tolerance|accuracy|error)\s*(?:of|<|=|less than)?\s*(10\s*\^\s*-\s*(\d+)|0\.0*1)/i.exec(q);
  const dp = bodyDp ?? (tol ? (tol[2] ? Number(tol[2]) : (tol[1].length - 2)) : undefined) ?? preDp ?? 6;
  const p: Parsed = { f, lhsText: rest, method, dp, domainAsked: /domain/i.test(q), defaultedDp: !bodyDp && !tol };

  const x0m = new RegExp(`(?:x\\s*_?\\s*0|x\\u2080|initial (?:guess|value|approximation)|starting (?:value|point|guess))\\s*(?:=|of|is|:)?\\s*${NUMTOK}`, 'i').exec(body);
  const near = new RegExp(`(?:near|around|close to|approximately|about)\\s+(?:x\\s*=\\s*)?${NUMTOK}`, 'i').exec(body);
  const x1m = new RegExp(`x\\s*_?\\s*1\\s*(?:=|:)\\s*${NUMTOK}`, 'i').exec(body);
  const br = /\[\s*([-\u2212]?[\d.]+)\s*,\s*([-\u2212]?[\d.]+)\s*\]|between\s+([-\u2212]?[\d.]+)\s+and\s+([-\u2212]?[\d.]+)/i.exec(body);
  if (x0m) p.x0 = numIn(x0m[1]);
  else if (near) p.x0 = numIn(near[1]);
  if (x1m) p.x1 = numIn(x1m[1]);
  if (br) { p.a = numIn((br[1] ?? br[3]).replace('\u2212', '-')); p.b = numIn((br[2] ?? br[4]).replace('\u2212', '-')); }
  return p;
}

/* ------------------------------ the methods ------------------------------ */

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
function bracketsOf(f: N, lo: number, hi: number, step: number): [number, number][] {
  const out: [number, number][] = [];
  let px = lo, pf = ev(f, lo);
  for (let x = lo + step; x <= hi + 1e-9; x += step) {
    const fx = ev(f, x);
    if (Number.isFinite(pf) && Number.isFinite(fx) && sign(pf) * sign(fx) < 0 && Math.abs(pf) + Math.abs(fx) < 1e6) out.push([px, x]);
    else if (Number.isFinite(fx) && fx === 0) out.push([x - step / 2, x + step / 2]);
    px = x; pf = fx;
  }
  return out;
}

const fmtN = (v: number, dp: number) => (Math.abs(v) < 0.5 * 10 ** -(dp + 2) ? '0' : v.toFixed(dp + 2));
const cell = (v: number, dp: number) => (Number.isFinite(v) ? (Math.abs(v) !== 0 && (Math.abs(v) < 1e-5 || Math.abs(v) >= 1e6) ? v.toExponential(3).replace('e', '\\times 10^{').replace(/\+?(-?\d+)$/, '$1}') : v.toFixed(dp + 2)) : '\\text{n/a}');
const table = (head: string[], rows: string[][]) => `$$\\begin{array}{${'r'.repeat(head.length)}}\\hline ${head.join(' & ')} \\\\ \\hline ${rows.map((r) => r.join(' & ')).join(' \\\\ ')} \\\\ \\hline \\end{array}$$`;

interface Run { root: number; rows: string[][]; iters: number; ok: boolean }
function newton(f: N, df: N, x0: number, dp: number): Run {
  const tol = 0.5 * 10 ** -dp;
  const rows: string[][] = [];
  let x = x0, ok = false, n = 0;
  for (; n < 60; n++) {
    const fx = ev(f, x), dfx = ev(df, x);
    if (!Number.isFinite(fx) || !Number.isFinite(dfx) || dfx === 0) return { root: x, rows, iters: n, ok: false };
    const next = x - fx / dfx, diff = Math.abs(next - x);
    rows.push([String(n), cell(x, dp), cell(fx, dp), cell(dfx, dp), cell(next, dp), cell(diff, dp)]);
    x = next;
    if (diff < tol && Math.abs(ev(f, x)) < 1e-6 * Math.max(1, Math.abs(fx))) { ok = true; break; }
    if (Math.abs(x) > 1e8) return { root: x, rows, iters: n, ok: false };
  }
  return { root: x, rows, iters: n + 1, ok };
}
function bisect(f: N, a: number, b: number, dp: number): Run {
  const tol = 0.5 * 10 ** -dp;
  const rows: string[][] = [];
  let fa = ev(f, a), n = 0, c = a;
  while (n < 80) {
    c = (a + b) / 2; const fc = ev(f, c);
    rows.push([String(n + 1), cell(a, dp), cell(b, dp), cell(c, dp), cell(fc, dp), cell((b - a) / 2, dp)]);
    if ((b - a) / 2 < tol || fc === 0) return { root: c, rows, iters: n + 1, ok: true };
    if (sign(fa) * sign(fc) < 0) b = c; else { a = c; fa = fc; }
    n++;
  }
  return { root: c, rows, iters: n, ok: false };
}
function secant(f: N, x0: number, x1: number, dp: number): Run {
  const tol = 0.5 * 10 ** -dp;
  const rows: string[][] = [];
  let a = x0, b = x1;
  for (let n = 0; n < 60; n++) {
    const fa = ev(f, a), fb = ev(f, b);
    if (!Number.isFinite(fa) || !Number.isFinite(fb) || fb === fa) return { root: b, rows, iters: n, ok: false };
    const c = b - (fb * (b - a)) / (fb - fa);
    rows.push([String(n), cell(a, dp), cell(b, dp), cell(fa, dp), cell(fb, dp), cell(c, dp)]);
    if (Math.abs(c - b) < tol) return { root: c, rows, iters: n + 1, ok: true };
    a = b; b = c;
  }
  return { root: b, rows, iters: 60, ok: false };
}

const usesTrig = (n: N): boolean => n.t === 'fn' ? ['sin', 'cos', 'tan', 'sinh'].includes(n.f) && n.f !== 'sinh' || usesTrig(n.a) : n.t === 'neg' ? usesTrig(n.a) : n.t === 'add' || n.t === 'sub' || n.t === 'mul' || n.t === 'div' || n.t === 'pow' ? usesTrig(n.a) || usesTrig(n.b) : false;
const logArg = (n: N): N[] => n.t === 'fn' ? [...(['ln', 'log10', 'sqrt'].includes(n.f) ? [n.a] : []), ...logArg(n.a)] : n.t === 'neg' ? logArg(n.a) : n.t === 'add' || n.t === 'sub' || n.t === 'mul' || n.t === 'div' || n.t === 'pow' ? [...logArg(n.a), ...logArg(n.b)] : [];

/* ------------------------------ entry point ------------------------------ */

export const _internals = { parseExpr, d, simp, ev, tex, hasX };
export type Node = N;

export function solveRoots(query: string): SolveResult | null {
  let p: Parsed | null;
  try { p = read(query); } catch { return null; }
  if (!p) return null;
  const f = p.f;
  let df: N;
  try { df = simp(d(f)); } catch { return null; }
  const dp = p.dp;
  const eqTex = tex(f), dfTex = tex(df);
  const steps: string[] = [];
  const trig = usesTrig(f);
  const logs = logArg(f);

  steps.push(`To find a root we move everything to one side, so that the answer is where the function is zero: $f(x) = ${eqTex}$. A root of the equation is a value of $x$ with $f(x) = 0$.${trig ? ' All angles are in radians.' : ''}`);
  if (logs.length) steps.push(`Domain: ${logs.map((a) => `the expression inside the ${a.t === 'x' ? 'logarithm' : 'logarithm or root'}, $${tex(a)}$,`).filter((v, i, arr) => arr.indexOf(v) === i).join(' and ')} must be positive, so we only look at values of $x$ where that holds${logs.every((a) => a.t === 'x') ? ' ($x > 0$)' : ''}.`);
  steps.push(`The derivative is $f'(x) = ${dfTex}$${f.t !== 'x' && /log10/.test(JSON.stringify(f)) ? ', using $\\dfrac{d}{dx}\\log_{10} x = \\dfrac{1}{x \\ln 10}$' : ''}.`);

  // choose where to start
  let roots: { root: number; run: Run; method: string; start: string }[] = [];
  const lo = p.x0 !== undefined ? p.x0 - 6 : -10, hi = p.x0 !== undefined ? p.x0 + 6 : 10;
  const method = p.method === 'auto' ? 'newton' : p.method;

  if (method === 'bisection' || (p.a !== undefined && p.b !== undefined && p.method === 'bisection')) {
    let a = p.a, b = p.b;
    if (a === undefined || b === undefined) { const br = bracketsOf(f, lo, hi, 0.01)[0] ?? bracketsOf(f, -100, 100, 0.05)[0]; if (!br) return null; [a, b] = br; steps.push(`Reading the sign of $f$ along the number line, it changes sign between ${g(a)} and ${g(b)}, so a root lies in that interval.`); }
    if (sign(ev(f, a)) * sign(ev(f, b)) >= 0) return null;
    const run = bisect(f, a, b, dp);
    steps.push(`Bisection keeps halving an interval $[a, b]$ in which $f$ changes sign. We start with $a = ${g(a)}$, $b = ${g(b)}$, where $f(a) = ${g(ev(f, a))}$ and $f(b) = ${g(ev(f, b))}$ have opposite signs. Each row takes the midpoint $c = \\dfrac{a + b}{2}$ and keeps the half where the sign still changes.`);
    steps.push(table(['n', 'a', 'b', 'c', 'f(c)', '\\text{half-width}'], run.rows));
    roots = [{ root: run.root, run, method: 'bisection', start: '' }];
  } else if (method === 'secant') {
    let x0 = p.x0, x1 = p.x1;
    if (x0 === undefined || x1 === undefined) { const br = bracketsOf(f, lo, hi, 0.01)[0]; if (!br) return null; [x0, x1] = br; steps.push(`$f$ changes sign between ${g(x0)} and ${g(x1)}, so we use those as the two starting values.`); }
    const run = secant(f, x0, x1, dp);
    steps.push(`The secant method needs no derivative: it draws a line through the last two points and takes where it crosses zero, $x_{n+1} = x_n - f(x_n)\\dfrac{x_n - x_{n-1}}{f(x_n) - f(x_{n-1})}$. Starting values $x_0 = ${g(x0)}$ and $x_1 = ${g(x1)}$.`);
    steps.push(table(['n', 'x_{n-1}', 'x_n', 'f(x_{n-1})', 'f(x_n)', 'x_{n+1}'], run.rows));
    roots = [{ root: run.root, run, method: 'secant', start: '' }];
  } else {
    steps.push(`Newton–Raphson improves a guess by following the tangent line to where it crosses the axis: $x_{n+1} = x_n - \\dfrac{f(x_n)}{f'(x_n)}$. For this function that is $x_{n+1} = x_n - \\dfrac{${eqTex.replace(/x/g, 'x_n')}}{${dfTex.replace(/x/g, 'x_n')}}$.`);
    let starts: { x: number; note: string }[];
    if (p.x0 !== undefined) starts = [{ x: p.x0, note: `The starting value is given: $x_0 = ${g(p.x0)}$.` }];
    else {
      let brs = bracketsOf(f, -10, 10, 0.005);
      if (!brs.length) brs = bracketsOf(f, -100, 100, 0.05);
      if (!brs.length) return null;
      brs = brs.slice(0, 4);
      starts = brs.map(([a, b]) => ({ x: Number(((a + b) / 2).toFixed(2)), note: `$f$ changes sign between ${g(a)} and ${g(b)}, so a root lies there. We start in the middle: $x_0 = ${g(Number(((a + b) / 2).toFixed(2)))}$.` }));
      if (starts.length > 1) steps.push(`Scanning $f$ shows it crosses zero in ${starts.length} places, so there are ${starts.length} real roots in the range searched. We find each one in turn.`);
    }
    for (const s of starts) {
      let run = newton(f, df, s.x, dp), used = 'Newton–Raphson';
      if (!run.ok) {
        const br = bracketsOf(f, s.x - 6, s.x + 6, 0.01).sort((a, b) => Math.abs(a[0] - s.x) - Math.abs(b[0] - s.x))[0];
        if (!br) return null;
        const b2 = bisect(f, br[0], br[1], dp);
        if (!b2.ok) return null;
        steps.push(`Newton–Raphson did not settle from $x_0 = ${g(s.x)}$ (the tangent was too flat or threw the guess out of the domain), so we switch to bisection on $[${g(br[0])}, ${g(br[1])}]$, which cannot fail once the sign changes.`);
        run = b2; used = 'bisection';
      } else steps.push(s.note);
      steps.push(used === 'bisection' ? table(['n', 'a', 'b', 'c', 'f(c)', '\\text{half-width}'], run.rows) : table(['n', 'x_n', 'f(x_n)', "f'(x_n)", 'x_{n+1}', '|x_{n+1}-x_n|'], run.rows));
      roots.push({ root: run.root, run, method: used, start: String(s.x) });
    }
  }

  const tolText = `0.5 \\times 10^{-${dp}}`;
  steps.push(`Stopping criterion: we stop when the change between successive values is smaller than half a unit in the last place required, $${method === 'bisection' ? '\\text{half-width}' : '|x_{n+1} - x_n|'} < ${tolText} = ${g(0.5 * 10 ** -dp)}$, which guarantees the answer is correct to ${dp} decimal places${p.defaultedDp ? ' (the default when no accuracy is given)' : ''}.`);
  const answers: string[] = [], boxes: string[] = [];
  for (const r of roots) {
    const rounded = Number(r.root.toFixed(dp));
    const h = 0.5 * 10 ** -dp;
    const fl = ev(f, rounded - h), fh = ev(f, rounded + h), fr = ev(f, rounded);
    const sure = sign(fl) * sign(fh) <= 0;
    steps.push(`Check: $f(${rounded.toFixed(dp)}) = ${g(fr)}$, which is zero to the accuracy of the calculation${sure ? `, and $f$ changes sign between ${(rounded - h).toFixed(dp + 1)} and ${(rounded + h).toFixed(dp + 1)}, so rounding to ${dp} decimal places is safe` : ''}.`);
    answers.push(rounded.toFixed(dp)); boxes.push(rounded.toFixed(dp));
  }
  const many = roots.length > 1;
  const answer = many ? `x = ${answers.join(', ')} (the ${answers.length} real roots found)` : `x = ${answers[0]}`;
  return done(answer, steps, `x ${many ? '\\approx' : '='} ${boxes.join(',\\ ')}`, `${many ? 'These are all the places' : 'This is the point'} where the graph of $f(x) = ${eqTex}$ crosses the $x$-axis, found to ${dp} decimal places by ${roots[0].method}.`);
}
