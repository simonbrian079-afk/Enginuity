// Clean copy / Word / PDF of a solution, built from the answer itself. No AI call, no app chrome.
import katex from 'katex';
import { buildDocx, type Block } from './docx';
import type { SolveResult } from './supabase';

export interface Figure { url: string; width: number; height: number }
interface Section { title: string; lines: string[] }

function sections(query: string, s: SolveResult): Section[] {
  const body = (r: SolveResult) => {
    const theory = r.circuit_type === 'AI Reasoning (theory)';
    const lines = [...(theory ? [r.answer] : []), ...(r.steps ?? [])];
    if (!lines.some((l) => l.includes('\\boxed')) && !theory && r.answer) lines.push(`Answer: ${r.answer}`);
    if (r.interpretation && !lines.includes(r.interpretation)) lines.push(r.interpretation);
    return lines.map((l) => l.replace(/\*\*/g, '').replace(/^#{1,6}\s*/gm, '').trim()).filter((l) => l && !/^Check\s*:/i.test(l));
  };
  if (s.items?.length) {
    return s.items.map((it) => ({ title: `Question ${it.label}: ${it.title}`, lines: it.solution ? body(it.solution) : ['Not solved.'] }));
  }
  return [{ title: query.replace(/^(?:📷|📄)\s*/u, ''), lines: body(s) }];
}

/** LaTeX to readable text: fractions, roots and symbols become ordinary characters. */
export function plainMath(text: string): string {
  let t = text.replace(/\\boxed\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g, '$1').replace(/\$\$?/g, '');
  for (let i = 0; i < 4; i++) {
    t = t.replace(/\\(?:text|mathrm|mathbf|operatorname|mathcal)\{([^{}]*)\}/g, '$1')
      .replace(/\\[dt]?frac\{((?:[^{}]|\{[^{}]*\})*)\}\{((?:[^{}]|\{[^{}]*\})*)\}/g, '($1)/($2)')
      .replace(/\\sqrt\{((?:[^{}]|\{[^{}]*\})*)\}/g, '√($1)');
  }
  t = t.replace(/\\begin\{[bp]matrix\}([\s\S]*?)\\end\{[bp]matrix\}/g, (_m, b) => `[${b.replace(/&/g, ' ').replace(/\\\\/g, '; ').trim()}]`);
  const sym: Record<string, string> = { times: '×', cdot: '·', pm: '±', approx: '≈', le: '≤', ge: '≥', ne: '≠', infty: '∞', pi: 'π', omega: 'ω', zeta: 'ζ', lambda: 'λ', theta: 'θ', phi: 'φ', mu: 'μ', tau: 'τ', Delta: 'Δ', Omega: 'Ω', alpha: 'α', beta: 'β', sigma: 'σ', rho: 'ρ', eta: 'η', int: '∫', sum: 'Σ', to: '→', Rightarrow: '⇒', circ: '°' };
  return t.replace(/\\([A-Za-z]+)/g, (_m, w) => sym[w] ?? (/^(left|right|displaystyle|quad|qquad)$/.test(w) ? ' ' : w))
    .replace(/\\%/g, '%').replace(/\\[,;: !]/g, ' ').replace(/\^\{([^{}]*)\}/g, '^$1').replace(/_\{([^{}]*)\}/g, '_$1')
    .replace(/[{}]/g, '').replace(/\^2(?!\d)/g, '²').replace(/\^3(?!\d)/g, '³').replace(/[ \t]{2,}/g, ' ').trim();
}

export function answerText(query: string, s: SolveResult): string {
  return sections(query, s).map((sec) => [sec.title, ...sec.lines.map(plainMath)].join('\n\n')).join('\n\n\n');
}

export function answerDocx(query: string, s: SolveResult, figures: Figure[] = []): Uint8Array {
  const blocks: Block[] = [];
  for (const sec of sections(query, s)) {
    blocks.push({ type: 'heading', text: sec.title });
    for (const line of sec.lines) blocks.push({ type: /^\$\$[\s\S]*\$\$$/.test(line) ? 'centre' : 'text', text: plainMath(line) });
  }
  for (const f of figures) {
    const data = Uint8Array.from(atob(f.url.split(',')[1]), (c) => c.charCodeAt(0));
    blocks.push({ type: 'image', data, ext: 'png', width: f.width, height: f.height, caption: 'Diagram' });
  }
  return buildDocx(blocks);
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const html = (line: string) => line.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/).map((part) => {
  if (!part.startsWith('$')) return esc(part);
  const display = part.startsWith('$$');
  return katex.renderToString(part.slice(display ? 2 : 1, display ? -2 : -1), { displayMode: display, throwOnError: false });
}).join('');

/** Opens the print dialog on a clean white page holding only the question, working and diagrams. */
export function printAnswer(query: string, s: SolveResult, figures: Figure[] = []): void {
  const sheet = document.createElement('div');
  sheet.id = 'eng-print';
  sheet.innerHTML = sections(query, s).map((sec) => `<h2>${esc(sec.title)}</h2>${sec.lines.map((l) => `<div class="p">${html(l)}</div>`).join('')}`).join('')
    + figures.map((f) => `<img src="${f.url}" alt="Diagram">`).join('');
  document.body.appendChild(sheet);
  document.body.classList.add('eng-printing');
  window.addEventListener('afterprint', () => { sheet.remove(); document.body.classList.remove('eng-printing'); }, { once: true });
  window.print();
}
