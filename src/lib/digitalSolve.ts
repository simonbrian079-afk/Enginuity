// Digital logic and number systems, solved exactly by the program (no AI): base conversion, two's complement,
// Gray code, BCD, truth tables, minterm lists and Boolean minimisation (Quine-McCluskey).
import type { SolveResult } from './supabase';

/* ------------------------------------------------------------------ */
/* Boolean expressions                                                 */
/* ------------------------------------------------------------------ */

type Node =
  | { t: 'var'; v: string }
  | { t: 'const'; v: 0 | 1 }
  | { t: 'not'; a: Node }
  | { t: 'and' | 'or' | 'xor'; a: Node; b: Node };

function tokenize(src: string): string[] | null {
  // gates this parser does not have are declined, never read as letters
  if (/\b(?:nand|nor|xnor)\b/i.test(src)) return null;
  const s = src
    .replace(/\bxor\b/gi, '^').replace(/\band\b/gi, '.').replace(/\bor\b/gi, '+').replace(/\bnot\b/gi, '!')
    .replace(/[\u2227\u00B7\u22C5\u00D7*&]/g, '.')
    .replace(/[\u2228|]/g, '+')
    .replace(/[\u2295^]/g, '^')
    .replace(/[\u00AC~!]/g, '!')
    .replace(/[\u2019\u2018`]/g, "'")
    .replace(/\s+/g, ' ');
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === ' ') continue;
    if (/[A-Za-z]/.test(c)) out.push(c.toUpperCase());
    else if (c === '0' || c === '1') out.push(c);
    else if ("+.^!'()".includes(c)) out.push(c);
    else return null;
  }
  return out;
}

function parseBoolean(src: string): Node | null {
  const tokens = tokenize(src);
  if (!tokens || !tokens.length) return null;
  let i = 0;
  const peek = () => tokens[i];
  const fail = () => { throw new Error('parse'); };
  const orExpr = (): Node => { let a = xorExpr(); while (peek() === '+') { i++; a = { t: 'or', a, b: xorExpr() }; } return a; };
  const xorExpr = (): Node => { let a = andExpr(); while (peek() === '^') { i++; a = { t: 'xor', a, b: andExpr() }; } return a; };
  const startsFactor = (t?: string) => t !== undefined && (/^[A-Z01]$/.test(t) || t === '(' || t === '!');
  const andExpr = (): Node => {
    let a = unary();
    while (peek() === '.' || startsFactor(peek())) { if (peek() === '.') i++; a = { t: 'and', a, b: unary() }; }
    return a;
  };
  const unary = (): Node => {
    if (peek() === '!') { i++; return { t: 'not', a: unary() }; }
    let a = atom();
    while (peek() === "'") { i++; a = { t: 'not', a }; }
    return a;
  };
  const atom = (): Node => {
    const t = peek();
    if (t === undefined) return fail();
    i++;
    if (t === '(') { const e = orExpr(); if (peek() !== ')') fail(); i++; return e; }
    if (t === '0' || t === '1') return { t: 'const', v: Number(t) as 0 | 1 };
    if (/^[A-Z]$/.test(t)) return { t: 'var', v: t };
    return fail();
  };
  try {
    const n = orExpr();
    return i === tokens.length ? n : null;
  } catch {
    return null;
  }
}

const evalNode = (n: Node, env: Record<string, number>): number =>
  n.t === 'var' ? env[n.v] : n.t === 'const' ? n.v : n.t === 'not' ? 1 - evalNode(n.a, env)
    : n.t === 'and' ? evalNode(n.a, env) & evalNode(n.b, env) : n.t === 'or' ? evalNode(n.a, env) | evalNode(n.b, env) : evalNode(n.a, env) ^ evalNode(n.b, env);

const varsOf = (n: Node, acc = new Set<string>()): Set<string> => {
  if (n.t === 'var') acc.add(n.v); else if (n.t === 'not') varsOf(n.a, acc); else if (n.t !== 'const') { varsOf(n.a, acc); varsOf(n.b, acc); }
  return acc;
};

/* ------------------------------------------------------------------ */
/* Quine-McCluskey                                                     */
/* ------------------------------------------------------------------ */

interface Implicant { bits: string; covers: number[] }

function primeImplicants(minterms: number[], n: number, dontCares: number[] = []): Implicant[] {
  let group: Implicant[] = [...minterms, ...dontCares].map((m) => ({ bits: m.toString(2).padStart(n, '0'), covers: [m] }));
  const primes: Implicant[] = [];
  while (group.length) {
    const used = new Set<number>();
    const next = new Map<string, Implicant>();
    for (let a = 0; a < group.length; a++) {
      for (let b = a + 1; b < group.length; b++) {
        const x = group[a].bits, y = group[b].bits;
        let diff = -1;
        for (let k = 0; k < n; k++) if (x[k] !== y[k]) { if (diff >= 0 || x[k] === '-' || y[k] === '-') { diff = -2; break; } diff = k; }
        if (diff >= 0) {
          const bits = x.slice(0, diff) + '-' + x.slice(diff + 1);
          used.add(a); used.add(b);
          if (!next.has(bits)) next.set(bits, { bits, covers: [...new Set([...group[a].covers, ...group[b].covers])].sort((p, q) => p - q) });
        }
      }
    }
    group.forEach((g, idx) => { if (!used.has(idx) && !primes.some((p) => p.bits === g.bits)) primes.push(g); });
    group = [...next.values()];
  }
  return primes;
}

function minimalCover(primes: Implicant[], minterms: number[]): { chosen: Implicant[]; essential: Implicant[] } {
  const essential: Implicant[] = [];
  const left = new Set(minterms);
  for (const m of minterms) {
    const owners = primes.filter((p) => p.covers.includes(m));
    if (owners.length === 1 && !essential.includes(owners[0])) essential.push(owners[0]);
  }
  essential.forEach((p) => p.covers.forEach((m) => left.delete(m)));
  const chosen = [...essential];
  const rest = primes.filter((p) => !chosen.includes(p));
  // fewest extra implicants (then fewest literals) covering what is left
  let best: Implicant[] | null = null;
  const lits = (p: Implicant) => p.bits.replace(/-/g, '').length;
  const search = (start: number, picked: Implicant[], remaining: Set<number>) => {
    if (!remaining.size) {
      const score = (l: Implicant[]) => l.length * 100 + l.reduce((a, p) => a + lits(p), 0);
      if (!best || score(picked) < score(best)) best = [...picked];
      return;
    }
    if (best && picked.length >= best.length) return;
    const target = Math.min(...remaining);
    for (let i = start; i < rest.length; i++) {
      if (!rest[i].covers.includes(target)) continue;
      const nr = new Set(remaining);
      rest[i].covers.forEach((m) => nr.delete(m));
      search(0, [...picked, rest[i]].filter((v, k, a) => a.indexOf(v) === k), nr);
    }
  };
  search(0, [], left);
  return { chosen: [...chosen, ...((best ?? []) as Implicant[])], essential };
}

/* ------------------------------------------------------------------ */
/* Writing                                                             */
/* ------------------------------------------------------------------ */

const bar = (v: string) => `\\overline{${v}}`;
const termTex = (bits: string, names: string[]) => {
  const parts = [...bits].map((b, i) => (b === '1' ? names[i] : b === '0' ? bar(names[i]) : '')).filter(Boolean);
  return parts.length ? parts.join('') : '1';
};
const termPlain = (bits: string, names: string[]) => {
  const parts = [...bits].map((b, i) => (b === '1' ? names[i] : b === '0' ? names[i] + "'" : '')).filter(Boolean);
  return parts.length ? parts.join('') : '1';
};
const sopTex = (terms: Implicant[], names: string[]) => (terms.length ? terms.map((t) => termTex(t.bits, names)).join(' + ') : '0');
const sopPlain = (terms: Implicant[], names: string[]) => (terms.length ? terms.map((t) => termPlain(t.bits, names)).join(' + ') : '0');
const exprTex = (src: string) => src.replace(/[\u2019\u2018`]/g, "'").replace(/([A-Za-z])'/g, (_m, v) => bar(v.toUpperCase())).replace(/\s*\.\s*/g, '').replace(/\u22C5|\u00B7/g, '').replace(/\*/g, '');

function tableTex(names: string[], rows: { env: Record<string, number>; out: number }[], label: string): string {
  const head = [...names, label].join(' & ');
  const body = rows.map((r) => [...names.map((v) => r.env[v]), r.out].join(' & ')).join(' \\\\ ');
  return `$$\\begin{array}{${'c'.repeat(names.length)}|c} ${head} \\\\ \\hline ${body} \\end{array}$$`;
}

function result(answer: string, steps: string[], boxed: string, meaning: string): SolveResult {
  return {
    answer,
    interpretation: meaning,
    formula: '',
    steps: [...steps, `$$\\boxed{${boxed}}$$`],
    insight: '',
    circuit_type: 'AI Reasoning (computed)',
  };
}

function booleanResult(srcRaw: string, mode: 'simplify' | 'table' | 'minterms', label: string): SolveResult | null {
  const node = parseBoolean(srcRaw);
  if (!node) return null;
  const names = [...varsOf(node)].sort();
  if (names.length < 1 || names.length > 6) return null;
  const n = names.length;
  const rows: { env: Record<string, number>; out: number }[] = [];
  const ones: number[] = [];
  for (let m = 0; m < 1 << n; m++) {
    const env: Record<string, number> = {};
    names.forEach((v, i) => { env[v] = (m >> (n - 1 - i)) & 1; });
    const out = evalNode(node, env);
    rows.push({ env, out });
    if (out) ones.push(m);
  }
  const zeros = rows.map((_, m) => m).filter((m) => !ones.includes(m));
  const given = `$${label} = ${exprTex(srcRaw)}$`;
  const steps: string[] = [`Given: ${given} in the variables ${names.join(', ')}.`, `Truth table: evaluate the function for every one of the ${1 << n} input combinations.`, tableTex(names, rows, label)];

  if (mode === 'table') {
    return result(`${ones.length} of ${1 << n} rows give 1`, steps, `${label} = \\sum m(${ones.join(',') || '\\,'})`,
      `${label} is 1 for ${ones.length} of the ${1 << n} input combinations. Each row that gives 1 is a minterm, so the function can be written as the sum of those minterms.`);
  }

  steps.push(`Minterms (rows that give 1): $${label} = \\sum m(${ones.join(', ') || '\\,'})$. Maxterms (rows that give 0): $${label} = \\prod M(${zeros.join(', ') || '\\,'})$.`);
  if (mode === 'minterms') {
    return result(`Σm(${ones.join(', ')})`, steps, `${label} = \\sum m(${ones.join(',')}) = \\prod M(${zeros.join(',')})`,
      'The sum-of-minterms form lists every row where the output is 1; the product-of-maxterms form lists every row where it is 0.');
  }

  if (!ones.length) return result('0', steps, `${label} = 0`, 'The function is never 1, so it is the constant 0 for every input.');
  if (ones.length === 1 << n) return result('1', steps, `${label} = 1`, 'The function is always 1, so it is the constant 1 for every input.');

  const primes = primeImplicants(ones, n);
  const { chosen, essential } = minimalCover(primes, ones);
  steps.push(
    `Combine minterms that differ in one variable (Quine\u2013McCluskey). The prime implicants are: ${primes.map((p) => `$${termTex(p.bits, names)}$ (covers m${p.covers.join(', m')})`).join('; ')}.`,
    `Essential prime implicants, the ones that alone cover some minterm: ${essential.length ? essential.map((p) => `$${termTex(p.bits, names)}$`).join(', ') : 'none'}. ${chosen.length > essential.length ? 'The remaining minterms are covered with the fewest extra terms.' : 'They cover every minterm.'}`,
    `Add the chosen terms: $${label} = ${sopTex(chosen, names)}$.`
  );
  const before = ones.length * n;
  const after = chosen.reduce((a, p) => a + p.bits.replace(/-/g, '').length, 0);
  return result(`${label} = ${sopPlain(chosen, names)}`, steps, `${label} = ${sopTex(chosen, names)}`,
    `The minimised sum of products uses ${after} literal${after === 1 ? '' : 's'}, where the sum of minterms needs ${before}. Fewer literals mean fewer gates and inputs to build the same function.`);
}

function mintermListResult(vars: string[], list: number[], dc: number[]): SolveResult | null {
  const names = vars.map((v) => v.toUpperCase());
  const n = names.length;
  if (n < 1 || n > 6 || !list.length || [...list, ...dc].some((m) => m < 0 || m >= 1 << n)) return null;
  const ones = [...new Set(list)].sort((a, b) => a - b);
  const x = [...new Set(dc)].sort((a, b) => a - b).filter((m) => !ones.includes(m));
  const steps = [`Given: $F(${names.join(',')}) = \\sum m(${ones.join(', ')})${x.length ? ` + d(${x.join(', ')})` : ''}$, so the function is 1 for those rows${x.length ? ' and free (don\u2019t care) for the d rows' : ''}.`];
  if (ones.length === 1 << n) return result('F = 1', steps, 'F = 1', 'Every row gives 1, so the function is always 1.');
  const primes = primeImplicants(ones, n, x);
  const { chosen, essential } = minimalCover(primes.filter((p) => p.covers.some((m) => ones.includes(m))), ones);
  steps.push(
    `Write each minterm${x.length ? ' and don\u2019t care' : ''} in binary and combine pairs that differ in one bit. The prime implicants are: ${primes.map((p) => `$${termTex(p.bits, names)}$ (m${p.covers.join(', m')})`).join('; ')}.`,
    `Essential prime implicants: ${essential.length ? essential.map((p) => `$${termTex(p.bits, names)}$`).join(', ') : 'none'}.`,
    `Choose the fewest terms that cover every minterm: $F = ${sopTex(chosen, names)}$.`
  );
  return result(`F = ${sopPlain(chosen, names)}`, steps, `F = ${sopTex(chosen, names)}`,
    'This is the minimal sum-of-products form, using the fewest terms and literals.' + (x.length ? ' Don\u2019t cares were used wherever they made a term simpler.' : ''));
}

/* ------------------------------------------------------------------ */
/* Number systems                                                      */
/* ------------------------------------------------------------------ */

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASE_WORDS: Record<string, number> = { binary: 2, bin: 2, octal: 8, oct: 8, decimal: 10, dec: 10, hexadecimal: 16, hex: 16 };
const baseName = (b: number) => (b === 2 ? 'binary' : b === 8 ? 'octal' : b === 10 ? 'decimal' : b === 16 ? 'hexadecimal' : `base ${b}`);

function parseNumber(text: string, base: number): { int: number[]; frac: number[]; neg: boolean } | null {
  let t = text.trim().toUpperCase();
  let neg = false;
  if (t.startsWith('-') || t.startsWith('\u2212')) { neg = true; t = t.slice(1); }
  const [i, f = ''] = t.split('.');
  if (!i && !f) return null;
  const toDigits = (s: string) => [...s].map((c) => DIGITS.indexOf(c));
  const int = toDigits(i), frac = toDigits(f);
  return [...int, ...frac].some((d) => d < 0 || d >= base) ? null : { int, frac, neg };
}

function convertResult(raw: string, from: number, to: number): SolveResult | null {
  const p = parseNumber(raw, from);
  if (!p || from === to || from < 2 || to < 2 || from > 36 || to > 36 || p.int.length > 40 || p.frac.length > 24) return null;
  const clean = raw.trim().replace(/^[-\u2212]/, '');
  const sign = p.neg ? '-' : '';
  const steps: string[] = [`Given: the ${baseName(from)} number $${sign}${clean}_{${from}}$. Convert it to ${baseName(to)}.`];

  // to decimal first
  let value = p.int.reduce((a, d) => a * from + d, 0);
  p.frac.forEach((d, k) => { value += d / Math.pow(from, k + 1); });
  if (from !== 10) {
    const terms = [
      ...p.int.map((d, k) => `${d}\\times ${from}^{${p.int.length - 1 - k}}`),
      ...p.frac.map((d, k) => `${d}\\times ${from}^{-${k + 1}}`),
    ];
    steps.push(`Write each digit times its place value: $${terms.join(' + ')} = ${Number(value.toPrecision(12))}$.`);
  }
  if (to === 10) {
    const dec = Number(value.toPrecision(12));
    return result(`${sign}${dec}`, steps, `${sign}${clean}_{${from}} = ${sign}${dec}_{10}`, `The same quantity written in base 10 is ${sign}${dec}. Each digit's place value is a power of ${from}.`);
  }

  // integer part by repeated division, fraction part by repeated multiplication
  const intVal = Math.floor(value + 1e-12);
  const rem: number[] = [];
  let q = intVal;
  const lines: string[] = [];
  if (q === 0) rem.push(0);
  while (q > 0) { const r = q % to; lines.push(`${q} \\div ${to} = ${Math.floor(q / to)} \\text{ remainder } ${DIGITS[r]}`); rem.push(r); q = Math.floor(q / to); }
  const intStr = rem.reverse().map((d) => DIGITS[d]).join('');
  if (lines.length) steps.push(`Integer part ${intVal}: divide by ${to} repeatedly and read the remainders from the last to the first. $${lines.join(' ;\\; ')}$.`);
  let fracStr = '';
  let f = value - intVal;
  const mult: string[] = [];
  for (let k = 0; k < 12 && f > 1e-9; k++) { f *= to; const d = Math.floor(f + 1e-9); mult.push(`${Number(((f) / to).toPrecision(8))} \\times ${to} = ${Number(f.toPrecision(8))} \\to ${DIGITS[d]}`); fracStr += DIGITS[d]; f -= d; }
  if (mult.length) steps.push(`Fraction part: multiply by ${to} repeatedly and take the whole-number parts in order. $${mult.join(' ;\\; ')}$.${f > 1e-9 ? ' The fraction does not end exactly, so it is cut after 12 digits.' : ''}`);
  const out = `${sign}${intStr}${fracStr ? '.' + fracStr : ''}`;
  // grouping shortcut for binary, octal, hex
  if ([2, 8, 16].includes(from) && [2, 8, 16].includes(to) && !p.frac.length) steps.push(`Because ${from} and ${to} are powers of 2, the digits can also be grouped in bits and regrouped directly.`);
  return result(out, steps, `${sign}${clean}_{${from}} = ${out}_{${to}}`, `The number ${sign}${clean} in ${baseName(from)} equals ${out} in ${baseName(to)}. Both are the same quantity written with a different base.`);
}

function twosComplementResult(value: number, bits: number): SolveResult | null {
  if (!Number.isInteger(value) || bits < 2 || bits > 32) return null;
  const min = -Math.pow(2, bits - 1), max = Math.pow(2, bits - 1) - 1;
  if (value < min || value > max) return result(`Not representable in ${bits} bits`, [`With ${bits} bits the range is ${min} to ${max}.`], `${min} \\le x \\le ${max}`, `${value} is outside that range, so it cannot be stored in ${bits}-bit two's complement.`);
  const mag = Math.abs(value).toString(2).padStart(bits, '0');
  if (value >= 0) return result(mag, [`Given: $${value}$ in ${bits}-bit two's complement. A non-negative number is its ordinary binary, padded to ${bits} bits.`, `$${value}_{10} = ${mag}_2$.`], `${value}_{10} = ${mag}_2`, `Positive numbers keep their usual binary form; the leftmost bit is 0.`);
  const inv = [...mag].map((c) => (c === '1' ? '0' : '1')).join('');
  const out = ((1 << bits) + value >>> 0).toString(2).padStart(bits, '0').slice(-bits);
  return result(out, [
    `Given: $${value}$ in ${bits}-bit two's complement.`,
    `Write the magnitude $${Math.abs(value)}$ in ${bits} bits: $${mag}$.`,
    `Invert every bit (one's complement): $${inv}$.`,
    `Add 1: $${inv} + 1 = ${out}$.`,
  ], `${value}_{10} = ${out}_2`, `The leftmost bit is 1, which marks a negative number. Check: the weight of the sign bit is $-2^{${bits - 1}}$, and the other bits add the remaining value.`);
}

function grayResult(bin: string): SolveResult | null {
  if (!/^[01]{1,24}$/.test(bin)) return null;
  const g = [...bin].map((b, i) => (i === 0 ? b : String(Number(b) ^ Number(bin[i - 1])))).join('');
  return result(g, [`Given: the binary number $${bin}$.`, 'The first Gray bit is the first binary bit. Every other Gray bit is the XOR of that binary bit and the one before it.', `$${bin} \\to ${g}$.`], `${bin}_2 \\to ${g}_{\\text{Gray}}`, 'Gray code changes only one bit between consecutive numbers, which is why it is used for encoders and Karnaugh maps.');
}

function bcdResult(dec: string): SolveResult | null {
  if (!/^\d{1,12}$/.test(dec)) return null;
  const groups = [...dec].map((d) => Number(d).toString(2).padStart(4, '0'));
  return result(groups.join(' '), [`Given: the decimal number $${dec}$.`, 'BCD writes each decimal digit as its own 4-bit group.', `$${[...dec].map((d, i) => `${d}\\to ${groups[i]}`).join(',\\; ')}$.`], `${dec}_{10} = ${groups.join('\\,')}_{\\text{BCD}}`, 'BCD keeps the decimal digits separate, so it is easy to display but wastes the codes 1010 to 1111.');
}

/* ------------------------------------------------------------------ */
/* Reading the question                                                */
/* ------------------------------------------------------------------ */

const CIRCUIT_WORDS = /\b(resistor|resistance|ohm|volt|current|capacitor|inductor|amplifier|transistor|op-?amp|thevenin|norton|impedance|frequency|laplace|integral|derivative)\b/i;

function baseFromWord(w: string): number | null {
  const k = w.toLowerCase().replace(/[^a-z]/g, '');
  return BASE_WORDS[k] ?? null;
}

function findConversion(q: string): { raw: string; from: number; to: number } | null {
  const baseWord = '(binary|bin|octal|oct|decimal|dec|hexadecimal|hex)';
  const num = '([-\u2212]?[0-9A-Fa-f]+(?:\\.[0-9A-Fa-f]+)?)';
  let m: RegExpExecArray | null;
  // 1011.101_2 to decimal, (255)10 to hex, 1A3 base 16 to binary: the base has to be marked
  const marked = new RegExp(`(?:\\(${num}\\)\\s*_?(\\d{1,2})|${num}\\s*_\\(?(\\d{1,2})\\)?|${num}\\s*\\(?\\s*base\\s*(\\d{1,2})\\s*\\)?)\\s*(?:to|in|into|as|->|\u2192)\\s*(?:${baseWord}|base\\s*(\\d{1,2}))`, 'i').exec(q);
  if (marked) {
    const raw = marked[1] ?? marked[3] ?? marked[5];
    const from = Number(marked[2] ?? marked[4] ?? marked[6]);
    const to = marked[7] ? baseFromWord(marked[7]) : Number(marked[8]);
    if (raw && to && from >= 2 && from <= 36 && parseNumber(raw, from)) return { raw, from, to };
  }
  // convert binary 1011 to decimal / hex FF to binary
  if ((m = new RegExp(`${baseWord}\\s*(?:number|value)?\\s*(?:of\\s*)?${num}\\s*(?:to|in|into|as|->|\u2192)\\s*${baseWord}`, 'i').exec(q))) {
    const from = baseFromWord(m[1]), to = baseFromWord(m[3]);
    if (from && to && parseNumber(m[2], from)) return { raw: m[2], from, to };
  }
  // 0xFF to decimal, 0b1011 to hex
  if ((m = new RegExp(`\\b0([xb])([0-9A-Fa-f]+)\\s*(?:to|in|into|as)\\s*${baseWord}`, 'i').exec(q))) {
    const from = m[1].toLowerCase() === 'x' ? 16 : 2, to = baseFromWord(m[3]);
    if (to) return { raw: m[2], from, to };
  }
  // 45 in binary, 255 to hex (plain digits are decimal), also "binary of 45"
  if ((m = new RegExp(`${num}\\s*(?:to|in|into|as|->|\u2192)\\s*${baseWord}\\b`, 'i').exec(q)) && /^[-\u2212]?\d+(\.\d+)?$/.test(m[1])) {
    const to = baseFromWord(m[2]);
    if (to && to !== 10) return { raw: m[1], from: 10, to };
  }
  if ((m = new RegExp(`${baseWord}\\s*(?:equivalent\\s*)?(?:of|for)\\s*(?:the\\s*decimal\\s*number\\s*)?${num}`, 'i').exec(q)) && /^[-\u2212]?\d+(\.\d+)?$/.test(m[2])) {
    const to = baseFromWord(m[1]);
    if (to && to !== 10) return { raw: m[2], from: 10, to };
  }
  // any order: "1011.101 binary to decimal", "convert 101101 from binary to octal", "FF hex to binary"
  const pair = new RegExp(`${baseWord}\\b[\\s\\S]*?\\b(?:to|into|as|in|->|\u2192)\\s+(?:the\\s+)?${baseWord}\\b`, 'i').exec(q)
    ?? new RegExp(`${baseWord}\\s*(?:to|into|->|\u2192)\\s*${baseWord}\\b`, 'i').exec(q);
  if (pair) {
    const from = baseFromWord(pair[1]), to = baseFromWord(pair[2]);
    if (from && to && from !== to) {
      const tokens = q.match(/\b[0-9A-Fa-f]*\d[0-9A-Fa-f]*(?:\.[0-9A-Fa-f]+)?\b/g) ?? [];
      const raw = tokens.find((t) => parseNumber(t, from)) ?? (from === 16 ? (q.match(/\b[A-F]{1,8}\b/g) ?? [])[0] : undefined);
      if (raw) return { raw, from, to };
    }
  }
  return null;
}

// drops the instruction words that trail the expression ("... simplify", "... using a K-map")
const cleanExpr = (e: string) => e.trim().replace(/\s+(simplify|minimi[sz]e|reduce|using|find|draw|and\s+(?:simplify|minimi[sz]e|reduce|draw|find|show|give|write)|then|to|in|with|show|by|via)\b.*$/i, '').replace(/[.?;,]+$/, '').trim();

function expressionAfter(q: string): string | null {
  const eq = /(?:^|[\s,:])([A-Za-z])\s*(?:\(\s*[A-Za-z](?:\s*,\s*[A-Za-z])*\s*\))?\s*=\s*([^=\n]+?)\s*(?:[?.;]\s*$|$)/.exec(q);
  if (eq) return cleanExpr(eq[2]);
  const colon = /(?:simplify|minimi[sz]e|reduce|truth table (?:of|for)|boolean expression|expression)\s*:?\s*(.+)$/i.exec(q);
  return colon ? cleanExpr(colon[1]) : null;
}

/** Whole-question match only: anything left over means "not sure". */
function binaryArithmetic(q: string): SolveResult | null {
  const B = '([01]+(?:\\.[01]+)?)';
  const inf = new RegExp(`^(?:(?:what is|calculate|compute|evaluate|find)\\s+)?${B}\\s*([+*\\u00D7]|\\s-\\s|\\sx\\s)\\s*${B}\\s*(?:in\\s+)?binary\\s*[?.]?$`, 'i').exec(q);
  const word = new RegExp(`^(add|subtract|multiply)\\s+(?:the\\s+)?(?:binary\\s+(?:numbers?\\s+)?)?${B}\\s+(and|from|by)\\s+${B}(?:\\s+in\\s+binary)?\\s*[?.]?$`, 'i').exec(q);
  let a: string, b: string, op: string;
  if (inf) {
    a = inf[1]; b = inf[3];
    const o = inf[2].trim();
    op = o === '+' || o === '-' ? o : '*';
  } else if (word) {
    const w = word[1].toLowerCase();
    op = w === 'add' ? '+' : w === 'subtract' ? '-' : '*';
    const swap = w === 'subtract' && word[3].toLowerCase() === 'from';
    a = swap ? word[4] : word[2];
    b = swap ? word[2] : word[4];
  } else return null;
  if (a.length > 24 || b.length > 24) return null;
  const val = (s: string) => {
    const [i, f = ''] = s.split('.');
    return parseInt(i, 2) + (f ? parseInt(f, 2) / 2 ** f.length : 0);
  };
  const x = val(a), y = val(b);
  const r = op === '+' ? x + y : op === '-' ? x - y : x * y;
  const out = r.toString(2);
  const sym = op === '*' ? '\\times' : op;
  return result(out, [
    `Given: $${a}_2 ${sym} ${b}_2$.`,
    `In decimal this is $${x} ${sym} ${y} = ${r}$.`,
    `Converting back: $${r}_{10} = ${out}_2$.`,
  ], `${a}_2 ${sym} ${b}_2 = ${out}_2`, `The result is ${out} in binary, which is ${r} in decimal.`);
}

export function looksLikeDigital(q: string): boolean {
  if (CIRCUIT_WORDS.test(q)) return false;
  return /(\u03A3|sigma|minterm|maxterm|truth table|simplif|minimi[sz]e|boolean|karnaugh|k-map|sum of products|\bsop\b|\bpos\b|two'?s complement|gray code|\bbcd\b|convert|binary|hexadecimal|octal|\bhex\b|0x[0-9a-f]|0b[01])/i.test(q);
}

export function solveDigital(query: string): SolveResult | null {
  const q = query.trim();
  if (!looksLikeDigital(q) || q.length > 400) return null;
  try {
    // F(A,B,C) = sum m(1,3,5,7) + d(0)
    const sm = /\(?\s*([A-Za-z](?:\s*,\s*[A-Za-z])*)\s*\)?\s*=\s*(?:\u03A3|sigma|sum)\s*m?\s*\(\s*([\d,\s]+)\)(?:\s*\+\s*d\s*\(\s*([\d,\s]+)\))?/i.exec(q)
      ?? /(?:\u03A3|sigma)\s*m?\s*\(\s*([\d,\s]+)\)(?:\s*\+\s*d\s*\(\s*([\d,\s]+)\))?\s*(?:over|for|in|with)?\s*(?:variables\s*)?([A-Za-z](?:\s*,\s*[A-Za-z])*)?/i.exec(q);
    if (sm) {
      const vars = (sm[1] && /^[A-Za-z]/.test(sm[1]) ? sm[1] : sm[3] ?? '').split(/\s*,\s*/).filter(Boolean);
      const nums = (s?: string) => (s ?? '').split(/[,\s]+/).filter(Boolean).map(Number);
      const list = nums(/^[A-Za-z]/.test(sm[1] ?? '') ? sm[2] : sm[1]);
      const dc = nums(/^[A-Za-z]/.test(sm[1] ?? '') ? sm[3] : sm[2]);
      const names = vars.length ? vars : ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, Math.max(2, Math.ceil(Math.log2(Math.max(...list, ...dc, 1) + 1))));
      const r = mintermListResult(names, list, dc);
      if (r) return r;
    }
    if (/two'?s?\s*complement/i.test(q)) {
      const v = /([-\u2212]?\d+)/.exec(q.replace(/(\d+)[-\s]?bits?/i, ''));
      const b = /(\d+)[-\s]?bits?/i.exec(q);
      if (v && b) return twosComplementResult(Number(v[1].replace('\u2212', '-')), Number(b[1]));
    }
    if (/gray\s*code/i.test(q)) { const b = /\b([01]{2,24})\b/.exec(q); if (b) return grayResult(b[1]); }
    if (/\bbcd\b/i.test(q)) { const d = /\b(\d{1,12})\b/.exec(q); if (d) return bcdResult(d[1]); }
    // arithmetic is solved in full or declined, never read as a base conversion
    if (/binary/i.test(q) && /[\d.]\s*(?:[+*\u00D7]|\s-\s|\sx\s)\s*\d|^(?:add|subtract|multiply|divide)\b/i.test(q)) return binaryArithmetic(q);
    const conv = findConversion(q);
    if (conv) return convertResult(conv.raw, conv.from, conv.to);

    const expr = expressionAfter(q);
    if (expr && /[A-Za-z]/.test(expr) && /[+.'!~^*&\u00B7\u2295]|[A-Za-z]{2}/.test(expr)) {
      const label = (/(?:^|[\s,:])([A-Za-z])\s*(?:\([^)]*\))?\s*=/.exec(q)?.[1] ?? 'F').toUpperCase();
      const mode = /truth table/i.test(q) ? 'table' : /(minterm|maxterm|canonical)/i.test(q) && !/simplif|minimi/i.test(q) ? 'minterms' : 'simplify';
      return booleanResult(expr, mode, label);
    }
  } catch {
    return null;
  }
  return null;
}
