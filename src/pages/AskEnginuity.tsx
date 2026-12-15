import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ImagePlus, FileText, Plus, Clipboard } from 'lucide-react';
import PulseLoader from '../components/.PulseLoader';
import { runTextPipeline, runAttachmentPipeline, type PipelineResult } from '../lib/pipeline';
import { readAttachment, mergeAttachments, ACCEPT_IMAGES, ACCEPT_FILES, type Attachment } from '../lib/Attachments';
import { saveHistory } from '../lib/supabase';
import { recordUsage } from '../lib/usage';
import { useTheme } from '../lib/theme';
import { useAuth } from '../lib/auth';
import EnginuityMark from '../components/EnginuityMark';

// A greeting is the phrase, then ", Name", then its ending: "Where should we start, Simon?"
// Every phrase has to read naturally with a name after it.
type Greeting = { text: string; end?: '?' | '!' | '.' };

// Time of day. These stay, and are used about four times in ten.
const TIME_GREETINGS: Record<'morning' | 'afternoon' | 'evening' | 'night', Greeting[]> = {
  morning: [
    { text: 'Good morning' },
    { text: 'Morning' },
    { text: 'Rise and shine' },
    { text: 'Fresh mind, fresh problems' },
    { text: 'Early start' },
  ],
  afternoon: [
    { text: 'Good afternoon' },
    { text: 'Afternoon' },
    { text: 'Back at it' },
    { text: 'Afternoon session' },
  ],
  evening: [
    { text: 'Good evening' },
    { text: 'Evening' },
    { text: 'Evening shift' },
    { text: "Let's finish strong" },
  ],
  night: [
    { text: 'Working late', end: '?' },
    { text: 'Burning the midnight oil', end: '?' },
    { text: 'Night owl', end: '?' },
    { text: 'Still up', end: '?' },
    { text: 'One more problem', end: '?' },
  ],
};

// Everything else: a welcome, a "ready" line, a bit of wit, or a question that invites the first problem
const GENERAL_GREETINGS: Greeting[] = [
  // Welcoming
  { text: 'Welcome back' },
  { text: 'Good to have you back' },
  { text: 'Good to see you' },
  { text: 'Great to see you' },
  { text: "Glad you're here" },
  { text: "You're here", end: '!' },
  { text: 'Right on time' },
  // Ready to work
  { text: 'Ready when you are' },
  { text: "Let's get to work" },
  { text: "Let's get started" },
  { text: "Let's solve something" },
  { text: "Let's go", end: '!' },
  { text: 'Back at it' },
  // A bit of wit
  { text: "Let's get the current flowing" },
  { text: "Let's make it make sense" },
  { text: 'Less guessing, more reasoning' },
  { text: 'Stuck is where learning starts' },
  { text: 'Every circuit has an answer' },
  { text: 'Hard problems welcome' },
  { text: 'Bring me something hard' },
  { text: 'Paste it in' },
  { text: 'Pick a problem' },
  // Questions
  { text: 'Where should we start', end: '?' },
  { text: 'What are we solving today', end: '?' },
  { text: 'What are we working on', end: '?' },
  { text: "What's on the bench today", end: '?' },
  { text: 'Which problem first', end: '?' },
  { text: 'What shall we figure out', end: '?' },
  { text: 'What are we tackling today', end: '?' },
  { text: 'Got a tough one', end: '?' },
  { text: 'Ready to crack one', end: '?' },
  // More wit
  { text: "Show me the circuit" },
  { text: "Let's find the unknown" },
  { text: "Where there's a problem, there's a method" },
  { text: "Let's turn confusion into a result" },
  { text: "Slow down, then solve" },
  { text: "Ground first, then the rest" },
  { text: "Let's get the units right" },
  { text: "Bring the messy version" },
  { text: "Past papers welcome" },
  { text: "Let's check it twice" },
  { text: "Think in steps" },
  { text: "Your move" },
  { text: "Whatever's due, let's start it", end: '.' },
  { text: "Which unit are we on", end: '?' },
  { text: "Exam coming up", end: '?' },
  { text: "Lab report due", end: '?' },
  { text: "What's giving you trouble", end: '?' },
];

const LAST_GREETING_KEY = 'enginuity-last-greeting';

