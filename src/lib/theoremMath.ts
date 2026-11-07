// src/lib/theoremMath.ts
//
// Turns one line of the theorem working ("Req1 = (R1 × R2) / (R1 + R2) = 3 Ω") into LaTeX.
// It only has to understand what theorems.ts writes: names with subscripts, numbers with units,
// brackets, + - × / ^ and =. Everything else passes through unchanged.

const UPRIGHT_SUB = new Set(['th', 'eq', 'max', 'min', 'test', 'oc', 'sc', 'total', 'out', 'in']);

// th, eq, max... stay upright; letters and numbers such as n2, R2 or ab keep their usual look
function sub(s: string): string {
  const m = s.match(/^([a-z]+)(\d*)$/);
  return m && UPRIGHT_SUB.has(m[1]) ? `\\mathrm{${m[1]}}${m[2]}` : s;
}

// V_n2 -> V_{n2}    Rth -> R_{\mathrm{th}}    Req1 -> R_{\mathrm{eq}1}    R1 -> R_{1}
function ident(id: string): string {
  const u = id.indexOf('_');
  if (u > 0) {
    const base = id.slice(0, u);
    return `${base.length === 1 ? base : `\\mathit{${base}}`}_{${sub(id.slice(u + 1))}}`;
  }
  return id.length === 1 ? id : `${id[0]}_{${sub(id.slice(1))}}`;
}

const TOKEN =
  /(\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?:\s*([kMGmµnp]?)(Ω|V|A|W)(?![A-Za-z0-9_]))?|([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)?)|\^(\d+)|([\s\S])/gu;

export function equationToLatex(line: string): string {
  let out = '';
  for (const m of line.matchAll(TOKEN)) {
    if (m[1] !== undefined) {
      out += m[1];
      if (m[3]) {
        const prefix = m[2] === 'µ' ? '\\mu ' : m[2];
        out += `\\,\\mathrm{${prefix}${m[3] === 'Ω' ? '\\Omega ' : m[3]}}`;
      }
    } else if (m[4] !== undefined) {
      out += ident(m[4]);
    } else if (m[5] !== undefined) {
      out += `^{${m[5]}}`;
    } else {
      const c = m[6];
      out += c === '×' ? '\\times ' : c === '·' ? '\\cdot ' : c === '−' ? '-' : c === 'Ω' ? '\\Omega ' : c === 'µ' ? '\\mu ' : c;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}