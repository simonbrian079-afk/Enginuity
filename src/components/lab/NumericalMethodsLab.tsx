import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Sigma } from 'lucide-react';
import { evaluateMathExpression } from '../../lib/graphUtils';
import { useTheme } from '../../lib/theme';

type Method = 'bisection' | 'newton' | 'trapezoid' | 'simpson' | 'derivative' | 'interpolation';
type Iteration = { step: number; x: number; fx: number; error: number };

const fmt = (value: number) => Number.isFinite(value) ? Number(value.toPrecision(9)).toString() : '—';

function solve(expression: string, method: Method, a: number, b: number, x0: number, n: number, h: number) {
  if (!expression.trim()) throw new Error('Enter a function of x before calculating.');
  if ((method === 'bisection' || method === 'trapezoid' || method === 'simpson' || method === 'interpolation') && (!Number.isFinite(a) || !Number.isFinite(b) || a === b)) throw new Error('Enter two different finite bounds.');
  if ((method === 'newton' || method === 'derivative' || method === 'interpolation') && !Number.isFinite(x0)) throw new Error('Enter a finite evaluation point.');
  if ((method === 'derivative') && (!Number.isFinite(h) || h <= 0)) throw new Error('The step size h must be greater than zero.');
  if ((method === 'trapezoid' || method === 'simpson') && (!Number.isFinite(n) || n < 2)) throw new Error('Use at least two subintervals.');
  const f = (x: number) => evaluateMathExpression(expression, { x });
  const rows: Iteration[] = [];
  if (method === 'bisection') {
    let left = a, right = b, fl = f(left), fr = f(right);
    if (fl * fr > 0) throw new Error('The interval must bracket a root: f(a) and f(b) need opposite signs.');
    let mid = left;
    for (let step = 1; step <= 100; step++) {
      mid = (left + right) / 2;
      const fm = f(mid);
      rows.push({ step, x: mid, fx: fm, error: Math.abs(right - left) / 2 });
      if (Math.abs(fm) < 1e-10 || Math.abs(right - left) < 1e-10) break;
      if (fl * fm < 0) { right = mid; fr = fm; } else { left = mid; fl = fm; }
    }
    return { value: mid, rows, note: 'Bisection halves a sign-changing interval at each iteration. The bracket guarantees convergence for a continuous function.' };
  }
  if (method === 'newton') {
    let x = x0;
    for (let step = 1; step <= 100; step++) {
      const fx = f(x);
      const derivative = (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;
      if (Math.abs(derivative) < 1e-12) throw new Error('The derivative is too close to zero. Try a different initial estimate.');
      const next = x - fx / derivative;
      const error = Math.abs(next - x);
      rows.push({ step, x: next, fx: f(next), error });
      x = next;
      if (error < 1e-10) break;
    }
    return { value: x, rows, note: 'Newton–Raphson uses a numerical central-difference derivative and updates xₙ₊₁ = xₙ − f(xₙ)/f′(xₙ). Convergence depends on the initial estimate.' };
  }
  if (method === 'trapezoid' || method === 'simpson') {
    const count = method === 'simpson' ? (n % 2 === 0 ? n : n + 1) : n;
    const step = (b - a) / count;
    let sum = f(a) + f(b);
    for (let i = 1; i < count; i++) sum += (method === 'simpson' ? (i % 2 === 0 ? 2 : 4) : 2) * f(a + i * step);
    const value = method === 'simpson' ? sum * step / 3 : sum * step / 2;
    return { value, rows: [{ step: count, x: step, fx: value, error: 0 }], note: method === 'simpson' ? `Composite Simpson’s 1/3 rule applied with ${count} even subintervals.` : `Composite trapezoidal rule applied with ${count} subintervals.` };
  }
  if (method === 'derivative') {
    const value = (f(x0 + h) - f(x0 - h)) / (2 * h);
    return { value, rows: [{ step: 1, x: x0, fx: value, error: h }], note: `Central difference approximation: f′(x) ≈ [f(x+h) − f(x−h)]/(2h), using h = ${fmt(h)}.` };
  }
  const x1 = a, y1 = f(a), x2 = b, y2 = f(b);
  if (x1 === x2) throw new Error('Interpolation points must have different X values.');
  const value = y1 + (x0 - x1) * (y2 - y1) / (x2 - x1);
  return { value, rows: [{ step: 1, x: x0, fx: value, error: 0 }], note: `Linear interpolation between (${fmt(x1)}, ${fmt(y1)}) and (${fmt(x2)}, ${fmt(y2)}).` };
}

const methodInfo: Record<Method, { label: string; group: string; expression: string; description: string }> = {
  bisection: { label: 'Bisection method', group: 'Root finding', expression: 'x^3 - x - 2', description: 'Find a real root inside a sign-changing interval.' },
  newton: { label: 'Newton–Raphson', group: 'Root finding', expression: 'x^3 - x - 2', description: 'Find a root iteratively from an initial estimate.' },
  trapezoid: { label: 'Trapezoidal rule', group: 'Numerical integration', expression: 'x^2', description: 'Approximate a definite integral using trapezoids.' },
  simpson: { label: 'Simpson’s 1/3 rule', group: 'Numerical integration', expression: 'x^2', description: 'Approximate a definite integral using parabolic segments.' },
  derivative: { label: 'Numerical differentiation', group: 'Differentiation', expression: 'sin(x)', description: 'Estimate the derivative at a selected point.' },
  interpolation: { label: 'Linear interpolation', group: 'Interpolation', expression: '2*x + 1', description: 'Estimate an intermediate value between two points.' },
};

export const NumericalMethodsLab: React.FC = () => {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [method, setMethod] = useState<Method>('bisection');
  const [expression, setExpression] = useState(methodInfo.bisection.expression);
  const [a, setA] = useState('1');
  const [b, setB] = useState('2');
  const [x0, setX0] = useState('1.5');
  const [n, setN] = useState('10');
  const [h, setH] = useState('0.001');
  const [runKey, setRunKey] = useState(0);

  const result = useMemo(() => {
    try {
      const computed = solve(expression, method, Number(a), Number(b), Number(x0), Math.max(2, Math.min(10000, Math.floor(Number(n) || 10))), Number(h));
      return { ...computed, error: '' };
    } catch (error) {
      return { value: NaN, rows: [] as Iteration[], note: '', error: error instanceof Error ? error.message : 'Unable to evaluate this method.' };
    }
  }, [expression, method, a, b, x0, n, h, runKey]);

  const chooseMethod = (next: Method) => {
    setMethod(next);
    setExpression(methodInfo[next].expression);
    setRunKey(value => value + 1);
  };
  const panel = dark ? 'bg-[#111a23] border-white/10' : 'bg-white border-slate-200';
  const field = `w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-amber-400 ${dark ? 'bg-[#0b1219] border-white/10 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900'}`;
  const label = dark ? 'text-slate-400' : 'text-slate-600';

  return (
    <div className="space-y-5">
      <section className={`rounded-2xl border p-5 sm:p-6 ${panel}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-amber-400"><Sigma size={15} /> Numerical workspace</div><h2 className="mt-2 text-lg font-semibold">Choose a numerical method</h2><p className={`mt-1 max-w-2xl text-xs leading-relaxed ${label}`}>Evaluate engineering functions with transparent inputs, iteration traces and calculated results. Expressions support arithmetic, powers, variables and common functions such as sin, cos, exp, log and sqrt.</p></div>
          <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-300">Local computation · no data upload</div>
        </div>
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {(Object.keys(methodInfo) as Method[]).map(key => <button key={key} type="button" onClick={() => chooseMethod(key)} className={`rounded-xl border p-3 text-left transition-colors ${method === key ? 'border-amber-400/60 bg-amber-400/10' : dark ? 'border-white/10 hover:border-white/20' : 'border-slate-200 hover:border-amber-300'}`}><span className={`block text-xs font-semibold ${method === key ? 'text-amber-300' : ''}`}>{methodInfo[key].label}</span><span className={`mt-1 block text-[10px] ${label}`}>{methodInfo[key].group}</span><span className={`mt-2 block text-[11px] leading-relaxed ${label}`}>{methodInfo[key].description}</span></button>)}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)] gap-5">
        <section className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${panel}`}>
          <div className="flex items-center gap-2 text-sm font-semibold"><Calculator size={16} className="text-amber-400" /> Problem definition</div>
          <label className={`block space-y-1.5 text-xs ${label}`}>Function f(x)<input className={field} value={expression} onChange={event => setExpression(event.target.value)} spellCheck={false} placeholder="e.g. x^3 - x - 2" /></label>
          <div className="grid grid-cols-2 gap-3">
            {(method === 'bisection' || method === 'trapezoid' || method === 'simpson' || method === 'interpolation') && <label className={`space-y-1.5 text-xs ${label}`}>{method === 'interpolation' ? 'First X' : 'Lower limit a'}<input className={field} type="number" value={a} onChange={event => setA(event.target.value)} /></label>}
            {(method === 'bisection' || method === 'trapezoid' || method === 'simpson' || method === 'interpolation') && <label className={`space-y-1.5 text-xs ${label}`}>{method === 'interpolation' ? 'Second X' : 'Upper limit b'}<input className={field} type="number" value={b} onChange={event => setB(event.target.value)} /></label>}
            {(method === 'newton' || method === 'derivative' || method === 'interpolation') && <label className={`space-y-1.5 text-xs ${label}`}>{method === 'interpolation' ? 'Evaluate at X' : 'Initial / evaluation x'}<input className={field} type="number" value={x0} onChange={event => setX0(event.target.value)} /></label>}
            {(method === 'trapezoid' || method === 'simpson') && <label className={`space-y-1.5 text-xs ${label}`}>Subintervals n<input className={field} type="number" min="2" max="10000" value={n} onChange={event => setN(event.target.value)} /></label>}
            {method === 'derivative' && <label className={`space-y-1.5 text-xs ${label}`}>Step size h<input className={field} type="number" min="0.000000001" step="any" value={h} onChange={event => setH(event.target.value)} /></label>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2"><p className={`text-[11px] ${label}`}>Method: {methodInfo[method].label}</p><button type="button" onClick={() => setRunKey(value => value + 1)} className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-bold text-[#17130b] hover:bg-amber-300"><Calculator size={14} /> Calculate</button></div>
          {result.error && <p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2.5 text-xs text-rose-400">{result.error}</p>}
        </section>

        <section className={`rounded-2xl border p-5 sm:p-6 ${panel}`}>
          <div className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 size={16} className="text-amber-400" /> Computed result</div>
          <p className={`mt-4 text-[10px] uppercase tracking-[.16em] ${label}`}>{methodInfo[method].label}</p>
          <p className="mt-1 break-all font-mono text-3xl font-semibold tracking-tight text-amber-300">{result.error ? '—' : fmt(result.value)}</p>
          <p className={`mt-3 text-xs leading-relaxed ${label}`}>{result.error || result.note}</p>
          {!result.error && <div className={`mt-5 border-t pt-4 ${dark ? 'border-white/10' : 'border-slate-200'}`}><div className={`text-[10px] uppercase tracking-wider ${label}`}>Function evaluated</div><div className="mt-1 font-mono text-sm">f(x) = {expression}</div></div>}
        </section>
      </div>

      <section className={`overflow-hidden rounded-2xl border ${panel}`}>
        <div className="flex items-center justify-between gap-3 border-b border-inherit px-5 py-4"><div><h3 className="text-sm font-semibold">Iteration / calculation trace</h3><p className={`mt-1 text-[11px] ${label}`}>Intermediate values used to obtain the result</p></div><span className={`text-[10px] ${label}`}>{result.rows.length} record(s)</span></div>
        <div className="max-h-[340px] overflow-auto">
          <table className="w-full text-xs"><thead className={dark ? 'sticky top-0 bg-[#0d151d] text-slate-400' : 'sticky top-0 bg-slate-50 text-slate-500'}><tr><th className="px-4 py-3 text-left">Step</th><th className="px-4 py-3 text-right">x / h</th><th className="px-4 py-3 text-right">f(x) / result</th><th className="px-4 py-3 text-right">Error / tolerance</th></tr></thead><tbody>{result.rows.map(row => <tr key={row.step} className={dark ? 'border-t border-white/5' : 'border-t border-slate-100'}><td className="px-4 py-2.5">{row.step}</td><td className="px-4 py-2.5 text-right font-mono">{fmt(row.x)}</td><td className="px-4 py-2.5 text-right font-mono">{fmt(row.fx)}</td><td className="px-4 py-2.5 text-right font-mono">{fmt(row.error)}</td></tr>)}{!result.rows.length && <tr><td colSpan={4} className={`px-4 py-8 text-center ${label}`}>A valid calculation trace will appear here.</td></tr>}</tbody></table>
        </div>
      </section>
    </div>
  );
};