function pickGreetingPhrase(): Greeting {
  const hour = new Date().getHours();
  let bucket: keyof typeof TIME_GREETINGS;
  if (hour >= 5 && hour < 12) bucket = 'morning';
  else if (hour >= 12 && hour < 17) bucket = 'afternoon';
  else if (hour >= 17 && hour < 21) bucket = 'evening';
  else bucket = 'night';

  const pool = Math.random() < 0.4 ? TIME_GREETINGS[bucket] : GENERAL_GREETINGS;

  // Never show the same greeting twice in a row
  let last = '';
  try {
    last = localStorage.getItem(LAST_GREETING_KEY) ?? '';
  } catch {
    /* storage blocked: carry on */
  }
  const options = pool.filter((g) => g.text !== last);
  const choice = options[Math.floor(Math.random() * options.length)] ?? pool[0];
  try {
    localStorage.setItem(LAST_GREETING_KEY, choice.text);
  } catch {
    /* storage blocked: carry on */
  }
  return choice;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const PLACEHOLDERS = [
  "Try: Simplify F = A'B + AB' + AB and draw the truth table...",
  'Try: Find the Thevenin equivalent seen by RL: 24 V source, R1 = 4 kΩ in series, R2 = 6 kΩ in parallel with RL...',
  'Try: Convert 1011.101 binary to decimal...',
  'Try: A series RL circuit R = 100 Ω, L = 0.2 H at 50 Hz, V = 230 V: find the impedance and current...',
  'Try: Find the Laplace transform of t·e^(-2t)...',
  'Try: Drop in a photo of your past paper and ask for Q3 only...',
  'Ask any engineering question, or attach an image, a screenshot, a PDF or a Word file…',
  'Try: V=12V, R=4Ω — find current using Ohm\'s Law…',
  'Try: RC circuit R=1kΩ C=100µF V=5V…',
  'Try: Parallel resistors R1=100Ω R2=200Ω V=10V…',
  'Try: Voltage divider R1=10kΩ R2=5kΩ Vin=15V…',
];

const TOPIC_CHIPS = [
  { label: 'Circuit Analysis',   example: 'V=12V, R=4Ω — find all unknowns' },
  { label: 'Mathematics',        example: 'Solve the differential equation for RC charging' },
  { label: 'Electronics',        example: 'RC circuit R=1kΩ C=100µF V=5V charging analysis' },
  { label: 'Ohm\'s Law',        example: 'V=24V, R=8Ω — find current and power' },
  { label: 'Power Systems',      example: 'P=100W R=50Ω — find voltage and current' },
  { label: 'Parallel Circuits',  example: 'Parallel R1=100Ω R2=200Ω R3=300Ω V=12V' },
  { label: 'Voltage Divider',    example: 'Voltage divider R1=10kΩ R2=5kΩ Vin=15V' },
  { label: 'Signals & Systems',  example: 'RC filter R=1kΩ C=10µF — time constant' },
];

// A different handful of topics each visit, drawn from the whole programme
const MORE_CHIPS = [
  { label: 'Digital Logic', example: "Simplify F = A'B + AB' + AB" },
  { label: 'K-map', example: 'Minimise F(A,B,C,D) = Σm(0,1,2,5,6,7,8,9,10,14)' },
  { label: 'Number Systems', example: 'Convert 1011.101 binary to decimal' },
  { label: "Two's Complement", example: "Find the two's complement of -13 using 8 bits" },
  { label: 'Network Theorems', example: 'Thevenin equivalent seen by RL: 24 V source, R1 = 4 kΩ in series, R2 = 6 kΩ in parallel with RL' },
  { label: 'AC Phasors', example: 'Series RL circuit R = 100 Ω, L = 0.2 H at 50 Hz, V = 230 V rms: find the impedance and current' },
  { label: 'Transients', example: 'RC circuit R = 10 kΩ, C = 1 µF, 5 V step: find the time constant and the voltage at 20 ms' },
  { label: 'Laplace', example: 'Find the Laplace transform of t·e^(-2t)' },
  { label: 'Control Systems', example: 'Find the poles and stability of G(s) = 10 / (s^2 + 3s + 2)' },
  { label: 'Complex Analysis', example: 'Evaluate the contour integral of 1/(z^2+1) around |z| = 2' },
  { label: 'Electromagnetics', example: 'Find the magnetic field 10 cm from a long wire carrying 5 A' },
  { label: 'Op-amps', example: 'Inverting amplifier Rf = 47 kΩ, Rin = 4.7 kΩ, Vin = 0.2 V: find the gain and output' },
  { label: 'Machines', example: 'A 4-pole 50 Hz induction motor runs at 4% slip: find the rotor speed' },
  { label: 'Three-phase Power', example: 'A 400 V line, 10 kW three-phase load at 0.8 power factor lagging: find the line current' },
];
const CHIPS = (() => {
  const all = [...TOPIC_CHIPS, ...MORE_CHIPS];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all.slice(0, 10);
})();

interface Props {
  onSolve: (query: string, result: PipelineResult) => void;
}

export default function AskEnginuity({ onSolve }: Props) {
  const [query, setQuery] = useState('');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState('');
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [reading, setReading] = useState(false);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { user } = useAuth();
  const displayName = useMemo(() => {
    const metaName = (user?.user_metadata as { full_name?: string } | undefined)?.full_name;
    if (metaName?.trim()) {
      return capitalise(metaName.trim().split(' ')[0]);
    }
    // Fallback for accounts created before name collection existed:
    // strip trailing digits/separators from the email handle and capitalize.
    const handle = user?.email?.split('@')[0] ?? 'there';
    const cleaned = handle.replace(/[\d_.-]+$/g, '');
    return cleaned ? capitalise(cleaned) : capitalise(handle);
  }, [user]);
  const greetingPhrase = useMemo(() => pickGreetingPhrase(), []);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const id = setInterval(() => {
      setPlaceholderIdx(i => (i + 1) % PLACEHOLDERS.length);
    }, 3500);
    return () => clearInterval(id);
  }, []);

  // Free the thumbnail's memory when the attachment changes or goes away
  useEffect(() => {
    return () => {
      if (attachment?.preview) URL.revokeObjectURL(attachment.preview);
    };
  }, [attachment]);

  // Reads any attached file (image, screenshot, PDF, Word, text) into something the solver can use
  const handleFile = useCallback(async (file: File) => {
    setReading(true);
    try {
      const next = await readAttachment(file);
      setNotice('');
      setAttachment((prev) => (prev ? mergeAttachments(prev, next) : next));
    } catch (err) {
      console.error('Attachment failed:', err);
      setNotice(err instanceof Error ? err.message : 'Could not read that file.');
    } finally {
      setReading(false);
    }
  }, []);

  const handleSolve = useCallback(async () => {
    if (processing || reading) return;

    // An attached file or picture: find every question in it and solve each one
    if (attachment) {
      setProcessing(true);
      setProgress('Reading…');
      try {
        // For a paper with several questions, the solutions page opens as soon as the questions
        // are read, and each answer fills in as it finishes. The finished paper then replaces it.
        const { query: shown, result } = await runAttachmentPipeline(
          attachment,
          query.trim(),
          setProgress,
          (partialQuery, partial) => onSolve(partialQuery, partial)
        );
        saveHistory({ query: shown, result: result.solution });
        void recordUsage(result.solution);
        onSolve(shown, result);
        setAttachment(null);
      } catch (err) {
        console.error('Attachment solve failed:', err);
        setNotice(err instanceof Error ? err.message : 'Could not solve that file. Try again.');
      } finally {
        setProcessing(false);
        setProgress('');
      }
      return;
    }

    if (!query.trim()) return;
    setProcessing(true);
    try {
      // When the AI answers, the solution opens as soon as the first paragraph is written and
      // fills in as the rest arrives. The finished answer then replaces it. Questions the local
      // solver answers (or that have several parts) never send partial results, so for them
      // nothing changes: the solution opens once, when it is ready.
      const result = await runTextPipeline(query, {
        onPartial: (partial) => onSolve(query, partial),
      });
      saveHistory({ query, result: result.solution });
      void recordUsage(result.solution);
      onSolve(query, result);
    } finally {
      setProcessing(false);
    }
  }, [query, attachment, processing, reading, onSolve]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') handleSolve();
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    Array.from(e.dataTransfer.files).forEach((file) => handleFile(file));
  }, [handleFile]);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find(i => i.type.startsWith('image/'));
    if (item) {
      const file = item.getAsFile();
      if (file) handleFile(file);
    }
  }, [handleFile]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const valid = (query.trim().length > 0 || attachment !== null) && !processing && !reading;

  return (
    <div className="relative min-h-[100svh]">
      {/* Small corner wordmark — scoped gold sheen, independent of the old teal shimmer-text class */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.15, duration: 0.5 }}
        className="absolute top-6 right-8 corner-wordmark"
      >
        ENGINUITY
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="relative z-10 flex flex-col items-center justify-center min-h-[100svh] pb-16 px-4"
        style={{ maxWidth: '660px', margin: '0 auto', width: '100%' }}
      >
        {/* Greeting — the dominant hero moment, name glowing in gold */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.5 }}
          className="text-center mb-10"
          style={{ width: 'min(92vw, 860px)' }}
        >
          <h1
            className={`greeting-text text-5xl font-semibold tracking-tight ${isDark ? 'text-slate-100' : 'text-slate-900'}`}
            style={{ textWrap: 'balance' } as React.CSSProperties}
          >
            {greetingPhrase.text}, <span className="greeting-name">{displayName}</span>{greetingPhrase.end ?? ''}
          </h1>
        </motion.div>

        {/* Command Box */}
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 0.25, type: 'spring', stiffness: 260, damping: 24 }}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`w-full rounded-2xl border transition-all duration-300 ${
          focused || dragging
            ? isDark
              ? 'border-primary-400/40'
              : 'border-primary-500/40'
            : isDark
              ? 'border-white/8 shadow-[0_8px_40px_rgba(0,0,0,0.5)]'
              : 'border-slate-200 shadow-lg'
        } ${isDark ? 'bg-dark-700/70 backdrop-blur-xl' : 'bg-white/80 backdrop-blur-xl'}`}
      >
        <div className="p-4 relative">
          <AnimatePresence>
            {dragging && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 rounded-2xl flex items-center justify-center z-10"
                style={{ background: 'rgba(240,196,110,0.08)', backdropFilter: 'blur(2px)' }}
              >
                <p className={`font-mono text-sm ${isDark ? 'text-primary-300' : 'text-primary-700'}`}>
                  Drop an image or a file here…
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {(attachment || reading) && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className={`flex items-center gap-3 mb-3 px-3 py-2 rounded-lg text-sm ${
                  isDark ? 'bg-primary-900/20 text-primary-300' : 'bg-primary-50 text-primary-700'
                }`}
              >
                {attachment?.preview ? (
                  <img src={attachment.preview} alt="" className="w-9 h-9 rounded object-cover shrink-0" />
                ) : (
                  <FileText size={16} className="shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate">{reading ? 'Reading file…' : attachment?.name}</div>
                  {attachment?.warning && (
                    <div className={`text-xs truncate ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                      {attachment.warning}
                    </div>
                  )}
                </div>
                {attachment && !processing && (
                  <button
                    onClick={() => setAttachment(null)}
                    className={`text-xs shrink-0 ${isDark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600'}`}
                    title="Remove attachment"
                  >
                    ✕
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {notice && (
            <div
              role="alert"
              onClick={() => setNotice('')}
              className={'mb-3 cursor-pointer rounded-lg border px-3 py-2 text-sm ' + (isDark ? 'border-red-400/30 bg-red-400/10 text-red-200' : 'border-red-300 bg-red-50 text-red-700')}
              title="Click to dismiss"
            >
              {notice}
            </div>
          )}

          <textarea
            ref={textareaRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={attachment ? 'Add instructions (optional) — e.g. "Just answer Q2"…' : PLACEHOLDERS[placeholderIdx]}
            disabled={processing}
            className={`w-full bg-transparent font-mono text-sm leading-relaxed min-h-[90px] placeholder:transition-opacity ${
              isDark
                ? 'text-slate-200 placeholder:text-slate-600'
                : 'text-slate-800 placeholder:text-slate-400'
            } disabled:opacity-60`}
            style={{ outline: 'none', resize: 'none', border: 'none' }}
          />
        </div>

        <div className={`flex items-center justify-between px-4 pb-4 pt-1 border-t ${
          isDark ? 'border-white/5' : 'border-slate-100'
        }`}>
          <div className="flex items-center gap-2" ref={menuRef} style={{ position: 'relative' }}>
            <input
              ref={imageInputRef}
              type="file"
              accept={ACCEPT_IMAGES}
              multiple
              className="hidden"
              onChange={e => { Array.from(e.target.files ?? []).forEach(f => handleFile(f)); e.target.value = ''; setMenuOpen(false); }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_FILES}
              multiple
              className="hidden"
              onChange={e => { Array.from(e.target.files ?? []).forEach(f => handleFile(f)); e.target.value = ''; setMenuOpen(false); }}
            />

            <button
              onClick={() => setMenuOpen(o => !o)}
              disabled={reading || processing}
              className={`flex items-center justify-center w-7 h-7 rounded-lg transition-all duration-200 ${
                isDark
                  ? 'text-slate-400 hover:text-primary-400 hover:bg-primary-900/20'
                  : 'text-slate-500 hover:text-primary-700 hover:bg-primary-50'
              } ${menuOpen ? (isDark ? 'bg-primary-900/20 text-primary-400' : 'bg-primary-50 text-primary-700') : ''}`}
              title="Add attachment"
            >
              <Plus size={16} className={`transition-transform duration-200 ${menuOpen ? 'rotate-45' : ''}`} />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  className={`absolute bottom-full left-0 mb-2 w-60 rounded-xl border py-1.5 z-20 ${
                    isDark
                      ? 'bg-dark-700 border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.5)]'
                      : 'bg-white border-slate-200 shadow-lg'
                  }`}
                >
                  <button
                    onClick={() => { imageInputRef.current?.click(); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors ${
                      isDark ? 'text-slate-300 hover:bg-white/5' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ImagePlus size={15} />
                    Upload image
                  </button>
                  <button
                    onClick={() => { fileInputRef.current?.click(); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors ${
                      isDark ? 'text-slate-300 hover:bg-white/5' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FileText size={15} />
                    Upload file (PDF, Word, text)
                  </button>
                  <div className={`my-1 border-t ${isDark ? 'border-white/5' : 'border-slate-100'}`} />
                  <div
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs ${
                      isDark ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    <Clipboard size={14} />
                    Or paste a screenshot (Ctrl+V)
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-3">
            <span className={`text-xs font-mono ${isDark ? 'text-slate-700' : 'text-slate-400'}`}>
              Ctrl + Enter to solve
            </span>
            <motion.button
              onClick={handleSolve}
              disabled={!valid}
              whileHover={{ scale: valid ? 1.02 : 1 }}
              whileTap={{ scale: 0.98 }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${
                valid
                  ? 'cursor-pointer'
                  : isDark ? 'text-slate-600 cursor-not-allowed' : 'text-slate-400 cursor-not-allowed'
              }`}
              style={valid ? {
                background: 'linear-gradient(135deg, #F0C46E, #C99A3E)',
                color: '#1E1208',
              } : {
                background: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
              }}
            >
              {processing
                ? <><PulseLoader size={16} /> {progress || 'Solving…'}</>
                : <>
                    <EnginuityMark size={16} mono />
                    SOLVE
                  </>
              }
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* Topic chips */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.4 }}
        className="flex flex-wrap gap-2 mt-4 justify-center"
      >
        {CHIPS.map(chip => (
          <button
            key={chip.label}
            onClick={() => { setQuery(chip.example); textareaRef.current?.focus(); }}
            className={`text-xs px-3 py-1.5 rounded-full font-medium transition-all duration-200 hover:scale-105 ${
              isDark
                ? 'bg-dark-700/60 text-slate-400 border border-white/8 hover:text-primary-300 hover:border-primary-500/30 hover:bg-primary-900/20'
                : 'bg-white/80 text-slate-600 border border-slate-200 hover:text-primary-700 hover:border-primary-300 hover:bg-primary-50'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </motion.div>
      </motion.div>

      <style>{`
        .corner-wordmark {
          font-family: 'JetBrains Mono', 'Fira Code', monospace;
          font-weight: 700;
          font-size: 13px;
          letter-spacing: 0.15em;
          display: inline-block;
          background: linear-gradient(100deg, #C99A3E 0%, #C99A3E 42%, #F5DBA0 50%, #C99A3E 58%, #C99A3E 100%);
          background-size: 220% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: cornerSheen 4.5s ease-in-out infinite;
        }
        @keyframes cornerSheen {
          0%   { background-position: 160% 0; }
          55%  { background-position: -40% 0; }
          100% { background-position: -40% 0; }
        }

        .greeting-name {
          display: inline-block;
          background: linear-gradient(135deg, #fbeab4 0%, #ecc96f 28%, #c99a3e 56%, #f4dc8e 80%, #b8862f 100%);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          -webkit-text-fill-color: transparent;
          filter: drop-shadow(0 0 14px rgba(236,201,111,0.28));
        }
      `}</style>
    </div>
  );
}