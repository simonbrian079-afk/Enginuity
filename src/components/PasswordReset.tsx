import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/theme';

// Opens by itself when someone arrives from a "reset your password" email.
export default function PasswordReset() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') setOpen(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!open) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== again) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setDone(true);
    setTimeout(() => setOpen(false), 1600);
  };

  const field = `w-full rounded-xl border px-3 py-2.5 text-sm outline-none ${isDark ? 'border-white/10 bg-black/30 text-slate-100 placeholder-slate-500' : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400'}`;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)' }} role="dialog" aria-modal="true" aria-label="Set a new password">
      <form onSubmit={submit} className={`w-full max-w-sm space-y-3 rounded-2xl border p-6 ${isDark ? 'border-white/10 bg-[#0e0e10] text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
        <h2 className="text-lg font-semibold">Set a new password</h2>
        {done ? <p className="text-sm text-emerald-400">Password updated. You are signed in.</p> : (
          <>
            <input type="password" className={field} placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus />
            <input type="password" className={field} placeholder="Type it again" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #F0C46E, #C99A3E)', color: '#1E1208' }}>{busy ? 'Saving' : 'Save password'}</button>
              <button type="button" onClick={() => setOpen(false)} className={`rounded-xl border px-4 py-2.5 text-sm ${isDark ? 'border-white/10' : 'border-slate-300'}`}>Later</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
