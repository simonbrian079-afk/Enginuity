import React, { useState } from 'react';
import katex from 'katex';
import { MessageCircle, Send, X, Loader2 } from 'lucide-react';
import { useTheme } from '../lib/theme';
import { askEnginuity } from '../lib/ask.ts';

function mathHtml(latex: string, display: boolean): string {
  try {
    return katex.renderToString(latex, { throwOnError: false, strict: 'ignore', displayMode: display });
  } catch {
    return latex;
  }
}

// Plain text with $inline$ and $$display$$ maths
function Answer({ text }: { text: string }) {
  const normalised = text
    .replace(/\\\[([\s\S]+?)\\\]/g, '$$$$$1$$$$')
    .replace(/\\\(([\s\S]+?)\\\)/g, '$$$1$$');
  const parts = normalised.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return (
    <div className="text-sm leading-relaxed whitespace-pre-wrap">
      {parts.map((p, i) => {
        if (p.length > 4 && p.startsWith('$$') && p.endsWith('$$')) {
          return (
            <div
              key={i}
              className="my-2 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: mathHtml(p.slice(2, -2), true) }}
            />
          );
        }
        if (p.length > 2 && p.startsWith('$') && p.endsWith('$')) {
          return <span key={i} dangerouslySetInnerHTML={{ __html: mathHtml(p.slice(1, -1), false) }} />;
        }
        return <span key={i}>{p}</span>;
      })}
    </div>
  );
}

export const AskPanel: React.FC = () => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const ask = async () => {
    const q = question.trim();
    if (!q || loading) return;
    setLoading(true);
    setError('');
    setAnswer('');
    try {
      setAnswer(await askEnginuity(q));
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const primary = isDark ? 'bg-primary-500 text-white' : 'bg-primary-700 text-white';

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-lg text-sm font-semibold ${primary}`}
      >
        <MessageCircle className="w-4 h-4" /> Ask Enginuity
      </button>
    );
  }

  return (
    <div
      className={`fixed bottom-6 right-6 z-50 w-[min(26rem,calc(100vw-3rem))] max-h-[80vh] flex flex-col rounded-2xl border shadow-xl ${
        isDark ? 'bg-dark-800 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
      }`}
    >
      <div className={`flex items-center justify-between px-4 py-3 border-b ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
        <span className="font-semibold text-sm">Ask Enginuity</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 overflow-y-auto">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ask();
          }}
          rows={3}
          placeholder="Ask an engineering question (Ctrl+Enter to send)"
          className={`w-full rounded-xl border px-3 py-2 text-sm outline-none resize-none bg-transparent ${
            isDark ? 'border-white/10 placeholder-slate-500' : 'border-slate-200 placeholder-slate-400'
          }`}
        />
        <button
          type="button"
          onClick={ask}
          disabled={!question.trim() || loading}
          className={`flex items-center justify-center gap-2 w-full px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 ${primary}`}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {loading ? 'Thinking...' : 'Ask'}
        </button>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {answer && <Answer text={answer} />}
      </div>
    </div>
  );
};

export default AskPanel;