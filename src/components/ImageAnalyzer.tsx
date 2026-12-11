import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useTheme } from '../lib/theme';
import { prepareImage } from '../lib/Attachments';
import { describeTarget, readCircuitImage, solveReading, unitOfElement, type CircuitReading, type ReadElement } from '../lib/circuitImage';
import { ladderSvg } from '../lib/theoremDiagram';
import type { Element } from '../lib/Theorems';
import { fmtSI, parseSI } from '../lib/labSolver';
import type { PipelineResult } from '../lib/pipeline';

interface Props {
  image: File;
  onSolved: (query: string, result: PipelineResult) => void;
  /** The circuit has parts the exact solver does not cover (capacitors, AC...), or could not be read as a netlist */
  onFallback: (why: string) => void;
  onCancel: () => void;
  /** When given, a second button loads the confirmed reading into an editor instead of sending it to the solver */
  onEdit?: (reading: CircuitReading) => void;
}

const KIND = { R: 'Resistor', V: 'Voltage source', I: 'Current source' } as const;
const toElement = (e: ReadElement) => ({ type: e.type, id: e.id, a: e.n1, b: e.n2, value: e.value }) as unknown as Element;

function ValueCell({ el, onChange, isDark }: { el: ReadElement; onChange: (v: number) => void; isDark: boolean }) {
  const unit = unitOfElement(el.type);
  const [text, setText] = useState(fmtSI(el.value, unit));
  const [bad, setBad] = useState(false);
  const commit = () => {
    const v = parseSI(text);
    if (v === null || (el.type === 'R' && v <= 0)) { setBad(true); return; }
    setBad(false);
    if (v !== el.value) onChange(v);
    setText(fmtSI(v, unit));
  };
  return (
    <input
      value={text}
      aria-label={`Value of ${el.id}`}
      aria-invalid={bad}
      spellCheck={false}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className={`w-28 rounded-lg border px-2.5 py-1.5 text-sm outline-none ${bad ? 'border-rose-400' : isDark ? 'border-white/10 focus:border-amber-300' : 'border-slate-300 focus:border-amber-500'} ${isDark ? 'bg-black/30 text-slate-100' : 'bg-white text-slate-900'}`}
      style={{ fontFamily: "'Geist Mono', ui-monospace, monospace" }}
    />
  );
}

