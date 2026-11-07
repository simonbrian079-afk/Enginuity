import React, { useMemo, useRef, useState } from 'react';
import { BarChart3, FileUp, AlertCircle } from 'lucide-react';
import type { TableGraphConfig, DataRow } from '../../types/lab';
import { useTheme } from '../../lib/theme';

interface Props {
  config: TableGraphConfig;
  onImport: (rows: DataRow[]) => void;
}

type Stats = { count: number; min: number; max: number; mean: number; std: number; slope: number; intercept: number; r2: number };

function calculate(rows: DataRow[], key: string): Stats | null {
  const points = rows.map(row => ({ x: Number(row.x), y: Number(row[key]) }))
    .filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (!points.length) return null;
  const n = points.length;
  const mean = points.reduce((sum, p) => sum + p.y, 0) / n;
  const variance = points.reduce((sum, p) => sum + (p.y - mean) ** 2, 0) / n;
  const min = Math.min(...points.map(p => p.y));
  const max = Math.max(...points.map(p => p.y));
  const xMean = points.reduce((sum, p) => sum + p.x, 0) / n;
  const covariance = points.reduce((sum, p) => sum + (p.x - xMean) * (p.y - mean), 0);
  const xVariance = points.reduce((sum, p) => sum + (p.x - xMean) ** 2, 0);
  const slope = xVariance ? covariance / xVariance : 0;
  const intercept = mean - slope * xMean;
  const total = points.reduce((sum, p) => sum + (p.y - mean) ** 2, 0);
  const residual = points.reduce((sum, p) => sum + (p.y - (slope * p.x + intercept)) ** 2, 0);
  return { count: n, min, max, mean, std: Math.sqrt(variance), slope, intercept, r2: total ? 1 - residual / total : 1 };
}

const fmt = (value: number) => Number(value.toPrecision(5)).toString();

export const DataAnalysisPanel: React.FC<Props> = ({ config, onImport }) => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(config.series[0]?.id ?? '');
  const active = config.series.find(series => series.id === selected) ?? config.series[0];
  const stats = useMemo(() => active ? calculate(config.rows, active.id) : null, [config.rows, active]);
  const surface = dark ? 'bg-dark-800/60 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800';
  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
      if (lines.length < 2) throw new Error('The CSV needs a header and at least one data row.');
      const delimiter = lines[0].includes('\t') ? '\t' : ',';
      const headers = lines[0].split(delimiter).map(value => value.trim().replace(/^"|"$/g, ''));
      const xIndex = headers.findIndex(value => /^x$|time|frequency|^independent/i.test(value));
      const yIndices = config.series.map(series => headers.findIndex(header => header.toLowerCase() === series.id.toLowerCase() || header.toLowerCase() === series.label.toLowerCase()));
      const firstNumeric = headers.map((_, i) => i).filter(i => i !== xIndex);
      const actualX = xIndex >= 0 ? xIndex : 0;
      const mappings = config.series.map((series, i) => ({ id: series.id, index: yIndices[i] >= 0 ? yIndices[i] : firstNumeric[i] }));
      if (mappings.some(item => item.index === undefined || item.index < 0)) throw new Error('Could not match CSV columns to the current plot series. Include X and matching series headers.');
      const rows: DataRow[] = lines.slice(1).map((line, index) => {
        const cells = line.split(delimiter).map(value => value.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
        const x = Number(cells[actualX]);
        if (!Number.isFinite(x)) throw new Error('Invalid X value on CSV row ' + (index + 2) + '.');
        const row: DataRow = { id: 'import-' + index, x };
        mappings.forEach(mapping => {
          const value = Number(cells[mapping.index]);
          if (!Number.isFinite(value)) throw new Error('Invalid numeric value on CSV row ' + (index + 2) + '.');
          row[mapping.id] = value;
        });
        return row;
      });
      onImport(rows);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this CSV file.');
    }
  };

  return <section className={`rounded-2xl border p-4 space-y-4 ${surface}`}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><BarChart3 size={17} className="text-primary-400" /><h3 className="text-sm font-semibold">Data analysis</h3></div>
      <div className="flex items-center gap-2">
        <select aria-label="Series to analyze" value={active?.id ?? ''} onChange={event => setSelected(event.target.value)} className={`rounded-lg border px-2.5 py-2 text-xs ${dark ? 'bg-dark-900 border-white/10' : 'bg-slate-50 border-slate-200'}`}>
          {config.series.map(series => <option key={series.id} value={series.id}>{series.label}</option>)}
        </select>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFile} />
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-primary-500/30 px-3 py-2 text-xs font-medium text-primary-400 hover:bg-primary-500/10"><FileUp size={14}/> Import CSV</button>
      </div>
    </div>
    {error && <p role="alert" className="flex items-center gap-2 text-xs text-rose-400"><AlertCircle size={14}/>{error}</p>}
    {!stats ? <p className="text-xs text-slate-400">Enter valid numeric measurements to see analysis.</p> : <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {([['Samples', String(stats.count)], ['Minimum', fmt(stats.min)], ['Maximum', fmt(stats.max)], ['Mean', fmt(stats.mean)], ['Std. deviation', fmt(stats.std)], ['Slope', fmt(stats.slope)], ['Intercept', fmt(stats.intercept)], ['R²', fmt(stats.r2)]] as const).map(([label, value]) => <div key={label} className={`rounded-xl border p-3 ${dark ? 'bg-dark-900/60 border-white/5' : 'bg-slate-50 border-slate-100'}`}><div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div><div className="mt-1 font-mono text-sm font-semibold">{value}</div></div>)}
      </div>
      <p className="text-[11px] text-slate-500">Population standard deviation. Linear regression uses X as the independent variable and the selected series as Y.</p>
    </>}
  </section>;
};
