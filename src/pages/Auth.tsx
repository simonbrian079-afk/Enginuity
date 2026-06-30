import { useState } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

export default function Auth() {
  const { signIn, signUp } = useAuth();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your email and password.');
      setSubmitting(false);
      return;
    }

    const result =
      mode === 'signin'
        ? await signIn(trimmedEmail, password)
        : await signUp(trimmedEmail, password);

    if (result.error) {
      setError(result.error);
    }
    setSubmitting(false);
  };

  return (
    <div
      className={`relative min-h-screen flex items-center justify-center px-4 ${
        isDark ? 'bg-dark-900 grid-bg' : 'bg-slate-100 grid-bg'
      }`}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4 }}
        className={`w-full rounded-2xl border p-8 ${
          isDark
            ? 'bg-dark-700/70 backdrop-blur-xl border-white/8 shadow-[0_8px_40px_rgba(0,0,0,0.5)]'
            : 'bg-white/80 backdrop-blur-xl border-slate-200 shadow-lg'
        }`}
        style={{ maxWidth: '420px' }}
      >
        <div className="text-center mb-6">
          <h1
            className={`text-2xl font-semibold tracking-tight font-mono ${
              isDark ? 'text-primary-400' : 'text-primary-700'
            }`}
          >
            ENGINUITY
          </h1>
          <p className={`text-sm mt-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            {mode === 'signin' ? 'Sign in to continue' : 'Create your account'}
          </p>
        </div>

        <div
          className={`flex p-1 rounded-xl mb-6 ${
            isDark ? 'bg-dark-900/60' : 'bg-slate-100'
          }`}
        >
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              onClick={() => { setMode(m); setError(null); }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-all duration-200 ${
                mode === m
                  ? isDark
                    ? 'bg-primary-900/40 text-primary-300'
                    : 'bg-white text-primary-700 shadow-sm'
                  : isDark
                    ? 'text-slate-500'
                    : 'text-slate-500'
              }`}
            >
              {m === 'signin' ? 'Sign In' : 'Sign Up'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label
              className={`block text-xs font-medium mb-1.5 ${
                isDark ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              Email
            </label>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl text-sm outline-none transition-all ${
                isDark
                  ? 'bg-dark-900/60 text-slate-200 border border-white/8 focus:border-primary-500/40'
                  : 'bg-white text-slate-800 border border-slate-200 focus:border-primary-400'
              }`}
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label
              className={`block text-xs font-medium mb-1.5 ${
                isDark ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              Password
            </label>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl text-sm outline-none transition-all ${
                isDark
                  ? 'bg-dark-900/60 text-slate-200 border border-white/8 focus:border-primary-500/40'
                  : 'bg-white text-slate-800 border border-slate-200 focus:border-primary-400'
              }`}
              placeholder="••••••••"
            />
          </div>

          {error && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-xs text-red-400"
            >
              {error}
            </motion.p>
          )}

          <motion.button
            type="submit"
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            disabled={submitting}
            className="w-full py-2.5 rounded-xl text-sm font-semibold text-white transition-all duration-200 disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg, #00c5c2, #007876)' }}
          >
            {submitting
              ? 'Please wait…'
              : mode === 'signin'
                ? 'Sign In'
                : 'Create Account'}
          </motion.button>
        </form>

        <p className={`text-xs text-center mt-5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>
          Your history is private to your account.
        </p>
      </motion.div>
    </div>
  );
}