export default function ImageAnalyzer({ image, onSolved, onFallback, onCancel, onEdit }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const url = useMemo(() => URL.createObjectURL(image), [image]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const [phase, setPhase] = useState<'reading' | 'review' | 'error'>('reading');
  const [stage, setStage] = useState(0);
  const [reading, setReading] = useState<CircuitReading | null>(null);
  const [els, setEls] = useState<ReadElement[]>([]);
  const [error, setError] = useState('');
  const [solveError, setSolveError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setStage(0);
        const prepared = await prepareImage(image);
        if (!alive) return;
        setStage(1);
        const r = await readCircuitImage([prepared]);
        if (!alive) return;
        if (r.kind === 'other') {
          onFallback(r.reason || 'This circuit has parts the exact solver does not cover yet.');
          return;
        }
        if (!r.elements.length && !r.unclear.length) {
          throw new Error('No components could be read from that picture. Try a sharper, straight-on photo.');
        }
        setReading(r);
        setEls(r.elements);
        setPhase('review');
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error && err.message ? err.message : 'The picture could not be read.');
        setPhase('error');
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image]);

  const svg = useMemo(() => {
    try {
      const s = els.length ? ladderSvg(els.map(toElement)) : null;
      return s && s.trimStart().startsWith('<svg') ? s : null;
    } catch {
      return null;
    }
  }, [els]);

  const blocked = !!reading && reading.unclear.length > 0;
  const solve = () => {
    if (!reading || blocked) return;
    const result = solveReading({ ...reading, elements: els });
    if (!result) {
      setSolveError('This circuit could not be solved exactly. Check that every part is connected, that there is at least one source, and that the values are right.');
      return;
    }
    setSolveError('');
    onSolved(`📷 ${reading.question || 'Circuit from a picture'}`, result);
  };

  const ink = isDark ? 'text-slate-100' : 'text-slate-900';
  const muted = isDark ? 'text-slate-400' : 'text-slate-600';
  const line = isDark ? 'border-white/10' : 'border-slate-200';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(4,6,10,0.72)', backdropFilter: 'blur(10px)' }}
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className={`relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border p-6 ${
          isDark ? 'border-white/10 bg-[#0e0e11]/90 backdrop-blur-xl' : 'border-slate-200 bg-white/95 shadow-2xl'
        }`}
        style={{ fontFamily: "'Geist', 'Inter', system-ui, sans-serif" }}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className={`absolute right-4 top-4 rounded-lg p-1.5 transition-colors ${isDark ? 'text-slate-500 hover:bg-white/5 hover:text-slate-200' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`}
        >
          <X size={16} />
        </button>

        <h2 className={`text-xl font-semibold tracking-tight ${ink}`}>
          {phase === 'review' ? 'Check what was read' : 'Reading your circuit'}
        </h2>
        <p className={`mt-1 text-sm ${muted}`}>
          {phase === 'review'
            ? 'Compare this with your picture. Fix any value that is wrong, then solve.'
            : 'The diagram is read first; nothing is solved until you have seen what was understood.'}
        </p>

        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div>
            <p className={`mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] ${muted}`}>Your picture</p>
            <div className={`overflow-hidden rounded-2xl border ${line} ${isDark ? 'bg-black/30' : 'bg-slate-50'}`}>
              <img src={url} alt="The circuit you uploaded" className="h-56 w-full object-contain" />
            </div>
            {phase === 'review' && (
              <>
                <p className={`mb-2 mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] ${muted}`}>As understood</p>
                <div className={`overflow-x-auto rounded-2xl border p-3 ${line} ${isDark ? 'bg-black/20 text-slate-200' : 'bg-slate-50 text-slate-800'}`}>
                  {svg ? (
                    <div dangerouslySetInnerHTML={{ __html: svg }} />
                  ) : (
                    <p className={`text-sm ${muted}`}>A diagram could not be drawn for this circuit. Check the connection list instead.</p>
                  )}
                </div>
              </>
            )}
          </div>

          <div>
            {phase === 'reading' && (
              <div className="space-y-3 pt-2">
                {['Preparing the picture', 'Reading the diagram'].map((label, i) => (
                  <div key={label} className={`flex items-center gap-3 text-sm ${i <= stage ? ink : muted}`}>
                    {i < stage ? <CheckCircle2 size={16} className="text-amber-400" /> : i === stage ? <Loader2 size={16} className="animate-spin text-amber-400" /> : <span className="h-4 w-4 rounded-full border border-white/10" />}
                    {label}
                  </div>
                ))}
                <p className={`pt-2 text-xs leading-5 ${muted}`}>This usually takes a few seconds.</p>
              </div>
            )}

            {phase === 'error' && (
              <div className="space-y-4 pt-2">
                <p role="alert" className={`flex items-start gap-2 text-sm leading-6 ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>
                  <AlertCircle size={16} className="mt-1 shrink-0" />
                  {error}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => onFallback('The diagram could not be read directly.')} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-[#1b1608]">Try the general solver</button>
                  <button type="button" onClick={onCancel} className={`rounded-xl border px-4 py-2 text-sm ${line} ${muted}`}>Close</button>
                </div>
              </div>
            )}

            {phase === 'review' && reading && (
              <div className="space-y-4">
                {reading.question && (
                  <div>
                    <p className={`mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${muted}`}>The question</p>
                    <p className={`text-sm leading-6 ${ink}`}>{reading.question}</p>
                  </div>
                )}
                <div>
                  <p className={`mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${muted}`}>To find</p>
                  {reading.targets.length ? (
                    <ul className={`text-sm leading-6 ${ink}`}>{reading.targets.map((t, i) => <li key={i}>{describeTarget(t)}</li>)}</ul>
                  ) : (
                    <p className={`text-sm ${muted}`}>Nothing specific was asked, so every current and voltage will be found.</p>
                  )}
                </div>

                <div className={`overflow-hidden rounded-2xl border ${line}`}>
                  <table className="w-full text-sm">
                    <thead className={isDark ? 'bg-white/[0.04] text-slate-400' : 'bg-slate-50 text-slate-500'}>
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Part</th>
                        <th className="px-3 py-2 text-left font-medium">Between</th>
                        <th className="px-3 py-2 text-left font-medium">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {els.map((el, i) => (
                        <tr key={el.id} className={`border-t ${line}`}>
                          <td className={`px-3 py-2 ${ink}`}>
                            <span className="font-semibold">{el.id}</span>
                            <span className={`ml-2 text-xs ${muted}`}>{KIND[el.type]}</span>
                          </td>
                          <td className={`px-3 py-2 ${muted}`} style={{ fontFamily: "'Geist Mono', ui-monospace, monospace" }}>
                            {el.n1} → {el.n2}{el.type === 'V' ? ' (+ → −)' : ''}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <ValueCell el={el} isDark={isDark} onChange={(v) => setEls((cur) => cur.map((x, k) => (k === i ? { ...x, value: v, certain: true } : x)))} />
                              {!el.certain && <span className="text-xs text-amber-400">check</span>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={`text-xs leading-5 ${muted}`}>Node 0 is the reference (ground). Parts that share a node are joined at that point.</p>

                {reading.unclear.length > 0 && (
                  <div className={`rounded-xl border px-4 py-3 text-sm leading-6 ${isDark ? 'border-amber-400/30 bg-amber-400/[0.06] text-amber-200' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
                    <p className="font-semibold">Some parts could not be read</p>
                    <ul className="mt-1 list-disc pl-5">{reading.unclear.map((u, i) => <li key={i}>{u}</li>)}</ul>
                    <p className="mt-2">The circuit is not solved when a part is missing, because the answer would be wrong. Try a sharper photo, or type the circuit in the Ask box.</p>
                  </div>
                )}
                {solveError && <p role="alert" className={`text-sm leading-6 ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>{solveError}</p>}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={solve}
                    disabled={blocked || !els.length}
                    className="rounded-xl px-5 py-2.5 text-sm font-semibold text-[#1b1608] disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ background: 'linear-gradient(135deg, #f4dc8e, #d9ae52)' }}
                  >
                    Solve this circuit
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
                  )}
                  <button type="button" onClick={onCancel} className={`rounded-xl border px-4 py-2.5 text-sm ${line} ${muted}`}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
