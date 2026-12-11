import { motion } from 'framer-motion';
import { CircuitBoard } from 'lucide-react';
import { useTheme } from '../lib/theme';

// This tab is kept free for its next tool. Circuit drawing, simulation, network theorems and
// exact working all live in Engineering Lab, under Circuit Studio.
export default function CircuitAnalysis() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-8"
      style={{ maxWidth: '760px', margin: '0 auto', fontFamily: "'Geist', 'Inter', system-ui, sans-serif" }}
    >
      <div className={`mt-10 rounded-2xl border p-8 ${isDark ? 'border-white/10 bg-white/[0.03] text-slate-200' : 'border-slate-200 bg-white/80 text-slate-800'}`} style={{ backdropFilter: 'blur(16px)' }}>
        <span className={`mb-4 grid h-11 w-11 place-items-center rounded-xl border ${isDark ? 'border-white/10 text-amber-200' : 'border-slate-200 text-amber-700'}`}><CircuitBoard size={20} /></span>
        <h2 className="text-xl font-semibold tracking-tight">Circuit Analysis</h2>
        <p className={`mt-2 text-sm leading-6 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          This space is reserved for a new tool. Drawing, simulating and solving circuits, including network theorems with full working, now lives in Engineering Lab under Circuit Studio.
        </p>
      </div>
    </motion.div>
  );
}
