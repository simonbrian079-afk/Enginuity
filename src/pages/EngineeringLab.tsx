
import React, { useMemo, useState } from 'react';
import '../styles/engineering-lab.css';
import {
  FlaskConical,
  LineChart,
  Plus,
  Trash2,
  Download,
  BookOpen,
  Calculator,
  Sliders,
  Table,
  RotateCcw,
  Database,
} from 'lucide-react';

import { useTheme } from '../lib/theme';
import { ParameterControls } from '../components/lab/ParameterControls';
import { MeasurementPanel } from '../components/lab/MeasurementPanel';
import { LabGraph } from '../components/lab/LabGraph';
import { UniversalGraph } from '../components/lab/UniversalGraph';
import { AdvancedLab } from '../components/lab/AdvancedLab';
import { DataAnalysisPanel } from '../components/lab/DataAnalysisPanel';
import { NumericalMethodsLab } from '../components/lab/NumericalMethodsLab';
import { runSimulation } from '../services/lab/allSimulations';
import { exportLabReport, exportToCSV } from '../lib/graphUtils';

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
  l?: number;
  mode?: 'charging' | 'discharging' | 'energizing' | 'de-energizing';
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
  const firstIsCurrent = result.yLabel.toLowerCase().includes('current');
  const firstUnit = firstIsCurrent ? 'mA' : 'V';
  const secondUnit = firstIsCurrent ? 'V' : 'mA';
  return {
    title: result.title,
    xLabel: result.xLabel,
    xUnit: 'ms',
    xScale: 'linear',
    yLeftLabel: result.yLabel,
    yLeftUnit: firstUnit,
    yRightLabel: result.y2Label,
    yRightUnit: secondUnit,
    series: [
      { id: 'y1', label: result.yLabel, unit: firstUnit, color: '#E7B85C', yAxis: 'left', style: 'solid' },
      { id: 'y2', label: result.y2Label, unit: secondUnit, color: '#8FA6C4', yAxis: 'right', style: 'solid' },
    ],
    rows: result.data.map((d, i) => ({ id: `pt-${i}`, x: d.x, y1: d.y1, y2: d.y2 })),
  };
}



// ── Preset Samples ────────────────────────────────────────────────────────

const INITIAL_SERIES: CustomSeriesConfig[] = [
  {
    id: 'y1',
    label: 'Measurement A',
    unit: '',
    color: '#F0C46E',
    yAxis: 'left',
    style: 'solid',
    showTrendline: false,
  },
  {
    id: 'y2',
    label: 'Measurement B',
    unit: '',
    color: '#8FA6C4',
    yAxis: 'right',
    style: 'dashed',
    showTrendline: false,
  },
];

const INITIAL_ROWS: CustomTableRow[] = [];

// ── Custom Plotter & Data Studio ──────────────────────────────────────────

