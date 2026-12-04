import React, { useEffect, useState } from 'react';
import { useTheme } from '../../lib/theme';
import { SlidersHorizontal } from 'lucide-react';

type ExperimentType = 'rc' | 'rl';
interface ExperimentParams {
  vs?: number; r?: number; c?: number; l?: number;
  mode?: 'charging' | 'discharging' | 'energizing' | 'de-energizing';
}
interface Props {
  params: ExperimentParams;
  onChange: (params: ExperimentParams) => void;
  experimentType?: ExperimentType;
}

type NumericKey = 'vs' | 'r' | 'c' | 'l';

export const ParameterControls: React.FC<Props> = ({ params, onChange, experimentType = 'rc' }) => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [drafts, setDrafts] = useState({ vs: String(params.vs ?? 10), r: String(params.r ?? 1000), c: String(params.c ?? 0.000001), l: String(params.l ?? 0.01) });
  const [errors, setErrors] = useState<Partial<Record<NumericKey, string>>>({});

  useEffect(() => {
    setDrafts({ vs: String(params.vs ?? 10), r: String(params.r ?? 1000), c: String(params.c ?? 0.000001), l: String(params.l ?? 0.01) });
  }, [params.vs, params.r, params.c, params.l]);

  const handleChange = (key: NumericKey, raw: string) => {
    setDrafts(current => ({ ...current, [key]: raw }));
    if (!raw.trim()) { setErrors(current => ({ ...current, [key]: 'Required' })); return; }
    const value = Number(raw);
    if (!Number.isFinite(value)) { setErrors(current => ({ ...current, [key]: 'Enter a finite value' })); return; }
    if ((key === 'r' || key === 'c' || key === 'l') && value <= 0) { setErrors(current => ({ ...current, [key]: 'Must be greater than zero' })); return; }
    setErrors(current => { const next = { ...current }; delete next[key]; return next; });
    onChange({ ...params, [key]: value });
  };

  const fields: { key: NumericKey; label: string; unit: string; step: string }[] = [
    { key: 'vs', label: 'Supply voltage', unit: 'V', step: 'any' },
    { key: 'r', label: 'Resistance', unit: 'Ω', step: 'any' },
    ...(experimentType === 'rc'
      ? [{ key: 'c' as const, label: 'Capacitance', unit: 'F', step: 'any' }]
      : [{ key: 'l' as const, label: 'Inductance', unit: 'H', step: 'any' }]),
  ];
  const modeOptions = experimentType === 'rc'
    ? [{ value: 'charging', label: 'Charging' }, { value: 'discharging', label: 'Discharging' }]
    : [{ value: 'energizing', label: 'Energizing' }, { value: 'de-energizing', label: 'De-energizing' }];
  const surface = dark ? 'bg-[#0e0e10] border-white/[0.07]' : 'bg-white border-slate-200';
  const input = `w-full bg-transparent text-sm font-mono outline-none ${dark ? 'text-slate-100' : 'text-slate-900'}`;

  return (
    <section className={`rounded-2xl border p-5 ${surface}`}>
      <div className="flex items-center justify-between mb-5">
        <div>
          <div className={`flex items-center gap-2 text-sm font-semibold ${dark ? "text-slate-100" : "text-slate-900"}`}><SlidersHorizontal size={16} className="text-primary-400" /> Experiment setup</div>
          <p className="text-xs text-slate-500 mt-1">Change component values to update the response.</p>
        </div>
        <span className="text-[10px] uppercase tracking-[0.16em] text-slate-500">{experimentType.toUpperCase()} MODEL</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
        {fields.map(field => (
          <div key={field.key}>
            <label htmlFor={`lab-${field.key}`} className="block text-xs font-medium text-slate-400 mb-2">{field.label}</label>
            <div className={`flex items-center gap-3 border-b py-2 ${errors[field.key] ? 'border-rose-500' : dark ? 'border-white/15 focus-within:border-primary-400' : 'border-slate-300 focus-within:border-primary-500'}`}>
              <input id={`lab-${field.key}`} type="number" step={field.step} value={drafts[field.key]} aria-invalid={Boolean(errors[field.key])} onChange={event => handleChange(field.key, event.target.value)} className={input} />
              <span className="text-xs text-slate-500">{field.unit}</span>
            </div>
            {errors[field.key] && <p className="mt-1 text-[11px] text-rose-400">{errors[field.key]}</p>}
          </div>
        ))}
        <div className="sm:col-span-2">
          <label htmlFor="lab-mode" className="block text-xs font-medium text-slate-400 mb-2">Operating condition</label>
          <select id="lab-mode" value={modeOptions.some(option => option.value === params.mode) ? params.mode : modeOptions[0].value} onChange={event => onChange({ ...params, mode: event.target.value as ExperimentParams['mode'] })} className={`w-full border-b py-2 text-sm outline-none ${dark ? 'bg-[#0e0e10] border-white/15 text-slate-100' : 'bg-white border-slate-300 text-slate-900'}`}>
            {modeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
      </div>
      {Object.keys(errors).length > 0 && <p role="status" className="mt-4 text-xs text-amber-400">The last valid simulation remains displayed until all values are corrected.</p>}
    </section>
  );
};
