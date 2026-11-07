import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '../lib/auth';

const TAGLINES = [
  'Just Ask Enginuity.',
  'Engineering Intelligence, Simplified.',
  'Logic In. Magic Out.',
];

export default function Auth() {
  const { signIn, signUp } = useAuth();
  const [taglineIdx, setTaglineIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setTaglineIdx((i) => (i + 1) % TAGLINES.length);
    }, 3200);
    return () => clearInterval(id);
  }, []);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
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
    const trimmedName = fullName.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your email and password.');
      setSubmitting(false);
      return;
    }
    if (mode === 'signup' && !trimmedName) {
      setError('Enter your name.');
      setSubmitting(false);
      return;
    }

    const result =
      mode === 'signin'
        ? await signIn(trimmedEmail, password)
        : await signUp(trimmedEmail, password, trimmedName);

    if (result.error) {
      setError(result.error);
    }
    setSubmitting(false);
  };

  return (
    <div className="enginuity-auth-ambient">
      <div className="blob blob-1" />
      <div className="blob blob-2" />
      <div className="blob blob-3" />

      <div className="wrap">
        <div className="brandmark">
          <span className="title">Enginuity</span>
          <div className="tagline-wrap">
            <span key={taglineIdx} className="tagline">{TAGLINES[taglineIdx]}</span>
          </div>
        </div>

        <motion.form
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          onSubmit={handleSubmit}
          className="form-container"
          noValidate
        >
          <p className="form-title">{mode === 'signin' ? 'Sign In' : 'Sign Up'}</p>

          <div className="form">
            {mode === 'signup' && (
              <input
                type="text"
                className="input"
                placeholder="Full Name"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            )}
            <input
              type="email"
              className="input"
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              className="input"
              placeholder="Password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {mode === 'signin' && (
              <p className="page-link">
                <span className="page-link-label">Forgot Password?</span>
              </p>
            )}

            {error && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="form-error"
                role="alert"
              >
                {error}
              </motion.p>
            )}

            <button className="form-btn" type="submit" disabled={submitting}>
              {submitting
                ? 'Please wait…'
                : mode === 'signin'
                  ? 'Log in'
                  : 'Create Account'}
            </button>
          </div>

          <p className="sign-up-label">
            {mode === 'signin' ? "Don't have an account?" : 'Already have an account?'}
            <span
              className="sign-up-link"
              onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(null); }}
            >
              {mode === 'signin' ? 'Sign up' : 'Log in'}
            </span>
          </p>

          {/*
            Social buttons below are visual only — no OAuth wired up yet.
            To enable: turn on Google/Apple providers in the Supabase
            dashboard, then replace the empty onClick handlers with
            supabase.auth.signInWithOAuth({ provider: 'google' | 'apple' }).
          */}
          <div className="buttons-container">
            <p className="divider-label">Or continue with</p>
            <div className="apple-login-button" onClick={() => {}}>
              <svg stroke="currentColor" fill="currentColor" strokeWidth="0" className="apple-icon" viewBox="0 0 1024 1024" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg">
                <path d="M747.4 535.7c-.4-68.2 30.5-119.6 92.9-157.5-34.9-50-87.7-77.5-157.3-82.8-65.9-5.2-138 38.4-164.4 38.4-27.9 0-91.7-36.6-141.9-36.6C273.1 298.8 163 379.8 163 544.6c0 48.7 8.9 99 26.7 150.8 23.8 68.2 109.6 235.3 199.1 232.6 46.8-1.1 79.9-33.2 140.8-33.2 59.1 0 89.7 33.2 141.9 33.2 90.3-1.3 167.9-153.2 190.5-221.6-121.1-57.1-114.6-167.2-114.6-170.7zm-105.1-305c50.7-60.2 46.1-115 44.6-134.7-44.8 2.6-96.6 30.5-126.1 64.8-32.5 36.8-51.6 82.3-47.5 133.6 48.4 3.7 92.6-21.2 129-63.7z" />
              </svg>
              <span>Log in with Apple</span>
            </div>
            <div className="google-login-button" onClick={() => {}}>
              <svg stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 48 48" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg">
                <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" />
                <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" />
                <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z" />
                <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z" />
              </svg>
              <span>Log in with Google</span>
            </div>
          </div>

          <p className="legal-footer">
            By continuing, you agree to Enginuity&apos;s<br />
            <a href="#">Terms of Service</a> and <a href="#">Privacy Policy</a>
          </p>
        </motion.form>
      </div>

      <style>{`
        .enginuity-auth-ambient {
          --bg: #050505;
          --text: #F5F5F3;
          --muted: #8A8A85;
          --gold: #D4AF37;
          --gold-bright: #F0D584;
          position: relative;
          width: 100%;
          min-height: 100vh;
          overflow: hidden;
          background: var(--bg);
          font-family: 'Inter', sans-serif;
          color: var(--text);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .blob {
          position: absolute;
          border-radius: 50%;
          filter: blur(90px);
          opacity: 0.16;
          pointer-events: none;
        }
        .blob-1 {
          width: 480px; height: 480px;
          background: radial-gradient(circle, #D4AF37, transparent 70%);
          top: -10%; left: -8%;
          animation: drift1 22s ease-in-out infinite;
        }
        .blob-2 {
          width: 420px; height: 420px;
          background: radial-gradient(circle, #B8892C, transparent 70%);
          bottom: -12%; right: -6%;
          animation: drift2 26s ease-in-out infinite;
        }
        .blob-3 {
          width: 340px; height: 340px;
          background: radial-gradient(circle, #F0D584, transparent 70%);
          top: 30%; right: 18%;
          opacity: 0.1;
          animation: drift3 30s ease-in-out infinite;
        }

        @keyframes drift1 {
          0%, 100% { transform: translate(0,0); }
          50% { transform: translate(60px, 40px); }
        }
        @keyframes drift2 {
          0%, 100% { transform: translate(0,0); }
          50% { transform: translate(-50px, -30px); }
        }
        @keyframes drift3 {
          0%, 100% { transform: translate(0,0) scale(1); }
          50% { transform: translate(-30px, 50px) scale(1.08); }
        }

        .wrap { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; padding: 20px; }

        .brandmark { text-align: center; margin-bottom: 20px; }
        .title {
          font-family: 'Playfair Display', serif;
          font-style: italic;
          font-weight: 700;
          font-size: 28px;
          letter-spacing: 0.02em;
          color: var(--text);
        }
        .tagline-wrap {
          height: 18px;
          margin-top: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .tagline {
          font-size: 12.5px;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          display: inline-block;
          background: linear-gradient(100deg, #6b6560 0%, #6b6560 42%, #F0D584 50%, #6b6560 58%, #6b6560 100%);
          background-size: 220% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: taglineSheen 3.2s ease-in-out infinite, taglineFade 3.2s ease-in-out infinite;
        }

        @keyframes taglineSheen {
          0%   { background-position: 160% 0; }
          55%  { background-position: -40% 0; }
          100% { background-position: -40% 0; }
        }

        @keyframes taglineFade {
          0%, 8%   { opacity: 0; }
          18%, 82% { opacity: 1; }
          92%, 100% { opacity: 0; }
        }

        .form-container {
          width: 350px;
          background: rgba(10,10,10,0.55);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          border: 1px solid rgba(212,175,55,0.14);
          border-radius: 18px;
          box-shadow: 0 40px 90px -30px rgba(0,0,0,0.7);
          padding: 26px 28px 22px;
        }

        .form-title {
          text-align: center;
          font-weight: 600;
          font-size: 13px;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--muted);
          margin-bottom: 14px;
        }

        .form { display: flex; flex-direction: column; gap: 10px; }

        .input {
          background: rgba(0,0,0,0.4);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 10px;
          padding: 10px 14px;
          color: var(--text);
          font-family: 'Inter', sans-serif;
          font-size: 14px;
          outline: none;
          transition: border-color 0.2s ease;
        }
        .input::placeholder { color: #55534C; }
        .input:focus { border-color: var(--gold); }
        .input { caret-color: var(--gold); }

        .input:-webkit-autofill,
        .input:-webkit-autofill:hover,
        .input:-webkit-autofill:focus {
          -webkit-text-fill-color: var(--text);
          -webkit-box-shadow: 0 0 0px 1000px rgba(0,0,0,0.4) inset;
          box-shadow: 0 0 0px 1000px rgba(0,0,0,0.4) inset;
          caret-color: var(--gold);
          transition: background-color 9999s ease-in-out 0s;
        }

        .page-link { text-align: right; margin-top: -4px; }
        .page-link-label {
          font-size: 11.5px;
          color: var(--muted);
          cursor: pointer;
          transition: color 0.2s ease;
        }
        .page-link-label:hover { color: var(--gold); }

        .form-error {
          font-size: 12px;
          color: #D46A5C;
          text-align: center;
        }

        .form-btn {
          margin-top: 4px;
          padding: 11px;
          border: 1px solid var(--gold);
          border-radius: 10px;
          background: transparent;
          color: var(--gold);
          font-weight: 600;
          font-size: 13px;
          letter-spacing: 0.08em;
          cursor: pointer;
          transition: background 0.25s ease, color 0.25s ease;
        }
        .form-btn:hover:not(:disabled) { background: var(--gold); color: #050505; }
        .form-btn:disabled { opacity: 0.6; cursor: wait; }

        .sign-up-label {
          text-align: center;
          font-size: 12px;
          color: var(--muted);
          margin: 18px 0 4px;
        }
        .sign-up-link { color: var(--gold-bright); cursor: pointer; margin-left: 5px; }
        .sign-up-link:hover { text-decoration: underline; }

        .buttons-container {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding-top: 14px;
          margin-top: 12px;
          border-top: 1px solid rgba(255,255,255,0.06);
        }
        .divider-label {
          text-align: center;
          font-size: 10.5px;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--muted);
          margin-bottom: 4px;
        }
        .apple-login-button, .google-login-button {
          display: flex; align-items: center; justify-content: center; gap: 10px;
          padding: 11px;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 10px;
          background: rgba(0,0,0,0.4);
          color: var(--text);
          font-size: 13px;
          cursor: pointer;
          transition: border-color 0.2s ease;
        }
        .apple-login-button:hover, .google-login-button:hover {
          border-color: rgba(212,175,55,0.3);
        }
        .apple-icon { font-size: 16px; }
        .google-icon { font-size: 15px; }

        .legal-footer {
          text-align: center;
          font-size: 11px;
          color: #5A584F;
          margin-top: 12px;
          line-height: 1.5;
        }
        .legal-footer a { color: #8A8478; text-decoration: none; }
        .legal-footer a:hover { color: var(--gold); }
      `}</style>
    </div>
  );
}