function CustomPlotterTab({ isDark }: { isDark: boolean }) {
  const [studioView, setStudioView] = useState<'data' | 'analysis'>('data');

  // Graph metadata and axis settings

  const [title, setTitle] = useState('Untitled measurement dataset');
  const [xLabel, setXLabel] = useState('Independent variable');
  const [xUnit, setXUnit] = useState('');
  const [xScale, setXScale] = useState<'linear' | 'log'>('linear');

  const [yLeftLabel, setYLeftLabel] = useState('Measured value');
  const [yLeftUnit, setYLeftUnit] = useState('');
  const [yRightLabel, setYRightLabel] = useState('Secondary measurement');
  const [yRightUnit, setYRightUnit] = useState('');

  // Series and data state

  const [seriesList, setSeriesList] =
    useState<CustomSeriesConfig[]>(INITIAL_SERIES);

  const [rows, setRows] =
    useState<CustomTableRow[]>(INITIAL_ROWS);
  const [dataSource, setDataSource] = useState<'sample' | 'user'>('user');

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

  const inputClass = `w-full text-sm rounded-md border-0 border-b px-2 py-2 outline-none font-mono bg-transparent ${
    isDark
      ? 'bg-dark-900/60 border-white/10 text-white'
      : 'bg-slate-50 border-slate-200 text-slate-900'
  }`;

  const selectClass =
    'w-full bg-transparent outline-none cursor-pointer font-mono';

  return (
    <div className="eng-lab-studio space-y-6">
      <div className="eng-lab-workflow" aria-label="Data Studio workflow">
        <div className="eng-lab-workflow-step">
          <span>01</span>
          <div><strong>Prepare data</strong><small>Enter or edit measurement values</small></div>
        </div>
        <div className="eng-lab-workflow-step">
          <span>02</span>
          <div><strong>Choose a chart</strong><small>Select the visualisation you need</small></div>
        </div>
        <div className="eng-lab-workflow-step">
          <span>03</span>
          <div><strong>Import &amp; analyse</strong><small>Load CSV, inspect statistics, export</small></div>
        </div>
      </div>

      <details className="eng-lab-inspector group">
        <summary className="eng-lab-inspector-trigger">
          <span><strong>Advanced chart settings</strong><small>Optional: edit axis labels, units, signal names, colours and trendlines</small></span>
          <span className="eng-lab-inspector-action">Open settings <span className="eng-lab-chevron">⌄</span></span>
        </summary>
      <div className="space-y-6">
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
              Plot Configuration
            </h3>
          </div>

          <button
            type="button"
            onClick={() => exportLabReport(graphConfig, [], 'User-entered or imported measurement dataset. Review units, instrument calibration and source conditions before formal use.')}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${isDark ? 'text-cyan-300 hover:bg-cyan-500/10' : 'text-cyan-700 hover:bg-cyan-50'}`}
          >
            <Download size={14} /> Data Analysis Report
          </button>
          <button
            type="button"
            onClick={() =>
              exportToCSV(graphConfig)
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
              Plot series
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
                className={`py-3 flex flex-col space-y-2.5 border-b ${isDark ? 'border-white/10' : 'border-slate-200'}`}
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
      </details>

      <div className="eng-lab-view-switch" role="tablist" aria-label="Dataset workspace">
        <button type="button" role="tab" aria-selected={studioView === 'data'} className={studioView === 'data' ? 'active' : ''} onClick={() => setStudioView('data')}>Measurements <span>{rows.length}</span></button>
        <button type="button" role="tab" aria-selected={studioView === 'analysis'} className={studioView === 'analysis' ? 'active' : ''} onClick={() => setStudioView('analysis')}>Import &amp; analysis</button>
      </div>

      {/* Editable measurements */}
      <div className="eng-lab-data-layout">

        {/* Editable measurement table */}

        <div className={`eng-lab-data-table ${studioView === 'data' ? '' : 'hidden'} space-y-4`}>
          <div
            className="space-y-4"
          >
            <div className="flex items-center justify-between">

              <div className="flex items-center gap-2">
                <Table size={16} className="text-primary-400" />

                <h4
                  className={`text-xs font-bold uppercase tracking-widest ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  01 / Measurement data
                </h4>
              </div>

              <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setSeriesList(INITIAL_SERIES.map((series) => ({ ...series }))); setRows(INITIAL_ROWS.map((row) => ({ ...row }))); setDataSource('sample'); }}
                className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border border-slate-500/20 text-slate-400 hover:text-primary-400 transition-all"
                title="Restore the illustrative sample dataset"
              >
                <RotateCcw size={12} /> Reset workspace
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
                Add measurement
              </button>
              </div>
            </div>

            <div className={`text-[11px] flex items-center gap-1.5 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
              <Database size={12} /> {dataSource === 'sample' ? 'Your measurement workspace is empty. Add rows or import a dataset to begin.' : 'Your dataset is ready for measurements. Each row is one observation: X is the independent variable and each signal column is a plotted value.'}
            </div>
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl">
              <table className="w-full text-left text-xs font-mono">

                <thead
                  className={`sticky top-0 backdrop-blur-md ${isDark ? 'bg-[#101820]/95 text-slate-400' : 'bg-white/95 text-slate-600'}`}
                >
                  <tr>
                    <th className="px-3 py-3 text-primary-400 font-semibold">
                      X ({xUnit || 'val'})
                    </th>

                    {seriesList.map((series) => (
                      <th
                        key={series.id}
                        className="px-3 py-3 font-semibold"
                        style={{ color: series.color }}
                      >
                        {series.label} ({series.unit})
                      </th>
                    ))}

                    <th className="px-2 py-3 w-8" />
                  </tr>
                </thead>

                <tbody className="divide-y divide-white/5">
                  {rows.length === 0 && (
                    <tr><td colSpan={seriesList.length + 2} className="px-3 py-8 text-center text-xs text-slate-500">No measurements yet. Add a row or import a CSV file.</td></tr>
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
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          step="any"
                          aria-label={`X measurement, row ${rowIndex + 1}`}
                          value={row.x}
                          onChange={(e) =>
                            handleCellChange(
                              rowIndex,
                              'x',
                              e.target.value
                            )
                          }
                          className={`w-full px-2 py-1.5 rounded-md bg-transparent outline-none font-mono transition-colors ${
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
                            aria-label={`${series.label}, row ${rowIndex + 1}`}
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

                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(rowIndex)}
                          className="text-slate-500 hover:text-red-400 p-1"
                          title="Delete row"
                          aria-label={`Delete measurement row ${rowIndex + 1}`}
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

        </div>

      {/* The chart follows the measurement editor so the workflow reads top-to-bottom. */}
      <div className="eng-lab-primary-graph">
        <UniversalGraph config={graphConfig} />
      </div>

      <div className={studioView === 'analysis' ? 'eng-lab-analysis-stage' : 'hidden'}>
        <div className="eng-lab-analysis-intro">
          <span>STEP 03 · ANALYSIS</span>
          <p>Import a dataset or inspect the selected signal's statistical properties and linear fit.</p>
        </div>
      <DataAnalysisPanel
        config={graphConfig}
        onImport={(importedRows, importedColumns) => {
          const palette = ['#D8AD58', '#8FA6C4', '#9B8AFB', '#68C995', '#F18B8B', '#7FA8F8', '#D68BCB', '#A5B6C4'];
          const targetSeries: CustomSeriesConfig[] = importedColumns?.length
            ? importedColumns.slice(0, 8).map((column, index) => ({
                id: column.id, label: column.label, unit: column.unit, color: palette[index % palette.length],
                yAxis: index === 1 ? 'right' : 'left', style: 'solid', showTrendline: false,
              }))
            : seriesList;
          if (importedColumns?.length) setSeriesList(targetSeries);
          setRows(importedRows.map((row) => ({
            id: row.id, x: row.x,
            ...Object.fromEntries(targetSeries.map((series) => [series.id, row[series.id] ?? ''])),
          })));
          setDataSource('user');
        }}
      />
      </div>
    </div>
  );
}

