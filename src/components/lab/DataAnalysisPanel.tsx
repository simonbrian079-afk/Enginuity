import React, { useMemo, useRef, useState } from 'react';
import { BarChart3, FileUp, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { TableGraphConfig, DataRow } from '../../types/lab';
import { useTheme } from '../../lib/theme';

interface ImportedColumn { id: string; label: string; unit: string; }

interface Props {
  config: TableGraphConfig;
  onImport: (rows: DataRow[], columns?: ImportedColumn[]) => void;
}

declare global {
  interface Window {
    Tesseract?: {
      recognize: (image: Blob, language: string, options?: { logger?: (message: { status?: string; progress?: number }) => void }) => Promise<{ data: { text: string; confidence: number } }>;
    };
  }
}

function loadOcrEngine(): Promise<NonNullable<Window['Tesseract']>> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-enginuity-ocr]');
    const script = existing ?? document.createElement('script');
    const finish = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('The OCR engine loaded but did not initialize.'));
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', () => reject(new Error('Could not load the OCR engine. Check your internet connection and try again.')), { once: true });
    if (!existing) {
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.async = true;
      script.dataset.enginuityOcr = 'true';
      document.head.appendChild(script);
    } else if (window.Tesseract) finish();
  });
}

function parseOcrTable(text: string, config: TableGraphConfig): { rows: DataRow[]; columns: ImportedColumn[]; heading: string } {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const numeric = (line: string) => (line.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number).filter(Number.isFinite);
  const firstDataIndex = lines.findIndex(line => numeric(line).length >= 2);
  if (firstDataIndex < 0) throw new Error('No table rows with at least two numeric columns were detected. Try a sharper, straight-on image with visible column headings.');
  const heading = lines.slice(0, firstDataIndex).join(' · ') || 'Detected table';
  const headingLine = lines.slice(0, firstDataIndex).reverse().find(line => /[A-Za-z]/.test(line)) ?? '';
  let labels: string[] = headingLine.match(/[A-Za-z][A-Za-z0-9_/-]*(?:\s*\([^)]*\))?/g) ?? [];
  if (labels.length < 2) labels = ['X', ...config.series.map(series => series.label)];
  const firstValues = numeric(lines[firstDataIndex]);
  if (labels.length !== firstValues.length) labels = Array.from({ length: firstValues.length }, (_, index) => labels[index] ?? (index === 0 ? 'X' : `Measurement ${index}`));
  if (labels.length < 2) throw new Error('The detected table needs an independent-variable column and at least one measurement column.');
  const columns: ImportedColumn[] = labels.slice(1, 9).map((raw, index) => {
    const unitMatch = raw.match(/^(.*?)\s*\(([^)]+)\)$/);
    return { id: `y${index + 1}`, label: (unitMatch?.[1] ?? raw).trim() || `Measurement ${index + 1}`, unit: unitMatch?.[2]?.trim() ?? '' };
  });
  const rows: DataRow[] = [];
  lines.slice(firstDataIndex).forEach((line, index) => {
    const values = numeric(line);
    if (values.length < 2) return;
    const aligned = values.length > columns.length + 1 ? values.slice(values.length - columns.length - 1) : values;
    const x = aligned[0];
    if (!Number.isFinite(x)) return;
    const row: DataRow = { id: `ocr-${index + 1}`, x };
    columns.forEach((column, columnIndex) => { row[column.id] = aligned[columnIndex + 1] ?? ''; });
    rows.push(row);
  });
  if (!rows.length) throw new Error('The OCR text did not contain usable measurement rows.');
  return { rows, columns, heading };
}

interface Stats {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  variance: number;
  rms: number;
  std: number;
  slope: number;
  intercept: number;
  r2: number;
  regressionValid: boolean;
}

