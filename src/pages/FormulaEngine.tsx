import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, ChevronRight, X } from 'lucide-react';
import { useTheme } from '../lib/theme';

interface FormulaEntry {
  id: string;
  category: string;
  name: string;
  formula: string;
  variables: { sym: string; def: string }[];
  concept: string;
  example: { given: string; find: string; steps: string[]; result: string };
  applications: string[];
}

const FORMULAS: FormulaEntry[] = [
  {
    id: 'ohms-law',
    category: "Ohm's Law",
    name: "Ohm's Law",
    formula: 'V = I × R',
    variables: [
      { sym: 'V', def: 'Voltage in volts (V)' },
      { sym: 'I', def: 'Current in amperes (A)' },
      { sym: 'R', def: 'Resistance in ohms (Ω)' },
    ],
    concept: "Ohm's Law states that voltage across a resistor is directly proportional to current through it. The constant of proportionality is resistance. Valid for linear, ohmic materials at constant temperature.",
    example: {
      given: 'V = 12V, R = 4Ω',
      find: 'Current I',
      steps: ['I = V / R', 'I = 12 / 4', 'I = 3 A'],
      result: 'I = 3 A',
    },
    applications: ['Resistor networks', 'LED current limiting', 'Motor control', 'Sensor interfacing'],
  },
  {
    id: 'power',
    category: 'Power',
    name: 'Electrical Power',
    formula: 'P = V × I = I²R = V²/R',
    variables: [
      { sym: 'P', def: 'Power in watts (W)' },
      { sym: 'V', def: 'Voltage in volts (V)' },
      { sym: 'I', def: 'Current in amperes (A)' },
      { sym: 'R', def: 'Resistance in ohms (Ω)' },
    ],
    concept: 'Power is the rate of energy transfer. In resistive circuits, power is always dissipated as heat. Three equivalent forms allow calculation from any two known quantities.',
    example: {
      given: 'V = 10V, R = 5Ω',
      find: 'Power P',
      steps: ['I = V / R = 10 / 5 = 2 A', 'P = V × I = 10 × 2', 'P = 20 W'],
      result: 'P = 20 W',
    },
    applications: ['Heater design', 'Power supply rating', 'PCB trace sizing', 'Battery life estimation'],
  },
  {
    id: 'rc-time-constant',
    category: 'RC Circuits',
    name: 'RC Time Constant',
    formula: 'τ = RC    |    V(t) = V₀(1 − e^(−t/τ))',
    variables: [
      { sym: 'τ', def: 'Time constant in seconds (s)' },
      { sym: 'R', def: 'Resistance in ohms (Ω)' },
      { sym: 'C', def: 'Capacitance in farads (F)' },
      { sym: 'V₀', def: 'Final voltage (V)' },
      { sym: 't', def: 'Time in seconds (s)' },
    ],
    concept: 'The time constant τ defines how quickly a capacitor charges or discharges. After one time constant, the capacitor reaches 63.2% of its final value. It is considered fully charged at 5τ.',
    example: {
      given: 'R = 1kΩ, C = 100µF, V₀ = 5V',
      find: 'Time constant and voltage at t = τ',
      steps: ['τ = R × C = 1000 × 100×10⁻⁶', 'τ = 0.1 s', 'V(τ) = 5 × (1 − e⁻¹) = 5 × 0.6321', 'V(τ) = 3.16 V'],
      result: 'τ = 0.1 s  |  V(τ) = 3.16 V',
    },
    applications: ['Filter design', 'Timer circuits', 'Signal coupling', 'Power supply smoothing'],
  },
  {
    id: 'parallel-resistance',
    category: 'Resistor Networks',
    name: 'Parallel Resistance',
    formula: '1/R_total = 1/R₁ + 1/R₂ + … + 1/Rₙ',
    variables: [
      { sym: 'R_total', def: 'Total equivalent resistance (Ω)' },
      { sym: 'R₁…Rₙ', def: 'Individual resistor values (Ω)' },
    ],
    concept: 'In a parallel network, all resistors share the same voltage but carry different currents. The total resistance is always less than the smallest individual resistor.',
    example: {
      given: 'R₁ = 100Ω, R₂ = 200Ω',
      find: 'R_total',
      steps: ['1/R_total = 1/100 + 1/200', '1/R_total = 0.01 + 0.005 = 0.015', 'R_total = 1/0.015 = 66.67 Ω'],
      result: 'R_total = 66.67 Ω',
    },
    applications: ['Current distribution', 'Resistance adjustment', 'Fault tolerance networks'],
  },
  {
    id: 'voltage-divider',
    category: 'Resistor Networks',
    name: 'Voltage Divider',
    formula: 'V_out = V_in × R₂ / (R₁ + R₂)',
    variables: [
      { sym: 'V_in', def: 'Input voltage (V)' },
      { sym: 'V_out', def: 'Output voltage across R₂ (V)' },
      { sym: 'R₁', def: 'Top resistor (Ω)' },
      { sym: 'R₂', def: 'Bottom resistor (Ω)' },
    ],
    concept: 'A voltage divider scales down a voltage passively using two resistors in series. The output voltage is a fraction of the input determined by the resistor ratio. No current is drawn from the output (unloaded).',
    example: {
      given: 'V_in = 15V, R₁ = 10kΩ, R₂ = 5kΩ',
      find: 'V_out',
      steps: ['V_out = 15 × 5k / (10k + 5k)', 'V_out = 15 × 5/15', 'V_out = 5 V'],
      result: 'V_out = 5 V  (33.3% of V_in)',
    },
    applications: ['ADC input scaling', 'Sensor biasing', 'Level shifting', 'Reference voltage generation'],
  },
  {
    id: 'kcl',
    category: "Kirchhoff's Laws",
    name: "Kirchhoff's Current Law (KCL)",
    formula: 'ΣI_in = ΣI_out    (sum of currents at a node = 0)',
    variables: [
      { sym: 'I_in', def: 'Currents entering a node (A)' },
      { sym: 'I_out', def: 'Currents leaving a node (A)' },
    ],
    concept: 'KCL states that the algebraic sum of all currents at a node is zero. This is a consequence of conservation of charge. Used to write node equations in complex circuit analysis.',
    example: {
      given: 'I₁ = 3A, I₂ = 1A entering a node, I₃ leaving',
      find: 'I₃',
      steps: ['ΣI_in = ΣI_out', '3 + 1 = I₃', 'I₃ = 4 A'],
      result: 'I₃ = 4 A',
    },
    applications: ['Nodal analysis', 'Multi-branch circuits', 'Op-amp analysis'],
  },
  {
    id: 'kvl',
    category: "Kirchhoff's Laws",
    name: "Kirchhoff's Voltage Law (KVL)",
    formula: 'ΣV = 0  (sum of voltages around any loop = 0)',
    variables: [
      { sym: 'V', def: 'Voltage rise or drop around a closed loop (V)' },
    ],
    concept: 'KVL states that the algebraic sum of all voltages around any closed loop is zero. This is a consequence of energy conservation. Used in mesh analysis for complex circuits.',
    example: {
      given: 'V_s = 12V, R₁ = 2Ω, R₂ = 4Ω in series',
      find: 'Current I',
      steps: ['KVL: V_s − V_R1 − V_R2 = 0', '12 − 2I − 4I = 0', '6I = 12', 'I = 2 A'],
      result: 'I = 2 A',
    },
    applications: ['Mesh analysis', 'Loop analysis', 'Multi-source circuits'],
  },
  {
    id: 'capacitance',
    category: 'Capacitors',
    name: 'Capacitance',
    formula: 'Q = CV    |    E = ½CV²',
    variables: [
      { sym: 'Q', def: 'Charge in coulombs (C)' },
      { sym: 'C', def: 'Capacitance in farads (F)' },
      { sym: 'V', def: 'Voltage in volts (V)' },
      { sym: 'E', def: 'Stored energy in joules (J)' },
    ],
    concept: 'A capacitor stores electrical energy in an electric field. Charge stored is proportional to voltage. Energy stored grows with the square of voltage, making capacitors useful for energy storage and filtering.',
    example: {
      given: 'C = 100µF, V = 5V',
      find: 'Charge and stored energy',
      steps: ['Q = CV = 100×10⁻⁶ × 5 = 500 µC', 'E = ½CV² = 0.5 × 100×10⁻⁶ × 25', 'E = 1.25 mJ'],
      result: 'Q = 500 µC  |  E = 1.25 mJ',
    },
    applications: ['Filtering', 'Energy storage', 'Coupling/decoupling', 'Timing circuits'],
  },
];

