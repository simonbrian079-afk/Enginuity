
import { DataRow, TableGraphConfig, SeriesConfig } from '../types/lab';

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
  formula: string;
}

type MathFunction = (...args: number[]) => number;

const MATH_FUNCTIONS: Record<string, MathFunction> = {
  abs: Math.abs,
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  exp: Math.exp,
  log: Math.log10,
  ln: Math.log,
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  pow: Math.pow,
};

type Token =
  | { type: 'number'; value: number }
  | { type: 'identifier'; value: string }
  | { type: 'operator'; value: string }
  | { type: 'leftParen' }
  | { type: 'rightParen' }
  | { type: 'comma' };

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < expression.length) {
    const remaining = expression.slice(index);

    if (/^\s+/.test(remaining)) {
      index += remaining.match(/^\s+/)![0].length;
      continue;
    }

    const numberMatch = remaining.match(
      /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/
    );

    if (numberMatch) {
      tokens.push({
        type: 'number',
        value: Number(numberMatch[0]),
      });
      index += numberMatch[0].length;
      continue;
    }

    const identifierMatch = remaining.match(/^[A-Za-z_][A-Za-z0-9_]*/);

    if (identifierMatch) {
      tokens.push({
        type: 'identifier',
        value: identifierMatch[0],
      });
      index += identifierMatch[0].length;
      continue;
    }

    const char = expression[index];

    if ('+-*/%^'.includes(char)) {
      tokens.push({ type: 'operator', value: char });
    } else if (char === '(') {
      tokens.push({ type: 'leftParen' });
    } else if (char === ')') {
      tokens.push({ type: 'rightParen' });
    } else if (char === ',') {
      tokens.push({ type: 'comma' });
    } else {
      throw new Error(`Unsupported character: ${char}`);
    }

    index++;
  }

  return tokens;
}

/**
 * Evaluates a restricted mathematical expression.
 * Supports arithmetic, parentheses, variables, constants and approved
 * mathematical functions. It never executes JavaScript.
 *
 * Examples:
 *   x * 2
 *   V * I
 *   sqrt(a^2 + b^2)
 *   sin(pi / 4)
 *   max(V1, V2)
 */
export function evaluateMathExpression(
  expression: string,
  variables: Record<string, number>
): number {
  const tokens = tokenize(expression);
  let position = 0;

  const peek = () => tokens[position];
  const consume = () => tokens[position++];

  const getVariable = (name: string): number => {
    if (name === 'pi' || name === 'PI') return Math.PI;
    if (name === 'e') return Math.E;

    if (!Object.prototype.hasOwnProperty.call(variables, name)) {
      throw new Error(`Unknown variable: ${name}`);
    }

    const value = variables[name];

    if (!Number.isFinite(value)) {
      throw new Error(`Variable ${name} is not finite`);
    }

    return value;
  };

  const parsePrimary = (): number => {
    const token = consume();

    if (!token) throw new Error('Unexpected end of expression');

    if (token.type === 'number') return token.value;

    if (token.type === 'operator' && (token.value === '+' || token.value === '-')) {
      const value = parseExpression(30);
      return token.value === '-' ? -value : value;
    }

    if (token.type === 'leftParen') {
      const value = parseExpression(0);

      if (peek()?.type !== 'rightParen') {
        throw new Error('Missing closing parenthesis');
      }

      consume();
      return value;
    }

    if (token.type === 'identifier') {
      const name = token.value;

      if (peek()?.type === 'leftParen') {
        consume();

        const args: number[] = [];

        if (peek()?.type !== 'rightParen') {
          while (true) {
            args.push(parseExpression(0));

            if (peek()?.type !== 'comma') break;
            consume();
          }
        }

        if (peek()?.type !== 'rightParen') {
          throw new Error('Missing closing parenthesis in function');
        }

        consume();

        const fn = MATH_FUNCTIONS[name];

        if (!fn) throw new Error(`Unsupported function: ${name}`);

        const expectedArgs = ['min', 'max', 'pow'].includes(name)
          ? null
          : 1;

        if (
          (expectedArgs === 1 && args.length !== 1) ||
          (name === 'pow' && args.length !== 2) ||
          (['min', 'max'].includes(name) && args.length < 1)
        ) {
          throw new Error(`Invalid number of arguments for ${name}`);
        }

        return fn(...args);
      }

      return getVariable(name);
    }

    throw new Error('Invalid mathematical expression');
  };

  const precedence: Record<string, number> = {
    '+': 10,
    '-': 10,
    '*': 20,
    '/': 20,
    '%': 20,
    '^': 40,
  };

  const parseExpression = (minimumPrecedence: number): number => {
    let left = parsePrimary();

    while (true) {
      const token = peek();
      if (token?.type !== 'operator') break;

      const operator = token.value;
      const priority = precedence[operator];

      if (priority === undefined || priority < minimumPrecedence) break;

      consume();

      // Exponentiation is right-associative.
      const nextMinimum = operator === '^' ? priority : priority + 1;
      const right = parseExpression(nextMinimum);

      switch (operator) {
        case '+': left += right; break;
        case '-': left -= right; break;
        case '*': left *= right; break;
        case '/': left /= right; break;
        case '%': left %= right; break;
        case '^': left = Math.pow(left, right); break;
      }
    }

    return left;
  };

  if (!tokens.length) throw new Error('Formula is empty');

  const result = parseExpression(0);

  if (position !== tokens.length) {
    throw new Error('Unexpected content after expression');
  }

  if (!Number.isFinite(result)) {
    throw new Error('Formula produced a non-finite result');
  }

  return result;
}

