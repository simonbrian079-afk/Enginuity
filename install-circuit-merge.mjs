// Enginuity: merge the picture reader into Circuit Studio and free up the Circuit Analysis tab.
// Run from the project root:  node install-circuit-merge.mjs
// Safe to run twice. Commit to git first so you can see exactly what changed.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const P = (...a) => path.join(root, ...a);
if (!fs.existsSync(P('src', 'pages'))) {
  console.error('Run this from the project root (the folder that contains src).');
  process.exit(1);
}
const say = (tag, msg) => console.log(`  [${tag}] ${msg}`);

const patchFile = (label, file, patches) => {
  console.log(`\n${label}`);
  if (!fs.existsSync(file)) { say('missing', path.relative(root, file)); return; }
  let text = fs.readFileSync(file, 'utf8');
  const before = text;
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const fit = (s) => s.replace(/\r?\n/g, nl);
  for (const [name, find, repl] of patches) {
    const f = fit(find), r = fit(repl);
    if (text.includes(r)) say('already', name);
    else if (text.includes(f)) { text = text.split(f).join(r); say('applied', name); }
    else say('NOT FOUND', name);
  }
  if (text !== before) fs.writeFileSync(file, text, 'utf8');
};

// ------------------------------------------------------------ 1. reading -> editor layout
patchFile('Picture reader: circuitImage.ts', P('src', 'lib', 'circuitImage.ts'), [
  ['part and wire types',
`import { OHM, fmtSI } from './labSolver';`,
`import { OHM, fmtSI } from './labSolver';
import type { Part, Wire } from './labSolver';`],
  ['reading to editor layout',
`export function describeTarget(t: any): string {`,
`/**
 * Turns a confirmed reading into parts and wires for Circuit Studio.
 * Parts are laid out on a tidy grid; every terminal of a node is wired back to that node's first terminal,
 * and the ground node gets a ground symbol. The wiring is exact; the layout is only a starting point to drag around.
 */
export function readingToStudioDoc(r: CircuitReading): { parts: Part[]; wires: Wire[] } {
  const COLS = 6;
  const DX = 6;
  const X0 = 7;
  const Y0 = 7;
  const DY = r.elements.length > 18 ? 4 : 6;
  const parts: Part[] = [];
  const wires: Wire[] = [];
  const ends = new Map<string, string[]>();
  const join = (node: string, terminal: string) => {
    const list = ends.get(node);
    if (list) list.push(terminal); else ends.set(node, [terminal]);
  };

  r.elements.forEach((e, i) => {
    parts.push({
      id: e.id, kind: e.type, name: e.id,
      x: X0 + (i % COLS) * DX, y: Y0 + Math.floor(i / COLS) * DY, rot: 1, value: e.value,
      ...(e.type === 'R' ? {} : { src: 'dc' as const }),
    } as Part);
    join(e.n1, e.id + '.a');
    join(e.n2, e.id + '.b');
  });

  const ground = ends.has(r.ground) ? r.ground : (ends.keys().next().value as string | undefined);
  if (ground !== undefined) {
    parts.push({ id: 'G1', kind: 'GND', name: 'GND', x: 4, y: 24, rot: 0, value: 0 } as Part);
    for (const t of ends.get(ground) ?? []) wires.push({ id: t + '~G1.a', a: t, b: 'G1.a' });
  }
  for (const [node, list] of ends) {
    if (node === ground) continue;
    for (let k = 1; k < list.length; k++) wires.push({ id: list[0] + '~' + list[k], a: list[0], b: list[k] });
  }
  return { parts, wires };
}

export function describeTarget(t: any): string {`],
]);