function calculate(rows: DataRow[], key: string, xScale: TableGraphConfig['xScale']): Stats | null {
  const points = rows
    .map((row) => {
      const rawY = row[key];
      const y = typeof rawY === 'string' && rawY.trim() === '' ? NaN : Number(rawY);
      const rawX = Number(row.x);
      const x = xScale === 'logarithmic' ? (rawX > 0 ? Math.log10(rawX) : NaN) : rawX;
      return { x, y };
    })
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

  if (!points.length) return null;

  const n = points.length;
  const values = points.map((point) => point.y);
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / n;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(n / 2);
  const median = n % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  const rms = Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / n);
  const min = sorted[0];
  const max = sorted[n - 1];
  const xMean = points.reduce((sum, point) => sum + point.x, 0) / n;
  const covariance = points.reduce((sum, point) => sum + (point.x - xMean) * (point.y - mean), 0);
  const xVariance = points.reduce((sum, point) => sum + (point.x - xMean) ** 2, 0);
  const slope = xVariance > 0 ? covariance / xVariance : 0;
  const intercept = mean - slope * xMean;
  const total = points.reduce((sum, point) => sum + (point.y - mean) ** 2, 0);
  const residual = points.reduce((sum, point) => sum + (point.y - (slope * point.x + intercept)) ** 2, 0);

  return {
    count: n,
    min,
    max,
    mean,
    median,
    variance,
    rms,
    std: Math.sqrt(variance),
    slope,
    intercept,
    r2: total > 0 ? Math.max(0, Math.min(1, 1 - residual / total)) : 1,
    regressionValid: n >= 2 && xVariance > 0,
  };
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      record.push(field.trim());
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      record.push(field.trim());
      if (record.some((value) => value !== '')) records.push(record);
      record = [];
      field = '';
    } else {
      field += char;
    }
  }

  record.push(field.trim());
  if (record.some((value) => value !== '')) records.push(record);
  if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
  return records;
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/\s*\([^)]*\)\s*/g, '').replace(/[^a-z0-9]/g, '');
}

function parseCsvForSeries(text: string, config: TableGraphConfig): DataRow[] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/, 1)[0] ?? '';
  const delimiters = [',', ';', '\t'];
  const countOutsideQuotes = (line: string, delimiter: string) => {
    let quoted = false;
    let count = 0;
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] === '"') {
        if (quoted && line[index + 1] === '"') index += 1;
        else quoted = !quoted;
      } else if (line[index] === delimiter && !quoted) count += 1;
    }
    return count;
  };
  const delimiter = delimiters
    .map((candidate) => ({ candidate, count: countOutsideQuotes(firstLine, candidate) }))
    .sort((a, b) => b.count - a.count)[0].candidate;
  const records = parseDelimited(cleanText, delimiter);

  if (records.length < 2) {
    throw new Error('The CSV needs a header row and at least one measurement row.');
  }

  const headers = records[0];
  const normalizedHeaders = headers.map(normalizeHeader);
  const normalizedXLabel = normalizeHeader(config.xLabel || 'x');
  const xIndex = normalizedHeaders.findIndex((header) =>
    ['x', 'time', 'frequency', 'independentvariable'].includes(header) || header === normalizedXLabel
  );
  const actualXIndex = xIndex >= 0 ? xIndex : 0;
  const availableYColumns = headers.map((_, index) => index).filter((index) => index !== actualXIndex);

  const mappings = config.series.map((series, seriesIndex) => {
    const byId = headers.findIndex((header) => header.trim().toLowerCase() === series.id.toLowerCase());
    const normalizedLabel = normalizeHeader(series.label);
    const byLabel = normalizedHeaders.findIndex((header) => header === normalizedLabel || (normalizedLabel.length > 2 && header.startsWith(normalizedLabel)));
    const index = byId >= 0 ? byId : byLabel >= 0 ? byLabel : (availableYColumns[seriesIndex] ?? -1);
    return { id: series.id, index };
  });

  if (!config.series.length || availableYColumns.length < 1 || mappings.every((mapping) => mapping.index < 0 || mapping.index === actualXIndex)) {
    throw new Error('Could not find a numeric measurement column. Include an X/time column and at least one measurement column.');
  }

  return records.slice(1).map((cells, rowIndex) => {
    const rawX = cells[actualXIndex] ?? '';
    const trimmedX = rawX.trim();
    const numericX = Number(trimmedX);
    const x: number | string = trimmedX === '' ? NaN : Number.isFinite(numericX) ? numericX : trimmedX;
    if (typeof x === 'number' && !Number.isFinite(x)) {
      throw new Error('Missing X value or category on CSV row ' + (rowIndex + 2) + '.');
    }

    const row: DataRow = { id: 'import-' + (rowIndex + 1), x };
    mappings.forEach((mapping) => {
      if (mapping.index < 0 || mapping.index === actualXIndex) {
        row[mapping.id] = '';
        return;
      }
      const rawValue = cells[mapping.index] ?? '';
      if (rawValue.trim() === '') {
        row[mapping.id] = '';
        return;
      }
      const value = Number(rawValue);
      if (!Number.isFinite(value)) {
        throw new Error('Invalid value for ' + mapping.id + ' on CSV row ' + (rowIndex + 2) + '.');
      }
      row[mapping.id] = value;
    });
    return row;
  });
}