const CATEGORIES = ['All', ...Array.from(new Set(FORMULAS.map(f => f.category)))];

export default function FormulaEngine() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selected, setSelected] = useState<FormulaEntry | null>(null);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return FORMULAS.filter(f => {
      const matchCat = category === 'All' || f.category === category;
      const matchSearch = !q || f.name.toLowerCase().includes(q) || f.formula.toLowerCase().includes(q) || f.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [search, category]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-8"
      style={{ maxWidth: '900px', margin: '0 auto' }}
    >
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <h2 className={`text-xl font-semibold font-mono ${isDark ? 'text-primary-400' : 'text-primary-700'}`}>
          Formula Explorer
        </h2>
        <p className={`text-sm mt-1 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          Engineering reference library — formulas, concepts, and worked examples
        </p>
      </motion.div>

      {/* Search + filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className={`flex items-center gap-2 flex-1 px-3 py-2.5 rounded-xl border transition-all ${
          isDark ? 'bg-dark-700/50 border-white/8 focus-within:border-primary-500/40' : 'bg-white border-slate-200 focus-within:border-primary-400 shadow-sm'
        }`}>
          <Search size={14} className={isDark ? 'text-slate-600' : 'text-slate-400'} />
          <input
            type="text"
            placeholder="Search formulas…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={`flex-1 bg-transparent text-sm outline-none font-mono ${
              isDark ? 'text-slate-200 placeholder:text-slate-600' : 'text-slate-800 placeholder:text-slate-400'
            }`}
          />
          {search && (
            <button onClick={() => setSearch('')}>
              <X size={12} className={isDark ? 'text-slate-600' : 'text-slate-400'} />
            </button>
          )}
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1.5 mb-5">
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-all ${
              category === cat
                ? isDark ? 'bg-primary-900/40 text-primary-300 border border-primary-500/30' : 'bg-primary-100 text-primary-800 border border-primary-300'
                : isDark ? 'text-slate-500 border border-white/6 hover:text-slate-300 hover:border-white/12' : 'text-slate-500 border border-slate-200 hover:text-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Formula list */}
        <div className="flex flex-col gap-2">
          {filtered.map((entry, i) => (
            <motion.button
              key={entry.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              onClick={() => setSelected(selected?.id === entry.id ? null : entry)}
              className={`text-left rounded-xl p-3 border transition-all duration-200 ${
                selected?.id === entry.id
                  ? isDark ? 'bg-primary-900/30 border-primary-500/35' : 'bg-primary-50 border-primary-300'
                  : isDark ? 'bg-dark-700/40 border-white/6 hover:border-white/12 hover:bg-dark-700/60' : 'bg-white/80 border-slate-200 hover:border-primary-300 shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className={`text-xs uppercase tracking-widest mb-1 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
                    {entry.category}
                  </p>
                  <p className={`text-sm font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    {entry.name}
                  </p>
                  <p className={`text-xs font-mono mt-0.5 ${isDark ? 'text-primary-400/70' : 'text-primary-700/70'}`}>
                    {entry.formula.split('|')[0].trim()}
                  </p>
                </div>
                <ChevronRight
                  size={14}
                  className={`transition-transform ${selected?.id === entry.id ? 'rotate-90' : ''} ${
                    isDark ? 'text-slate-600' : 'text-slate-400'
                  }`}
                />
              </div>
            </motion.button>
          ))}

          {filtered.length === 0 && (
            <p className={`text-sm text-center py-8 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
              No formulas match &quot;{search}&quot;
            </p>
          )}
        </div>

        {/* Detail panel */}
        <div className="md:sticky md:top-4 md:self-start">
          <AnimatePresence mode="wait">
            {selected ? (
              <motion.div
                key={selected.id}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.25 }}
                className={`rounded-2xl border overflow-hidden ${
                  isDark ? 'bg-dark-700/50 border-white/8' : 'bg-white border-slate-200 shadow-sm'
                }`}
              >
                {/* Header */}
                <div className={`px-4 py-3 border-b ${isDark ? 'border-white/6 bg-dark-900/40' : 'border-slate-100 bg-slate-50/80'}`}>
                  <p className={`text-xs uppercase tracking-widest mb-1 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
                    {selected.category}
                  </p>
                  <p className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                    {selected.name}
                  </p>
                </div>

                <div className="p-4 flex flex-col gap-4">
                  {/* Formula */}
                  <div>
                    <p className={`text-xs uppercase tracking-widest mb-1.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Formula</p>
                    <div className={`font-mono text-sm px-3 py-2 rounded-lg ${isDark ? 'bg-dark-900/60 text-primary-300' : 'bg-slate-100 text-primary-800'}`}>
                      {selected.formula}
                    </div>
                  </div>

                  {/* Variables */}
                  <div>
                    <p className={`text-xs uppercase tracking-widest mb-1.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Variables</p>
                    <div className="flex flex-col gap-1">
                      {selected.variables.map(v => (
                        <div key={v.sym} className="flex items-baseline gap-2">
                          <span className={`text-xs font-mono font-bold w-8 shrink-0 ${isDark ? 'text-primary-400' : 'text-primary-700'}`}>{v.sym}</span>
                          <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{v.def}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Concept */}
                  <div>
                    <p className={`text-xs uppercase tracking-widest mb-1.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Concept</p>
                    <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{selected.concept}</p>
                  </div>

                  {/* Example */}
                  <div>
                    <p className={`text-xs uppercase tracking-widest mb-1.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Worked Example</p>
                    <div className={`rounded-xl p-3 ${isDark ? 'bg-dark-900/50' : 'bg-slate-50'}`}>
                      <p className={`text-xs mb-1 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>Given: {selected.example.given}</p>
                      <p className={`text-xs mb-2 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>Find: {selected.example.find}</p>
                      <div className="flex flex-col gap-0.5 mb-2">
                        {selected.example.steps.map((s, i) => (
                          <p key={i} className={`text-xs font-mono ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{s}</p>
                        ))}
                      </div>
                      <div className={`text-xs font-mono font-semibold px-2 py-1 rounded ${isDark ? 'bg-primary-900/40 text-primary-300' : 'bg-primary-100 text-primary-800'}`}>
                        {selected.example.result}
                      </div>
                    </div>
                  </div>

                  {/* Applications */}
                  <div>
                    <p className={`text-xs uppercase tracking-widest mb-1.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Applications</p>
                    <div className="flex flex-wrap gap-1.5">
                      {selected.applications.map(a => (
                        <span key={a} className={`text-xs px-2 py-0.5 rounded-full ${isDark ? 'bg-dark-900/60 text-slate-400 border border-white/8' : 'bg-slate-100 text-slate-600'}`}>
                          {a}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={`rounded-2xl border p-8 text-center ${isDark ? 'border-white/6 bg-dark-700/30' : 'border-slate-200 bg-white/60'}`}
              >
                <p className={`text-sm ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
                  Select a formula to view details, concept, worked example, and applications.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
