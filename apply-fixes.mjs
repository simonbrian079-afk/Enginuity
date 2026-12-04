// Run from the project root:  node apply-fixes.mjs
// Edits the real files in place (UTF-8 safe), keeps a copy as <file>.before-fixes,
// and reports every edit as ok / already applied / NOT FOUND. A file is only written
// when all of its edits can be applied, so nothing is ever left half-patched.

import fs from 'node:fs';

const eolOf = (s) => (s.includes('\r\n') ? '\r\n' : '\n');

const edits = [
  // ---- src/lib/pipeline.ts ----
  {
    file: 'src/lib/pipeline.ts',
    name: 'Raise the question cap from 12 to 60',
    done: 'const MAX_QUESTIONS = 60;',
    find: 'const MAX_QUESTIONS = 12;',
    to: () => 'const MAX_QUESTIONS = 60;',
  },
  {
    file: 'src/lib/pipeline.ts',
    name: 'Recognise "Briefly define..." as a theory question',
    done: 'briefly|concisely',
    find: String.raw`/^\s*(what|why|how|`,
    to: () => String.raw`/^\s*(?:briefly|concisely|clearly|in\s+brief|please)?[\s,]*(what|why|how|`,
  },
  {
    file: 'src/lib/pipeline.ts',
    name: 'Retry a question once when the AI was busy',
    done: 'const opts: TextPipelineOptions',
    find: /out = await runTextPipeline\(text, \{[\s\S]*?noSplit: true,\s*\}\);/,
    to: (src) => {
      const n = eolOf(src);
      const pad = '      ';
      return [
        'const opts: TextPipelineOptions = {',
        pad + "  hint: theory ? 'theory' : 'problem',",
        pad + '  hard: PAPER_HARD.test(q.text),',
        pad + "  skipLocal: q.kind !== 'circuit',",
        pad + '  noSplit: true,',
        pad + '};',
        pad + 'out = await runTextPipeline(text, opts);',
        pad + "if (out.solution.circuit_type === 'AI Reasoning (unavailable)') {",
        pad + '  await new Promise((r) => setTimeout(r, 6000));',
        pad + '  out = await runTextPipeline(text, opts);',
        pad + '}',
      ].join(n);
    },
  },

  // ---- supabase/functions/ask/index.ts ----
  {
    file: 'supabase/functions/ask/index.ts',
    name: 'Give question extraction room for a long paper',
    done: "hard || mode === 'extract' ? 16384 : 8192",
    find: 'maxOutputTokens: hard ? 16384 : 8192',
    to: () => "maxOutputTokens: hard || mode === 'extract' ? 16384 : 8192",
  },
  {
    file: 'supabase/functions/ask/index.ts',
    name: 'Tell the model never to box a sentence',
    done: 'Never put a sentence of words inside',
    find: String.raw`- Put each final answer on its own line as $$\\boxed{...}$$.`,
    to: (src) =>
      String.raw`- Put each final answer on its own line as $$\\boxed{...}$$.` +
      eolOf(src) +
      String.raw`- Box only a number, an expression or a symbolic result. Never put a sentence of words inside \\boxed.`,
  },

  // ---- src/components/SolutionWorkspace.tsx ----
  {
    file: 'src/components/SolutionWorkspace.tsx',
    name: 'Show a boxed sentence as normal wrapped text',
    done: 'const prose = math.match',
    find: /if \(boxed\) \{(\s*)\/\/ A final answer: larger, on its own line, with no box around it/,
    to: (_src, m) => {
      const ind = m[1];
      return (
        'if (boxed) {' +
        ind + String.raw`const prose = math.match(/^\s*\\text\{([^{}]*)\}\s*$/);` +
        ind + 'if (prose) {' +
        ind + '  return <div key={i} className={`${gap} text-base leading-8 ${ink}`}>{prose[1]}</div>;' +
        ind + '}' +
        ind + '// A final answer: larger, on its own line, with no box around it'
      );
    },
  },

  // ---- src/components/lab/AdvancedLab.tsx ----
  {
    file: 'src/components/lab/AdvancedLab.tsx',
    name: 'Import the live circuit schematic',
    done: "import { CircuitSchematic } from './CircuitSchematic';",
    find: "import { LogicCircuitBuilder } from './LogicCircuitBuilder';",
    to: (src) =>
      "import { LogicCircuitBuilder } from './LogicCircuitBuilder';" +
      eolOf(src) +
      "import { CircuitSchematic } from './CircuitSchematic';",
  },
  {
    file: 'src/components/lab/AdvancedLab.tsx',
    name: 'Show the schematic (driven by the sliders) instead of the decorative editor',
    done: '<CircuitSchematic kind=',
    find: '<CircuitEditor dark={dark} initialKind={module} />',
    to: () =>
      "{['rc', 'rl', 'rlc', 'sallen-key', 'rectifier'].includes(module) ? <CircuitSchematic kind={module as 'rc' | 'rl' | 'rlc' | 'sallen-key' | 'rectifier'} dark={dark} resistance={resistance} capacitance={capacitance} inductance={inductance} gain={amplifierGain} frequency={frequency} /> : <CircuitEditor dark={dark} initialKind={module} />}",
  },
  {
    file: 'src/components/lab/AdvancedLab.tsx',
    name: 'Hide the report block on the logic builder (it exported the wrong gate)',
    done: "module !== 'overview' && module !== 'logic' && <>",
    find: "{module !== 'overview' && <>",
    to: () => "{module !== 'overview' && module !== 'logic' && <>",
  },
];

function apply(src, e) {
  if (src.includes(e.done)) return { status: 'already applied' };

  if (typeof e.find === 'string') {
    const first = src.indexOf(e.find);
    if (first < 0) return { status: 'NOT FOUND' };
    if (src.indexOf(e.find, first + e.find.length) >= 0) return { status: 'MATCHED MORE THAN ONCE' };
    return { status: 'ok', text: src.slice(0, first) + e.to(src) + src.slice(first + e.find.length) };
  }

  const flags = e.find.flags.includes('g') ? e.find.flags : e.find.flags + 'g';
  const matches = [...src.matchAll(new RegExp(e.find.source, flags))];
  if (!matches.length) return { status: 'NOT FOUND' };
  if (matches.length > 1) return { status: 'MATCHED MORE THAN ONCE' };
  const m = matches[0];
  return { status: 'ok', text: src.slice(0, m.index) + e.to(src, m) + src.slice(m.index + m[0].length) };
}

const files = [...new Set(edits.map((e) => e.file))];
let problems = 0;

for (const file of files) {
  console.log('\n' + file);
  if (!fs.existsSync(file)) {
    console.log('  FILE NOT FOUND (run this from the project root)');
    problems++;
    continue;
  }

  let text = fs.readFileSync(file, 'utf8');
  const original = text;
  let ok = true;

  for (const e of edits.filter((x) => x.file === file)) {
    const result = apply(text, e);
    console.log(`  [${result.status}] ${e.name}`);
    if (result.status === 'ok') text = result.text;
    else if (result.status !== 'already applied') ok = false;
  }

  if (!ok) {
    console.log('  -> nothing written for this file');
    problems++;
  } else if (text !== original) {
    if (!fs.existsSync(file + '.before-fixes')) fs.writeFileSync(file + '.before-fixes', original, 'utf8');
    fs.writeFileSync(file, text, 'utf8');
    console.log('  -> saved (original kept as ' + file + '.before-fixes)');
  } else {
    console.log('  -> no changes needed');
  }
}

console.log(problems ? `\n${problems} file(s) need attention. Paste the lines above back to Claude.` : '\nAll edits applied.');