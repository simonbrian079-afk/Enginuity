import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/theme';

interface Plan { code: string; period_days: number | null; price_kes: number; limits: Record<string, number> }
interface Payment { provider_ref: string; plan_code: string; amount_kes: number; status: string; created_at: string }

const NAMES: Record<string, string> = {
  free: 'Free', student_exam_week: 'Exam week', student_month: 'Monthly',
  student_semester: 'Semester', student_year: 'Year', admin: 'Admin',
};
const TAGS: Record<string, string> = { student_exam_week: 'Short sprint', student_month: 'Flexible', student_semester: 'Semester long', student_year: 'Full year' };
const STATUS: Record<string, string> = { initiated: 'Not completed', success: 'Paid', failed: 'Failed', refunded: 'Refunded' };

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
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [until, setUntil] = useState('');
  const [since, setSince] = useState('');
  const [fresh, setFresh] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    const [p, t] = await Promise.all([
      supabase.from('plans').select('code,period_days,price_kes,limits').order('price_kes'),
      supabase.from('payment_transactions').select('provider_ref,plan_code,amount_kes,status,created_at').order('created_at', { ascending: false }).limit(20),
    ]);
    setPlans((p.data ?? []) as Plan[]);
    const s = await supabase.from('subscriptions').select('period_start,period_end').in('state', ['active', 'cancelled']).gt('period_end', new Date().toISOString()).order('period_end', { ascending: false });
    setUntil(s.data?.[0]?.period_end ?? '');
    setSince(s.data?.[s.data.length - 1]?.period_start ?? new Date().toISOString());
    setPayments((t.data ?? []) as Payment[]);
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
    setBusy(code);
    setNote('');
    try {
      const { url } = await billing({ action: 'checkout', plan: code });
      window.location.assign(url);
    } catch (e) {
      setNote((e as Error).message);
      setBusy('');
    }
  };

  const paid = plans.filter((p) => Number(p.price_kes) > 0 && p.period_days);
  const free = plans.find((p) => p.code === 'free');
  const best = [...paid].sort((m, n) => m.price_kes / (m.period_days ?? 1) - n.price_kes / (n.period_days ?? 1))[0]?.code;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`hist bill ${theme === 'dark' ? 'is-dark' : 'is-light'}`}>
      <header className="hist-head">
        <div>
          <p className="hist-eyebrow">Plans</p>
          <h1>Choose how you study</h1>
          <p className="hist-sub">
            Questions the program solves exactly stay free and unlimited.
            {free && ` Free AI help: ${free.limits.ai_units_day} units a day.`}
            {current && !until && ` You are on the ${NAMES[current] ?? current} plan.`}
          </p>
        </div>
      </header>

      {until && current && current !== 'free' && (
        <motion.section className="bill-active" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
          <motion.div className="bill-seal" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.2 }}>
            <Check size={26} strokeWidth={2.6} />
          </motion.div>
          <div className="bill-active-main">
            <p className="hist-eyebrow">{fresh ? 'Payment confirmed' : 'Your plan'}</p>
            <h2>{fresh ? `You're in. ${NAMES[current] ?? current} is active.` : `${NAMES[current] ?? current} plan`}</h2>
            <p>Active until <strong>{new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</strong></p>
            <div className="bill-time"><i style={{ width: `${Math.min(100, Math.max(2, ((Date.parse(until) - Date.now()) / (Date.parse(until) - Date.parse(since))) * 100))}%` }} /></div>
            <small>{Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 86400000))} days left</small>
          </div>
          <button type="button" onClick={() => window.location.assign(window.location.pathname)}>Start solving</button>
        </motion.section>
      )}

      {note && <p className="bill-note" role="status">{note}</p>}
      {loading && <div className="hist-skeleton" aria-hidden="true"><i /><i /><i /></div>}

      <div className="bill-grid">
        {paid.map((p) => (
          <article key={p.code} className="bill-card" data-featured={p.code === best}>
            <div className="bill-face">
              <span className="bill-tag">{until && p.code === current ? 'Your plan' : p.code === best ? 'Best value' : TAGS[p.code] ?? ''}</span>
              <h2>{NAMES[p.code] ?? p.code}</h2>
              <p className="bill-price"><em>KSh</em>{Number(p.price_kes).toLocaleString()}</p>
              <p className="bill-term">
                {p.period_days} days
                {(p.period_days ?? 0) >= 90 && `, about KSh ${Math.round((p.price_kes / (p.period_days ?? 1)) * 30)} a month`}
              </p>
              <ul>
                {p.limits.ai_units_day != null && <li><Check size={13} />{p.limits.ai_units_day} AI units a day</li>}
                {p.limits.ai_units_month != null && <li><Check size={13} />{p.limits.ai_units_month} AI units a month</li>}
                {p.limits.upload_mb != null && <li><Check size={13} />Uploads up to {p.limits.upload_mb} MB</li>}
              </ul>
              <button type="button" onClick={() => buy(p.code)} disabled={!!busy}>{busy === p.code ? 'Opening...' : until && p.code === current ? 'Add more time' : 'Upgrade'}</button>
            </div>
          </article>
        ))}
      </div>

      {payments.length > 0 && (
        <section className="hist-group">
          <h2>Your payments</h2>
          <div className="hist-list">
            {payments.map((t) => (
              <div key={t.provider_ref} className="hist-row bill-pay">
                <div>
                  <p className="hist-q">{NAMES[t.plan_code] ?? t.plan_code}</p>
                  <p className="hist-a">{new Date(t.created_at).toLocaleDateString()} | {t.provider_ref.slice(0, 14)}</p>
                </div>
                <div className="hist-meta">
                  <span>KSh {Number(t.amount_kes).toLocaleString()}</span>
                  <span className="hist-kind">{STATUS[t.status] ?? t.status}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </motion.div>
  );
}