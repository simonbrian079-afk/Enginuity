import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useTheme } from '../lib/theme';

const ANALYSIS_STEPS = [
  'Reading circuit image…',
  'Detecting components…',
  'Building circuit model…',
  'Analyzing connections…',
  'Solving…',
];

interface Props {
  image: File;
  onComplete: () => void;
  onCancel: () => void;
}

export default function ImageAnalyzer({ image, onComplete, onCancel }: Props) {
  const [step, setStep] = useState(0);
  const [started, setStarted] = useState(false);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const imageUrl = URL.createObjectURL(image);

  const runAnalysis = useCallback(() => {
    setStarted(true);
    let s = 0;
    const advance = () => {
      s++;
      if (s < ANALYSIS_STEPS.length) {
        setStep(s);
        setTimeout(advance, 900 + Math.random() * 400);
      } else {
        setTimeout(onComplete, 500);
      }
    };
    setTimeout(advance, 1000);
  }, [onComplete]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center"
        style={{ background: 'rgba(4,8,16,0.85)', backdropFilter: 'blur(8px)' }}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28 }}
          className={`relative rounded-3xl overflow-hidden max-w-lg w-full mx-4 ${
            isDark ? 'bg-dark-800 border border-white/8' : 'bg-white border border-slate-200 shadow-2xl'
          }`}
        >
          <button
            onClick={onCancel}
            className={`absolute top-4 right-4 p-1.5 rounded-lg transition-colors z-10 ${
              isDark ? 'text-slate-500 hover:text-slate-300 hover:bg-white/5' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
          >
            <X size={16} />
          </button>

          {/* Image preview */}
          <div className="relative overflow-hidden" style={{ height: '240px' }}>
            <img
              src={imageUrl}
              alt="Circuit"
              className="w-full h-full object-contain"
              style={{ filter: started ? 'brightness(0.7) saturate(0.5)' : 'none', transition: 'filter 0.5s' }}
            />

            {/* Scanning line */}
            {started && step < ANALYSIS_STEPS.length && (
              <motion.div
                initial={{ top: '0%' }}
                animate={{ top: '100%' }}
                transition={{ duration: 2.5, repeat: Infinity, ease: 'linear' }}
                className="absolute left-0 right-0 h-0.5 pointer-events-none"
                style={{
                  background: 'linear-gradient(90deg, transparent, rgba(0,229,226,0.8), transparent)',
                  boxShadow: '0 0 12px rgba(0,229,226,0.6)',
                }}
              />
            )}

            {/* Step label */}
            {started && (
              <div className="absolute inset-0 flex items-end justify-center pb-4">
                <motion.span
                  key={step}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-xs font-mono text-primary-300 px-3 py-1 rounded-full"
                  style={{ background: 'rgba(4,8,16,0.7)', backdropFilter: 'blur(4px)' }}
                >
                  {ANALYSIS_STEPS[step]}
                </motion.span>
              </div>
            )}
          </div>

          {/* Steps */}
          <div className="p-5">
            <div className="flex flex-col gap-2 mb-5">
              {ANALYSIS_STEPS.map((s, i) => (
                <motion.div
                  key={s}
                  initial={{ opacity: 0.2 }}
                  animate={{ opacity: started && i <= step ? 1 : 0.2 }}
                  className="flex items-center gap-2.5"
                >
                  <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                    started && i < step
                      ? isDark ? 'bg-primary-500' : 'bg-primary-600'
                      : started && i === step
                        ? isDark ? 'border border-primary-400 bg-primary-900/40' : 'border border-primary-500 bg-primary-50'
                        : isDark ? 'border border-white/10' : 'border border-slate-200'
                  }`}>
                    {started && i < step && (
                      <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                        <path d="M1.5 4l2 2L6.5 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                    {started && i === step && (
                      <div className={`w-2 h-2 rounded-full animate-pulse ${isDark ? 'bg-primary-400' : 'bg-primary-600'}`} />
                    )}
                  </div>
                  <span className={`text-sm font-mono ${
                    started && i <= step
                      ? isDark ? 'text-slate-200' : 'text-slate-800'
                      : isDark ? 'text-slate-600' : 'text-slate-400'
                  }`}>
                    {s}
                  </span>
                </motion.div>
              ))}
            </div>

            {!started && (
              <button
                onClick={runAnalysis}
                className="w-full py-3 rounded-xl font-medium text-sm transition-all duration-200 text-white"
                style={{
                  background: 'linear-gradient(135deg, #00c5c2, #007876)',
                  boxShadow: '0 0 20px rgba(0,197,194,0.3)',
                }}
              >
                Analyze Circuit
              </button>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
