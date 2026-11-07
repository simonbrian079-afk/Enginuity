import React from 'react';
import { useTheme } from '../../lib/theme';
import { Sliders } from 'lucide-react';

interface ExperimentParams {
  vs?: number;
  r?: number;
  c?: number;
  mode?: 'charging' | 'discharging';
}

interface Props {
  params: ExperimentParams;
  onChange: (params: ExperimentParams) => void;
}

export const ParameterControls: React.FC<Props> = ({ params, onChange }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div className={`p-4 rounded-2xl border space-y-4 text-xs ${
      isDark ? 'bg-dark-800/60 border-white/10' : 'bg-white border-slate-200'
    }`}>
      <div className="flex items-center space-x-2 mb-2">
        <Sliders className="w-4 h-4 text-primary-400" />
        <h3 className={`font-semibold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
          Simulation Parameters
        </h3>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-slate-400 mb-1">Source Voltage (Vs)</label>
          <input
            type="number"
            value={params.vs ?? 10}
            onChange={(e) => onChange({ ...params, vs: parseFloat(e.target.value) || 0 })}
            className={`w-full px-3 py-1.5 rounded-lg border font-mono outline-none ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Resistance (R)</label>
          <input
            type="number"
            value={params.r ?? 1000}
            onChange={(e) => onChange({ ...params, r: parseFloat(e.target.value) || 0 })}
            className={`w-full px-3 py-1.5 rounded-lg border font-mono outline-none ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Capacitance (Farads)</label>
          <input
            type="number"
            step="0.000001"
            value={params.c ?? 0.000001}
            onChange={(e) => onChange({ ...params, c: parseFloat(e.target.value) || 0 })}
            className={`w-full px-3 py-1.5 rounded-lg border font-mono outline-none ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Mode</label>
          <select
            value={params.mode ?? 'charging'}
            onChange={(e) => onChange({ ...params, mode: e.target.value as 'charging' | 'discharging' })}
            className={`w-full px-3 py-1.5 rounded-lg border font-mono outline-none ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          >
            <option value="charging">Charging</option>
            <option value="discharging">Discharging</option>
          </select>
        </div>
      </div>
    </div>
  );
};