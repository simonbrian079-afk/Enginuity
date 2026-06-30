import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, CheckCircle2, PenLine, ChevronDown, Cpu, BookOpen } from 'lucide-react';
import CircuitModelCard from './CircuitModelCard';
import CircuitGraph from './CircuitGraph';
import type { PipelineResult } from '../lib/pipeline';
import { useTheme } from '../lib/theme';

interface Props {
  query: string;
  pipelineResult: PipelineResult;
  onBack: () => void;
}

export default function SolutionWorkspace({ query, pipelineResult, onBack }: Props) {
  const [showAnalysis, setShowAnalysis] = useState(false);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { model, solution } = pipelineResult;

  const isError = solution.answer?.toLowerCase().includes('missing') ||
                  solution.answer?.toLowerCase().includes('unable') ||
                  solution.answer?.toLowerCase().includes('need');

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={`min-h-screen pb-16 ${isDark ? 'bg-dark-900' : 'bg-slate-100'}`}
    >
      {/* Top bar */}
      <div className={`sticky top-0 z-20 px-6 py-3 flex items-center gap-3 border-b backdrop-blur-xl ${
        isDark ? 'bg-dark-900/95 border-white/6' : 'bg-white/90 border-slate-200'
      }`}>
        <button
          onClick={onBack}
          className={`flex items-center gap-1.5 text-sm font-medium transition-all hover:-translate-x-0.5 ${
            isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowLeft size={15} />
          Back
        </button>
        <div className={`w-px h-4 ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
        <p className={`text-sm font-mono truncate max-w-xs ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          {query}
        </p>
      </div>

      {/* Question - Primary Hierarchy */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.05 }}
        className={`text-center py-6 px-6 border-b ${isDark ? 'border-white/4' : 'border-slate-200'}`}
        style={{ maxWidth: '800px', margin: '0 auto' }}
      >
        <p className={`text-sm font-medium uppercase tracking-widest mb-2 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
          Question
        </p>
        <p className={`text-lg font-mono leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
          {query}
        </p>
      </motion.div>

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '32px 24px 0' }}>
        {/* Results */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col gap-4"
        >
          {/* Answer - Hero Element */}
          {solution.answer && (
            <motion.div
              key="answer"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className={`rounded-2xl p-6 border ${
                isError
                  ? isDark ? 'bg-red-900/15 border-red-500/30' : 'bg-red-50 border-red-300/70'
                  : isDark
                    ? 'bg-primary-900/25 border-primary-500/35'
                    : 'bg-primary-50 border-primary-300/70'
              }`}
            >
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 size={14} className={isError
                  ? (isDark ? 'text-red-400' : 'text-red-600')
                  : (isDark ? 'text-primary-400' : 'text-primary-600')
                } />
                <span className={`text-xs font-medium uppercase tracking-widest ${
                  isError
                    ? (isDark ? 'text-red-400' : 'text-red-700')
                    : (isDark ? 'text-primary-400' : 'text-primary-700')
                }`}>
                  {isError ? 'Error' : 'Answer'}
                </span>
              </div>
              <p
                className={`font-mono text-2xl font-semibold leading-relaxed ${
                  isError
                    ? (isDark ? 'text-red-300' : 'text-red-800')
                    : (isDark ? 'text-primary-300' : 'text-primary-800')
                }`}
              >
                {solution.answer}
              </p>
            </motion.div>
          )}

          {/* 2. Worked Solution - Strong Visual Emphasis */}
          {solution.steps && Array.isArray(solution.steps) && solution.steps.length > 0 && (
            <motion.div
              key="steps"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className={`rounded-2xl p-5 border ${
                isDark
                  ? 'bg-dark-800/80 border-white/8 backdrop-blur-sm'
                  : 'bg-white/90 border-slate-200 backdrop-blur-sm shadow-sm'
              }`}
            >
              <div className="flex items-center gap-2 mb-3">
                <PenLine size={14} className={isDark ? 'text-slate-400' : 'text-slate-500'} />
                <span className={`text-xs font-medium uppercase tracking-widest ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}>
                  Solution
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                {solution.steps.map((step, i) => {
                  const isEquation = /^\s/.test(step);
                  const isBlank = step === '';

                  if (isBlank) {
                    return <div key={i} className="h-1.5" />;
                  }

                  if (isEquation) {
                    return (
                      <motion.div
                        key={i}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.1 + i * 0.04 }}
                        className={`font-mono text-sm leading-relaxed whitespace-pre-wrap pl-3 py-0.5 ${
                          isDark ? 'text-primary-300' : 'text-primary-800'
                        }`}
                      >
                        {step}
                      </motion.div>
                    );
                  }

                  return (
                    <motion.p
                      key={i}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.1 + i * 0.04 }}
                      className={`text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
                    >
                      {step}
                    </motion.p>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* 3. Explanation */}
          {(solution.interpretation || solution.insight) && (
            <motion.div
              key="explanation"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`rounded-2xl p-5 border ${
                isDark
                  ? 'bg-dark-800/60 border-white/6 backdrop-blur-sm'
                  : 'bg-white/70 border-slate-200 backdrop-blur-sm shadow-sm'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <BookOpen size={14} className={isDark ? 'text-slate-500' : 'text-slate-400'} />
                <span className={`text-xs font-medium uppercase tracking-widest ${
                  isDark ? 'text-slate-500' : 'text-slate-500'
                }`}>
                  Engineering Interpretation
                </span>
              </div>
              {solution.interpretation && (
                <p className={`text-sm leading-relaxed mb-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {solution.interpretation}
                </p>
              )}
              {solution.insight && (
                <p className={`text-sm leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {solution.insight}
                </p>
              )}
            </motion.div>
          )}

          {/* Graph (if present) */}
          {solution.graph && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              <CircuitGraph graph={solution.graph} />
            </motion.div>
          )}

          {/* Collapsible: View Engineering Analysis */}
          <div className="mt-2">
            <button
              onClick={() => setShowAnalysis(prev => !prev)}
              className={`flex items-center gap-2 text-xs font-medium uppercase tracking-widest px-1 py-2 transition-colors ${
                isDark ? 'text-slate-600 hover:text-slate-400' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <Cpu size={12} />
              View Detailed Analysis
              <motion.div
                animate={{ rotate: showAnalysis ? 180 : 0 }}
                transition={{ duration: 0.2 }}
              >
                <ChevronDown size={12} />
              </motion.div>
            </button>

            <AnimatePresence>
              {showAnalysis && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-col gap-3 pt-2">
                    {/* Circuit Model */}
                    <CircuitModelCard model={model} delay={0} />

                    {/* Formula / Reasoning */}
                    {solution.formula && (
                      <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: 0.05 }}
                        className={`rounded-2xl p-4 border ${
                          isDark
                            ? 'bg-dark-700/50 border-white/6 backdrop-blur-sm'
                            : 'bg-white/70 border-slate-200 backdrop-blur-sm shadow-sm'
                        }`}
                      >
                        <span className={`text-xs font-medium uppercase tracking-widest block mb-2 ${
                          isDark ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                          Solver Reasoning
                        </span>
                        <p className={`font-mono text-sm px-3 py-2 rounded-lg ${
                          isDark ? 'bg-dark-900/60 text-primary-300' : 'bg-slate-100 text-primary-800'
                        }`}>
                          {solution.formula}
                        </p>
                      </motion.div>
                    )}

                    {/* Circuit type tag */}
                    <motion.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.1 }}
                      className={`rounded-2xl p-4 border ${
                        isDark
                          ? 'bg-dark-700/50 border-white/6 backdrop-blur-sm'
                          : 'bg-white/70 border-slate-200 backdrop-blur-sm shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-medium uppercase tracking-widest ${
                          isDark ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                          Detected Topology
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          isDark ? 'bg-primary-900/40 text-primary-400' : 'bg-primary-100 text-primary-700'
                        }`}>
                          {solution.circuit_type}
                        </span>
                      </div>
                    </motion.div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
