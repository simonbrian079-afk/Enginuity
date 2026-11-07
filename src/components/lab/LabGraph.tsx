
import React, { useId, useMemo, useState } from 'react';
import type { TableGraphConfig } from '../../types/lab';
import { Activity, Eye, FileImage } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { calculateLinearFit, exportSVGToPNG } from '../../lib/graphUtils';

interface Props {
  config: TableGraphConfig;
}

const finiteNumber = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const LabGraph: React.FC<Props> = ({ config }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [exportError, setExportError] = useState('');

  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svgId = `lab-graph-${generatedId}`;

  const {
    title,
    xLabel,
    xUnit,
    xScale,
    yLeftLabel,
    yLeftUnit,
    yRightLabel,
    yRightUnit,
    series = [],
    rows = [],
  } = config;

  const width = 760;
  const height = 340;
  const legendColumns = Math.max(1, Math.min(series.length, 2));
  const legendRows = series.length ? Math.ceil(series.length / legendColumns) : 0;
  const padding = { top: 28 + legendRows * 14, right: 60, bottom: 55, left: 65 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const validRows = useMemo(
    () =>
      rows.filter((row) => {
        const x = finiteNumber(row.x);

        if (x === null) return false;

        return xScale !== 'logarithmic' || x > 0;
      }),
    [rows, xScale]
  );

  const hasInvalidLogValues =
    xScale === 'logarithmic' && rows.some((row) => {
      const x = finiteNumber(row.x);
      return x !== null && x <= 0;
    });

  const hasPlottableData = series.some((item) =>
    validRows.some((row) => finiteNumber(row[item.id]) !== null)
  );

  const transformX = (value: number): number =>
    xScale === 'logarithmic' ? Math.log10(value) : value;

  const inverseX = (value: number): number =>
    xScale === 'logarithmic' ? Math.pow(10, value) : value;

  const rawX = validRows.map((row) => Number(row.x));
  const transformedX = rawX.map(transformX);

  const xMin = transformedX.length ? Math.min(...transformedX) : 0;
  const xMax = transformedX.length ? Math.max(...transformedX) : 1;

  const xRange =
    xMax === xMin
      ? Math.max(Math.abs(xMin) * 0.1, 1)
      : xMax - xMin;

  const xDomainMin = xMax === xMin ? xMin - xRange / 2 : xMin;
  const xDomainMax = xMax === xMin ? xMax + xRange / 2 : xMax;

  const getX = (value: number): number => {
    const transformed = transformX(value);

    return (
      padding.left +
      ((transformed - xDomainMin) / (xDomainMax - xDomainMin)) *
        plotWidth
    );
  };

  const leftSeries = series.filter((item) => item.yAxis !== 'right');
  const rightSeries = series.filter((item) => item.yAxis === 'right');

  const getSeriesValues = (selectedSeries: typeof series): number[] =>
    selectedSeries.flatMap((item) =>
      validRows
        .map((row) => finiteNumber(row[item.id]))
        .filter((value): value is number => value !== null)
    );

  const getDomain = (values: number[]): [number, number] => {
    if (!values.length) return [0, 1];

    const min = Math.min(...values);
    const max = Math.max(...values);

    if (min === max) {
      const paddingAmount = Math.max(Math.abs(min) * 0.08, 0.5);
      return [min - paddingAmount, max + paddingAmount];
    }

    const amount = (max - min) * 0.08;
    return [min - amount, max + amount];
  };

  const [yLeftMin, yLeftMax] = getDomain(
    getSeriesValues(leftSeries)
  );

  const [yRightMin, yRightMax] = getDomain(
    getSeriesValues(rightSeries)
  );

  const getY = (value: number, isRightAxis = false): number => {
    const min = isRightAxis ? yRightMin : yLeftMin;
    const max = isRightAxis ? yRightMax : yLeftMax;

    return (
      padding.top +
      plotHeight -
      ((value - min) / (max - min)) * plotHeight
    );
  };

  const gridRatios = [0, 0.25, 0.5, 0.75, 1];

  const xTicks = gridRatios.map((ratio) => {
    const transformed =
      xDomainMin + ratio * (xDomainMax - xDomainMin);

    return {
      position: padding.left + ratio * plotWidth,
      value: inverseX(transformed),
    };
  });

  const formatTick = (value: number): string => {
    if (!Number.isFinite(value)) return '';

    if (
      Math.abs(value) >= 10000 ||
      (Math.abs(value) > 0 && Math.abs(value) < 0.001)
    ) {
      return value.toExponential(2);
    }

    return Number(value.toPrecision(4)).toString();
  };

  const handleExport = async () => {
    setExportError('');
    try {
      await exportSVGToPNG(
        svgId,
        (title || 'plot')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_'),
        isDark ? '#0f172a' : '#ffffff'
      );
    } catch {
      setExportError('PNG export failed. Try again after the graph has finished rendering.');
    }
  };

  const handleMouseMove = (
    event: React.MouseEvent<SVGSVGElement>
  ) => {
    if (!validRows.length) return;

    const rect = event.currentTarget.getBoundingClientRect();

    if (rect.width <= 0) return;

    const mouseX =
      ((event.clientX - rect.left) / rect.width) * width;

    let nearestIndex = 0;
    let nearestDistance = Infinity;

    validRows.forEach((row, index) => {
      const distance = Math.abs(getX(Number(row.x)) - mouseX);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    setHoverIndex(nearestIndex);
  };

  if (!series.length || !validRows.length || !hasPlottableData) {
    return (
      <div
        className={`p-6 rounded-2xl border text-sm ${
          isDark
            ? 'bg-dark-800/60 border-white/10 text-slate-300'
            : 'bg-white border-slate-200 text-slate-600'
        }`}
      >
        <Activity className="inline w-4 h-4 mr-2" />

        {series.length === 0
          ? 'Add at least one data series to display a graph.'
          : 'No valid numeric measurements are available for this graph.'}

        {xScale === 'logarithmic' && (
          <p className="mt-2 text-amber-500">
            Logarithmic X axes require positive X values.
          </p>
        )}
      </div>
    );
  }

  const hoveredRow =
    hoverIndex !== null ? validRows[hoverIndex] : null;

  return (
    <div
      className={`p-5 rounded-2xl border backdrop-blur-sm transition-all shadow-xl ${
        isDark
          ? 'bg-dark-800/60 border-white/10'
          : 'bg-white border-slate-200'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center border-b pb-3 border-slate-700/30 gap-2">
        <div className="flex items-center space-x-2">
          <Activity
            className={`w-5 h-5 ${
              isDark ? 'text-primary-400' : 'text-primary-600'
            }`}
          />

          <span
            className={`font-bold text-sm tracking-wide ${
              isDark ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            {title || 'Engineering Graph Workspace'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="flex items-center space-x-1.5 text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/30 transition-all font-semibold"
        >
          <FileImage className="w-3.5 h-3.5" />
          <span>Export Graph (PNG)</span>
        </button>
      </div>

      {/* Graph */}
      <div className="relative w-full overflow-hidden mt-3">
        <svg
          id={svgId}
          xmlns="http://www.w3.org/2000/svg"
          width="100%"
          height="100%"
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto text-slate-400 text-[10px] font-mono select-none"
          onMouseLeave={() => setHoverIndex(null)}
          onMouseMove={handleMouseMove}
        >


          {/* Embedded legend — included in PNG exports */}
          {series.map((item, index) => {
            const column = index % legendColumns;
            const row = Math.floor(index / legendColumns);
            const x = padding.left + column * (plotWidth / legendColumns);
            const y = 15 + row * 14;
            return (
              <g key={`legend-${item.id}`} transform={`translate(${x}, ${y})`}>
                {item.style === 'scatter' ? (
                  <circle cx="5" cy="0" r="3.5" fill={item.color} />
                ) : (
                  <line
                    x1="0"
                    y1="0"
                    x2="18"
                    y2="0"
                    stroke={item.color}
                    strokeWidth="2.5"
                    strokeDasharray={item.style === 'dashed' ? '6 4' : item.style === 'dotted' ? '2 4' : undefined}
                  />
                )}
                <text x="24" y="3" fill={isDark ? '#cbd5e1' : '#475569'} fontSize="9" fontFamily="sans-serif">
                  {item.label}{item.unit ? ` (${item.unit})` : ''}{item.showTrendline ? ' · fit' : ''}
                </text>
              </g>
            );
          })}

          {/* Grid and Y-axis values */}
          {gridRatios.map((ratio) => {
            const yPos = padding.top + plotHeight * ratio;

            const leftVal =
              yLeftMax - ratio * (yLeftMax - yLeftMin);

            const rightVal =
              yRightMax - ratio * (yRightMax - yRightMin);

            return (
              <React.Fragment key={ratio}>
                <line
                  x1={padding.left}
                  y1={yPos}
                  x2={width - padding.right}
                  y2={yPos}
                  stroke={isDark ? '#334155' : '#e2e8f0'}
                  strokeDasharray="3 3"
                />

                <text
                  x={padding.left - 8}
                  y={yPos + 3}
                  textAnchor="end"
                  fill={isDark ? '#94a3b8' : '#64748b'}
                  fontFamily="monospace"
                  fontSize="10"
                >
                  {formatTick(leftVal)}
                </text>

                {rightSeries.length > 0 && (
                  <text
                    x={width - padding.right + 8}
                    y={yPos + 3}
                    textAnchor="start"
                    fill="#22d3ee"
                    fontFamily="monospace"
                    fontSize="10"
                  >
                    {formatTick(rightVal)}
                  </text>
                )}
              </React.Fragment>
            );
          })}

          {/* X-axis tick labels */}
          {xTicks.map((tick, index) => (
            <text
              key={index}
              x={tick.position}
              y={height - padding.bottom + 17}
              textAnchor="middle"
              fill={isDark ? '#94a3b8' : '#64748b'}
              fontFamily="monospace"
              fontSize="10"
            >
              {formatTick(tick.value)}
            </text>
          ))}

          {/* Axes */}
          <line
            x1={padding.left}
            y1={height - padding.bottom}
            x2={width - padding.right}
            y2={height - padding.bottom}
            stroke={isDark ? '#64748b' : '#94a3b8'}
            strokeWidth="1.5"
          />

          <line
            x1={padding.left}
            y1={padding.top}
            x2={padding.left}
            y2={height - padding.bottom}
            stroke={isDark ? '#64748b' : '#94a3b8'}
            strokeWidth="1.5"
          />

          {rightSeries.length > 0 && (
            <line
              x1={width - padding.right}
              y1={padding.top}
              x2={width - padding.right}
              y2={height - padding.bottom}
              stroke="#22d3ee"
              strokeWidth="1.5"
              strokeDasharray="4 2"
            />
          )}

          {/* Data series */}
          {series.map((item) => {
            const isRight = item.yAxis === 'right';

            const points = validRows
              .map((row) => {
                const value = finiteNumber(row[item.id]);

                if (value === null) return null;

                return {
                  x: Number(row.x),
                  y: value,
                  xPos: getX(Number(row.x)),
                  yPos: getY(value, isRight),
                };
              })
              .filter(
                (
                  point
                ): point is {
                  x: number;
                  y: number;
                  xPos: number;
                  yPos: number;
                } => point !== null
              );

            if (!points.length) return null;

            let previousPointWasValid = false;
            const linePath = validRows
              .map((row) => {
                const value = finiteNumber(row[item.id]);
                if (value === null) {
                  previousPointWasValid = false;
                  return '';
                }

                const command = previousPointWasValid ? 'L' : 'M';
                previousPointWasValid = true;
                return `${command} ${getX(Number(row.x)).toFixed(2)} ${getY(value, isRight).toFixed(2)}`;
              })
              .filter(Boolean)
              .join(' ');

            const fit = calculateLinearFit(
              validRows,
              item.id,
              xScale === 'logarithmic' ? Math.log10 : (x) => x
            );

            const hasRegression = fit.formula !== 'Insufficient data' && fit.formula !== 'Vertical X values';

            const fitStartX =
              xScale === 'logarithmic'
                ? Math.pow(10, xDomainMin)
                : xDomainMin;

            const fitEndX =
              xScale === 'logarithmic'
                ? Math.pow(10, xDomainMax)
                : xDomainMax;

            const fitStartTransformed =
              xScale === 'logarithmic'
                ? xDomainMin
                : fitStartX;

            const fitEndTransformed =
              xScale === 'logarithmic'
                ? xDomainMax
                : fitEndX;

            const fitStartY =
              fit.slope * fitStartTransformed + fit.intercept;

            const fitEndY =
              fit.slope * fitEndTransformed + fit.intercept;

            const dashPattern =
              item.style === 'dashed'
                ? '7 5'
                : item.style === 'dotted'
                  ? '2 5'
                  : undefined;

            return (
              <g key={item.id}>
                {/* Area shading: not used for scatter plots */}
                

                {/* Trendline */}
                {item.showTrendline && points.length > 1 && hasRegression && (
                  <line
                    x1={getX(fitStartX)}
                    y1={getY(fitStartY, isRight)}
                    x2={getX(fitEndX)}
                    y2={getY(fitEndY, isRight)}
                    stroke={item.color}
                    strokeWidth="1.5"
                    strokeDasharray="6 4"
                    opacity="0.8"
                  />
                )}

                {/* Main series line */}
                {points.length > 1 && item.style !== 'scatter' && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke={item.color}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={dashPattern}
                  />
                )}

                {/* Data markers */}
                {points.map((point, pointIndex) => (
                  <circle
                    key={`${item.id}-${pointIndex}`}
                    cx={point.xPos}
                    cy={point.yPos}
                    r={item.style === 'scatter' ? 4.5 : 3.5}
                    fill={item.color}
                    stroke={isDark ? '#0f172a' : '#ffffff'}
                    strokeWidth="1.5"
                  />
                ))}
              </g>
            );
          })}

          {/* Inspection cursor */}
          {hoveredRow && (
            <g className="graph-hover-cursor">
              <line
                x1={getX(Number(hoveredRow.x))}
                y1={padding.top}
                x2={getX(Number(hoveredRow.x))}
                y2={height - padding.bottom}
                stroke="#f59e0b"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />

              {series.map((item) => {
                const value = finiteNumber(hoveredRow[item.id]);

                if (value === null) return null;

                return (
                  <circle
                    key={`hover-${item.id}`}
                    cx={getX(Number(hoveredRow.x))}
                    cy={getY(value, item.yAxis === 'right')}
                    r="6"
                    fill={item.color}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                );
              })}
            </g>
          )}

          {/* Axis titles */}
          <text
            x={width / 2}
            y={height - 10}
            fill={isDark ? '#cbd5e1' : '#475569'}
            textAnchor="middle"
            fontFamily="sans-serif"
            fontSize="11"
            fontWeight="bold"
          >
            {xLabel} {xUnit ? `(${xUnit})` : ''}
            {xScale === 'logarithmic' ? ' — logarithmic' : ''}
          </text>

          <text
            x={18}
            y={height / 2}
            fill={isDark ? '#cbd5e1' : '#475569'}
            textAnchor="middle"
            transform={`rotate(-90, 18, ${height / 2})`}
            fontFamily="sans-serif"
            fontSize="11"
            fontWeight="bold"
          >
            {yLeftLabel} {yLeftUnit ? `(${yLeftUnit})` : ''}
          </text>

          {yRightLabel && rightSeries.length > 0 && (
            <text
              x={width - 15}
              y={height / 2}
              fill="#22d3ee"
              textAnchor="middle"
              transform={`rotate(90, ${width - 15}, ${height / 2})`}
              fontFamily="sans-serif"
              fontSize="11"
              fontWeight="bold"
            >
              {yRightLabel} {yRightUnit ? `(${yRightUnit})` : ''}
            </text>
          )}
        </svg>
      </div>

      {exportError && <p role="alert" className="mt-2 text-xs text-rose-400">{exportError}</p>}

      {/* Logarithmic-axis notice */}
      {hasInvalidLogValues && (
        <p className="mt-2 text-xs text-amber-500">
          Some rows were excluded because logarithmic X axes only support
          positive values.
        </p>
      )}

      {/* Hover measurements */}
      {hoveredRow && (
        <div
          className={`flex flex-wrap justify-between items-center p-3 rounded-xl border text-xs font-mono mt-3 gap-2 ${
            isDark
              ? 'bg-dark-900 border-white/10'
              : 'bg-slate-100 border-slate-200'
          }`}
        >
          <div className="flex items-center space-x-1.5 text-slate-400">
            <Eye className="w-3.5 h-3.5 text-amber-400" />

            <span>
              X ={' '}
              <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                {hoveredRow.x}
              </strong>
            </span>
          </div>

          {series.map((item) => (
            <span
              key={`value-${item.id}`}
              style={{ color: item.color }}
              className="font-semibold"
            >
              {item.label}:{' '}
              <strong>
                {finiteNumber(hoveredRow[item.id]) === null ? 'N/A' : hoveredRow[item.id]}
              </strong>{' '}
              {item.unit ? `(${item.unit})` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
