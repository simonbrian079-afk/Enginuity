import React, { useEffect, useState } from 'react';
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

type NumericKey = 'vs' | 'r' | 'c';

export const ParameterControls: React.FC<Props> = ({ params, onChange }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [drafts, setDrafts] = useState({
    vs: String(params.vs ?? 10),
    r: String(params.r ?? 1000),
    c: String(params.c ?? 0.000001),
  });
  const [errors, setErrors] = useState<Partial<Record<NumericKey, string>>>({});

  useEffect(() => {
    setDrafts({
      vs: String(params.vs ?? 10),
      r: String(params.r ?? 1000),
      c: String(params.c ?? 0.000001),
    });
  }, [params.vs, params.r, params.c]);

  const handleNumericChange = (key: NumericKey, raw: string) => {
    setDrafts((current) => ({ ...current, [key]: raw }));

    if (raw.trim() === '') {
      setErrors((current) => ({ ...current, [key]: 'A value is required.' }));
      return;
    }

    const value = Number(raw);
    if (!Number.isFinite(value)) {
      setErrors((current) => ({ ...current, [key]: 'Enter a finite numeric value.' }));
      return;
    }

    if ((key === 'r' || key === 'c') && value <= 0) {
      setErrors((current) => ({ ...current, [key]: 'Must be greater than zero.' }));
      return;
    }

    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    onChange({ ...params, [key]: value });
  };

  const inputClass = `w-full px-3 py-1.5 rounded-lg border font-mono outline-none ${isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;

  const numericFields: { key: NumericKey; label: string; step: string; min?: number }[] = [
    { key: 'vs', label: 'Source Voltage (Vs)', step: 'any' },
    { key: 'r', label: 'Resistance (R)', step: 'any', min: 0 },
    { key: 'c', label: 'Capacitance (Farads)', step: 'any', min: 0 },
  ];

  return (
    <div className={`p-4 rounded-2xl border space-y-4 text-xs ${isDark ? 'bg-dark-800/60 border-white/10' : 'bg-white border-slate-200'}`}>
      <div className="flex items-center space-x-2 mb-2">
        <Sliders className="w-4 h-4 text-primary-400" />
        <h3 className={`font-semibold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>Simulation Parameters</h3>
      </div>

      <div className="space-y-3">
        {numericFields.map((field) => (
          <div key={field.key}>
            <label htmlFor={`rc-param-${field.key}`} className="block text-slate-400 mb-1">{field.label}</label>
            <input
              id={`rc-param-${field.key}`}
              type="number"
              step={field.step}
              min={field.min}
              value={drafts[field.key]}
              aria-invalid={Boolean(errors[field.key])}
              aria-describedby={errors[field.key] ? `rc-error-${field.key}` : undefined}
              onChange={(event) => handleNumericChange(field.key, event.target.value)}
              className={`${inputClass} ${errors[field.key] ? 'border-rose-500/70' : ''}`}
            />
            {errors[field.key] && <p id={`rc-error-${field.key}`} className="mt-1 text-[11px] text-rose-400">{errors[field.key]}</p>}
          </div>
        ))}

        <div>
          <label htmlFor="rc-mode" className="block text-slate-400 mb-1">Mode</label>
          <select
            id="rc-mode"
            value={params.mode ?? 'charging'}
            onChange={(event) => onChange({ ...params, mode: event.target.value as 'charging' | 'discharging' })}
            className={inputClass}
          >
            <option value="charging">Charging</option>
            <option value="discharging">Discharging</option>
          </select>
        </div>
      </div>
      {Object.keys(errors).length > 0 && (
        <p role="status" className="text-[11px] leading-relaxed text-amber-500">
          Correct the highlighted parameter values. The graph continues to show the last valid simulation until the inputs are corrected.
        </p>
      )}
    </div>
  );
};
