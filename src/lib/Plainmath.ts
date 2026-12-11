// src/lib/plainMath.ts
//
// Turns the plain-text maths that solvers write ("V_R1 = I × R1 = 0.002 × 2000 = 4 V")
// into LaTeX that KaTeX can typeset, so it reads like a textbook instead of code.

const SUB_DIGITS: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
};
const SUP_CHARS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-',
};

const UNITS = [
  'kΩ', 'MΩ', 'mΩ', 'Ω', 'kV', 'mV', 'µV', 'V', 'mA', 'µA', 'A', 'kW', 'mW', 'MW', 'W',
  'µF', 'uF', 'nF', 'pF', 'mF', 'F', 'mH', 'µH', 'uH', 'H', 'kHz', 'MHz', 'GHz', 'Hz',
  'ms', 'µs', 'ns', 's', 'J', 'VAR', 'VA', '°C', '%',
].sort((a, b) => b.length - a.length);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT_ALT = UNITS.map(escapeRe).join('|');

const GREEK: Record<string, string> = {
  τ: '\\tau ', ω: '\\omega ', θ: '\\theta ', φ: '\\varphi ', α: '\\alpha ', β: '\\beta ', γ: '\\gamma ',
  δ: '\\delta ', π: '\\pi ', μ: '\\mu ', λ: '\\lambda ', σ: '\\sigma ', Δ: '\\Delta ', Ω: '\\Omega ',
  Σ: '\\sum ', '∫': '\\int ', '∞': '\\infty ',
};

// "kΩ" -> \mathrm{k}\Omega, "µF" -> \mu\mathrm{F}
function unitTex(unit: string): string {
  let out = '';
  for (const m of unit.matchAll(/[A-Za-z]+|./gu)) {
    const t = m[0];
    if (t === 'Ω') out += '\\Omega ';
    else if (t === 'µ') out += '\\mu ';
    else if (t === '°') out += '^{\\circ}';
    else if (t === '%') out += '\\%';
    else if (/^[A-Za-z]+$/.test(t)) out += `\\mathrm{${t}}`;
    else out += t;
  }
  return out;
}

const TOKEN = String.raw`[A-Za-z0-9_.]+(?:\^\{[^{}]*\})?`;
const UNIT_AFTER_NUMBER = new RegExp(
  String.raw`(\d(?:[\d.,]*\d)?(?:[eE][+-]?\d+)?)\s*(${UNIT_ALT})(?![A-Za-z0-9_])`,
  'g'
);

