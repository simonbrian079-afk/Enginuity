
  export function mathToLatex(text: string): string {
  let s = String(text ?? '').trim();

  // Strip markdown/code wrappers that occasionally come from solver/AI output.
  s = s.replace(/^```(?:math|latex)?\s*/i, '').replace(/\s*```$/i, '').trim();
  s = s.replace(/^\$\$([\s\S]*)\$\$$/, '$1').replace(/^\$([^$]*)\$$/, '$1').trim();
  s = s.replace(/\*\*/g, '');

  // Normalize Unicode operators/symbols.
  s = s
    .replace(/−/g, '-')
    .replace(/×/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/±/g, '\\pm ')
    .replace(/∓/g, '\\mp ')
    .replace(/√/g, '\\sqrt')
    .replace(/∞/g, '\\infty')
    .replace(/π/g, '\\pi')
    .replace(/λ/g, '\\lambda ')
    .replace(/ω/g, '\\omega ')
    .replace(/μ/g, '\\mu ')
    .replace(/τ/g, '\\tau ')
    .replace(/≤/g, '\\le ')
    .replace(/≥/g, '\\ge ')
    .replace(/≠/g, '\\ne ');

  // Normalize malformed matrix row breaks from generated strings.
  s = s.replace(/\\{3,}/g, '\\\\');

  // Derivative notation.
  s = s
    .replace(/\bd²y\/dx²\b/g, '\\frac{d^2y}{dx^2}')
    .replace(/\bd2y\/dx2\b/gi, '\\frac{d^2y}{dx^2}')
    .replace(/\bdy\/dx\b/g, '\\frac{dy}{dx}')
    .replace(/\bdy\/dt\b/g, '\\frac{dy}{dt}');

  // Common subscripts/superscripts.
  const sub: Record<string, string> = {'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9'};
  s = s.replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, m => `_${[...m].map(c => sub[c]).join('')}`);
  const sup: Record<string, string> = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-','⁽':'(','⁾':')'};
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾]+/g, m => `^{${[...m].map(c => sup[c]).join('')}}`);

  // Protect genuine LaTeX commands while normalizing plain-text powers.
  s = s.replace(/([A-Za-z0-9_}]+)\^\(([^()]*)\)/g, (_, b, e) => `${b}^{${e}}`);
  s = s.replace(/([A-Za-z0-9_}]+)\^(-?\d+(?:\.\d+)?)/g, (_, b, e) => `${b}^{${e}}`);
  s = s.replace(/sqrt\(([^()]*)\)/gi, (_, v) => `\\sqrt{${v}}`);

  // Turn common slash fractions into real fractions. Existing \\frac is preserved.
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, '\\frac{$1}{$2}');
    s = s.replace(/\[([^\[\]]+)\]\s*\/\s*\[([^\[\]]+)\]/g, '\\frac{$1}{$2}');
    s = s.replace(/(^|[^\\\w])([+-]?[A-Za-z0-9_{}.^+-]+)\s*\/\s*\(([^()]+)\)/g, '$1\\frac{$2}{$3}');
    s = s.replace(/(^|[^\\\w])([+-]?[A-Za-z0-9_{}.^+-]+)\s*\/\s*([A-Za-z0-9_{}.^+-]+)/g, '$1\\frac{$2}{$3}');
  }

  // Conventional function names.
  s = s.replace(/(?<!\\)\b(sin|cos|tan|ln|log|exp)\s*\(/g, '\\$1(');
  s = s.replace(/\bC([12])\b/g, 'C_$1');

  // Make multiplication visually explicit where a power is followed by a function.
  s = s.replace(/([A-Za-z])\^\{(-?\d+(?:\.\d+)?)\}\s*(?=\\(?:sin|cos|tan|log|ln|exp)\b)/g, '$1^{$2}\\,');

  return s;
}

export function isMathStep(text: string): boolean {
  const t = text.trim();
  return !!t && (
    /\\(?:begin|end|frac|boxed|lambda|mu|pi|omega|tau|mathcal|sqrt|sin|cos|tan|int|sum|infty|times|cdot)\b/.test(t) ||
    /[=∫∑^]|\b(?:det|trace|eigenvalues?|characteristic equation|Laplace|Fourier)\b/i.test(t) ||
    /\b(?:dy\/dx|dy\/dt|y['′]{1,2})\b/.test(t)
  );
}