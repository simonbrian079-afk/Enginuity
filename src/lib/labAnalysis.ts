import type { DataRow, TableGraphConfig } from '../types/lab';

export interface SeriesAnalysis {
  count: number;
  min: number;
  max: number;
  mean: number;
  standardDeviation: number;
  slope: number | null;
  intercept: number | null;
  rSquared: number | null;
}

export function analyzeSeries(rows: DataRow[], seriesId: string): SeriesAnalysis {
  const points = rows
    .map((row) => ({ x: Number(row.x), y: Number(row[seriesId]) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const values = points.map((point) => point.y);
  const count = values.length;
  if (!count) return { count: 0, min: NaN, max: NaN, mean: NaN, standardDeviation: NaN, slope: null, intercept: null, rSquared: null };

  const mean = values.reduce((sum, value) => sum + value, 0) / count;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / count;
  const xMean = points.reduce((sum, point) => sum + point.x, 0) / count;
  const covariance = points.reduce((sum, point) => sum + (point.x - xMean) * (point.y - mean), 0);
  const xVariance = points.reduce((sum, point) => sum + (point.x - xMean) ** 2, 0);
  const slope = xVariance > 0 ? covariance / xVariance : null;
  const intercept = slope === null ? null : mean - slope * xMean;
  const total = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  const residual = slope === null || intercept === null ? NaN : points.reduce((sum, point) => sum + (point.y - (slope * point.x + intercept)) ** 2, 0);
  const rSquared = total > 0 && Number.isFinite(residual) ? 1 - residual / total : total === 0 ? 1 : null;

  return {
    count,
    min: Math.min(...values),
    max: Math.max(...values),
    mean,
    standardDeviation: Math.sqrt(variance),
    slope,
    intercept,
    rSquared,
  };
}

function parseCsvRows(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell); cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

export function importCsv(text: string, config: TableGraphConfig): { rows: DataRow[]; error?: string } {
  const parsed = parseCsvRows(text.replace(/^\uFEFF/, ''));
  if (parsed.length < 2) return { rows: [], error: 'The CSV must contain a header and at least one data row.' };

  const headers = parsed[0].map((header) => header.trim());
  const xIndex = headers.findIndex((header) => /^x(?:\s|$|\()/i.test(header) || header.toLowerCase() === config.xLabel.toLowerCase());
  if (xIndex < 0) return { rows: [], error: 'Could not identify the X column. Name the first column X.' };

  const seriesIndexes = config.series.map((series) => {
    const exact = headers.findIndex((header) => header.toLowerCase() === series.id.toLowerCase() || header.toLowerCase() === series.label.toLowerCase());
    return exact;
  });
  const missing = config.series.filter((_, index) => seriesIndexes[index] < 0);
  if (missing.length) return { rows: [], error: `Missing CSV columns for: ${missing.map((item) => item.label).join(', ')}.` };

  const rows: DataRow[] = [];
  for (let index = 1; index < parsed.length; index += 1) {
    const cells = parsed[index];
    const x = Number(cells[xIndex]?.trim());
    if (!Number.isFinite(x)) return { rows: [], error: `Invalid X value on CSV row ${index + 1}.` };
    const next: DataRow = { id: `import-${index}`, x };
    for (let seriesIndex = 0; seriesIndex < config.series.length; seriesIndex += 1) {
      const series = config.series[seriesIndex];
      const value = Number(cells[seriesIndexes[seriesIndex]]?.trim());
      if (!Number.isFinite(value)) return { rows: [], error: `Invalid value for ${series.label} on CSV row ${index + 1}.` };
      next[series.id] = value;
    }
    rows.push(next);
  }
  return { rows };
}
