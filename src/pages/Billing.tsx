import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/theme';
import '../styles/billing.css';
import { TERMS_VERSION } from '../lib/terms';

interface Plan { code: string; period_days: number | null; price_kes: number; limits: Record<string, number> }
interface Payment { provider_ref: string; plan_code: string; amount_kes: number; status: string; created_at: string; paid_at: string | null }

const NAMES: Record<string, string> = {
  free: 'Free', student_exam_week: 'Exam week', student_month: 'Monthly',
  student_semester: 'Semester', student_year: 'Yearly', admin: 'Admin',
};
const STATUS: Record<string, string> = { initiated: 'Not completed', success: 'Paid', failed: 'Failed', refunded: 'Refunded' };

const money = (n: number) => `KSh ${Number(n).toLocaleString()}`;
const date = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const perDay = (p: Plan) => Number(p.price_kes) / (p.period_days ?? 1);
const features = (p: Plan) => [
  p.limits.ai_units_day != null ? `${p.limits.ai_units_day} AI units a day` : '',
  p.limits.ai_units_month != null ? `${p.limits.ai_units_month} a month` : '',
  p.limits.upload_mb != null ? `uploads up to ${p.limits.upload_mb} MB` : '',
].filter(Boolean).join(', ');

async function billing(body: Record<string, unknown>): Promise<any> {
  if (!supabase) throw new Error('Sign-in is not set up.');
  const { data, error } = await supabase.functions.invoke('billing', { body });
  if (error) {
    const info = await (error as any).context?.json?.().catch(() => null);
    throw new Error(info?.error ?? 'Something went wrong. Please try again.');
  }
  return data;
}