const format = (value: number) => Number(value.toPrecision(5)).toString();

export const DataAnalysisPanel: React.FC<Props> = ({ config, onImport }) => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrPreview, setOcrPreview] = useState('');
  const [selected, setSelected] = useState(config.series[0]?.id ?? '');
  const active = config.series.find((series) => series.id === selected) ?? config.series[0];
  const stats = useMemo(
    () => (active ? calculate(config.rows, active.id, config.xScale) : null),
    [config.rows, active, config.xScale]
  );
  const surface = dark ? 'bg-dark-800/60 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800';

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setSuccess('');

    try {
      const importedRows = parseCsvForSeries(await file.text(), config);
      onImport(importedRows);
      setSuccess('Imported ' + importedRows.length + ' measurement rows.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read this CSV file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setSuccess('');
    setOcrPreview('');
    setOcrBusy(true);
    setOcrProgress(0);
    try {
      const engine = await loadOcrEngine();
      const result = await engine.recognize(file, 'eng', {
        logger: message => {
          if (typeof message.progress === 'number') setOcrProgress(Math.round(message.progress * 100));
        },
      });
      const parsed = parseOcrTable(result.data.text, config);
      onImport(parsed.rows, parsed.columns);
      setOcrPreview(parsed.heading + '\n' + result.data.text);
      setSuccess(`Read ${parsed.rows.length} measurement rows and ${parsed.columns.length} signal column(s) from the image. OCR confidence: ${Math.round(result.data.confidence)}%. Review every imported value against the original image.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not extract a table from this image.');
    } finally {
      setOcrBusy(false);
      if (imageRef.current) imageRef.current.value = '';
    }
  };

  return (
    <section className={`border-t pt-6 space-y-5 ${dark ? 'border-white/10 text-slate-200' : 'border-slate-200 text-slate-800'}`} >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 size={17} className="text-primary-400" />
          <h3 className="text-sm font-semibold tracking-tight">Analysis tools</h3>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Series to analyze"
            value={active?.id ?? ''}
            onChange={(event) => setSelected(event.target.value)}
            className={`rounded-lg border px-2.5 py-2 text-xs ${dark ? 'bg-dark-900 border-white/10' : 'bg-slate-50 border-slate-200'}`}
          >
            {config.series.map((series) => (
              <option key={series.id} value={series.id}>{series.label}</option>
            ))}
          </select>
          <input ref={fileRef} type="file" accept=".csv,text/csv,.tsv,text/tab-separated-values" className="hidden" onChange={handleFile} />
          <input ref={imageRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleImage} />
          <button type="button" disabled={ocrBusy} onClick={() => imageRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-500 hover:bg-amber-500/10 disabled:opacity-50">
            <FileUp size={14} /> {ocrBusy ? `Reading ${ocrProgress}%` : 'Import table image'}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-primary-500/30 px-3 py-2 text-xs font-medium text-primary-400 hover:bg-primary-500/10"
          >
            <FileUp size={14} /> Import CSV
          </button>
        </div>
      </div>

      {ocrBusy && <div className="h-1.5 overflow-hidden rounded-full bg-slate-500/15"><div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${ocrProgress}%` }} /></div>}
      {error && <p role="alert" className="flex items-center gap-2 text-xs text-rose-400"><AlertCircle size={14} />{error}</p>}
      {success && <p role="status" className="flex items-center gap-2 text-xs text-emerald-500"><CheckCircle2 size={14} />{success}</p>}

      {ocrPreview && <details className="rounded-lg border border-amber-500/20 px-3 py-2"><summary className="cursor-pointer text-xs font-semibold text-amber-500">Review OCR text and detected headings</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-slate-500">{ocrPreview}</pre></details>}
      {!stats ? (
        <p className="text-xs text-slate-400">Enter valid numeric measurements to see analysis.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {([
              ['Samples', String(stats.count)],
              ['Minimum', format(stats.min)],
              ['Maximum', format(stats.max)],
              ['Mean', format(stats.mean)],
              ['Median', format(stats.median)],
              ['RMS', format(stats.rms)],
              ['Variance', format(stats.variance)],
              ['Std. deviation', format(stats.std)],
              ['Slope', stats.regressionValid ? format(stats.slope) : '—'],
              ['Intercept', stats.regressionValid ? format(stats.intercept) : '—'],
              ['R²', stats.regressionValid ? format(stats.r2) : '—'],
            ] as const).map(([label, value]) => (
              <div key={label} className={`border-t py-3 ${dark ? 'border-white/10' : 'border-slate-200'}`}>
                <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
                <div className="mt-1 font-mono text-sm font-semibold">{value}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            Population standard deviation. Linear regression uses X as the independent variable and the selected series as Y{config.xScale === 'logarithmic' ? ', with log₁₀(X) for the logarithmic axis' : ''}. Results use {stats.count} valid paired samples.
          </p>
          <p className="text-xs font-mono text-slate-400">
            {stats.regressionValid
              ? <>Best-fit model: y = {format(stats.slope)}{config.xScale === 'logarithmic' ? 'log₁₀(x)' : 'x'} {stats.intercept < 0 ? '−' : '+'} {format(Math.abs(stats.intercept))}</>
              : 'Linear fit unavailable: at least two distinct X values are required.'}
          </p>
          <div className="overflow-x-auto border-y border-white/10">
            <table className="w-full text-xs">
              <thead className={dark ? 'bg-dark-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Series</th>
                  <th className="px-3 py-2 text-right font-medium">Mean</th>
                  <th className="px-3 py-2 text-right font-medium">Min</th>
                  <th className="px-3 py-2 text-right font-medium">Max</th>
                </tr>
              </thead>
              <tbody>
                {config.series.map((series) => {
                  const comparison = calculate(config.rows, series.id, config.xScale);
                  return (
                    <tr key={series.id} className={dark ? 'border-t border-white/5' : 'border-t border-slate-100'}>
                      <td className="px-3 py-2 font-medium" style={{ color: series.color }}>{series.label}{series.unit ? ` (${series.unit})` : ''}</td>
                      <td className="px-3 py-2 text-right font-mono">{comparison ? format(comparison.mean) : '—'}</td>
                      <td className="px-3 py-2 text-right font-mono">{comparison ? format(comparison.min) : '—'}</td>
                      <td className="px-3 py-2 text-right font-mono">{comparison ? format(comparison.max) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