// 1. Linear regression

export function calculateLinearFit(
  rows: DataRow[],
  seriesId: string,
  xTransform: (x: number) => number = (x) => x
): LinearRegressionResult {
  const points = rows
    .map((row) => {
      const rawX = row.x;
      const rawY = row[seriesId];
      const x = Number(rawX);
      const y = typeof rawY === 'string' && rawY.trim() === '' ? NaN : Number(rawY);
      return { x: xTransform(x), y };
    })
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

  const n = points.length;

  if (n < 2) {
    return {
      slope: 0,
      intercept: 0,
      rSquared: 0,
      formula: 'Insufficient data',
    };
  }

  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;

  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;

  for (const point of points) {
    const dx = point.x - meanX;
    const dy = point.y - meanY;

    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }

  if (varianceX === 0) {
    return {
      slope: 0,
      intercept: meanY,
      rSquared: 0,
      formula: 'Vertical X values',
    };
  }

  const slope = covariance / varianceX;
  const intercept = meanY - slope * meanX;

  const rSquared =
    varianceY === 0
      ? 1
      : Math.min(1, Math.max(0, (covariance * covariance) / (varianceX * varianceY)));

  const sign = intercept >= 0 ? '+' : '-';
  const formula = `y = ${slope.toFixed(4)}x ${sign} ${Math.abs(intercept).toFixed(4)}`;

  return { slope, intercept, rSquared, formula };
}

// 2. Safe calculated-series evaluator

export function evaluateCalculatedRows(
  rows: DataRow[],
  seriesList: SeriesConfig[]
): DataRow[] {
  const formulaSeries = seriesList.filter(
    (series) => series.formula?.trim()
  );

  if (!formulaSeries.length) return rows;

  return rows.map((row) => {
    const updatedRow: DataRow = { ...row };

    for (const series of formulaSeries) {
      try {
        const variables: Record<string, number> = {};

        for (const [key, value] of Object.entries(updatedRow)) {
          if (key === 'id') continue;

          const numericValue = Number(value);

          if (Number.isFinite(numericValue)) {
            variables[key] = numericValue;
          }
        }

        const result = evaluateMathExpression(
          series.formula!,
          variables
        );

        updatedRow[series.id] = Number(result.toFixed(4));
      } catch {
        // Invalid formulas produce an empty numeric value rather than
        // executing arbitrary code or breaking the entire graph.
        updatedRow[series.id] = 0;
      }
    }

    return updatedRow;
  });
}

