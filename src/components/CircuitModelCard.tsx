import { motion } from 'framer-motion';
import { Cpu } from 'lucide-react';
import type { CircuitModel } from '../lib/circuitModel';
import { circuitTypeLabel } from '../lib/circuitModel';
import { useTheme } from '../lib/theme';

interface Props {
  model: CircuitModel;
  delay?: number;
}

const componentIcon: Record<string, string> = {
  resistor: 'R',
  capacitor: 'C',
  inductor: 'L',
  voltage_source: 'V',
  current_source: 'I',
  unknown: '?',
};

export default function CircuitModelCard({ model, delay = 0 }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const confidencePct = Math.round(model.confidence * 100);
  const confColor = model.confidence >= 0.8
    ? 'text-green-400'
    : model.confidence >= 0.6
      ? 'text-amber-400'
      : 'text-red-400';

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`rounded-2xl p-4 border ${
        isDark
          ? 'bg-dark-700/50 border-white/6 backdrop-blur-sm'
          : 'bg-white/70 border-slate-200/80 backdrop-blur-sm shadow-sm'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Cpu size={14} className={isDark ? 'text-slate-500' : 'text-slate-400'} />
          <span className={`text-xs font-medium uppercase tracking-widest ${
            isDark ? 'text-slate-500' : 'text-slate-500'
          }`}>
            Circuit Model
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-mono font-medium ${confColor}`}>
            {confidencePct}% confidence
          </span>
          {model.source === 'image' && (
            <span className={`text-xs px-2 py-0.5 rounded-full ${
              isDark ? 'bg-violet-900/40 text-violet-400' : 'bg-violet-100 text-violet-700'
            }`}>
              image
            </span>
          )}
        </div>
      </div>

      {/* Model grid */}
      <div className={`grid grid-cols-2 gap-3 p-3 rounded-xl mb-3 ${
        isDark ? 'bg-dark-900/50' : 'bg-slate-50/80'
      }`}>
        <div>
          <p className={`text-xs mb-0.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Circuit Type</p>
          <p className={`text-sm font-medium font-mono ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            {circuitTypeLabel(model.circuitType)}
          </p>
        </div>
        <div>
          <p className={`text-xs mb-0.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Configuration</p>
          <p className={`text-sm font-medium font-mono capitalize ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            {model.configuration}
          </p>
        </div>
        <div>
          <p className={`text-xs mb-0.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Domain</p>
          <p className={`text-sm font-medium font-mono ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            {model.domain}
          </p>
        </div>
        <div>
          <p className={`text-xs mb-0.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Components</p>
          <p className={`text-sm font-medium font-mono ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            {model.components.length} detected
          </p>
        </div>
      </div>

      {/* Component list */}
      {model.components.length > 0 && (
        <div>
          <p className={`text-xs mb-2 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Detected Components</p>
          <div className="flex flex-wrap gap-2">
            {model.components.map(comp => (
              <div
                key={comp.id}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${
                  isDark ? 'bg-dark-900/60 border border-white/8' : 'bg-white border border-slate-200'
                }`}
              >
                <span className={`text-xs font-bold font-mono w-4 text-center ${
                  comp.type === 'voltage_source'
                    ? isDark ? 'text-amber-400' : 'text-amber-600'
                    : comp.type === 'resistor'
                      ? isDark ? 'text-primary-400' : 'text-primary-700'
                      : comp.type === 'capacitor'
                        ? isDark ? 'text-blue-400' : 'text-blue-700'
                        : isDark ? 'text-slate-400' : 'text-slate-600'
                }`}>
                  {componentIcon[comp.type]}
                </span>
                <span className={`text-xs font-mono ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {comp.id} = {comp.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