// ------------------------------------------------------------ 2. picture dialog gets an "Open in editor" button
patchFile('Picture dialog: ImageAnalyzer.tsx', P('src', 'components', 'ImageAnalyzer.tsx'), [
  ['edit callback prop',
`  onCancel: () => void;
}`,
`  onCancel: () => void;
  /** When given, a second button loads the confirmed reading into an editor instead of sending it to the solver */
  onEdit?: (reading: CircuitReading) => void;
}`],
  ['edit callback argument',
`export default function ImageAnalyzer({ image, onSolved, onFallback, onCancel }: Props) {`,
`export default function ImageAnalyzer({ image, onSolved, onFallback, onCancel, onEdit }: Props) {`],
  ['open in editor button',
`                    Solve this circuit
                  </button>`,
`                    Solve this circuit
                  </button>
                  {onEdit && (
                    <button
                      type="button"
                      onClick={() => { if (reading && !blocked) onEdit({ ...reading, elements: els }); }}
                      disabled={blocked || !els.length}
                      className={'rounded-xl border px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ' + line + ' ' + (isDark ? 'text-slate-200 hover:bg-white/5' : 'text-slate-700 hover:bg-slate-50')}
                    >
                      Open in editor
                    </button>
                  )}`],
]);

// ------------------------------------------------------------ 3. Circuit Studio
patchFile('Circuit Studio', P('src', 'components', 'lab', 'CircuitStudio.tsx'), [
  ['icon import',
`import { RotateCcw, Trash2 } from 'lucide-react';`,
`import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react';`],
  ['picture imports',
`import { useTheme } from '../../lib/theme';`,
`import { useTheme } from '../../lib/theme';
import ImageAnalyzer from '../ImageAnalyzer';
import { readingToStudioDoc, type CircuitReading } from '../../lib/circuitImage';
import { runImagePipeline, type PipelineResult } from '../../lib/pipeline';
import { saveHistory } from '../../lib/supabase';`],
  ['onSolve prop',
`export function CircuitStudio() {`,
`export function CircuitStudio({ onSolve }: { onSolve?: (query: string, result: PipelineResult) => void } = {}) {`],
  ['picture state',
`  const svgRef = useRef<SVGSVGElement>(null);`,
`  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [picture, setPicture] = useState<File | null>(null);
  const [pictureMsg, setPictureMsg] = useState('');
  const [pictureBusy, setPictureBusy] = useState(false);`],
  ['picture handlers',
`  // ----- pointer handling`,
`  // ----- circuit pictures
  const choosePicture = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setPictureMsg('Choose an image file (PNG or JPG).'); return; }
    setPictureMsg('');
    setPicture(file);
  };
  // the reading was confirmed: build it in the editor, ready for DC, AC, frequency and transient analysis
  const openReading = (reading: CircuitReading) => {
    apply(() => readingToStudioDoc(reading));
    setSetting({ analysis: 'dc' });
    setSel(null);
    setWireFrom(null);
    setTool('select');
    setPicture(null);
    setPictureMsg('Loaded from the picture. Drag the parts to tidy the layout; the connections are exactly as read.');
  };
  // the reading was confirmed and solved exactly: the full working opens in the solution workspace
  const pictureSolved = (query: string, result: PipelineResult) => {
    void saveHistory({ query, result: result.solution });
    setPicture(null);
    setPictureMsg('');
    onSolve?.(query, result);
  };
  // capacitors, inductors, AC and other parts the exact reader does not cover go to the general solver
  const pictureFallback = async (why: string) => {
    const file = picture;
    setPicture(null);
    if (!file) return;
    if (!onSolve) { setPictureMsg(why); return; }
    setPictureMsg(why + ' Using the general solver instead.');
    setPictureBusy(true);
    try {
      const { query, result } = await runImagePipeline(file);
      void saveHistory({ query, result: result.solution });
      setPictureMsg('');
      onSolve(query, result);
    } catch (err) {
      setPictureMsg(err instanceof Error && err.message ? err.message : 'That image could not be read. Try a clearer, straight-on photo.');
    } finally {
      setPictureBusy(false);
    }
  };

  // ----- pointer handling`],
  ['picture button',
`        <div className="cs-actions">`,
`        <div className="cs-actions">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { choosePicture(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="cs-btn" onClick={() => fileRef.current?.click()} disabled={pictureBusy} title="Read a circuit from a photo or screenshot"><ImagePlus size={14} />From picture</button>`],
  ['picture dialog and message',
`      <div className="cs-main">`,
`      {pictureMsg && <p className="cs-note" role="status">{pictureMsg}</p>}
      {picture && (
        <ImageAnalyzer image={picture} onSolved={pictureSolved} onFallback={pictureFallback} onEdit={openReading} onCancel={() => setPicture(null)} />
      )}

      <div className="cs-main">`],
]);