// 3. CSV export

function escapeCSVValue(value: unknown): string {
  let text = String(value ?? '');

  // Prevent spreadsheet formula execution for text fields.
  if (!Number.isFinite(Number(text)) && /^[\s]*[=+@-]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function exportToCSV(config: TableGraphConfig): void {
  if (!config.rows.length) return;

  const headers = [
    `${config.xLabel || 'X'}${config.xUnit ? ` (${config.xUnit})` : ''}`,
    ...config.series.map((series) => `${series.label}${series.unit ? ` (${series.unit})` : ''}`),
  ];

  const csvRows = config.rows.map((row) => [
    row.x,
    ...config.series.map((series) => row[series.id] ?? ''),
  ]);

  const csvContent = [
    headers.map(escapeCSVValue).join(','),
    ...csvRows.map((values) => values.map(escapeCSVValue).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF', csvContent], {
    type: 'text/csv;charset=utf-8;',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  const baseName = (config.title || 'graph')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'graph';

  link.href = url;
  link.download = `${baseName}_data.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 4. SVG to PNG export

export async function exportSVGToPNG(
  svgElementId: string,
  filename: string,
  backgroundColor = '#0f172a'
): Promise<void> {
  const svg = document.getElementById(svgElementId);

  if (!(svg instanceof SVGElement)) {
    throw new Error(`SVG element '${svgElementId}' was not found.`);
  }

  const clonedSvg = svg.cloneNode(true) as SVGSVGElement;
  clonedSvg.querySelectorAll('.graph-hover-cursor').forEach((element) => element.remove());

  const viewBox = clonedSvg.viewBox.baseVal;
  const width = viewBox.width || svg.clientWidth || 760;
  const height = viewBox.height || svg.clientHeight || 340;

  clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clonedSvg.setAttribute('width', String(width * 2));
  clonedSvg.setAttribute('height', String(height * 2));

  const background = document.createElementNS(
    'http://www.w3.org/2000/svg',
    'rect'
  );

  background.setAttribute('x', '0');
  background.setAttribute('y', '0');
  background.setAttribute('width', '100%');
  background.setAttribute('height', '100%');
  background.setAttribute('fill', backgroundColor);

  clonedSvg.insertBefore(background, clonedSvg.firstChild);

  const svgData = new XMLSerializer().serializeToString(clonedSvg);
  const svgBlob = new Blob([svgData], {
    type: 'image/svg+xml;charset=utf-8',
  });

  const blobURL = URL.createObjectURL(svgBlob);

  try {
    const image = new Image();

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Could not render SVG image.'));
      image.src = blobURL;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Could not create PNG canvas context.');
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG conversion failed.'));
      }, 'image/png');
    });

    const pngURL = URL.createObjectURL(pngBlob);
    const link = document.createElement('a');

    link.href = pngURL;
    link.download = `${filename}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(pngURL), 1000);
  } finally {
    URL.revokeObjectURL(blobURL);
  }
}

// 5. Combined export

export async function exportFullBundle(
  config: TableGraphConfig,
  svgElementId: string,
  backgroundColor = '#0f172a'
): Promise<void> {
  const baseName = (config.title || 'lab_export')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'lab_export';

  exportToCSV(config);

  await exportSVGToPNG(
    svgElementId,
    baseName,
    backgroundColor
  );
}

export interface ExperimentReportDetails {
  objective: string;
  apparatus: string;
  methodology: string;
  observations: string;
  conclusion: string;
}

export function exportLabReport(
  config: TableGraphConfig,
  metrics: Array<Array<string>>,
  method: string,
  experimentDetails?: ExperimentReportDetails
): void {
  const htmlEntities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHTML = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character] ?? character);
  const headers = [`${config.xLabel || 'X'} ${config.xUnit ? `(${config.xUnit})` : ''}`, ...config.series.map(series => `${series.label} ${series.unit ? `(${series.unit})` : ''}`)];
  const tableHead = headers.map(header => `<th>${escapeHTML(header)}</th>`).join('');
  const tableRows = config.rows.map(row => `<tr>${[row.x, ...config.series.map(series => row[series.id] ?? '')].map(value => `<td>${escapeHTML(value)}</td>`).join('')}</tr>`).join('');
  const summary = metrics.map(([name, value]) => `<tr><th>${escapeHTML(name)}</th><td>${escapeHTML(value)}</td></tr>`).join('');
  const chartSeries = config.series.map(series => ({
    series,
    points: config.rows.map(row => ({ x: Number(row.x), y: Number(row[series.id]) }))
      .filter(point => Number.isFinite(point.x) && Number.isFinite(point.y) && (config.xScale !== 'logarithmic' || point.x > 0)),
  })).filter(item => item.points.length > 0);
  const xValues = chartSeries.flatMap(item => item.points.map(point => config.xScale === 'logarithmic' ? Math.log10(point.x) : point.x));
  const xMin = xValues.length ? Math.min(...xValues) : 0;
  const xMax = xValues.length ? Math.max(...xValues) : 1;
  const chartLines = chartSeries.map(({ series, points }) => {
    const yValues = points.map(point => point.y);
    const yMin = Math.min(...yValues);
    const yMax = Math.max(...yValues);
    const xSpan = xMax - xMin || 1;
    const ySpan = yMax - yMin || 1;
    const coordinates = points.map(point => {
      const xValue = config.xScale === 'logarithmic' ? Math.log10(point.x) : point.x;
      const x = 54 + ((xValue - xMin) / xSpan) * 690;
      const y = 18 + (1 - (point.y - yMin) / ySpan) * 250;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(' ');
    return `<polyline fill="none" stroke="${escapeHTML(series.color)}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" points="${coordinates}"/>`;
  }).join('');
  const chartMarkup = chartSeries.length ? `<div class="chart-wrap"><svg viewBox="0 0 780 310" role="img" aria-label="Plot of the recorded dataset"><rect width="780" height="310" fill="#fbfcfd" rx="8"/><g stroke="#e7edf1" stroke-width="1"><line x1="54" y1="18" x2="744" y2="18"/><line x1="54" y1="80" x2="744" y2="80"/><line x1="54" y1="143" x2="744" y2="143"/><line x1="54" y1="205" x2="744" y2="205"/><line x1="54" y1="268" x2="744" y2="268"/><line x1="54" y1="18" x2="54" y2="268"/></g><g fill="#64748b" font-size="10" font-family="Arial,sans-serif"><text x="54" y="292">${escapeHTML(config.xLabel)} ${escapeHTML(config.xUnit)}</text><text x="744" y="292" text-anchor="end">${config.rows.length} samples</text></g>${chartLines}</svg><div class="chart-legend">${chartSeries.map(({series}) => `<span><i style="background:${escapeHTML(series.color)}"></i>${escapeHTML(series.label)} ${escapeHTML(series.unit)}</span>`).join('')}</div></div>` : '<div class="chart-empty">No valid numeric measurements were available to plot.</div>';
  const title = escapeHTML(config.title || (experimentDetails ? 'Engineering Experiment' : 'Data Analysis'));
  const reportType = experimentDetails ? 'Complete Experiment Report' : 'Data Analysis Report';
  const detailRows = experimentDetails ? [
    ['Objective', experimentDetails.objective],
    ['Apparatus / parameters', experimentDetails.apparatus],
    ['Methodology', experimentDetails.methodology],
    ['Observations', experimentDetails.observations],
    ['Conclusion', experimentDetails.conclusion],
  ].map(([name, value]) => `<tr><th>${escapeHTML(name)}</th><td>${escapeHTML(value.trim() || 'Not supplied')}</td></tr>`).join('') : '';
  const report = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>
  *{box-sizing:border-box}body{font:14px/1.6 Inter,Segoe UI,Arial,sans-serif;color:#172536;margin:0;background:#f3f6f8}.page{max-width:1000px;margin:32px auto;background:#fff;padding:44px 52px;box-shadow:0 12px 40px #10203012}.eyebrow{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#087f91;font-weight:700}h1{font-size:28px;line-height:1.2;margin:8px 0}h2{font-size:15px;margin:28px 0 10px;border-bottom:1px solid #e6edf1;padding-bottom:8px}.muted{color:#64748b;font-size:12px}.summary{width:100%;border-collapse:collapse}.summary th,.summary td{text-align:left;padding:8px 12px;border-bottom:1px solid #edf1f4}.summary th{width:48%;font-weight:600;color:#526273}.data{width:100%;border-collapse:collapse;font-size:11px}.data th{background:#eef4f6;color:#405363;text-align:left}.data th,.data td{padding:7px 9px;border-bottom:1px solid #e8eef1}.data td{font-family:ui-monospace,Consolas,monospace}.method{background:#f4f8fa;padding:14px 16px;border-left:3px solid #b88a35;border-radius:4px}.chart-empty{padding:32px;text-align:center;color:#64748b;border:1px dashed #cbd5e1;border-radius:8px}.chart-wrap{border:1px solid #e6edf1;border-radius:8px;padding:12px;background:#fbfcfd}.chart-wrap svg{display:block;width:100%;height:auto}.chart-legend{display:flex;flex-wrap:wrap;gap:14px;padding:8px 4px 2px;font-size:11px;color:#526273}.chart-legend span{display:inline-flex;align-items:center;gap:6px}.chart-legend i{display:inline-block;width:18px;height:3px;border-radius:3px}.footer{margin-top:32px;padding-top:12px;border-top:1px solid #e6edf1;color:#8492a0;font-size:10px}@media print{body{background:#fff}.page{margin:0;max-width:none;padding:12mm;box-shadow:none}.report-actions{display:none}h2{break-after:avoid}tr{break-inside:avoid}}
  </style></head><body><main class="page"><div class="report-actions" style="display:flex;justify-content:flex-end;margin-bottom:18px"><button onclick="window.print()" style="border:0;border-radius:7px;background:#d8ad58;color:#1b1a16;padding:10px 16px;font-weight:700;cursor:pointer">Print / Save as PDF</button></div><div class="eyebrow">Enginuity · ${reportType}</div><h1>${title}</h1><p class="muted">Generated ${escapeHTML(new Date().toLocaleString())} · ${config.rows.length} data points · ${config.series.length} signal(s)</p>${experimentDetails ? `<h2>Experiment brief</h2><table class="summary">${detailRows}</table>` : ''}<h2>Results summary</h2><table class="summary">${summary || '<tr><td>No summary values supplied.</td></tr>'}</table><h2>Method and engineering notes</h2><div class="method">${escapeHTML(method)}</div><h2>Graphical results</h2>${chartMarkup}<h2>Recorded dataset</h2><div class="muted">X: ${escapeHTML(config.xLabel)} ${escapeHTML(config.xUnit)} · Y series: ${config.series.map(series => escapeHTML(series.label)).join(', ')}</div><table class="data"><thead><tr>${tableHead}</tr></thead><tbody>${tableRows}</tbody></table><div class="footer">Prepared with Enginuity Engineering Lab. Confirm instrument calibration and experimental conditions before using results in formal submissions.</div></main></body></html>`;
  const blob = new Blob([report], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const baseName = (config.title || 'lab_report').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'lab_report';
  link.href = url;
  link.download = `${baseName}_${experimentDetails ? 'complete_experiment' : 'data_analysis'}_report.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
