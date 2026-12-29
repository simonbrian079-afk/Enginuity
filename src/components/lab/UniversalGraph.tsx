import React, { useMemo, useState, useId } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Activity, Download, FilePlus2 } from 'lucide-react';
import { snapshotSvg } from '../../lib/snapshot';
import { addFigure } from '../../lib/reportBasket';
import type { TableGraphConfig } from '../../types/lab';
import { evaluateMathExpression, exportSVGToPNG } from '../../lib/graphUtils';
import { useTheme } from '../../lib/theme';

type GraphKind = 'line' | 'curve' | 'step' | 'area' | 'bar' | 'stacked-bar' | 'scatter' | 'histogram' | 'pie' | 'donut' | 'radar' | 'spectrum';

interface Props { config: TableGraphConfig; }

const PALETTE = ['#D8AD58', '#8FA6C4', '#9B8AFB', '#68C995', '#F18B8B', '#7FA8F8', '#D68BCB', '#A5B6C4'];
const numberOrNull = (value: unknown): number | null => {
  if (value === '' || value === null || value === undefined) return null;
  const valueAsNumber = Number(value);
  return Number.isFinite(valueAsNumber) ? valueAsNumber : null;
};

export const UniversalGraph: React.FC<Props> = ({ config }) => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [kind, setKind] = useState<GraphKind>('line');
  const [bins, setBins] = useState(10);
  const [histogramSeries, setHistogramSeries] = useState(config.series[0]?.id ?? '');
  // Keep the selected signal valid when a user removes or renames plotted series.
  const activeHistogramSeries = config.series.some(series => series.id === histogramSeries)
    ? histogramSeries
    : config.series[0]?.id ?? '';
  const [equation, setEquation] = useState('sin(x)');
  const [showEquation, setShowEquation] = useState(false);
  const [equationMin, setEquationMin] = useState(-10);
  const [equationMax, setEquationMax] = useState(10);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svgId = `universal-graph-${id}`;

  const cleanRows = useMemo(() => config.rows.map(row => {
    const rawX = row.x;
    const x = typeof rawX === 'string' && rawX.trim() !== '' && !Number.isFinite(Number(rawX))
      ? rawX
      : numberOrNull(rawX);
    const output: Record<string, string | number | null> = { x };
    config.series.forEach(series => { output[series.id] = numberOrNull(row[series.id]); });
    return output;
  }).filter(row => row.x !== null && (typeof row.x === 'string' || config.xScale !== 'logarithmic' || Number(row.x) > 0)), [config.rows, config.series, config.xScale]);
  const categoricalX = cleanRows.some(row => typeof row.x === 'string');

  const equationRows = useMemo<Record<string, string | number | null>[]>(() => {
    if (!showEquation || categoricalX || !['line', 'curve', 'step', 'scatter'].includes(kind) || !equation.trim() || equationMax <= equationMin) return [];
    return Array.from({ length: 301 }, (_, index) => {
      const x = equationMin + (equationMax - equationMin) * index / 300;
      try {
        return { id: `equation-${index}`, x, __equation: evaluateMathExpression(equation, { x }) };
      } catch {
        return { id: `equation-${index}`, x, __equation: null };
      }
    }).filter(row => config.xScale !== 'logarithmic' || Number(row.x) > 0);
  }, [showEquation, categoricalX, kind, equation, equationMin, equationMax, config.xScale]);
  const plottedSeries = useMemo(() => showEquation && equationRows.length
    ? [...config.series, { id: '__equation', label: `f(x) = ${equation}`, unit: '', color: '#F0C46E', yAxis: 'left' as const, style: 'solid' as const }]
    : config.series, [config.series, showEquation, equationRows.length, equation]);
  const plottedRows = useMemo(() => {
    if (!equationRows.length) return cleanRows;
    if (kind === 'scatter') return [...cleanRows, ...equationRows].sort((a, b) => Number(a.x) - Number(b.x));
    const pointsBySeries = config.series.map(series => ({
      id: series.id,
      points: cleanRows.map(row => ({ x: Number(row.x), y: numberOrNull(row[series.id]) }))
        .filter((point): point is { x: number; y: number } => point.y !== null)
        .sort((a, b) => a.x - b.x),
    }));
    return equationRows.map(equationRow => {
      const x = Number(equationRow.x);
      const row: Record<string, string | number | null> = { ...equationRow };
      pointsBySeries.forEach(series => {
        const upperIndex = series.points.findIndex(point => point.x >= x);
        if (upperIndex === 0) {
          row[series.id] = series.points[0].x === x ? series.points[0].y : null;
        } else if (upperIndex < 0) {
          row[series.id] = series.points[series.points.length - 1]?.x === x ? series.points[series.points.length - 1].y : null;
        } else {
          const left = series.points[upperIndex - 1];
          const right = series.points[upperIndex];
          const ratio = right.x === left.x ? 0 : (x - left.x) / (right.x - left.x);
          row[series.id] = left.y + (right.y - left.y) * ratio;
        }
      });
      return row;
    });
  }, [cleanRows, equationRows, config.series, kind]);

  const histogram = useMemo(() => {
    const values = cleanRows.map(row => numberOrNull(row[activeHistogramSeries])).filter((v): v is number => v !== null);
    if (!values.length) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const count = Math.max(2, Math.min(40, bins));
    const width = max === min ? 1 : (max - min) / count;
    const buckets = Array.from({ length: count }, (_, index) => ({
      bin: max === min ? min.toPrecision(4) : `${(min + index * width).toPrecision(3)}–${(min + (index + 1) * width).toPrecision(3)}`,
      midpoint: max === min ? min : min + (index + 0.5) * width,
      frequency: 0,
    }));
    values.forEach(value => {
      const index = max === min ? 0 : Math.min(count - 1, Math.floor((value - min) / width));
      buckets[index].frequency += 1;
    });
    return buckets;
  }, [cleanRows, activeHistogramSeries, bins]);

  const surface = dark ? '#0e0e10' : '#ffffff';
  const grid = dark ? '#26262a' : '#e7edf2';
  const axis = dark ? '#8d8d90' : '#64748b';
  const text = dark ? '#f1f1ee' : '#172536';

  const [shareNote, setShareNote] = useState('');
  const sendToReport = async () => {
    const svg = document.querySelector(`#${svgId}-container svg`);
    if (!(svg instanceof SVGSVGElement)) return;
    try {
      const shot = await snapshotSvg(svg, { pad: 6 });
      setShareNote(addFigure({ kind: 'graph', ...shot, caption: config.title ? `Graph: ${config.title}` : 'Graph' }) ? 'Added to your report.' : 'The picture could not be saved: browser storage is full.');
    } catch (e) { setShareNote(e instanceof Error ? e.message : 'The graph could not be captured.'); }
    window.setTimeout(() => setShareNote(''), 3500);
  };
  const exportGraph = async () => {
    const svg = document.querySelector(`#${svgId}-container svg`);
    if (!(svg instanceof SVGElement)) return;
    svg.id = svgId;
    try {
      await exportSVGToPNG(svgId, (config.title || 'engineering-graph').toLowerCase().replace(/[^a-z0-9]+/g, '_'), surface);
    } finally {
      svg.removeAttribute('id');
    }
  };

  const trendlines = useMemo(() => config.series
    .filter(series => series.showTrendline)
    .map(series => {
      const points = cleanRows
        .map(row => ({ x: Number(row.x), y: numberOrNull(row[series.id]) }))
        .filter((point): point is { x: number; y: number } => Number.isFinite(point.x) && point.y !== null)
        .sort((a, b) => a.x - b.x);
      if (points.length < 2) return null;
      const transformed = points.map(point => ({
        x: config.xScale === 'logarithmic' ? Math.log10(point.x) : point.x,
        y: point.y,
        rawX: point.x,
      }));
      const meanX = transformed.reduce((sum, point) => sum + point.x, 0) / transformed.length;
      const meanY = transformed.reduce((sum, point) => sum + point.y, 0) / transformed.length;
      const varianceX = transformed.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
      if (varianceX <= 0) return null;
      const covariance = transformed.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0);
      const slope = covariance / varianceX;
      const intercept = meanY - slope * meanX;
      return {
        series,
        data: transformed.map(point => ({ x: point.rawX, trend: slope * point.x + intercept })),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null),
  [config.series, config.xScale, cleanRows]);

  const spectrumRows = useMemo<Record<string, string | number | null>[]>(() => {
    const source = cleanRows.map(row => ({ x: Number(row.x), y: numberOrNull(row[activeHistogramSeries]) }))
       .filter((point): point is { x: number; y: number } => Number.isFinite(point.x) && point.y !== null)
      .sort((a, b) => a.x - b.x);
    if (source.length < 8) return [];
    const count = Math.min(512, source.length);
    const start = source[0].x;
    const end = source[source.length - 1].x;
    if (end <= start) return [];
    const step = (end - start) / (count - 1);
    const timeUnit = config.xUnit.toLowerCase();
    const secondsPerUnit = timeUnit === 'ms' ? 1e-3 : timeUnit === 'us' || timeUnit === 'µs' ? 1e-6 : timeUnit === 'ns' ? 1e-9 : 1;
    let cursor = 0;
    const values = Array.from({ length: count }, (_, index) => {
      const x = start + index * step;
      while (cursor < source.length - 2 && source[cursor + 1].x < x) cursor += 1;
      const left = source[cursor];
      const right = source[Math.min(cursor + 1, source.length - 1)];
      const ratio = right.x === left.x ? 0 : (x - left.x) / (right.x - left.x);
      return left.y + (right.y - left.y) * ratio;
    });
    const mean = values.reduce((sum, value) => sum + value, 0) / count;
    const windowWeights = values.map((_, index) => 0.5 - 0.5 * Math.cos(2 * Math.PI * index / (count - 1)));
    const windowed = values.map((value, index) => (value - mean) * windowWeights[index]);
    const windowSum = windowWeights.reduce((sum, weight) => sum + weight, 0);
    const sampleRate = 1 / (step * secondsPerUnit);
    return Array.from({ length: Math.floor(count / 2) + 1 }, (_, bin) => {
      let real = 0;
      let imaginary = 0;
      for (let index = 0; index < count; index += 1) {
        const angle = 2 * Math.PI * bin * index / count;
        real += windowed[index] * Math.cos(angle);
        imaginary -= windowed[index] * Math.sin(angle);
      }
      const isNyquistBin = count % 2 === 0 && bin === count / 2;
      const scale = bin === 0 || isNyquistBin ? 1 : 2;
      const magnitude = windowSum > 0 ? scale * Math.hypot(real, imaginary) / windowSum : 0;
      return { id: `spectrum-${bin}`, x: bin * sampleRate / count, __spectrum: magnitude };
    }).filter(row => Number(row.x) > 0);
  }, [cleanRows, activeHistogramSeries, config.xUnit]);
  const spectrumSource = config.series.find(series => series.id === activeHistogramSeries);
  const activeSeries = kind === 'spectrum'
    ? (spectrumSource ? [{ id: '__spectrum', label: `${spectrumSource.label} spectrum`, unit: spectrumSource.unit, color: spectrumSource.color, yAxis: 'left' as const, style: 'solid' as const }] : [])
    : plottedSeries;
  const pieData = cleanRows.map(row => ({ name: String(row.x), value: numberOrNull(row[activeHistogramSeries]) ?? 0 })).filter(item => item.value > 0);
  const chartData = kind === 'histogram' ? histogram : kind === 'spectrum' ? spectrumRows : plottedRows;
  const chartMargin = { top: 12, right: 24, bottom: 12, left: 8 };
  const shared = {
    data: chartData,
    margin: chartMargin,
  };
  const xAxis = kind === 'histogram'
    ? <XAxis dataKey="bin" tick={{ fill: axis, fontSize: 11 }} axisLine={{ stroke: grid }} tickLine={false} />
    : <XAxis dataKey="x" type={categoricalX || kind === 'bar' || kind === 'stacked-bar' ? 'category' : 'number'} scale={!categoricalX && config.xScale === 'logarithmic' && !['bar', 'stacked-bar', 'histogram'].includes(kind) ? 'log' : 'auto'} domain={!categoricalX && config.xScale === 'logarithmic' && !['bar', 'stacked-bar', 'histogram'].includes(kind) ? ['auto', 'auto'] : undefined} tick={{ fill: axis, fontSize: 11 }} axisLine={{ stroke: grid }} tickLine={false} label={{ value: kind === 'spectrum' ? 'Frequency (Hz)' : `${config.xLabel} ${config.xUnit ? `(${config.xUnit})` : ''}`, position: 'insideBottom', offset: -4, fill: axis, fontSize: 11 }} />;
  const hasRightAxis = kind !== 'histogram' && activeSeries.some(series => series.yAxis === 'right');
  const yAxis = <>
    <YAxis yAxisId="left" orientation="left" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} label={{ value: kind === 'histogram' ? 'Frequency' : kind === 'spectrum' ? `Amplitude ${spectrumSource?.unit ? `(${spectrumSource.unit})` : ''}` : `${config.yLeftLabel} ${config.yLeftUnit ? `(${config.yLeftUnit})` : ''}`, angle: -90, position: 'insideLeft', fill: axis, fontSize: 11 }} />
    {hasRightAxis && <YAxis yAxisId="right" orientation="right" tick={{ fill: '#8FA6C4', fontSize: 11 }} axisLine={false} tickLine={false} label={{ value: `${config.yRightLabel || 'Secondary axis'} ${config.yRightUnit ? `(${config.yRightUnit})` : ''}`, angle: 90, position: 'insideRight', fill: '#D8AD58', fontSize: 11 }} />}
  </>;
  const commonChildren = <>
    <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />
    {xAxis}{yAxis}
    <Tooltip contentStyle={{ background: surface, border: `1px solid ${grid}`, borderRadius: 10, color: text, fontSize: 12 }} />
    {kind !== 'histogram' && <Legend wrapperStyle={{ color: axis, fontSize: 12 }} />}
  </>;

  const renderSeries = () => {
    if (kind === 'histogram') {
      return <Bar yAxisId="left" dataKey="frequency" name="Frequency" fill="#D8AD58" radius={[5, 5, 0, 0]} />;
    }
    if (kind === 'bar' || kind === 'stacked-bar') {
      return activeSeries.map((series, index) => <Bar key={series.id} dataKey={series.id} yAxisId={series.yAxis} stackId={kind === 'stacked-bar' ? 'stack' : undefined} name={series.label} fill={series.color || PALETTE[index % PALETTE.length]} radius={[4, 4, 0, 0]} />);
    }
    if (kind === 'area') {
      return activeSeries.map((series, index) => <Area key={series.id} type="monotone" dataKey={series.id} yAxisId={series.yAxis} name={series.label} stroke={series.color || PALETTE[index % PALETTE.length]} fill={series.color || PALETTE[index % PALETTE.length]} fillOpacity={0.16} connectNulls={false} />);
    }
    if (kind === 'scatter') {
      return activeSeries.map((series, index) => <Scatter key={series.id} data={plottedRows.filter(row => numberOrNull(row[series.id]) !== null)} dataKey={series.id} yAxisId={series.yAxis} name={series.label} fill={series.color || PALETTE[index % PALETTE.length]} />);
    }
    return <>
      {activeSeries.map((series, index) => <Line
        key={series.id}
        type={kind === 'step' ? 'stepAfter' : kind === 'curve' ? 'monotone' : 'linear'}
        dataKey={series.id}
        yAxisId={series.yAxis}
        name={series.label}
        stroke={series.color || PALETTE[index % PALETTE.length]}
        strokeWidth={2.4}
        strokeDasharray={series.style === 'dashed' ? '7 5' : series.style === 'dotted' ? '2 4' : undefined}
        strokeOpacity={series.style === 'scatter' ? 0 : 1}
        dot={series.style === 'scatter' ? { r: 3, fill: series.color || PALETTE[index % PALETTE.length], strokeWidth: 0 } : kind === 'line'}
        activeDot={{ r: 5 }}
        connectNulls={false}
        isAnimationActive={false}
      />)}
      {kind !== 'spectrum' && trendlines.map(({ series, data }) => <Line
        key={`trend-${series.id}`}
        data={data}
        dataKey="trend"
        yAxisId={series.yAxis}
        name={`${series.label} · linear fit`}
        stroke={series.color}
        strokeWidth={1.6}
        strokeDasharray="5 5"
        dot={false}
        activeDot={false}
        connectNulls={false}
        isAnimationActive={false}
      />)}
    </>;
  };

  return (
    <section className={`lab-graph-card overflow-hidden rounded-2xl border ${dark ? 'border-white/[0.08] bg-[#0e0e10]' : 'border-slate-200 bg-white'}`}>
      <div className="eng-lab-graph-header">
        <div className="eng-lab-graph-heading">
          <div className="eng-lab-graph-kicker">GRAPH</div>
          <div className={`flex items-center gap-2 text-sm font-semibold ${dark ? 'text-slate-100' : 'text-slate-900'}`}><Activity size={16} className="text-primary-400" /> {config.title || 'Graph workspace'}</div>
          <div className="eng-lab-graph-meta">{cleanRows.length} valid measurement{cleanRows.length === 1 ? '' : 's'} <span>·</span> {config.series.length} signal{config.series.length === 1 ? '' : 's'}</div>
        </div>
        <div className="eng-lab-graph-toolbar">
          <div className="eng-lab-chart-type-control">
            <label htmlFor={`chart-kind-${id}`}>CHART TYPE</label>
            <select
              id={`chart-kind-${id}`}
              aria-label="Choose chart type"
              value={kind}
              onChange={event => setKind(event.target.value as GraphKind)}
              className="eng-lab-chart-type-select"
            >
              <optgroup label="Trends & relationships">
                <option value="line">Line graph</option>
                <option value="curve">Smooth curve</option>
                <option value="step">Step graph</option>
                <option value="area">Area graph</option>
                <option value="scatter">Scatter plot</option>
              </optgroup>
              <optgroup label="Comparisons">
                <option value="bar">Grouped bar chart</option>
                <option value="stacked-bar">Stacked bar chart</option>
                <option value="pie">Pie chart / proportions</option>
                <option value="donut">Doughnut chart</option>
                <option value="radar">Radar chart</option>
              </optgroup>
              <optgroup label="Signal analysis">
                <option value="histogram">Histogram</option>
                <option value="spectrum">FFT frequency spectrum</option>
              </optgroup>
            </select>
          </div>
          {(kind === 'histogram' || kind === 'pie' || kind === 'donut' || kind === 'spectrum') && <label className="eng-lab-graph-option"><span>DATA SERIES</span><select aria-label="Value series" value={activeHistogramSeries} onChange={event => setHistogramSeries(event.target.value)} className="eng-lab-graph-option-select">
            {config.series.map(series => <option key={series.id} value={series.id}>{series.label}</option>)}
          </select></label>}
          {kind === 'histogram' && <label className="eng-lab-graph-option"><span>BINS</span><input aria-label="Histogram bins" type="number" min={2} max={40} value={bins} onChange={event => setBins(Math.max(2, Math.min(40, Number(event.target.value) || 2)))} /></label>}
          {['line', 'curve', 'step', 'scatter'].includes(kind) && <div className="eng-lab-equation-tools">
            <label><input type="checkbox" checked={showEquation} onChange={event => setShowEquation(event.target.checked)} /> Plot f(x)</label>
            {showEquation && <input aria-label="Function equation" value={equation} onChange={event => setEquation(event.target.value)} placeholder="e.g. sin(x), x^2" />}
            {showEquation && <div><input aria-label="Function minimum x" type="number" value={equationMin} onChange={event => setEquationMin(Number(event.target.value))} /><span>to</span><input aria-label="Function maximum x" type="number" value={equationMax} onChange={event => setEquationMax(Number(event.target.value))} /></div>}
          </div>}
          <button type="button" onClick={exportGraph} className="eng-lab-graph-export"><Download size={14} /> Export PNG</button>
          <button type="button" onClick={sendToReport} className="eng-lab-graph-export" title="Send a print-ready copy of this graph to the Lab Report"><FilePlus2 size={14} /> Add to report</button>
          {shareNote && <span role="status" style={{ fontSize: 12, opacity: 0.8 }}>{shareNote}</span>}
        </div>
      </div>
      <div className="h-[390px] w-full px-3 py-4" id={`${svgId}-container`}>
        {chartData.length === 0 || (kind === 'histogram' ? histogram.length === 0 : !plottedSeries.length) ? (
          <div className="h-full grid place-items-center text-sm text-slate-500">Add valid numeric measurements to display this graph.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {(kind === 'pie' || kind === 'donut') ? (
              <PieChart><Tooltip contentStyle={{ background: surface, border: `1px solid ${grid}`, borderRadius: 10, color: text, fontSize: 12 }} /><Legend wrapperStyle={{ color: axis, fontSize: 12 }} /><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={kind === 'donut' ? '52%' : 0} outerRadius="78%" paddingAngle={kind === 'donut' ? 3 : 0} label>{pieData.map((entry, index) => <Cell key={entry.name} fill={PALETTE[index % PALETTE.length]} />)}</Pie></PieChart>
            ) : kind === 'radar' ? (
              <RadarChart data={cleanRows}><PolarGrid stroke={grid} /><PolarAngleAxis dataKey="x" tick={{ fill: axis, fontSize: 10 }} /><PolarRadiusAxis tick={{ fill: axis, fontSize: 9 }} /><Tooltip contentStyle={{ background: surface, border: `1px solid ${grid}`, borderRadius: 10, color: text, fontSize: 12 }} /><Legend wrapperStyle={{ color: axis, fontSize: 12 }} />{config.series.map((series, index) => <Radar key={series.id} name={series.label} dataKey={series.id} stroke={series.color || PALETTE[index % PALETTE.length]} fill={series.color || PALETTE[index % PALETTE.length]} fillOpacity={0.12} />)}</RadarChart>
            ) : kind === 'histogram' ? (
              <BarChart {...shared}>{commonChildren}{renderSeries()}</BarChart>
            ) : kind === 'bar' || kind === 'stacked-bar' ? (
              <BarChart {...shared}>{commonChildren}{renderSeries()}</BarChart>
            ) : kind === 'area' ? (
              <AreaChart {...shared}>{commonChildren}{renderSeries()}</AreaChart>
            ) : kind === 'scatter' ? (
              <ScatterChart {...shared}>{commonChildren}{renderSeries()}</ScatterChart>
            ) : (
              <LineChart {...shared}>{commonChildren}{renderSeries()}</LineChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
      <div className={`lab-graph-note px-5 py-3 border-t text-[11px] ${dark ? 'border-white/[0.06] text-slate-500' : 'border-slate-100 text-slate-500'}`}>
        {kind === 'histogram' ? 'Shows how often values fall within each range. Choose the signal and number of bins above.' : (kind === 'pie' || kind === 'donut') ? 'Each X value or category becomes a slice. Choose which signal supplies the slice values.' : kind === 'bar' ? 'Compares every configured signal side by side for each X value or category.' : kind === 'stacked-bar' ? 'Stacks the configured signals to compare both totals and contributions by category.' : kind === 'spectrum' ? 'Shows the frequency content of a uniformly resampled numeric signal. Choose the signal above.' : kind === 'scatter' ? 'Shows individual numeric X–Y measurement points, useful for relationships and regression.' : kind === 'radar' ? 'Compares multiple signals across the measurement categories.' : ''}
      </div>
    </section>
  );
};