// ------------------------------------------------------------ 4. Engineering Lab passes the solver hand-off down
patchFile('Engineering Lab page', P('src', 'pages', 'EngineeringLab.tsx'), [
  ['pipeline type import',
`import { CircuitStudio } from '../components/lab/CircuitStudio';`,
`import { CircuitStudio } from '../components/lab/CircuitStudio';
import type { PipelineResult } from '../lib/pipeline';`],
  ['view takes onSolve',
`const view = (id: LabTab) =>
  id === 'circuit' ? <CircuitStudio /> :`,
`type LabProps = { onSolve?: (query: string, result: PipelineResult) => void };

const view = (id: LabTab, onSolve?: LabProps['onSolve']) =>
  id === 'circuit' ? <CircuitStudio onSolve={onSolve} /> :`],
  ['page takes onSolve',
`export default function EngineeringLab() {`,
`export default function EngineeringLab({ onSolve }: LabProps = {}) {`],
  ['render passes onSolve',
`{view(tab.id)}`,
`{view(tab.id, onSolve)}`],
]);

// ------------------------------------------------------------ 5. App hands the workspace to the Lab
patchFile('App', P('src', 'App.tsx'), [
  ['lab can open the solution workspace',
`lab: <EngineeringLab />,`,
`lab: <EngineeringLab onSolve={handleSolve} />,`],
]);

// ------------------------------------------------------------ 6. Circuit Analysis tab: cleared, ready for its new function
console.log('\nCircuit Analysis tab');
const caFile = P('src', 'pages', 'CircuitAnalysis.tsx');
const caText = `import { motion } from 'framer-motion';
import { useTheme } from '../lib/theme';
import type { PipelineResult } from '../lib/pipeline';

interface Props {
  onSolve: (query: string, result: PipelineResult) => void;
}

// The picture reader moved into Engineering Lab > Circuit Studio ("From picture").
// This tab is free for its next function; \`onSolve\` stays in the props so it can hand results to the solution workspace.
export default function CircuitAnalysis(_props: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-8"
      style={{ maxWidth: '860px', margin: '0 auto', fontFamily: "'Geist', 'Inter', system-ui, sans-serif" }}
    >
      <h2 className={\`text-2xl font-semibold tracking-tight \${isDark ? 'text-slate-100' : 'text-slate-900'}\`}>Circuit analysis</h2>
      <p className={\`mt-2 max-w-2xl text-sm leading-6 \${isDark ? 'text-slate-400' : 'text-slate-600'}\`}>
        Reading a circuit from a picture now lives in Engineering Lab, under Circuit Studio, where you can edit the circuit and run DC, AC, frequency and transient analysis on it.
      </p>
    </motion.div>
  );
}
`;
const prevCa = fs.existsSync(caFile) ? fs.readFileSync(caFile, 'utf8') : null;
if (prevCa === caText) say('already', 'src/pages/CircuitAnalysis.tsx');
else {
  fs.writeFileSync(caFile, caText, 'utf8');
  say('written', 'src/pages/CircuitAnalysis.tsx (upload UI removed, tab left clear)');
}

console.log('\nDone. Restart the dev server (Ctrl+C, then npm run dev) and hard-refresh (Ctrl+Shift+R).');
console.log('Do not re-run install-lab-v2.mjs: it would put the old Circuit Analysis page back.\n');