/** Plain-text maths on one line -> LaTeX. */
export function plainToLatex(input: string): string {
  let s = input.trim();

  s = s.replace(/[−–—]/g, '-');
  s = s.replace(/[₀-₉]+/g, (m) => '_{' + [...m].map((c) => SUB_DIGITS[c]).join('') + '}');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^{' + [...m].map((c) => SUP_CHARS[c]).join('') + '}');
  s = s.replace(/\^\(([^()]*)\)/g, '^{$1}').replace(/\^(-?[A-Za-z0-9.]+)/g, '^{$1}');

  // a / b between simple tokens becomes a fraction
  s = s.replace(new RegExp(`(${TOKEN})\\s*\\/\\s*(${TOKEN})`, 'g'), '\\frac{$1}{$2}');

  // R1 -> R_{1}, then V_R1 -> V_{R1} and R_total -> R_{\mathrm{total}}
  s = s.replace(/(?<![A-Za-z0-9_\\])([A-Za-z])(\d+)(?![A-Za-z0-9_])/g, '$1_{$2}');
  s = s.replace(/([A-Za-z])_([A-Za-z0-9]+)(?![A-Za-z0-9_])/g, (_m, a: string, b: string) =>
    /^[A-Za-z]{2,}$/.test(b) ? `${a}_{\\mathrm{${b}}}` : `${a}_{${b}}`
  );

  // numbers followed by units: 6000 Ω -> 6000\,\Omega
  s = s.replace(UNIT_AFTER_NUMBER, (_m, num: string, unit: string) => `${num}\\,${unitTex(unit)}`);

  // symbols and operators
  s = s
    .replace(/√\(([^()]*)\)/g, '\\sqrt{$1}')
    .replace(/√\s*([A-Za-z0-9.]+)/g, '\\sqrt{$1}')
    .replace(/×/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/·/g, '\\cdot ')
    .replace(/\*/g, '\\cdot ')
    .replace(/≈/g, '\\approx ')
    .replace(/≠|!=/g, '\\neq ')
    .replace(/≤|<=/g, '\\leq ')
    .replace(/≥|>=/g, '\\geq ')
    .replace(/±/g, '\\pm ')
    .replace(/→|->/g, '\\to ')
    .replace(/[τωθφαβγδπμλσΔΩΣ∫∞]/g, (c) => GREEK[c] ?? c)
    .replace(/\b(sin|cos|tan|ln|log|exp|lim|max|min|arg)\b(?=\s*[(\\])/g, '\\$1')
    .replace(/(?<!\\)%/g, '\\%')
    .replace(/&/g, '\\&')
    .replace(/#/g, '\\#');

  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Is this line an equation (as opposed to a sentence that happens to contain "=")?
 * Subscripted names (V_R1) and function names do not count as words.
 */
export function looksLikeEquation(line: string): boolean {
  if (!line.includes('=')) return false;
  const stripped = line.replace(/[A-Za-z]\w*_\w+/g, 'X');
  const words = stripped.match(/[A-Za-z']{3,}/g) ?? [];
  const allowed = new Set(['sin', 'cos', 'tan', 'exp', 'ln', 'log', 'sqrt', 'max', 'min', 'lim', 'arg']);
  return words.filter((w) => !allowed.has(w.toLowerCase())).length === 0;
}

const OPERAND = String.raw`\(?[A-Za-z0-9._]+[²³]?\)?[²³]?(?:\s*(?:${UNIT_ALT})(?![A-Za-z0-9_]))?`;
const FORMULA_FRAGMENT = new RegExp(
  String.raw`(?<![A-Za-z0-9_$])([A-Za-zτωθφαβγδπμλσΔ][₀-₉]*(?:_[A-Za-z0-9]+)?[²³]?(?:\s*(?:=|×|÷|\*|\/|\+)\s*${OPERAND})+)(?![A-Za-z0-9_$])`,
  'g'
);

/** In a sentence, typeset the formula fragments ("P = V × I") and leave the words alone. */
export function inlineFormulas(text: string): string {
  if (text.includes('$')) return text; // already typeset
  return text.replace(FORMULA_FRAGMENT, (frag: string) => {
    const trail = frag.match(/[.,;:]+$/)?.[0] ?? '';
    const core = trail ? frag.slice(0, -trail.length) : frag;
    return `$${plainToLatex(core)}$${trail}`;
  });
}

export interface ResultItem {
  label: string; // LaTeX
  value: string; // LaTeX
}

/**
 * "R_total = 6000 Ω | I = 0.002 A | ..." -> a list of results, or null if the text is not in that shape.
 * Also accepts "x = 2, y = 1".
 */
export function parseResults(answer: string): ResultItem[] | null {
  const text = answer.trim();
  if (!text) return null;

  let pieces = text.split(/\s*\|\s*/).filter(Boolean);
  if (pieces.length === 1 && text.includes(',')) {
    const byComma = text.split(/,\s*(?=[A-Za-zτωθφαβγδπμλσΔ][^,=]*=)/);
    if (byComma.length > 1) pieces = byComma;
  }

  const items: ResultItem[] = [];
  for (const piece of pieces) {
    if ((piece.match(/=/g) ?? []).length !== 1) return null;
    const [left, right] = piece.split('=').map((p) => p.trim());
    if (!left || !right || left.split(/\s+/).length > 3) return null;
    items.push({ label: plainToLatex(left), value: plainToLatex(right) });
  }
  return items.length ? items : null;
}