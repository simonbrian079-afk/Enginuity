import { motion } from 'framer-motion';
import { CheckCircle2, Lightbulb } from 'lucide-react';

import type { SolveResult } from '../lib/supabase';
import CircuitGraph from './CircuitGraph';
import { useTheme } from '../lib/theme';

interface Props {
  result: SolveResult;
  loading: boolean;
  loadingStep: string;
}

const LOADING_LABELS = [
  'Analyzing…',
  'Solving…',
  'Building model…',
  'Computing…',
];

export default function ResultCards({
  result,
  loading,
  loadingStep,
}: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="mt-6 flex items-center gap-3">
        <div
          className={`h-4 w-4 rounded-full border-2 border-t-transparent animate-spin ${
            isDark ? 'border-primary-400' : 'border-primary-600'
          }`}
        />

        <motion.span
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className={`text-sm ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {loadingStep || LOADING_LABELS[0]}
        </motion.span>
      </div>
    );
  }

  const textColor = isDark ? 'text-slate-300' : 'text-slate-700';
  const mutedColor = isDark ? 'text-slate-500' : 'text-slate-500';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
      className="mt-8 max-w-3xl"
    >

      {/* ── Solution ─────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 mb-6">
        <CheckCircle2
          size={17}
          className="text-primary-400"
        />

        <span
          className={`text-sm font-medium ${
            isDark ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          Solution
        </span>
      </div>


      {/* ── Interpretation ───────────────────────────────────────────────── */}
      {result.interpretation && (
        <p
          className={`text-[15px] leading-7 mb-7 ${textColor}`}
        >
          {result.interpretation}
        </p>
      )}


      {/* ── Formula ──────────────────────────────────────────────────────── */}
      {result.formula && (
        <div className="mb-8">
          <div
            className={`text-xs uppercase tracking-widest mb-3 ${mutedColor}`}
          >
            Formula
          </div>

          <div
            className={`font-mono text-[15px] leading-8 ${
              isDark
                ? 'text-primary-300'
                : 'text-primary-700'
            }`}
          >
            {result.formula}
          </div>
        </div>
      )}


      {/* ── Working ──────────────────────────────────────────────────────── */}
      {result.steps && result.steps.length > 0 && (
        <div className="mb-8">
          <div
            className={`text-xs uppercase tracking-widest mb-4 ${mutedColor}`}
          >
            Working
          </div>

          <div className="space-y-2">
            {result.steps.map((step, index) => {
              // Preserve blank lines from the solver
              if (!step.trim()) {
                return (
                  <div
                    key={index}
                    className="h-2"
                  />
                );
              }

              return (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.25,
                    delay: index * 0.025,
                  }}
                  className={`font-mono text-[14px] leading-7 ${textColor}`}
                >
                  {step}
                </motion.div>
              );
            })}
          </div>
        </div>
      )}


      {/* ── Final Answer ─────────────────────────────────────────────────── */}
      {result.answer && (
        <div className="mb-8">
          <div
            className={`text-xs uppercase tracking-widest mb-3 ${
              isDark
                ? 'text-primary-400'
                : 'text-primary-700'
            }`}
          >
            Answer
          </div>

          <div
            className={`font-mono text-lg leading-8 ${
              isDark
                ? 'text-primary-300'
                : 'text-primary-700'
            }`}
          >
            {result.answer}
          </div>
        </div>
      )}


      {/* ── Insight ──────────────────────────────────────────────────────── */}
      {result.insight && (
        <div
          className={`pt-5 border-t ${
            isDark
              ? 'border-white/5'
              : 'border-slate-200'
          }`}
        >
          <div className="flex gap-3">
            <Lightbulb
              size={16}
              className={`mt-1 shrink-0 ${
                isDark
                  ? 'text-slate-500'
                  : 'text-slate-400'
              }`}
            />

            <div>
              <div
                className={`text-xs uppercase tracking-widest mb-2 ${mutedColor}`}
              >
                Engineering interpretation
              </div>

              <p
                className={`text-sm leading-6 ${textColor}`}
              >
                {result.insight}
              </p>
            </div>
          </div>
        </div>
      )}


      {/* ── Graph ────────────────────────────────────────────────────────── */}
      {result.graph && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.2 }}
          className="mt-10"
        >
          <CircuitGraph graph={result.graph} />
        </motion.div>
      )}

    </motion.div>
  );
}
