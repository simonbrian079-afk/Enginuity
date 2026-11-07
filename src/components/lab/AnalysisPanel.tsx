import React, { useMemo, useState } from 'react';
import { Activity, Calculator } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { analyzeSeries } from '../../lib/labAnalysis';
import type { TableGraphConfig } from '../../types/lab';

interface Props { config: TableGraphConfig }

const format = (value: number | null) =>
  value === null || !Number.isFinite(value) ? '—' : Number(value.toPrecision(6)).toString();

export const AnalysisPanel: React.FC<Props> = ({ config }) => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [selectedId, setSelectedId] = useState(config.series[0]?.id ?? '');
  const selected = config.series.some((item) => item.id === selectedId) ? selectedId : config.series[0]?.id ?? '';
  const result = useMemo(() => analyzeSeries(config.rows, selected), [config.rows, selected]);
  const card = `rounded-xl border p-3 ${dark ? 'bg-dark-900/70 border-white/10' : 'bg-slate-50 border-slate-200'}`;
  const metrics = [
    ['Points', String(result.count)],
    ['Minimum', format(result.min)],
    ['Maximum', format(result.max)],
    ['Mean', format(result.mean)],
    ['Std. deviation', format(result.standardDeviation)],
    ['Slope', format(result.slope)],
    ['Intercept', format(result.intercept)],
    ['R²', format(result.rSquared)],
  ];
  return <section className={`rounded-2xl border p-4 space-y-4 ${dark ? 'bg-dark-800/60 border-white/10' : 'bg-white border-slate-200'}`}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><Calculator size={16} className="text-primary-400" /><h3 className={`text-sm font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>Data analysis</h3></div>
      <select aria-label="Series to analyze" value={selected} onChange={(event) => setSelectedId(event.target.value)} className={`rounded-lg border px-3 py-2 text-xs ${dark ? 'bg-dark-900 border-white/10 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
        {config.series.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </header>
    {result.count < 2 ? <p className="text-xs text-slate-500"><Activity className="inline mr-1" size={13} />Enter at least two valid data points to calculate regression.</p> :
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{metrics.map(([label, value]) => <div key={label} className={card}><div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div><div className={`mt-1 text-sm font-mono font-semibold ${dark ? 'text-slate-100' : 'text-slate-900'}`}>{value}</div></div>)}</div>}
    <p className="text-[11px] text-slate-500">Population standard deviation. Linear regression uses the selected series and current X values.</p>
  </section>;
};
