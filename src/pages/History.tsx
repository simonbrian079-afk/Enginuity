import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, ChevronDown } from 'lucide-react';
import { getHistory, type HistoryEntry } from '../lib/supabase';
import { useTheme } from '../lib/theme';

export default function History() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getHistory().then(data => {
      setEntries(data);
      setLoading(false);
    });
  }, []);

  const fmt = (ts: string) => new Date(ts).toLocaleString();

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
          History
        </h2>
        <p className={`text-sm mt-1 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          Your recent engineering queries
        </p>
      </motion.div>

      {loading && (
        <div className="flex items-center gap-2 mt-4">
          <div className={`w-4 h-4 rounded-full border-2 border-t-transparent animate-spin ${isDark ? 'border-primary-500' : 'border-primary-600'}`} />
          <span className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>Loading history…</span>
        </div>
      )}

      {!loading && entries.length === 0 && (
        <div className={`rounded-2xl p-8 text-center border ${isDark ? 'border-white/6 bg-dark-700/30' : 'border-slate-200 bg-white/60'}`}>
          <Clock size={28} className={`mx-auto mb-3 ${isDark ? 'text-slate-600' : 'text-slate-400'}`} />
          <p className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
            No history yet. Ask Enginuity a question to get started.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {entries.map((entry, i) => (
          <motion.div
            key={entry.id ?? i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            className={`rounded-2xl border overflow-hidden ${
              isDark ? 'bg-dark-700/50 border-white/6' : 'bg-white/80 border-slate-200 shadow-sm'
            }`}
          >
            <button
              onClick={() => setExpanded(expanded === (entry.id ?? String(i)) ? null : (entry.id ?? String(i)))}
              className="w-full flex items-center justify-between p-4 text-left"
            >
              <div className="flex-1 min-w-0 mr-4">
                <p className={`text-sm font-mono truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {entry.query}
                </p>
                {entry.created_at && (
                  <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
                    {fmt(entry.created_at)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {entry.result.circuit_type && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    isDark ? 'bg-primary-900/40 text-primary-400' : 'bg-primary-100 text-primary-700'
                  }`}>
                    {entry.result.circuit_type}
                  </span>
                )}
                <ChevronDown
                  size={14}
                  className={`transition-transform ${
                    expanded === (entry.id ?? String(i)) ? 'rotate-180' : ''
                  } ${isDark ? 'text-slate-600' : 'text-slate-400'}`}
                />
              </div>
            </button>

            {expanded === (entry.id ?? String(i)) && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className={`border-t px-4 py-3 ${isDark ? 'border-white/5' : 'border-slate-100'}`}
              >
                <p className={`text-xs font-mono mb-1 ${isDark ? 'text-primary-400' : 'text-primary-700'}`}>
                  {entry.result.formula}
                </p>
                <p className={`text-sm font-mono font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                  {entry.result.answer}
                </p>
              </motion.div>
            )}
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}