export default function Billing() {
  const { theme } = useTheme();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [current, setCurrent] = useState('');
  const [span, setSpan] = useState<{ from: string; to: string } | null>(null);
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [refunds, setRefunds] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState('');
  const [agreed, setAgreed] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    const [p, t, s] = await Promise.all([
      supabase.from('plans').select('code,period_days,price_kes,limits').order('price_kes'),
      supabase.from('payment_transactions').select('provider_ref,plan_code,amount_kes,status,created_at,paid_at').order('created_at', { ascending: false }).limit(20),
      supabase.from('subscriptions').select('period_start,period_end').in('state', ['active', 'cancelled']).gt('period_end', new Date().toISOString()).order('period_end', { ascending: false }),
    ]);
    setPlans((p.data ?? []) as Plan[]);
    setPayments((t.data ?? []) as Payment[]);
    const r = await supabase.from('refund_requests').select('provider_ref,status');
    setRefunds(Object.fromEntries((r.data ?? []).map((x: any) => [x.provider_ref, x.status])));
    const subs = (s.data ?? []) as { period_start: string; period_end: string }[];
    setSpan(subs.length ? { from: subs[subs.length - 1].period_start, to: subs[0].period_end } : null);
    if (p.error) setNote('Plans could not be loaded. Please refresh.');
    try { setCurrent((await billing({ action: 'entitlements' })).entitlements.plan); }
    catch (e) { setNote((e as Error).message); }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // back from Paystack: wait for the server to confirm, never trust the browser
  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get('payment');
    if (!reference) return;
    let stopped = false;
    const check = async () => {
      setNote('Confirming your payment...');
      for (let i = 0; i < 8 && !stopped; i++) {
        try {
          const { status } = await billing({ action: 'status', reference });
          if (status === 'success') {
            setNote('');
            setFresh(true);
            window.history.replaceState({}, '', window.location.pathname);
            void load();
            return;
          }
          if (status === 'failed') { setNote('That payment did not go through.'); return; }
        } catch { /* try again */ }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!stopped) setNote('Not confirmed yet. Refresh in a minute before paying again.');
    };
    void check();
    return () => { stopped = true; };
  }, [load]);

  const buy = async (code: string) => {
    if (!agreed) { setNote('Tick the box below the plans to accept the terms first.'); return; }
    setBusy(code);
    setNote('');
    try {
      const accepted = await supabase.auth.updateUser({ data: { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() } });
      if (accepted.error) throw new Error('Could not record your acceptance. Please try again.');
const { url } = await billing({ action: 'checkout', plan: code });
      window.location.assign(url);
    } catch (e) {
      setNote((e as Error).message);
      setBusy('');
    }
  };

  const askRefund = async (ref: string) => {
    if (asking !== ref) { setAsking(ref); return; }
    setAsking('');
    const { data, error } = await supabase.rpc('request_refund', { p_ref: ref });
    const why: Record<string, string> = {
      too_late: 'Refunds must be requested within 3 days of paying.',
      used_too_much: 'More than 20 AI units have been used since this payment, so it cannot be refunded here.',
      already_requested: 'You have already asked for this refund.',
    };
    if (error) setNote('Your request could not be sent. Please try again.');
    else if (data?.ok) { setNote('Refund requested. We will review it.'); void load(); }
    else setNote(`${why[data?.reason] ?? 'This payment cannot be refunded here.'} If you were charged twice or something failed, email simonbrian079@gmail.com.`);
  };

  const paid = plans.filter((p) => Number(p.price_kes) > 0 && p.period_days);
  const free = plans.find((p) => p.code === 'free');
  const best = [...paid].sort((a, b) => perDay(a) - perDay(b))[0]?.code;
  const shared = paid.length > 0 && paid.every((p) => features(p) === features(paid[0])) ? features(paid[0]) : '';
  const active = span && current && current !== 'free' ? span : null;
  const left = active ? Math.max(0, Math.ceil((Date.parse(active.to) - Date.now()) / 86400000)) : 0;
  const share = active ? Math.min(100, Math.max(2, ((Date.parse(active.to) - Date.now()) / (Date.parse(active.to) - Date.parse(active.from))) * 100)) : 0;

  return (
    <div className={`pl ${theme === 'dark' ? 'is-dark' : 'is-light'}`}>
      <header className="pl-head">
        <h1>Plans</h1>
        <p>
          Exact solutions are always free and unlimited. Plans give you more AI help.
          {free?.limits.ai_units_day != null && ` Free includes ${free.limits.ai_units_day} AI units a day.`}
        </p>
      </header>

      {note && <p className="pl-note" role="status">{note}</p>}

      {active && (
        <section className="pl-glass pl-member">
          <div className="pl-member-name">
            <h2>{NAMES[current] ?? current}</h2>
            <p role="status">{fresh ? 'Payment received. Your plan is active.' : 'Your current plan'}</p>
          </div>
          <div className="pl-member-time">
            <p><span>Active until {date(active.to)}</span><span>{left} {left === 1 ? 'day' : 'days'} left</span></p>
            <div className="pl-bar"><i style={{ width: `${share}%` }} /></div>
          </div>
          <button type="button" className="pl-btn" onClick={() => window.location.assign(window.location.pathname)}>Start solving</button>
        </section>
      )}

      {loading && <p className="pl-quiet">Loading plans...</p>}

      <div className="pl-grid">
        {paid.map((p) => (
          <article key={p.code} className="pl-card" data-best={p.code === best}>
            <div className="pl-face">
              <div className="pl-title">
                <h2>{NAMES[p.code] ?? p.code}</h2>
                {p.code === best && <span>Best value</span>}
              </div>
              <p className="pl-price"><small>KSh</small>{Number(p.price_kes).toLocaleString()}</p>
              <p className="pl-term">{p.period_days} days, KSh {Math.round(perDay(p))} a day</p>
              {!shared && <p className="pl-term">{features(p)}</p>}
              <button type="button" className="pl-btn" onClick={() => buy(p.code)} disabled={!!busy}>
                {busy === p.code ? 'Opening...' : active && p.code === current ? 'Add more time' : `Get ${(NAMES[p.code] ?? p.code).toLowerCase()}`}
              </button>
            </div>
          </article>
        ))}
      </div>

      {shared && <p className="pl-quiet">Every paid plan includes {shared}. No automatic renewal.</p>}

      <label className="pl-agree">
        <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setNote(''); }} />
        <span>I agree to the <a href="/?page=terms" target="_blank" rel="noreferrer">Terms of Service, refund rules and Privacy Notice</a>.</span>
      </label>

{payments.length > 0 && (
        <section className="pl-glass pl-history">
          <h2>Payments</h2>
          {payments.map((t) => (
            <div key={t.provider_ref} className="pl-row">
              <span>{NAMES[t.plan_code] ?? t.plan_code}</span>
              <span>{date(t.created_at)}</span>
              <span>{money(t.amount_kes)}</span>
              <span>
                {refunds[t.provider_ref] === 'pending' ? 'Refund requested'
                  : refunds[t.provider_ref] === 'rejected' ? 'Refund declined'
                  : STATUS[t.status] ?? t.status}
                {!refunds[t.provider_ref] && t.status === 'success' && t.paid_at && Date.now() - Date.parse(t.paid_at) < 3 * 86400000 && (
                  <button type="button" className="pl-refund" onClick={() => void askRefund(t.provider_ref)}>
                    {asking === t.provider_ref ? 'Confirm refund' : 'Request refund'}
                  </button>
                )}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}