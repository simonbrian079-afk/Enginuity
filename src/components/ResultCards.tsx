import { motion } from 'framer-motion';
import { Lightbulb, Code2, ListOrdered, CheckCircle2, TrendingUp } from 'lucide-react';
import type { SolveResult } from '../lib/supabase';
import CircuitGraph from './CircuitGraph';
import { useTheme } from '../lib/theme';

interface Props {
  result: SolveResult;
  loading: boolean;
  loadingStep: string;
}

const CARDS = [
  { key: 'interpretation', icon: Lightbulb, label: 'Interpretation', delay: 0 },
  { key: 'formula', icon: Code2, label: 'Model / Formula', delay: 0.12 },
  { key: 'steps', icon: ListOrdered, label: 'Solution Steps', delay: 0.24 },
  { key: 'answer', icon: CheckCircle2, label: 'Final Answer', delay: 0.36 },
  { key: 'insight', icon: TrendingUp, label: 'Insight', delay: 0.48 },
] as const;

const LOADING_LABELS = ['Analyzing…', 'Solving…', 'Building model…', 'Computing…'];

export default function ResultCards({ result, loading, loadingStep }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  if (loading) {
    return (
      <div className="flex flex-col gap-3 mt-6">
        {LOADING_LABELS.map((label, i) => (
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: [0, 0.6, 0.3], y: 0 }}
            transition={{ delay: i * 0.3, duration: 0.5, repeat: Infinity, repeatType: 'reverse' }}
            className={`rounded-2xl p-4 border h-14 flex items-center gap-3 ${
              isDark
                ? 'bg-dark-700/40 border-white/5'
                : 'bg-white/60 border-slate-200'
            }`}
          >
            <div className={`w-5 h-5 rounded-full border-2 border-t-transparent animate-spin ${
              isDark ? 'border-primary-500' : 'border-primary-600'
            }`} />
            <span className={`text-sm font-mono ${isDark ? 'text-primary-400/70' : 'text-primary-700/70'}`}>
              {i === 0 ? loadingStep : label}
            </span>
          </motion.div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 mt-6">
      {CARDS.map(({ key, icon: Icon, label, delay }) => {
        const value = result[key as keyof SolveResult];
        if (!value) return null;

        return (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
            className={`rounded-2xl p-4 border ${
              key === 'answer'
                ? isDark
                  ? 'bg-primary-900/20 border-primary-500/30'
                  : 'bg-primary-50/80 border-primary-300/60'
                : isDark
                  ? 'bg-dark-700/50 border-white/6 backdrop-blur-sm'
                  : 'bg-white/70 border-slate-200/80 backdrop-blur-sm shadow-sm'
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              <Icon
                size={14}
                className={key === 'answer'
                  ? isDark ? 'text-primary-400' : 'text-primary-600'
                  : isDark ? 'text-slate-500' : 'text-slate-400'
                }
              />
              <span className={`text-xs font-medium uppercase tracking-widest ${
                key === 'answer'
                  ? isDark ? 'text-primary-400' : 'text-primary-700'
                  : isDark ? 'text-slate-500' : 'text-slate-500'
              }`}>
                {label}
              </span>
            </div>

            {key === 'steps' && Array.isArray(value) ? (
              <ol className="flex flex-col gap-1.5">
                {(value as string[]).map((step, i) => (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: delay + 0.08 * i }}
                    className={`flex items-start gap-2.5 text-sm ${
                      isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    <span className={`mt-0.5 text-xs font-mono shrink-0 w-5 h-5 rounded flex items-center justify-center ${
                      isDark ? 'bg-primary-900/40 text-primary-400' : 'bg-primary-100 text-primary-700'
                    }`}>
                      {i + 1}
                    </span>
                    <span className="font-mono text-[13px] leading-relaxed">{step}</span>
                  </motion.li>
                ))}
              </ol>
            ) : key === 'formula' ? (
              <p className={`font-mono text-sm px-3 py-2 rounded-lg ${
                isDark ? 'bg-dark-900/60 text-primary-300' : 'bg-slate-100 text-primary-800'
              }`}>
                {value as string}
              </p>
            ) : key === 'answer' ? (
              <p className={`font-mono text-base font-medium ${
                isDark ? 'text-primary-300' : 'text-primary-800'
              }`} style={{ textShadow: isDark ? '0 0 12px rgba(0,197,194,0.3)' : undefined }}>
                {value as string}
              </p>
            ) : (
              <p className={`text-sm leading-relaxed ${
                isDark ? 'text-slate-300' : 'text-slate-700'
              }`}>
                {value as string}
              </p>
            )}
          </motion.div>
        );
      })}

      {result.graph && (
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <CircuitGraph graph={result.graph} />
        </motion.div>
      )}
    </div>
  );
}
