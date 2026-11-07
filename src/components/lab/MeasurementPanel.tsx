import React from 'react';
import { useTheme } from '../../lib/theme';
import { Gauge, Lightbulb } from 'lucide-react';

interface MeasurementResult {
  summary?: Record<string, unknown>;
  explanations?: string[];
}

interface Props {
  result?: MeasurementResult;
}

export const MeasurementPanel: React.FC<Props> = ({ result }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  if (!result) return null;

  return (
    <div className={`p-4 rounded-2xl border space-y-4 text-xs ${
      isDark ? 'bg-dark-800/60 border-white/10' : 'bg-white border-slate-200'
    }`}>
      <div>
        <div className="flex items-center space-x-2 mb-3">
          <Gauge className="w-4 h-4 text-primary-400" />
          <h3 className={`font-semibold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Simulation Measurements
          </h3>
        </div>
        <div className="space-y-1.5 font-mono">
          {Object.entries(result.summary || {}).map(([key, val]) => (
            <div
              key={key}
              className={`flex justify-between items-center py-1 border-b border-slate-700/20 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
            >
              <span className="text-slate-400">{key}</span>
              <span className="text-primary-400 font-semibold">{String(val)}</span>
            </div>
          ))}
        </div>
      </div>

      {result.explanations && result.explanations.length > 0 && (
        <div className="pt-2 border-t border-slate-700/30">
          <div className="flex items-center space-x-2 mb-2">
            <Lightbulb className="w-4 h-4 text-amber-400" />
            <h4 className={`font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              Theoretical Insights
            </h4>
          </div>
          <ul className={`space-y-1 list-disc list-inside text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            {result.explanations.map((exp, idx) => (
              <li key={idx}>{exp}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};