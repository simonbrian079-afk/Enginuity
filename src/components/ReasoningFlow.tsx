import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { REASONING_STEPS, type ReasoningStep } from '../lib/pipeline';
import { useTheme } from '../lib/theme';

interface Props {
  onComplete: () => void;
  active: boolean;
}

export default function ReasoningFlow({ onComplete, active }: Props) {
  const [currentStep, setCurrentStep] = useState<ReasoningStep | null>(null);
  const [completedSteps, setCompletedSteps] = useState<ReasoningStep[]>([]);
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    if (!active) return;
    setCurrentStep(null);
    setCompletedSteps([]);

    let idx = 0;
    let elapsed = 0;

    const advance = () => {
      if (idx >= REASONING_STEPS.length) {
        onComplete();
        return;
      }
      const step = REASONING_STEPS[idx];
      setCurrentStep(step.id);
      elapsed += step.duration;
      idx++;
      setTimeout(() => {
        setCompletedSteps(prev => [...prev, step.id]);
        advance();
      }, step.duration);
    };

    advance();
  }, [active, onComplete]);

  return (
    <div className="flex flex-col gap-2 py-2">
      {REASONING_STEPS.map((step, i) => {
        const isDone = completedSteps.includes(step.id);
        const isActive = currentStep === step.id;
        const isPending = !isDone && !isActive;

        return (
          <motion.div
            key={step.id}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: isPending ? 0.3 : 1, x: 0 }}
            transition={{ delay: i * 0.05, duration: 0.3 }}
            className="flex items-center gap-3"
          >
            {/* Status indicator */}
            <div className="w-5 h-5 shrink-0 flex items-center justify-center">
              {isDone && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className={`w-5 h-5 rounded-full flex items-center justify-center ${
                    isDark ? 'bg-primary-500' : 'bg-primary-600'
                  }`}
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M2 5l2.5 2.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </motion.div>
              )}
              {isActive && (
                <div className={`w-5 h-5 rounded-full border-2 border-t-transparent animate-spin ${
                  isDark ? 'border-primary-400' : 'border-primary-600'
                }`} />
              )}
              {isPending && (
                <div className={`w-5 h-5 rounded-full border ${
                  isDark ? 'border-white/15' : 'border-slate-300'
                }`} />
              )}
            </div>

            {/* Label */}
            <span className={`text-sm font-mono transition-colors duration-200 ${
              isDone
                ? isDark ? 'text-slate-300' : 'text-slate-700'
                : isActive
                  ? isDark ? 'text-primary-300 font-medium' : 'text-primary-700 font-medium'
                  : isDark ? 'text-slate-600' : 'text-slate-400'
            }`}>
              {step.label}
            </span>

            {/* Active pulse dot */}
            {isActive && (
              <motion.div
                animate={{ opacity: [1, 0.3, 1] }}
                transition={{ duration: 0.8, repeat: Infinity }}
                className={`w-1.5 h-1.5 rounded-full ${isDark ? 'bg-primary-400' : 'bg-primary-600'}`}
              />
            )}
          </motion.div>
        );
      })}
    </div>
  );
}