// ── Main Engineering Lab Page ─────────────────────────────────────────────

export default function EngineeringLab() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'simulations' | 'plotter' | 'advanced' | 'numerical'>('plotter');
  const [simulationType, setSimulationType] = useState<'rc' | 'rl'>('rc');

  const [params, setParams] = useState<RCParams>({
    vs: 10,
    r: 1000,
    c: 0.000001,
    mode: 'charging',
  });

  const simResult = useMemo(
    () => simulationType === 'rl'
      ? runSimulation({ type: 'rl', vs: params.vs, r: params.r, l: params.l, mode: params.mode === 'de-energizing' ? 'de-energizing' : 'energizing' })
      : runSimulation({ type: 'rc', vs: params.vs, r: params.r, c: params.c, mode: params.mode === 'discharging' ? 'discharging' : 'charging' }),
    [simulationType, params]
  );

  const experimentGraphConfig = useMemo(
    () => toGraphConfig(simResult),
    [simResult]
  );

  const tabs = [
    { id: 'simulations' as const, label: 'Circuit Lab', icon: <FlaskConical size={15} /> },
    { id: 'plotter' as const, label: 'Data Studio', icon: <LineChart size={15} /> },
    { id: 'advanced' as const, label: 'Simulation Studio', icon: <Sliders size={15} /> },
    { id: 'numerical' as const, label: 'Numerical Methods', icon: <Calculator size={15} /> },
  ];

  return (
    <div className={`eng-lab-shell max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-7 ${isDark ? "is-dark" : "is-light"}`}>

      {/* Unified Header */}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-6">

        <div>
          <div className="flex items-center space-x-3">

            <div
              className={`text-primary-400`}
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
              Circuit analysis · simulation · numerical computation · experimental data
            </span>
          </p>
        </div>

        {/* Global Export for RC Simulator */}

        {activeTab === 'simulations' && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => exportToCSV(experimentGraphConfig)} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${isDark ? 'bg-primary-500/10 text-primary-400 border border-primary-500/30 hover:bg-primary-500/20' : 'bg-primary-50 text-primary-700 border border-primary-200 hover:bg-primary-100'}`}>
              <Download size={16} /> Export Data
            </button>
            <button type="button" onClick={() => exportLabReport(experimentGraphConfig, Object.entries(simResult.summary).map(([name, value]) => [name, value]), simResult.explanations.join(' '))} className={`px-3 py-2 rounded-lg text-xs font-semibold ${isDark ? 'text-cyan-300 hover:bg-cyan-500/10' : 'text-cyan-700 hover:bg-cyan-50'}`}>
              Lab report
            </button>
          </div>
        )}
      </div>

      {/* Primary workspaces */}

      <div className="flex flex-wrap gap-3 border-b border-slate-500/20">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-3 -mb-px border-b-2 text-sm font-semibold transition-colors ${activeTab === tab.id ? 'border-primary-400 text-primary-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'}`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* First-time orientation: explain each workspace before showing its controls. */}
      <section className="eng-lab-guide" aria-live="polite">
        <div className="eng-lab-guide-kicker">WORKSPACE GUIDE</div>
        <div className="eng-lab-guide-copy">
          {activeTab === 'simulations' ? (
            <>
              <h2>Model a circuit response</h2>
              <p>Build and inspect circuit responses using adjustable component values, live calculations and engineering plots. RC and RL are starting examples—not the limits of the lab.</p>
              <span><strong>Start here:</strong> Choose a circuit model, then adjust its source and component values.</span>
            </>
          ) : activeTab === 'plotter' ? (
            <>
              <h2>Your data, your graph</h2>
              <p>Data Studio has three simple steps: enter measurements or import a CSV, choose a chart type in the graph toolbar, then open analysis for statistics and curve fitting.</p>
              <span><strong>1 · Data:</strong> Enter or edit measurements. <strong>2 · Chart:</strong> Choose a visualisation above the graph. <strong>3 · Analysis:</strong> Open “Import &amp; analysis” to load CSV data and inspect statistics.</span>
            </>
          ) : activeTab === 'advanced' ? (
            <>
              <h2>Explore simulation models</h2>
              <p>Search the available experiment models, adjust their parameters and inspect computed responses. Unavailable model families must be clearly identified rather than presented as completed simulations.</p>
              <span><strong>Start here:</strong> Choose an available model, then adjust its bench controls.</span>
            </>
          ) : (
            <>
              <h2>Apply numerical methods</h2>
              <p>Solve nonlinear equations, approximate definite integrals, differentiate functions and interpolate values with visible calculation traces.</p>
              <span><strong>Start here:</strong> Select a method, enter the function and parameters, then calculate.</span>
            </>
          )}
        </div>
      </section>

      {/* Dynamic Tab Content */}

      <div className="pt-2">

        {activeTab === 'simulations' ? (
          <div className="space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-500/15 pb-3">
              {(['rc', 'rl'] as const).map((kind) => (
                <button key={kind} type="button" onClick={() => setSimulationType(kind)} className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${simulationType === kind ? 'bg-cyan-500/12 text-cyan-500' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
                  {kind === 'rc' ? 'RC transient' : 'RL transient'}
                </button>
              ))}
            </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

            <div className="lg:col-span-4 space-y-6">
              <ParameterControls
                params={params}
                onChange={setParams}
                experimentType={simulationType}
              />

              <MeasurementPanel result={simResult} />
            </div>

            <div className="lg:col-span-8">
              <LabGraph config={experimentGraphConfig} />
            </div>
          </div>
          </div>
        ) : null}

        {activeTab === 'plotter' && (
          <CustomPlotterTab isDark={isDark} />
        )}

        {activeTab === 'advanced' && <AdvancedLab />}
        {activeTab === 'numerical' && <NumericalMethodsLab />}
      </div>
    </div>
  );
}
