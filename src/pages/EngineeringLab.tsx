
import React, { useMemo, useState } from 'react';
import {
  FlaskConical,
  LineChart,
  Plus,
  Trash2,
  Download,
  BookOpen,
  Sliders,
  Table,
  RotateCcw,
  Database,
} from 'lucide-react';

import { useTheme } from '../lib/theme';
import { ParameterControls } from '../components/lab/ParameterControls';
import { MeasurementPanel } from '../components/lab/MeasurementPanel';
import { LabGraph } from '../components/lab/LabGraph';
import { DataAnalysisPanel } from '../components/lab/DataAnalysisPanel';
import { runSimulation } from '../services/lab/allSimulations';

import type {
  TableGraphConfig,
  DataRow,
  GraphStyle,
} from '../types/lab';

// ── Types & Interfaces ────────────────────────────────────────────────────

interface RCParams {
  vs?: number;
  r?: number;
  c?: number;
  mode?: 'charging' | 'discharging';
}

interface CustomSeriesConfig {
  id: string;
  label: string;
  unit: string;
  color: string;
  yAxis: 'left' | 'right';
  style: GraphStyle;
  showTrendline: boolean;
}

interface CustomTableRow {
  id: string;
  x: number | string;
  [seriesId: string]: string | number;
}

// ── Helper Functions ──────────────────────────────────────────────────────

function toGraphConfig(
  result: ReturnType<typeof runSimulation>
): TableGraphConfig {
  return {
    title: result.title,
    xLabel: 'Time',
    xUnit: 'ms',
    xScale: 'linear',
    yLeftLabel: result.yLabel,
    yLeftUnit: 'V',
    yRightLabel: result.y2Label,
    yRightUnit: 'mA',

    series: [
      {
        id: 'y1',
        label: 'Capacitor Voltage',
        unit: 'V',
        color: '#F0C46E',
        yAxis: 'left',
        style: 'solid',
      },
      {
        id: 'y2',
        label: 'Current',
        unit: 'mA',
        color: '#22d3ee',
        yAxis: 'right',
        style: 'solid',
      },
    ],

    rows: result.data.map((d, i) => ({
      id: `pt-${i}`,
      x: d.x,
      y1: d.y1,
      y2: d.y2,
    })),
  };
}

