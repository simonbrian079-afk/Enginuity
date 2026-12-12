import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, Clock, Copy, Search, Trash2, X } from 'lucide-react';
import { clearHistory, deleteHistory, getHistory, type HistoryEntry } from '../lib/supabase';
import { getUsageSummary } from '../lib/usage';
import { buildCircuitModel } from '../lib/circuitModel';
import type { PipelineResult } from '../lib/pipeline';
import { useTheme } from '../lib/theme';

interface Props {
  onOpen?: (query: string, result: PipelineResult) => void;
}

// What kind of answer this was, in words a student would use
function kindOf(e: HistoryEntry): string {
  const r = e.result;
  const t = r?.circuit_type ?? '';
  if (r?.items?.length) return 'Papers';
  if (t === 'AI Reasoning (theory)') return 'Theory';
  if (/Thevenin|Norton|Superposition|Maximum Power|Delta|Wye/i.test(t)) return 'Theorems';
  if (/Circuit|Series|Parallel|Divider|Ohm|Transient/i.test(t)) return 'Circuits';
  if (t.startsWith('AI Reasoning')) return 'Worked problems';
  return 'Other';
}

// A short plain-text version of an answer that may contain LaTeX
function plain(s: string | undefined): string {
  return (s ?? '')
    .replace(/\\(?:text|boxed|mathrm|mathbf)\{([^}]*)\}/g, '$1')
    .replace(/\\(?:frac)\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[${}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function dayLabel(ts?: string): string {
  if (!ts) return 'Earlier';
  const d = new Date(ts);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(d)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'This week';
  if (days < 31) return 'This month';
  return 'Earlier';
}
const ORDER = ['Today', 'Yesterday', 'This week', 'This month', 'Earlier'];

export default function History({ onOpen }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('All');
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const [usage, setUsage] = useState<{ engine: number; ai: number } | null>(null);
  useEffect(() => { void getUsageSummary(30).then(setUsage); }, []);
  const load = () => getHistory().then((d) => { setEntries(d); setLoading(false); });
  useEffect(() => { void load(); }, []);

  const keyOf = (e: HistoryEntry, i: number) => e.id ?? `${e.created_at ?? ''}-${i}`;
  const kinds = useMemo(() => {
    const count = new Map<string, number>();
    entries.forEach((e) => count.set(kindOf(e), (count.get(kindOf(e)) ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return entries.map((e, i) => ({ e, key: keyOf(e, i) })).filter(({ e }) => {
      if (kind !== 'All' && kindOf(e) !== kind) return false;
      const hay = `${e.query} ${plain(e.result?.answer)} ${e.result?.circuit_type ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [entries, search, kind]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof shown>();
    shown.forEach((s) => { const g = dayLabel(s.e.created_at); m.set(g, [...(m.get(g) ?? []), s]); });
    return ORDER.filter((g) => m.has(g)).map((g) => [g, m.get(g) as typeof shown] as const);
  }, [shown]);

  const reopen = (e: HistoryEntry) => onOpen?.(e.query, { model: buildCircuitModel(e.query, 'text'), solution: e.result });
  const copy = async (e: HistoryEntry, key: string) => {
    try { await navigator.clipboard.writeText(e.query); setCopied(key); setTimeout(() => setCopied(null), 1200); } catch { /* clipboard blocked */ }
  };
  const failed = (why: string) => setMessage(why === 'not-allowed' ? 'The database did not allow that. Deleting needs a delete policy on the history table (see the note in the setup message).' : `Could not delete: ${why}`);
  const remove = async (e: HistoryEntry) => {
    if (!e.id) return;
    const why = await deleteHistory(e.id);
    setConfirm(null);
    if (why) { failed(why); return; }
    setMessage('');
    setEntries((list) => list.filter((x) => x.id !== e.id));
  };
  const wipe = async () => {
    const why = await clearHistory();
    setConfirm(null);
    if (why) { failed(why); return; }
    setMessage('');
    setEntries([]);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`hist ${isDark ? 'is-dark' : 'is-light'}`}>
      <header className="hist-head">
        <div>
          <p className="hist-eyebrow">History</p>
          <h1>Everything you have solved</h1>
          <p className="hist-sub">{loading ? 'Loading\u2026' : entries.length ? `${entries.length} saved ${entries.length === 1 ? 'question' : 'questions'}. Open one to see the full working again.` : 'Questions you solve are saved here.'}</p>
          {usage && usage.engine + usage.ai > 0 && (
            <p className="hist-sub">
              In the last 30 days the program solved {usage.engine} of {usage.engine + usage.ai} questions itself ({Math.round((usage.engine / (usage.engine + usage.ai)) * 100)}%), instantly and exactly. The AI answered {usage.ai}.
            </p>
          )}
        </div>
        {entries.length > 0 && (confirm === 'all'
          ? <span className="hist-ask">Delete all {entries.length}? <button type="button" className="hist-danger" onClick={wipe}>Yes, delete</button><button type="button" onClick={() => setConfirm(null)}>Cancel</button></span>
          : <button type="button" className="hist-quiet" onClick={() => setConfirm('all')}><Trash2 size={13} />Clear all</button>)}
      </header>

      {entries.length > 0 && (
        <div className="hist-tools">
          <label className="hist-search"><Search size={15} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions and answers" spellCheck={false} aria-label="Search history" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}
          </label>
          <div className="hist-chips" role="tablist" aria-label="Kinds">
            <button type="button" role="tab" aria-selected={kind === 'All'} onClick={() => setKind('All')}>All</button>
            {kinds.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{k}<i>{n}</i></button>)}
          </div>
        </div>
      )}

      {message && <p className="hist-note" role="alert">{message}</p>}

      {loading && <div className="hist-skeleton" aria-hidden="true"><i /><i /><i /></div>}

      {!loading && entries.length === 0 && (
        <div className="hist-empty"><Clock size={26} /><p>No history yet. Ask Enginuity a question and it will be saved here.</p></div>
      )}
      {!loading && entries.length > 0 && shown.length === 0 && <div className="hist-empty"><Search size={24} /><p>Nothing matches "{search}"{kind !== 'All' ? ` in ${kind}` : ''}.</p></div>}

      {groups.map(([label, list]) => (
        <section key={label} className="hist-group">
          <h2>{label}</h2>
          <div className="hist-list">
            {list.map(({ e, key }, i) => {
              const isOpen = open === key;
              const k = kindOf(e);
              return (
                <motion.article key={key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }} className="hist-row" data-open={isOpen}>
                  <button type="button" className="hist-main" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen}>
                    <div className="hist-text">
                      <p className="hist-q">{e.query}</p>
                      <p className="hist-a">{plain(e.result?.answer) || 'No answer saved'}</p>
                    </div>
                    <div className="hist-meta">
                      <span className="hist-kind">{k}</span>
                      <time>{e.created_at ? new Date(e.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</time>
                      <ChevronDown size={15} className="hist-chev" />
                    </div>
                  </button>
                  {isOpen && (
                    <div className="hist-body">
                      {e.result?.formula && <p className="hist-formula">{plain(e.result.formula)}</p>}
                      <p className="hist-full">{plain(e.result?.answer)}</p>
                      {e.result?.interpretation && <p className="hist-why">{plain(e.result.interpretation).slice(0, 360)}</p>}
                      <div className="hist-actions">
                        {onOpen && <button type="button" className="hist-open" onClick={() => reopen(e)}><ArrowUpRight size={14} />Open full working</button>}
                        <button type="button" onClick={() => copy(e, key)}><Copy size={13} />{copied === key ? 'Copied' : 'Copy question'}</button>
                        {confirm === key
                          ? <span className="hist-ask">Delete this? <button type="button" className="hist-danger" onClick={() => remove(e)}>Delete</button><button type="button" onClick={() => setConfirm(null)}>Cancel</button></span>
                          : <button type="button" onClick={() => setConfirm(key)}><Trash2 size={13} />Delete</button>}
                      </div>
                    </div>
                  )}
                </motion.article>
              );
            })}
          </div>
        </section>
      ))}
    </motion.div>
  );
}
