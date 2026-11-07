import React, { useState } from 'react';
import { TableGraphConfig, SeriesConfig, DataRow } from '../../types/lab';
import { Plus, Trash2, FileSpreadsheet, Download, Upload, Calculator, TrendingUp, FileImage, Layers } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { calculateLinearFit, evaluateCalculatedRows, exportToCSV, exportSVGToPNG, exportFullBundle } from '../../lib/graphUtils';

interface Props {
  config: TableGraphConfig;
  onChange: (updated: TableGraphConfig) => void;
  onLoadPreset: (presetKey: string) => void;
}

export const DataTable: React.FC<Props> = ({ config, onChange, onLoadPreset }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [csvInput, setCsvInput] = useState('');
  const [showCsvModal, setShowCsvModal] = useState(false);

  const svgId = 'lab-graph-svg';

  const handleCellChange = (rowId: string, field: string, value: string) => {
    const numValue = parseFloat(value) || 0;
    const rawRows = config.rows.map((r) => (r.id === rowId ? { ...r, [field]: numValue } : r));
    const computedRows = evaluateCalculatedRows(rawRows, config.series);
    onChange({ ...config, rows: computedRows });
  };

  const handleFormulaChange = (seriesId: string, newFormula: string) => {
    const updatedSeries = config.series.map((s) => (s.id === seriesId ? { ...s, formula: newFormula } : s));
    const recomputedRows = evaluateCalculatedRows(config.rows, updatedSeries);
    onChange({ ...config, series: updatedSeries, rows: recomputedRows });
  };

  const addRow = () => {
    const lastX = config.rows.length ? Number(config.rows[config.rows.length - 1].x) : 0;
    const newRow: DataRow = { id: `row-${Date.now()}`, x: lastX + 1 };
    config.series.forEach((s) => {
      newRow[s.id] = 0;
    });
    const rawRows = [...config.rows, newRow];
    onChange({ ...config, rows: evaluateCalculatedRows(rawRows, config.series) });
  };

  const deleteRow = (rowId: string) => {
    if (config.rows.length <= 2) return;
    onChange({
      ...config,
      rows: config.rows.filter((r) => r.id !== rowId),
    });
  };

  const addSeriesColumn = (isFormula = false) => {
    const newId = `y_${Date.now()}`;
    const colors = ['#ec4899', '#10b981', '#f59e0b', '#a855f7', '#3b82f6'];
    const newSeries: SeriesConfig = {
      id: newId,
      label: isFormula ? `Calc ${config.series.length + 1}` : `Series ${config.series.length + 1}`,
      unit: '',
      color: colors[config.series.length % colors.length],
      yAxis: config.series.length > 0 ? 'right' : 'left',
      style: 'solid',
      showTrendline: false,
      formula: isFormula ? 'x * 2' : undefined,
    };

    const rawRows = config.rows.map((r) => ({ ...r, [newId]: 0 }));
    const updatedSeries = [...config.series, newSeries];
    onChange({
      ...config,
      series: updatedSeries,
      rows: evaluateCalculatedRows(rawRows, updatedSeries),
    });
  };

  const handleCsvImport = () => {
    const lines = csvInput.trim().split('\n');
    if (lines.length < 2) return;

    const headers = lines[0].split(',').map((h) => h.trim());
    const xHeader = headers[0] || 'X';
    const yHeaders = headers.slice(1);

    const newSeries: SeriesConfig[] = yHeaders.map((h, idx) => ({
      id: `y_${idx}`,
      label: h || `Series ${idx + 1}`,
      unit: '',
      color: ['#F0C46E', '#22d3ee', '#10b981', '#a855f7'][idx % 4],
      yAxis: idx === 0 ? 'left' : 'right',
      style: 'solid',
      showTrendline: false,
    }));

    const newRows: DataRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(',').map((p) => parseFloat(p.trim()) || 0);
      const rowObj: DataRow = { id: `csv-${i}`, x: parts[0] };
      newSeries.forEach((s, sIdx) => {
        rowObj[s.id] = parts[sIdx + 1] ?? 0;
      });
      newRows.push(rowObj);
    }

    onChange({
      ...config,
      xLabel: xHeader,
      series: newSeries,
      rows: newRows,
    });
    setShowCsvModal(false);
    setCsvInput('');
  };

  return (
    <div className={`p-5 rounded-2xl border backdrop-blur-sm transition-all shadow-xl ${
      isDark ? 'bg-dark-800/60 border-white/10' : 'bg-white border-slate-200'
    }`}>
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 border-slate-700/30">
        <div className="flex items-center space-x-2">
          <FileSpreadsheet className={`w-5 h-5 ${isDark ? 'text-primary-400' : 'text-primary-600'}`} />
          <h2 className={`font-semibold text-sm ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            Interactive Data Grid & Studio
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <select
            onChange={(e) => onLoadPreset(e.target.value)}
            className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium outline-none ${
              isDark ? 'bg-dark-900 border-white/10 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-700'
            }`}
          >
            <option value="">Load Template...</option>
            <option value="rc">RC Circuit Decay</option>
            <option value="diode">Diode I-V Curve</option>
            <option value="stress">Stress-Strain Curve</option>
            <option value="blank">Blank Workspace</option>
          </select>

          <button
            onClick={() => setShowCsvModal(true)}
            className="flex items-center space-x-1 text-xs px-2.5 py-1.5 rounded-lg bg-slate-700/40 text-slate-200 hover:bg-slate-700/70 transition-all"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>

          <button
            onClick={() => exportSVGToPNG(svgId, (config.title || 'graph').toLowerCase().replace(/\s+/g, '_'))}
            className="flex items-center space-x-1 text-xs px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/30 transition-all font-medium"
            title="Download Plot PNG Image"
          >
            <FileImage className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>

          <button
            onClick={() => exportToCSV(config)}
            className="flex items-center space-x-1 text-xs px-2.5 py-1.5 rounded-lg bg-primary-500/20 text-primary-400 border border-primary-500/30 hover:bg-primary-500/30 transition-all font-medium"
            title="Download CSV Dataset"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            onClick={() => exportFullBundle(config, svgId)}
            className="flex items-center space-x-1 text-xs px-2.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/30 transition-all font-semibold"
            title="Export Both PNG Graph and CSV Data"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Export All</span>
          </button>
        </div>
      </div>

      {/* Axis Titles Inputs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 text-xs">
        <div>
          <label className="text-slate-400 block mb-1">Graph Title</label>
          <input
            type="text"
            value={config.title}
            onChange={(e) => onChange({ ...config, title: e.target.value })}
            className={`w-full px-2.5 py-1 rounded-lg border font-mono ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>
        <div>
          <label className="text-slate-400 block mb-1">X-Axis Label</label>
          <input
            type="text"
            value={config.xLabel}
            onChange={(e) => onChange({ ...config, xLabel: e.target.value })}
            className={`w-full px-2.5 py-1 rounded-lg border font-mono ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>
        <div>
          <label className="text-slate-400 block mb-1">Left Y Label</label>
          <input
            type="text"
            value={config.yLeftLabel}
            onChange={(e) => onChange({ ...config, yLeftLabel: e.target.value })}
            className={`w-full px-2.5 py-1 rounded-lg border font-mono ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>
        <div>
          <label className="text-slate-400 block mb-1">Right Y Label</label>
          <input
            type="text"
            value={config.yRightLabel || ''}
            placeholder="Optional Axis"
            onChange={(e) => onChange({ ...config, yRightLabel: e.target.value })}
            className={`w-full px-2.5 py-1 rounded-lg border font-mono ${
              isDark ? 'bg-dark-900 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />
        </div>
      </div>

      {/* Spreadsheet Table */}
      <div className="overflow-x-auto max-h-64 overflow-y-auto border rounded-xl border-slate-700/30 mt-2">
        <table className="w-full text-left text-xs font-mono border-collapse">
          <thead>
            <tr className={isDark ? 'bg-dark-900 text-slate-300' : 'bg-slate-100 text-slate-700'}>
              <th className="p-2 border-b border-r border-slate-700/30 w-10 text-center">#</th>
              <th className="p-2 border-b border-r border-slate-700/30 min-w-[90px]">
                {config.xLabel || 'X'}
              </th>
              {config.series.map((s) => (
                <th key={s.id} className="p-2 border-b border-r border-slate-700/30 min-w-[150px]">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span style={{ color: s.color }} className="font-bold">
                      {s.label}
                    </span>
                    <input
                      type="color"
                      value={s.color}
                      onChange={(e) => {
                        const updatedSeries = config.series.map((item) =>
                          item.id === s.id ? { ...item, color: e.target.value } : item
                        );
                        onChange({ ...config, series: updatedSeries });
                      }}
                      className="w-4 h-4 rounded cursor-pointer border-none bg-transparent"
                    />
                  </div>

                  {s.formula !== undefined && (
                    <div className="mb-1.5 flex items-center gap-1">
                      <span className="text-[10px] text-amber-400 font-bold">f(x)=</span>
                      <input
                        type="text"
                        value={s.formula}
                        placeholder="e.g. x * 2"
                        onChange={(e) => handleFormulaChange(s.id, e.target.value)}
                        className={`w-full px-1.5 py-0.5 text-[10px] rounded border font-mono ${
                          isDark ? 'bg-dark-900 border-amber-500/40 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                    <button
                      onClick={() => {
                        const updatedSeries: SeriesConfig[] = config.series.map((item): SeriesConfig =>
                          item.id === s.id
                            ? { ...item, yAxis: item.yAxis === 'left' ? 'right' : 'left' }
                            : item
                        );
                        onChange({ ...config, series: updatedSeries });
                      }}
                      className={`px-1 rounded border ${
                        s.yAxis === 'right' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      Axis: {s.yAxis.toUpperCase()}
                    </button>

                    <button
                      onClick={() => {
                        const updatedSeries: SeriesConfig[] = config.series.map((item): SeriesConfig =>
                          item.id === s.id ? { ...item, showTrendline: !item.showTrendline } : item
                        );
                        onChange({ ...config, series: updatedSeries });
                      }}
                      className={`p-0.5 rounded border ${
                        s.showTrendline ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-slate-800 text-slate-500 border-slate-700'
                      }`}
                      title="Toggle Linear Regression Trendline"
                    >
                      <TrendingUp className="w-3 h-3" />
                    </button>
                  </div>
                </th>
              ))}
              <th className="p-2 border-b border-slate-700/30 w-10 text-center">Del</th>
            </tr>
          </thead>
          <tbody>
            {config.rows.map((row, idx) => (
              <tr key={row.id} className={isDark ? 'hover:bg-white/5' : 'hover:bg-slate-50'}>
                <td className="p-2 border-b border-r border-slate-700/30 text-center text-slate-500">
                  {idx + 1}
                </td>
                <td className="p-1 border-b border-r border-slate-700/30">
                  <input
                    type="number"
                    step="any"
                    value={row.x}
                    onChange={(e) => handleCellChange(row.id, 'x', e.target.value)}
                    className={`w-full px-1.5 py-0.5 rounded outline-none ${
                      isDark ? 'bg-transparent text-white focus:bg-dark-900' : 'bg-transparent text-slate-900 focus:bg-white'
                    }`}
                  />
                </td>
                {config.series.map((s) => (
                  <td key={s.id} className="p-1 border-b border-r border-slate-700/30">
                    <input
                      type="number"
                      step="any"
                      disabled={s.formula !== undefined}
                      value={row[s.id] ?? 0}
                      onChange={(e) => handleCellChange(row.id, s.id, e.target.value)}
                      className={`w-full px-1.5 py-0.5 rounded outline-none ${
                        s.formula !== undefined
                          ? 'text-amber-400 font-bold opacity-80 cursor-not-allowed'
                          : isDark
                          ? 'bg-transparent text-white focus:bg-dark-900'
                          : 'bg-transparent text-slate-900 focus:bg-white'
                      }`}
                    />
                  </td>
                ))}
                <td className="p-1 border-b border-slate-700/30 text-center">
                  <button onClick={() => deleteRow(row.id)} className="p-1 text-slate-500 hover:text-red-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Grid Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
        <div className="flex items-center gap-2">
          <button
            onClick={addRow}
            className="flex items-center space-x-1 text-xs px-3 py-1.5 rounded-lg bg-slate-700/40 text-slate-200 hover:bg-slate-700/70 transition-all font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Row</span>
          </button>
          <button
            onClick={() => addSeriesColumn(false)}
            className="flex items-center space-x-1 text-xs px-3 py-1.5 rounded-lg bg-slate-700/40 text-slate-200 hover:bg-slate-700/70 transition-all font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Y-Column</span>
          </button>
          <button
            onClick={() => addSeriesColumn(true)}
            className="flex items-center space-x-1 text-xs px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 hover:bg-amber-500/30 transition-all font-medium"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Add Formula Column</span>
          </button>
        </div>
      </div>

      {/* Regression Summaries */}
      <div className="mt-4 pt-3 border-t border-slate-700/30 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
        {config.series.map((s) => {
          const fit = calculateLinearFit(config.rows, s.id);
          return (
            <div key={`fit-${s.id}`} className={`p-2.5 rounded-xl border ${isDark ? 'bg-dark-900/80 border-white/5' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between mb-1">
                <span style={{ color: s.color }} className="font-bold">{s.label} Fit</span>
                <span className="text-[10px] text-slate-400">R² = {fit.rSquared.toFixed(4)}</span>
              </div>
              <div className="text-slate-300 text-[11px] font-semibold">{fit.formula}</div>
            </div>
          );
        })}
      </div>

      {/* CSV Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className={`p-6 rounded-2xl max-w-lg w-full border ${isDark ? 'bg-dark-900 border-white/10' : 'bg-white border-slate-200'}`}>
            <h3 className={`text-sm font-semibold mb-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Import CSV Raw Data
            </h3>
            <textarea
              rows={6}
              value={csvInput}
              onChange={(e) => setCsvInput(e.target.value)}
              placeholder={`Time, Voltage, Current\n0, 0, 10\n10, 6.32, 3.68\n20, 8.65, 1.35`}
              className={`w-full p-3 font-mono text-xs rounded-xl border outline-none mb-4 ${
                isDark ? 'bg-dark-800 border-white/10 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
            <div className="flex justify-end gap-2 text-xs">
              <button onClick={() => setShowCsvModal(false)} className="px-4 py-2 text-slate-400 hover:text-white">
                Cancel
              </button>
              <button onClick={handleCsvImport} className="px-4 py-2 bg-primary-500 text-black font-semibold rounded-xl">
                Plot Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};