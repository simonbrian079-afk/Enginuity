import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ImagePlus, Zap } from 'lucide-react';
import { runTextPipeline, runImagePipeline, type PipelineResult } from '../lib/pipeline';
import { saveHistory } from '../lib/supabase';
import ImageAnalyzer from '../components/ImageAnalyzer';
import { useTheme } from '../lib/theme';

const PLACEHOLDERS = [
  'Describe your circuit, upload an image, enter a formula, or ask an engineering question…',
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

interface Props {
  onSolve: (query: string, result: PipelineResult) => void;
}

export default function AskEnginuity({ onSolve }: Props) {
  const [query, setQuery] = useState('');
  const [processing, setProcessing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    const id = setInterval(() => {
      setPlaceholderIdx(i => (i + 1) % PLACEHOLDERS.length);
    }, 3500);
    return () => clearInterval(id);
  }, []);

  const handleSolve = useCallback(async () => {
    if (!query.trim() || processing) return;
    setProcessing(true);
    try {
      const result = await runTextPipeline(query);
      saveHistory({ query, result: result.solution });
      onSolve(query, result);
    } finally {
      setProcessing(false);
    }
  }, [query, processing, onSolve]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') handleSolve();
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file?.type.startsWith('image/')) setImage(file);
  }, []);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find(i => i.type.startsWith('image/'));
    if (item) {
      const file = item.getAsFile();
      if (file) setImage(file);
    }
  }, []);

  const handleImageResult = useCallback(async () => {
    setProcessing(true);
    try {
      const result = await runImagePipeline();
      const q = '[Circuit image analysis]';
      saveHistory({ query: q, result: result.solution });
      onSolve(q, result);
    } finally {
      setProcessing(false);
    }
  }, [onSolve]);

  const valid = query.trim().length > 0 && !processing;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col items-center min-h-full pt-8 pb-16 px-4"
      style={{ maxWidth: '660px', margin: '0 auto', width: '100%' }}
    >
      {/* Header with premium shimmer animation */}
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.5 }}
        className="text-center mb-8"
      >
        <h1
          className={`text-3xl font-semibold tracking-tight font-mono mb-1 shimmer-text ${
            isDark ? 'text-primary-400' : 'text-primary-700'
          }`}
        >
          ENGINUITY
        </h1>
        <p className={`text-lg font-semibold shimmer-text shimmer-text-delayed ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
          Just Ask Enginuity
        </p>
        <p className={`text-sm italic mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          Because Tears Won&apos;t Conduct Electricity
        </p>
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
                style={{ background: 'rgba(0,197,194,0.08)', backdropFilter: 'blur(2px)' }}
              >
                <p className={`font-mono text-sm ${isDark ? 'text-primary-300' : 'text-primary-700'}`}>
                  Drop circuit image here…
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <textarea
            ref={textareaRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={PLACEHOLDERS[placeholderIdx]}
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
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) setImage(f); }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-all duration-200 font-medium ${
                isDark
                  ? 'text-slate-500 hover:text-primary-400 hover:bg-primary-900/20'
                  : 'text-slate-500 hover:text-primary-700 hover:bg-primary-50'
              }`}
            >
              <ImagePlus size={14} />
              Upload Image
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className={`text-xs font-mono ${isDark ? 'text-slate-700' : 'text-slate-400'}`}>
              ⌘↵ to solve
            </span>
            <motion.button
              onClick={handleSolve}
              disabled={!valid}
              whileHover={{ scale: valid ? 1.02 : 1 }}
              whileTap={{ scale: 0.98 }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${
                valid
                  ? 'text-white cursor-pointer'
                  : isDark ? 'text-slate-600 cursor-not-allowed' : 'text-slate-400 cursor-not-allowed'
              }`}
              style={valid ? {
                background: 'linear-gradient(135deg, #00c5c2, #007876)',
              } : {
                background: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
              }}
            >
              {processing
                ? <><div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Solving…</>
                : <><Zap size={14} /> SOLVE</>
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
        {TOPIC_CHIPS.map(chip => (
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

      {/* Image analyzer overlay */}
      {image && (
        <ImageAnalyzer
          image={image}
          onComplete={handleImageResult}
          onCancel={() => setImage(null)}
        />
      )}
    </motion.div>
  );
}