function exportToCsv(config: TableGraphConfig, filename: string) {
  if (!config.rows.length) return;

  const escapeCsvValue = (value: unknown): string => {
    let text = String(value ?? '');
    if (typeof value === 'string' && !Number.isFinite(Number(text)) && /^[\s]*[=+@-]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };

  const headers = [
    `${config.xLabel || 'X'}${config.xUnit ? ` (${config.xUnit})` : ''}`,
    ...config.series.map((series) => `${series.label}${series.unit ? ` (${series.unit})` : ''}`),
  ];
  const csvContent = [
    headers.map(escapeCsvValue).join(','),
    ...config.rows.map((row) => [
      row.x,
      ...config.series.map((series) => row[series.id] ?? ''),
    ].map(escapeCsvValue).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF', csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeFilename = filename.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'engineering_data';
  link.href = url;
  link.download = `${safeFilename}_data.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Preset Samples ────────────────────────────────────────────────────────

const INITIAL_SERIES: CustomSeriesConfig[] = [
  {
    id: 'y1',
    label: 'Voltage (V1)',
    unit: 'V',
    color: '#F0C46E',
    yAxis: 'left',
    style: 'solid',
    showTrendline: false,
  },
  {
    id: 'y2',
    label: 'Current (I1)',
    unit: 'mA',
    color: '#22d3ee',
    yAxis: 'right',
    style: 'dashed',
    showTrendline: false,
  },
];

const INITIAL_ROWS: CustomTableRow[] = Array.from(
  { length: 11 },
  (_, i) => {
    const t = i * 0.5;

    return {
      id: `row-${i}`,
      x: Number(t.toFixed(1)),
      y1: Number((10 * (1 - Math.exp(-t / 1.5))).toFixed(2)),
      y2: Number((10 * Math.exp(-t / 1.5)).toFixed(2)),
    };
  }
);

// ── Custom Plotter & Data Studio ──────────────────────────────────────────

function CustomPlotterTab({ isDark }: { isDark: boolean }) {
  // Graph metadata and axis settings

  const [title, setTitle] = useState('Custom Circuit Analysis');
  const [xLabel, setXLabel] = useState('Time');
  const [xUnit, setXUnit] = useState('s');
  const [xScale, setXScale] = useState<'linear' | 'log'>('linear');

  const [yLeftLabel, setYLeftLabel] = useState('Voltage');
  const [yLeftUnit, setYLeftUnit] = useState('V');
  const [yRightLabel, setYRightLabel] = useState('Current');
  const [yRightUnit, setYRightUnit] = useState('mA');

  // Series and data state

  const [seriesList, setSeriesList] =
    useState<CustomSeriesConfig[]>(INITIAL_SERIES);

  const [rows, setRows] =
    useState<CustomTableRow[]>(INITIAL_ROWS);
  const [dataSource, setDataSource] = useState<'sample' | 'user'>('sample');

  // ── Table Row Operations ────────────────────────────────────────────────

  const handleCellChange = (
    rowIndex: number,
    key: string,
    value: string
  ) => {
    setDataSource('user');
    const updated = [...rows];

    const numVal = value === '' ? '' : Number(value);

    updated[rowIndex] = {
      ...updated[rowIndex],
      [key]: isNaN(numVal as number) ? value : numVal,
    };

    setRows(updated);
  };

  const addRow = () => {
    setDataSource('user');
    const lastX =
      rows.length > 0
        ? Number(rows[rows.length - 1].x) || 0
        : 0;

    const newRow: CustomTableRow = {
      id: `row-${Date.now()}-${rows.length}`,
      x: rows.length ? lastX + 1 : xScale === 'log' ? 1 : 0,
    };

    seriesList.forEach((series) => {
      newRow[series.id] = 0;
    });

    setRows([...rows, newRow]);
  };

  const removeRow = (index: number) => {
    setDataSource('user');
    setRows(rows.filter((_, i) => i !== index));
  };

  // ── Series Operations ───────────────────────────────────────────────────

  const addSeries = () => {
    if (seriesList.length >= 8) return;
    setDataSource('user');
    let suffix = seriesList.length + 1;
    while (seriesList.some((series) => series.id === `y${suffix}`)) suffix += 1;
    const newId = `y${suffix}`;

    const colors = [
      '#f43f5e',
      '#a855f7',
      '#10b981',
      '#3b82f6',
      '#f59e0b',
    ];

    const color = colors[seriesList.length % colors.length];

    const newSeries: CustomSeriesConfig = {
      id: newId,
      label: `Signal ${seriesList.length + 1}`,
      unit: 'V',
      color,
      yAxis: 'left',
      style: 'solid',
      showTrendline: false,
    };

    setSeriesList([...seriesList, newSeries]);

    setRows(
      rows.map((row) => ({
        ...row,
        [newId]: 0,
      }))
    );
  };

  const removeSeries = (id: string) => {
    if (seriesList.length <= 1) return;
    setDataSource('user');

    setSeriesList(
      seriesList.filter((series) => series.id !== id)
    );

    setRows(
      rows.map((row) => {
        const copy = { ...row };
        delete copy[id];
        return copy;
      })
    );
  };

  const updateSeries = <K extends keyof CustomSeriesConfig,>(
    id: string,
    key: K,
    value: CustomSeriesConfig[K]
  ) => {
    setSeriesList(
      seriesList.map((series) =>
        series.id === id
          ? ({ ...series, [key]: value } as CustomSeriesConfig)
          : series
      )
    );
  };

  // ── Convert to LabGraph Structure ───────────────────────────────────────

  const graphConfig: TableGraphConfig = useMemo(
    () => ({
      title,
      xLabel,
      xUnit,

      xScale:
        xScale === 'log'
          ? 'logarithmic'
          : 'linear',

      yLeftLabel,
      yLeftUnit,
      yRightLabel,
      yRightUnit,

      series: seriesList.map((series) => ({
        id: series.id,
        label: series.label,
        unit: series.unit,
        color: series.color,
        yAxis: series.yAxis,

        // Preserve the selected graph style.
        style: series.style,
        showTrendline: series.showTrendline,
      })),

      rows: rows.map((row) => {
        const parsedRow: DataRow = {
          id: row.id,
          x: typeof row.x === 'string' && row.x.trim() === '' ? NaN : Number(row.x),
        };
        seriesList.forEach((series) => {
          parsedRow[series.id] = row[series.id] ?? '';
        });
        return parsedRow;
      }),
    }),
    [
      title,
      xLabel,
      xUnit,
      xScale,
      yLeftLabel,
      yLeftUnit,
      yRightLabel,
      yRightUnit,
      seriesList,
      rows,
    ]
  );

  // ── Shared Input Styling ────────────────────────────────────────────────

  const inputClass = `w-full text-xs rounded-xl border px-3 py-2 outline-none font-mono ${
    isDark
      ? 'bg-dark-900/60 border-white/10 text-white'
      : 'bg-slate-50 border-slate-200 text-slate-900'
  }`;

  const selectClass =
    'w-full bg-transparent outline-none cursor-pointer font-mono';

  return (
    <div className="space-y-8">

      {/* Plot Settings and Axis Configuration */}

      <div
        className={`rounded-2xl border p-6 space-y-6 ${
          isDark
            ? 'bg-dark-800/60 border-white/10'
            : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-700/20">
          <div className="flex items-center gap-2">
            <Sliders
              size={18}
              className={
                isDark
                  ? 'text-primary-400'
                  : 'text-primary-700'
              }
            />

            <h3
              className={`text-base font-bold ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}
            >
              Plot & Axes Setup (MATLAB Style)
            </h3>
          </div>

          <button
            type="button"
            onClick={() =>
              exportToCsv(graphConfig, title || 'custom_plot')
            }
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              isDark
                ? 'bg-primary-500/10 text-primary-400 border border-primary-500/30 hover:bg-primary-500/20'
                : 'bg-primary-50 text-primary-700 border border-primary-200 hover:bg-primary-100'
            }`}
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>

        {/* Plot Title and X-Axis Controls */}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              Plot Title
            </label>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              X-Axis Label
            </label>

            <input
              type="text"
              value={xLabel}
              onChange={(e) => setXLabel(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              X-Axis Unit
            </label>

            <input
              type="text"
              value={xUnit}
              onChange={(e) => setXUnit(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              X Scale Type
            </label>

            <select
              value={xScale}
              onChange={(e) =>
                setXScale(e.target.value as 'linear' | 'log')
              }
              className={`${inputClass} cursor-pointer`}
            >
              <option value="linear">Linear Scale</option>
              <option value="log">Logarithmic Scale</option>
            </select>
          </div>
        </div>

        {/* Y-Axes Configuration */}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-700/20">

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              Y-Left Label
            </label>

            <input
              type="text"
              value={yLeftLabel}
              onChange={(e) => setYLeftLabel(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              Y-Left Unit
            </label>

            <input
              type="text"
              value={yLeftUnit}
              onChange={(e) => setYLeftUnit(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              Y-Right Label (Dual Axis)
            </label>

            <input
              type="text"
              value={yRightLabel}
              onChange={(e) => setYRightLabel(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400">
              Y-Right Unit
            </label>

            <input
              type="text"
              value={yRightUnit}
              onChange={(e) => setYRightUnit(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {/* Series Manager */}

        <div className="space-y-3 pt-2 border-t border-slate-700/20">

          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest">
              Active Plot Series
            </span>

            <button
              type="button"
              onClick={addSeries}
              disabled={seriesList.length >= 8}
              title={seriesList.length >= 8 ? 'Maximum of 8 plotted series' : 'Add a plotted series'}
              className="flex items-center gap-1 text-xs font-semibold text-primary-400 hover:text-primary-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Plus size={14} />
              Add Y-Series
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">

            {seriesList.map((series) => (
              <div
                key={series.id}
                className={`p-3 rounded-xl border flex flex-col space-y-2.5 ${
                  isDark
                    ? 'bg-dark-900/80 border-white/8'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">

                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={series.color}
                      onChange={(e) =>
                        updateSeries(
                          series.id,
                          'color',
                          e.target.value
                        )
                      }
                      className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
                    />

                    <input
                      type="text"
                      value={series.label}
                      onChange={(e) =>
                        updateSeries(
                          series.id,
                          'label',
                          e.target.value
                        )
                      }
                      className={`text-xs font-bold bg-transparent border-b outline-none ${
                        isDark
                          ? 'border-white/20 text-white'
                          : 'border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>

                  {seriesList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSeries(series.id)}
                      className="text-slate-500 hover:text-red-400 transition-colors"
                      title="Remove series"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">

                  {/* Unit */}

                  <div>
                    <label className="text-slate-500 block">
                      Unit
                    </label>

                    <input
                      type="text"
                      value={series.unit}
                      onChange={(e) =>
                        updateSeries(
                          series.id,
                          'unit',
                          e.target.value
                        )
                      }
                      className={`w-full bg-transparent font-mono outline-none border-b ${
                        isDark
                          ? 'border-white/10 text-slate-200'
                          : 'border-slate-300 text-slate-800'
                      }`}
                    />
                  </div>

                  {/* Axis */}

                  <div>
                    <label className="text-slate-500 block">
                      Axis
                    </label>

                    <select
                      value={series.yAxis}
                      onChange={(e) =>
                        updateSeries(
                          series.id,
                          'yAxis',
                          e.target.value as 'left' | 'right'
                        )
                      }
                      className={selectClass}
                    >
                      <option
                        value="left"
                        className={isDark ? 'bg-slate-900' : ''}
                      >
                        Left
                      </option>

                      <option
                        value="right"
                        className={isDark ? 'bg-slate-900' : ''}
                      >
                        Right
                      </option>
                    </select>
                  </div>

                  {/* Graph Style */}

                  <div>
                    <label className="text-slate-500 block">
                      Style
                    </label>

                    <select
                      value={series.style}
                      onChange={(e) =>
                        updateSeries(
                          series.id,
                          'style',
                          e.target.value as GraphStyle
                        )
                      }
                      className={selectClass}
                    >
                      <option
                        value="solid"
                        className={isDark ? 'bg-slate-900' : ''}
                      >
                        Solid
                      </option>

                      <option
                        value="dashed"
                        className={isDark ? 'bg-slate-900' : ''}
                      >
                        Dashed
                      </option>

                      <option
                        value="dotted"
                        className={isDark ? 'bg-slate-900' : ''}
                      >
                        Dotted
                      </option>

                      <option
                        value="scatter"
                        className={isDark ? 'bg-slate-900' : ''}
                      >
                        Scatter
                      </option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={series.showTrendline}
                    onChange={(event) => updateSeries(series.id, 'showTrendline', event.target.checked)}
                    className="accent-primary-500"
                  />
                  Show linear trendline
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Data Table and Live Graph */}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* Editable measurement table */}

        <div className="lg:col-span-5 space-y-4">
          <div
            className={`rounded-2xl border p-4 space-y-4 ${
              isDark
                ? 'bg-dark-800/60 border-white/10'
                : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between">

              <div className="flex items-center gap-2">
                <Table size={16} className="text-primary-400" />

                <h4
                  className={`text-xs font-bold uppercase tracking-widest ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Data Table Inputs
                </h4>
              </div>

              <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setSeriesList(INITIAL_SERIES.map((series) => ({ ...series }))); setRows(INITIAL_ROWS.map((row) => ({ ...row }))); setDataSource('sample'); }}
                className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border border-slate-500/20 text-slate-400 hover:text-primary-400 transition-all"
                title="Restore the illustrative sample dataset"
              >
                <RotateCcw size={12} /> Reset sample
              </button>
              <button
                type="button"
                onClick={() => { setRows([]); setDataSource('user'); }}
                className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border border-slate-500/20 text-slate-400 hover:text-rose-400 transition-all"
                title="Clear all measurement rows"
              >
                <Trash2 size={12} /> Clear
              </button>
              <button
                type="button"
                onClick={addRow}
                className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-primary-500/10 text-primary-400 hover:bg-primary-500/20 transition-all border border-primary-500/20"
              >
                <Plus size={13} />
                Add Row
              </button>
              </div>
            </div>

            <div className={`text-[11px] flex items-center gap-1.5 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
              <Database size={12} /> {dataSource === 'sample' ? 'Illustrative sample dataset — replace it with measured data or import a CSV.' : 'User-entered or imported dataset.'}
            </div>
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl border border-white/5">
              <table className="w-full text-left text-xs font-mono">

                <thead
                  className={`sticky top-0 ${
                    isDark
                      ? 'bg-dark-900 text-slate-400'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <tr>
                    <th className="p-2.5 border-b border-white/10">
                      #
                    </th>

                    <th className="p-2.5 border-b border-white/10 text-primary-400">
                      X ({xUnit || 'val'})
                    </th>

                    {seriesList.map((series) => (
                      <th
                        key={series.id}
                        className="p-2.5 border-b border-white/10"
                        style={{ color: series.color }}
                      >
                        {series.label} ({series.unit})
                      </th>
                    ))}

                    <th className="p-2.5 border-b border-white/10 w-8" />
                  </tr>
                </thead>

                <tbody className="divide-y divide-white/5">
                  {rows.length === 0 && (
                    <tr><td colSpan={seriesList.length + 3} className="px-3 py-8 text-center text-xs text-slate-500">No measurements yet. Add a row or import a CSV file.</td></tr>
                  )}

                  {rows.map((row, rowIndex) => (
                    <tr
                      key={row.id}
                      className={
                        isDark
                          ? 'hover:bg-white/5'
                          : 'hover:bg-slate-50'
                      }
                    >
                      <td className="p-2 text-slate-500 font-sans">
                        {rowIndex + 1}
                      </td>

                      <td className="p-1">
                        <input
                          type="number"
                          step="any"
                          value={row.x}
                          onChange={(e) =>
                            handleCellChange(
                              rowIndex,
                              'x',
                              e.target.value
                            )
                          }
                          className={`w-full px-2 py-1 rounded bg-transparent outline-none font-mono ${
                            isDark
                              ? 'focus:bg-dark-900 text-white'
                              : 'focus:bg-white text-slate-900'
                          }`}
                        />
                      </td>

                      {seriesList.map((series) => (
                        <td key={series.id} className="p-1">
                          <input
                            type="number"
                            step="any"
                            value={row[series.id] ?? ''}
                            onChange={(e) =>
                              handleCellChange(
                                rowIndex,
                                series.id,
                                e.target.value
                              )
                            }
                            className={`w-full px-2 py-1 rounded bg-transparent outline-none font-mono ${
                              isDark
                                ? 'focus:bg-dark-900 text-white'
                                : 'focus:bg-white text-slate-900'
                            }`}
                          />
                        </td>
                      ))}

                      <td className="p-1 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(rowIndex)}
                          className="text-slate-500 hover:text-red-400 p-1"
                          title="Delete row"
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Live Lab Graph */}

        <div className="lg:col-span-7">
          <LabGraph config={graphConfig} />
        </div>
      </div>

      <DataAnalysisPanel
        config={graphConfig}
        onImport={(importedRows) => { setRows(importedRows.map((row) => ({
          id: row.id,
          x: row.x,
          ...Object.fromEntries(seriesList.map((series) => [series.id, row[series.id] ?? ''])),
        }))); setDataSource('user'); }}
      />
    </div>
  );
}

// ── Main Engineering Lab Page ─────────────────────────────────────────────

export default function EngineeringLab() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] =
    useState<'rc' | 'plotter'>('rc');

  const [params, setParams] = useState<RCParams>({
    vs: 10,
    r: 1000,
    c: 0.000001,
    mode: 'charging',
  });

  const simResult = useMemo(
    () => runSimulation({ type: 'rc', ...params }),
    [params]
  );

  const rcGraphConfig = useMemo(
    () => toGraphConfig(simResult),
    [simResult]
  );

  const tabs = [
    {
      id: 'rc' as const,
      label: 'RC Simulator',
      icon: <FlaskConical size={14} />,
    },
    {
      id: 'plotter' as const,
      label: 'Custom Plotter & Data Studio',
      icon: <LineChart size={14} />,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

      {/* Unified Header */}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-6">

        <div>
          <div className="flex items-center space-x-3">

            <div
              className={`p-2.5 rounded-xl border ${
                isDark
                  ? 'bg-primary-900/30 border-primary-500/40 text-primary-400'
                  : 'bg-primary-100/70 border-primary-600/40 text-primary-700'
              }`}
            >
              <FlaskConical className="w-6 h-6" />
            </div>

            <h1
              className={`text-2xl font-bold tracking-tight ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}
            >
              Engineering Lab
            </h1>
          </div>

          <p className="text-xs text-slate-400 flex items-center space-x-2 mt-2">
            <BookOpen className="w-4 h-4" />

            <span>
              RC transient simulation, measurement tables, plotting and numerical analysis
            </span>
          </p>
        </div>

        {/* Global Export for RC Simulator */}

        {activeTab === 'rc' && (
          <button
            type="button"
            onClick={() =>
              exportToCsv(rcGraphConfig, 'rc_circuit')
            }
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              isDark
                ? 'bg-primary-500/10 text-primary-400 border border-primary-500/30 hover:bg-primary-500/20'
                : 'bg-primary-50 text-primary-700 border border-primary-200 hover:bg-primary-100'
            }`}
          >
            <Download size={16} />
            Export Data
          </button>
        )}
      </div>

      {/* Primary Navigation Tabs */}

      <div
        className={`flex gap-1 p-1 rounded-xl w-fit ${
          isDark
            ? 'bg-dark-800/60 border border-white/8'
            : 'bg-slate-100 border border-slate-200'
        }`}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
              activeTab === tab.id
                ? isDark
                  ? 'bg-primary-900/40 text-primary-300 border border-primary-500/30'
                  : 'bg-white text-primary-700 shadow-sm border border-primary-200'
                : isDark
                  ? 'text-slate-500 hover:text-slate-300'
                  : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Dynamic Tab Content */}

      <div className="pt-2">

        {activeTab === 'rc' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

            <div className="lg:col-span-4 space-y-6">
              <ParameterControls
                params={params}
                onChange={setParams}
              />

              <MeasurementPanel result={simResult} />
            </div>

            <div className="lg:col-span-8">
              <LabGraph config={rcGraphConfig} />
            </div>
          </div>
        )}

        {activeTab === 'plotter' && (
          <CustomPlotterTab isDark={isDark} />
        )}
      </div>
    </div>
  );
}
