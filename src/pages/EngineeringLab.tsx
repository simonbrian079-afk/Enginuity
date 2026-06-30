import { useState } from 'react';
import { motion } from 'framer-motion';
import { solve } from '../lib/solver';
import type { SolveResult } from '../lib/supabase';
import CircuitGraph from '../components/CircuitGraph';
import { useTheme } from '../lib/theme';

const EXPERIMENTS = [
  { id: 'ohm', label: "Ohm's Law", inputs: ['V (volts)', 'R (ohms)'], query: (v: string[]) => `V=${v[0]}V R=${v[1]}Ω` },
  { id: 'rc', label: 'RC Charging', inputs: ['R (ohms)', 'C (farads)', 'V (volts)'], query: (v: string[]) => `RC circuit R=${v[0]} C=${v[1]} V=${v[2]}` },
  { id: 'parallel', label: 'Parallel Resistors', inputs: ['R1 (ohms)', 'R2 (ohms)', 'V (volts)'], query: (v: string[]) => `parallel R1=${v[0]} R2=${v[1]} V=${v[2]}` },
  { id: 'divider', label: 'Voltage Divider', inputs: ['R1 (ohms)', 'R2 (ohms)', 'Vin (volts)'], query: (v: string[]) => `voltage divider R1=${v[0]} R2=${v[1]} Vin=${v[2]}` },
];

export default function EngineeringLab() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [selected, setSelected] = useState(EXPERIMENTS[0].id);
  const [inputs, setInputs] = useState<string[]>(['12', '4']);
  const [result, setResult] = useState<SolveResult | null>(null);

  const exp = EXPERIMENTS.find(e => e.id === selected)!;

  const handleSelect = (id: string) => {
    setSelected(id);
    setInputs([]);
    setResult(null);
  };

  const handleRun = () => {
    const q = exp.query(inputs);
    setResult(solve(q));
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-8"
      style={{ maxWidth: '860px', margin: '0 auto' }}
    >
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h2 className={`text-xl font-semibold font-mono ${isDark ? 'text-primary-400' : 'text-primary-700'}`}>
          Engineering Lab
        </h2>
        <p className={`text-sm mt-1 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          Interactive circuit experiments with live graphs
        </p>
      </motion.div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-6">
        {EXPERIMENTS.map(e => (
          <button
            key={e.id}
            onClick={() => handleSelect(e.id)}
            className={`px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 ${
              selected === e.id
                ? isDark
                  ? 'bg-primary-900/40 text-primary-300 border border-primary-500/30'
                  : 'bg-primary-100 text-primary-800 border border-primary-300'
                : isDark
                  ? 'bg-dark-700/40 text-slate-500 border border-white/5 hover:text-slate-300 hover:border-white/10'
                  : 'bg-white/60 text-slate-500 border border-slate-200 hover:text-slate-700'
            }`}
          >
            {e.label}
          </button>
        ))}
      </div>

      <motion.div
        key={selected}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-2xl p-5 border mb-4 ${
          isDark ? 'bg-dark-700/50 border-white/6' : 'bg-white/80 border-slate-200 shadow-sm'
        }`}
      >
        <h3 className={`text-sm font-semibold mb-4 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
          {exp.label} — Parameters
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
          {exp.inputs.map((label, i) => (
            <div key={label}>
              <label className={`block text-xs mb-1 font-medium ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                {label}
              </label>
              <input
                type="text"
                value={inputs[i] ?? ''}
                onChange={e => {
                  const next = [...inputs];
                  next[i] = e.target.value;
                  setInputs(next);
                }}
                placeholder="0"
                className={`w-full px-3 py-2 rounded-lg text-sm font-mono outline-none border transition-colors ${
                  isDark
                    ? 'bg-dark-900/60 border-white/8 text-slate-200 focus:border-primary-500/50'
                    : 'bg-slate-100 border-slate-200 text-slate-800 focus:border-primary-400'
                }`}
              />
            </div>
          ))}
        </div>
        <button
          onClick={handleRun}
          className="px-5 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:scale-105"
          style={{ background: 'linear-gradient(135deg, #00c5c2, #007876)', boxShadow: '0 0 16px rgba(0,197,194,0.25)' }}
        >
          Run Experiment
        </button>
      </motion.div>

      {result && (
        <div className="flex flex-col gap-3">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-2xl p-4 border ${
              isDark ? 'bg-primary-900/20 border-primary-500/25' : 'bg-primary-50 border-primary-200'
            }`}
          >
            <p className={`text-xs uppercase tracking-widest mb-1 ${isDark ? 'text-primary-400' : 'text-primary-700'}`}>Result</p>
            <p className={`font-mono text-base font-medium ${isDark ? 'text-primary-300' : 'text-primary-800'}`}>
              {result.answer}
            </p>
          </motion.div>

          {result.graph && <CircuitGraph graph={result.graph} />}
        </div>
      )}
    </motion.div>
  );
}
