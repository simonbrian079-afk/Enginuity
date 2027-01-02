import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import EnginuityMark from '../components/EnginuityMark';
import { TERMS_VERSION } from '../lib/terms';

type Mode = 'signin' | 'signup';

const GOLD = '#e9c46e';
const GOLD_HI = '#f7e8b0';

const TAGLINES = [
  'Just Ask Enginuity.',
  'Engineering Intelligence, Simplified.',
  'Logic In. Magic Out.',
];

const CIRCUIT_MS = 9800;

// Every animated piece reads its duration and start time from these two variables.
const timing = (duration: number, delay: number) =>
  ({ '--d': `${duration}s`, '--delay': `${delay}s` }) as CSSProperties;

// ---- schematic building blocks (every shape is a path so it can be drawn on) ----
const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
const acSource = (cx: number, cy: number) =>
  `${circle(cx, cy, 22)} M${cx - 12} ${cy} q6 -10 12 0 t12 0`;
const batteryV = (x: number, y: number) =>
  `M${x} ${y - 22} V${y - 5} M${x - 14} ${y - 5} H${x + 14} M${x - 8} ${y + 5} H${x + 8} M${x} ${y + 5} V${y + 22}`;
const resistorH = (x: number, y: number) =>
  `M${x} ${y} l8 -11 l14 22 l14 -22 l14 22 l14 -22 l8 11`;
const resistorV = (x: number, y: number) =>
  `M${x} ${y} l-11 8 l22 14 l-22 14 l22 14 l-22 14 l11 8`;
const capH = (x: number, y: number) =>
  `M${x} ${y} H${x + 22} M${x + 22} ${y - 16} V${y + 16} M${x + 34} ${y - 16} V${y + 16} M${x + 34} ${y} H${x + 56}`;
const capV = (x: number, y: number) =>
  `M${x} ${y} V${y + 18} M${x - 16} ${y + 18} H${x + 16} M${x - 16} ${y + 28} H${x + 16} M${x} ${y + 28} V${y + 46}`;
const inductorH = (x: number, y: number) =>
  `M${x} ${y} a10 10 0 0 1 20 0 a10 10 0 0 1 20 0 a10 10 0 0 1 20 0 a10 10 0 0 1 20 0`;
const ground = (x: number, y: number) =>
  `M${x - 14} ${y} H${x + 14} M${x - 9} ${y + 6} H${x + 9} M${x - 4} ${y + 12} H${x + 4}`;

// A resistor between any two points (used for the diagonal sides of a bridge)
const resistorBetween = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, px = -uy, py = ux;
  const s0 = (len - 72) / 2;
  const at = (s: number, o: number) => `${(x1 + ux * s + px * o).toFixed(1)} ${(y1 + uy * s + py * o).toFixed(1)}`;
  const zs = [0, 8, 22, 36, 50, 64, 72];
  const zo = [0, -11, 11, -11, 11, -11, 0];
  return `M${x1} ${y1} L${at(s0, 0)} ` + zs.slice(1).map((s, i) => `L${at(s0 + s, zo[i + 1])}`).join(' ') + ` L${x2} ${y2}`;
};

// A diode between two points: anode at the first point, cathode at the second
const diodeBetween = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, px = -uy, py = ux;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const pt = (s: number, o: number) => `${(cx + ux * s + px * o).toFixed(1)} ${(cy + uy * s + py * o).toFixed(1)}`;
  return (
    `M${x1} ${y1} L${pt(-13, 0)} ` +
    `M${pt(-13, 13)} L${pt(-13, -13)} L${pt(13, 0)} Z ` +
    `M${pt(15, 13)} L${pt(15, -13)} ` +
    `M${pt(15, 0)} L${x2} ${y2}`
  );
};

interface Label { x: number; y: number; t: string }
interface CircuitDef {
  name: string;
  dx: number;
  dy: number;
  parts: string[];
  dots: [number, number][];
  labels: Label[];
}

const CIRCUITS: CircuitDef[] = [
  {
    name: 'RC low-pass filter',
    dx: 0,
    dy: -29,
    parts: [
      acSource(110, 150),
      'M132 150 H180',
      resistorH(180, 150),
      'M252 150 H426',
      capV(340, 150),
      ground(340, 196),
      'M110 172 V196',
      ground(110, 196),
      circle(430, 150, 4),
    ],
    dots: [[340, 150]],
    labels: [
      { x: 110, y: 226, t: 'Vin' },
      { x: 216, y: 126, t: 'R' },
      { x: 366, y: 178, t: 'C' },
      { x: 430, y: 178, t: 'Vout' },
    ],
  },
  {
    name: 'Voltage divider',
    dx: 0,
    dy: 0,
    parts: [
      circle(280, 50, 4),
      'M280 54 V70',
      resistorV(280, 70),
      'M280 142 V160',
      'M280 160 H376',
      circle(380, 160, 4),
      resistorV(280, 160),
      'M280 232 V250',
      ground(280, 250),
    ],
    dots: [[280, 160]],
    labels: [
      { x: 280, y: 32, t: 'Vin' },
      { x: 318, y: 110, t: 'R1' },
      { x: 318, y: 200, t: 'R2' },
      { x: 380, y: 188, t: 'Vout' },
    ],
  },
  {
    name: 'Half-wave rectifier',
    dx: 30,
    dy: -33,
    parts: [
      acSource(110, 150),
      'M132 150 H184',
      'M184 136 V164 L210 150 Z M212 136 V164',
      'M212 150 H400',
      capV(320, 150),
      resistorV(400, 150),
      'M320 196 V240 M400 222 V240 M110 172 V240 H400',
      'M255 240 V248',
      ground(255, 248),
    ],
    dots: [[320, 150]],
    labels: [
      { x: 110, y: 116, t: 'Vin' },
      { x: 198, y: 122, t: 'D1' },
      { x: 346, y: 178, t: 'C' },
      { x: 432, y: 194, t: 'RL' },
    ],
  },
  {
    name: 'Inverting amplifier',
    dx: -27,
    dy: 28,
    parts: [
      circle(110, 120, 4),
      'M114 120 H140',
      resistorH(140, 120),
      'M212 120 H250',
      'M250 90 V210 L390 150 Z',
      'M390 150 H500',
      circle(504, 150, 4),
      'M440 150 V60 H372',
      resistorH(300, 60),
      'M300 60 H232 V120',
      'M250 180 H222 V198',
      ground(222, 198),
    ],
    dots: [[232, 120], [440, 150]],
    labels: [
      { x: 110, y: 100, t: 'Vin' },
      { x: 176, y: 98, t: 'Rin' },
      { x: 336, y: 38, t: 'Rf' },
      { x: 504, y: 128, t: 'Vout' },
      { x: 264, y: 126, t: '-' },
      { x: 264, y: 186, t: '+' },
    ],
  },
  {
    name: 'NAND gate',
    dx: 10,
    dy: -6,
    parts: [
      circle(116, 125, 4),
      'M120 125 H230',
      circle(116, 175, 4),
      'M120 175 H230',
      'M230 110 H262 A40 40 0 0 1 262 190 H230 Z',
      circle(309, 150, 7),
      'M316 150 H420',
      circle(424, 150, 4),
    ],
    dots: [],
    labels: [
      { x: 116, y: 106, t: 'A' },
      { x: 116, y: 204, t: 'B' },
      { x: 254, y: 155, t: 'NAND' },
      { x: 424, y: 130, t: 'Y' },
    ],
  },
  {
    name: 'Series RLC network',
    dx: 27,
    dy: -29,
    parts: [
      acSource(90, 150),
      'M112 150 H150',
      resistorH(150, 150),
      'M222 150 H236',
      inductorH(236, 150),
      'M316 150 H370',
      capV(370, 150),
      ground(370, 196),
      'M370 150 H430',
      circle(434, 150, 4),
      'M90 172 V196',
      ground(90, 196),
    ],
    dots: [[370, 150]],
    labels: [
      { x: 90, y: 226, t: 'Vin' },
      { x: 186, y: 126, t: 'R' },
      { x: 276, y: 126, t: 'L' },
      { x: 396, y: 178, t: 'C' },
      { x: 434, y: 178, t: 'Vout' },
    ],
  },
  {
    name: 'Wheatstone bridge',
    dx: 56,
    dy: 0,
    parts: [
      batteryV(100, 150),
      'M280 60 V40 H100 V128',
      'M100 172 V260 H280 V240',
      resistorBetween(280, 60, 190, 150),
      resistorBetween(280, 60, 370, 150),
      resistorBetween(190, 150, 280, 240),
      resistorBetween(370, 150, 280, 240),
      'M190 150 H266',
      circle(280, 150, 14),
      'M294 150 H370',
    ],
    dots: [[280, 60], [190, 150], [370, 150], [280, 240]],
    labels: [
      { x: 70, y: 154, t: 'V' },
      { x: 214, y: 92, t: 'R1' },
      { x: 346, y: 92, t: 'R2' },
      { x: 214, y: 214, t: 'R3' },
      { x: 346, y: 214, t: 'R4' },
      { x: 280, y: 154, t: 'G' },
    ],
  },
  {
    name: 'Common-emitter amplifier',
    dx: 13,
    dy: 8,
    parts: [
      circle(110, 200, 4),
      'M114 200 H140',
      capH(140, 200),
      'M196 200 H270',
      'M270 170 V230',
      'M270 188 L310 162 V150',
      'M270 212 L310 238 V256',
      'M293.4 231.9 L304 234 L297.8 225.2',
      ground(310, 256),
      resistorV(310, 78),
      'M310 150 H420',
      circle(424, 150, 4),
      resistorV(230, 78),
      'M230 150 V200',
      'M230 78 V54 H310 V78',
      'M270 54 V36',
      circle(270, 32, 4),
    ],
    dots: [[310, 150], [230, 200], [270, 54]],
    labels: [
      { x: 110, y: 226, t: 'Vin' },
      { x: 168, y: 178, t: 'C' },
      { x: 204, y: 118, t: 'Rb' },
      { x: 340, y: 118, t: 'Rc' },
      { x: 270, y: 16, t: 'Vcc' },
      { x: 424, y: 128, t: 'Vout' },
    ],
  },
  {
    name: 'Zener voltage regulator',
    dx: 9,
    dy: 10,
    parts: [
      circle(100, 100, 4),
      'M104 100 H150',
      resistorH(150, 100),
      'M222 100 H426',
      circle(430, 100, 4),
      'M330 100 V132',
      'M313 137 L317 132 H343 L347 127 M317 160 H343 L330 132 Z',
      'M330 160 V184',
      resistorV(400, 100),
      'M400 172 V184',
      'M330 184 H400',
      'M365 184 V190',
      ground(365, 190),
    ],
    dots: [[330, 100], [400, 100]],
    labels: [
      { x: 100, y: 78, t: 'Vin' },
      { x: 186, y: 78, t: 'Rs' },
      { x: 362, y: 148, t: 'DZ' },
      { x: 428, y: 142, t: 'RL' },
      { x: 430, y: 78, t: 'Vout' },
    ],
  },
  {
    name: 'Bridge rectifier',
    dx: 16,
    dy: -35,
    parts: [
      acSource(100, 150),
      'M122 150 H190',
      diodeBetween(280, 220, 190, 150),
      diodeBetween(280, 220, 370, 150),
      diodeBetween(190, 150, 280, 80),
      diodeBetween(370, 150, 280, 80),
      'M280 80 V104',
      resistorV(280, 104),
      'M280 176 V220',
      'M100 172 V270 H450 V150 H370',
    ],
    dots: [[190, 150], [370, 150], [280, 80], [280, 220]],
    labels: [
      { x: 100, y: 116, t: 'Vin' },
      { x: 314, y: 146, t: 'RL' },
    ],
  },
];

function useAuthFonts() {
  useEffect(() => {
    if (document.getElementById('auth-fonts')) return;
    const link = document.createElement('link');
    link.id = 'auth-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Sora:wght@600;700&family=Inter:wght@400;500;600&display=swap';
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }, []);
}

interface FieldProps {
  id: string;
  label: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  trailing?: ReactNode;
}

function Field({ id, label, type, value, onChange, autoComplete, trailing }: FieldProps) {
  return (
    <div className="ea-field">
      <input
        id={id}
        type={type}
        value={value}
        placeholder=" "
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
      <label htmlFor={id}>{label}</label>
      {trailing}
    </div>
  );
}

export default function Auth() {
  const { signIn, signUp } = useAuth();
  useAuthFonts();

  const [taglineIdx, setTaglineIdx] = useState(0);
  const [circuitIdx, setCircuitIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTaglineIdx((i) => (i + 1) % TAGLINES.length), 3200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setCircuitIdx((i) => (i + 1) % CIRCUITS.length), CIRCUIT_MS);
    return () => clearInterval(id);
  }, []);

  const circuit = CIRCUITS[circuitIdx];
  // Long circuits draw a little faster so every one finishes well before it fades
  const step = Math.min(0.3, 3.4 / circuit.parts.length);
  const drawEnd = 0.1 + circuit.parts.length * step + 0.3;
  const renderParts = (list: string[]) =>
    list.map((d, i) => (
      <path key={i} d={d} className="ea-draw" pathLength={1} style={timing(1.05, 0.1 + i * step)} />
    ));

  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  // Sends a reset link to the email typed above
  const forgotPassword = async () => {
    const address = email.trim();
    setError(null);
    setInfo(null);
    if (!address) { setError('Type your email above, then press Forgot password.'); return; }
    const { error: err } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: window.location.origin });
    if (err) setError(err.message);
    else setInfo('If that email has an account, a reset link is on its way. Check your inbox and spam folder.');
  };

  const social = async (provider: 'google' | 'apple') => {
    if (mode === 'signup' && !agreed) { setError('Tick the box to accept the terms first.'); return; }
    setError(null);
    setInfo(null);
    const { error: err } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } });
    if (err) {
      const name = provider === 'google' ? 'Google' : 'Apple';
      setError(/provider|not enabled|unsupported/i.test(err.message) ? name + ' sign-in is not switched on yet. Use your email for now.' : err.message);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your email and password.');
      setSubmitting(false);
      return;
    }
    if (mode === 'signup' && !agreed) { setError('Tick the box to accept the terms first.'); setSubmitting(false); return; }
if (mode === 'signup' && !trimmedName) {
      setError('Enter your name.');
      setSubmitting(false);
      return;
    }

    const result =
      mode === 'signin'
        ? await signIn(trimmedEmail, password)
        : await signUp(trimmedEmail, password, trimmedName, TERMS_VERSION);

    if (result.error) {
      setError(result.error);
    } else if (mode === 'signup') {
      setInfo('Account created. If you are not taken in automatically, open the confirmation email we sent to finish.');
    }
    setSubmitting(false);
  };

  return (
    <div className="ea-root">
      <section className="ea-stage">
        <div className="ea-brand">
          <EnginuityMark size={64} animated />
          <div className="ea-fade" style={timing(0.9, 0.9)}>
            <h1 className="ea-title">Enginuity</h1>
            <div className="ea-tagline-wrap">
              <span key={taglineIdx} className="ea-tagline">
                {TAGLINES[taglineIdx]}
              </span>
            </div>
          </div>
        </div>

        <div className="ea-figure">
          <svg
            className="ea-circuit-svg"
            viewBox="0 0 560 300"
            role="img"
            aria-label={`${circuit.name} schematic`}
          >
            <defs>
              <filter id="ea-glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="4" />
              </filter>
            </defs>
            <g
              key={circuitIdx}
              className="ea-circuit"
              transform={`translate(${circuit.dx} ${circuit.dy})`}
            >
              <g
                className="ea-glowlayer"
                fill="none"
                stroke={GOLD_HI}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#ea-glow)"
              >
                {renderParts(circuit.parts)}
              </g>
              <g
                fill="none"
                stroke="rgba(244,241,234,.82)"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {renderParts(circuit.parts)}
              </g>
              {circuit.dots.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r="3.6" fill={GOLD} className="ea-fade" style={timing(0.4, drawEnd * 0.7)} />
              ))}
              <g
                className="ea-fade"
                style={timing(0.8, drawEnd)}
                fill="#8f8f8a"
                fontSize="12"
                fontFamily="Inter, system-ui, sans-serif"
                textAnchor="middle"
              >
                {circuit.labels.map((l, i) => (
                  <text key={i} x={l.x} y={l.y}>
                    {l.t}
                  </text>
                ))}
              </g>
            </g>
          </svg>

          <div className="ea-caption">
            <span key={circuitIdx} className="ea-fade" style={timing(0.6, 0.2)}>
              {circuit.name}
            </span>
            <span className="ea-dots" aria-hidden="true">
              {CIRCUITS.map((c, i) => (
                <span key={c.name} className={i === circuitIdx ? 'ea-dot on' : 'ea-dot'} />
              ))}
            </span>
          </div>
        </div>
      </section>

      <main className="ea-panelwrap">
        <form
          className="ea-panel ea-fade"
          style={timing(0.9, 0.4)}
          onSubmit={handleSubmit}
          noValidate
          aria-labelledby="ea-heading"
        >
          <div className="ea-tabs" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className="ea-tab"
              onClick={() => switchMode('signin')}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className="ea-tab"
              onClick={() => switchMode('signup')}
            >
              Sign up
            </button>
          </div>

          <h2 id="ea-heading" className="ea-heading">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="ea-sub">
            {mode === 'signin' ? 'Log in to pick up where you left off.' : 'Set up your workspace in a minute.'}
          </p>

          {mode === 'signup' && (
            <Field id="ea-name" label="Full name" type="text" value={fullName} onChange={setFullName} autoComplete="name" />
          )}
          <Field id="ea-email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
          <Field
            id="ea-password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={setPassword}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            trailing={
              <button
                type="button"
                className="ea-eye"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            }
          />

          {mode === 'signin' && (
            <p className="ea-forgot">
              <span role="button" tabIndex={0} onClick={forgotPassword} onKeyDown={(e) => { if (e.key === 'Enter') void forgotPassword(); }}>Forgot password?</span>
            </p>
          )}

          {error && (
            <p className="ea-error" role="alert">
              {error}
            </p>
          )}
          {info && (
            <p className="ea-info" role="status">
              {info}
            </p>
          )}

          {mode === 'signup' && (
            <label className="ea-agree">
              <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setError(null); }} />
              <span>I agree to the <a href="/?page=terms" target="_blank" rel="noreferrer">Terms of Service</a> and <a href="/?page=terms#privacy" target="_blank" rel="noreferrer">Privacy Notice</a>.</span>
            </label>
          )}
<button className="ea-submit" type="submit" disabled={submitting}>
            {submitting ? 'One moment' : mode === 'signin' ? 'Log in' : 'Create account'}
          </button>

          {/*
            Social buttons are visual only: no OAuth is wired up yet.
            To enable: turn on the Google and Apple providers in the Supabase dashboard,
            then call supabase.auth.signInWithOAuth({ provider: 'google' | 'apple' }) from onClick.
          */}
          <div className="ea-or">Or continue with</div>
          <div className="ea-social">
            <button type="button" className="ea-social-btn" onClick={() => void social('apple')}>
              <svg className="ea-ico" viewBox="0 0 1024 1024" fill="currentColor" aria-hidden="true">
                <path d="M747.4 535.7c-.4-68.2 30.5-119.6 92.9-157.5-34.9-50-87.7-77.5-157.3-82.8-65.9-5.2-138 38.4-164.4 38.4-27.9 0-91.7-36.6-141.9-36.6C273.1 298.8 163 379.8 163 544.6c0 48.7 8.9 99 26.7 150.8 23.8 68.2 109.6 235.3 199.1 232.6 46.8-1.1 79.9-33.2 140.8-33.2 59.1 0 89.7 33.2 141.9 33.2 90.3-1.3 167.9-153.2 190.5-221.6-121.1-57.1-114.6-167.2-114.6-170.7zm-105.1-305c50.7-60.2 46.1-115 44.6-134.7-44.8 2.6-96.6 30.5-126.1 64.8-32.5 36.8-51.6 82.3-47.5 133.6 48.4 3.7 92.6-21.2 129-63.7z" />
              </svg>
              <span>Apple</span>
            </button>
            <button type="button" className="ea-social-btn" onClick={() => void social('google')}>
              <svg className="ea-ico" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" />
                <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" />
                <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z" />
                <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z" />
              </svg>
              <span>Google</span>
            </button>
          </div>

          {mode === 'signin' && (
            <p className="ea-legal">
              By continuing, you agree to Enginuity&apos;s <a href="/?page=terms" target="_blank" rel="noreferrer">Terms of Service</a> and{' '}
              <a href="/?page=terms#privacy" target="_blank" rel="noreferrer">Privacy Notice</a>.
            </p>
          )}
        </form>
      </main>

      <style>{`
        .ea-root {
          --metal: linear-gradient(135deg, #fbeab4 0%, #ecc96f 28%, #c99a3e 56%, #f4dc8e 80%, #b8862f 100%);
          position: relative;
          min-height: 100svh;
          display: grid;
          grid-template-columns: minmax(0, 1.1fr) minmax(400px, 0.9fr);
          overflow: hidden;
          color: #f3f1ea;
          font-family: 'Inter', system-ui, sans-serif;
          background:
            radial-gradient(1100px 520px at 50% -12%, rgba(255, 255, 255, 0.055), transparent 70%),
            linear-gradient(180deg, #0a0a0a, #050505);
        }

        .ea-stage {
          position: relative;
          z-index: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          padding: clamp(28px, 5vw, 64px);
        }

        .ea-brand { display: flex; align-items: center; gap: 18px; }
        .ea-title { padding-bottom: 0.12em;
          margin: 0;
          font-family: 'Sora', system-ui, sans-serif;
          font-weight: 700;
          font-size: clamp(34px, 3.8vw, 50px);
          line-height: 1.15;
          letter-spacing: -0.03em;
          background: var(--metal);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          -webkit-text-fill-color: transparent;
          filter: drop-shadow(0 0 22px rgba(236, 201, 111, 0.32));
        }
        .ea-tagline-wrap { height: 22px; margin-top: 12px; display: flex; align-items: center; }
        .ea-tagline {
          display: inline-block;
          font-size: 14px;
          font-weight: 500;
          letter-spacing: 0.01em;
          background: linear-gradient(100deg, #6e6e69 0%, #6e6e69 42%, #fbeab4 50%, #6e6e69 58%, #6e6e69 100%);
          background-size: 220% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          filter: drop-shadow(0 0 10px rgba(240, 213, 132, 0.28));
          animation: ea-sheen 3.2s ease-in-out infinite, ea-tag-fade 3.2s ease-in-out infinite;
        }
        @keyframes ea-sheen {
          0% { background-position: 160% 0; }
          55% { background-position: -40% 0; }
          100% { background-position: -40% 0; }
        }
        @keyframes ea-tag-fade {
          0%, 8% { opacity: 0; }
          18%, 82% { opacity: 1; }
          92%, 100% { opacity: 0; }
        }

        .ea-figure {
          flex: 1;
          width: 100%;
          max-width: 640px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
        }
        .ea-circuit-svg { width: 100%; max-width: 620px; height: auto; overflow: visible; }
        .ea-caption {
          display: flex;
          align-items: center;
          gap: 18px;
          min-height: 16px;
          font-size: 13px;
          color: #8f8f8a;
        }
        .ea-dots { display: flex; gap: 5px; }
        .ea-dot { width: 12px; height: 2px; border-radius: 2px; background: rgba(255, 255, 255, 0.14); }
        .ea-dot.on { background: var(--metal); }

        .ea-panelwrap {
          position: relative;
          z-index: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 32px;
        }
        .ea-panel {
          width: 100%;
          max-width: 410px;
          padding: 28px 32px 22px;
          border: 1px solid transparent;
          border-radius: 20px;
          background:
            linear-gradient(#0e0e0f, #0e0e0f) padding-box,
            linear-gradient(150deg, rgba(251, 234, 180, 0.7), rgba(251, 234, 180, 0.1) 38%, rgba(201, 154, 62, 0.08) 62%, rgba(236, 201, 111, 0.45)) border-box;
          box-shadow: 0 30px 80px -30px rgba(0, 0, 0, 0.9);
        }

        .ea-tabs { display: flex; gap: 22px; border-bottom: 1px solid rgba(255, 255, 255, 0.09); }
        .ea-tab {
          position: relative;
          padding: 0 0 12px;
          border: 0;
          background: none;
          color: #8f8f8a;
          font: inherit;
          font-size: 14px;
          cursor: pointer;
        }
        .ea-tab[aria-selected='true'] { color: #f6f4ee; }
        .ea-tab[aria-selected='true']::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: -1px;
          height: 2px;
          background: var(--metal);
        }

        .ea-heading {
          margin: 24px 0 0;
          font-family: 'Sora', system-ui, sans-serif;
          font-weight: 600;
          font-size: 24px;
          letter-spacing: -0.02em;
          color: #f6f4ee;
        }
        .ea-sub { margin: 8px 0 0; font-size: 14px; color: #8f8f8a; }

        .ea-field { position: relative; margin-top: 22px; }
        .ea-field input {
          width: 100%;
          padding: 18px 40px 8px 0;
          border: 0;
          border-bottom: 1px solid rgba(255, 255, 255, 0.2);
          border-radius: 0;
          background: transparent;
          color: #f3f1ea;
          font: inherit;
          font-size: 15px;
          caret-color: #e9c46e;
          outline: none;
          transition: border-color 0.2s ease;
        }
        .ea-field input:focus { border-bottom-color: #e9c46e; }
        .ea-field label {
          position: absolute;
          left: 0;
          top: 18px;
          font-size: 15px;
          color: #8f8f8a;
          pointer-events: none;
          transform-origin: left top;
          transition: transform 0.18s ease, color 0.18s ease;
        }
        .ea-field input:focus + label,
        .ea-field input:not(:placeholder-shown) + label,
        .ea-field input:-webkit-autofill + label {
          transform: translateY(-16px) scale(0.78);
          color: #e9c46e;
        }
        .ea-field input:-webkit-autofill {
          -webkit-text-fill-color: #f3f1ea;
          box-shadow: 0 0 0 1000px #0e0e0f inset;
          caret-color: #e9c46e;
        }
        .ea-eye {
          position: absolute;
          right: 0;
          bottom: 6px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 30px;
          height: 30px;
          border: 0;
          border-radius: 8px;
          background: none;
          color: #8f8f8a;
          cursor: pointer;
        }
        .ea-eye:hover { color: #f3f1ea; }

        .ea-forgot { margin: 12px 0 0; text-align: right; font-size: 12px; color: #8f8f8a; }
        .ea-forgot span { cursor: pointer; transition: color 0.2s ease; }
        .ea-forgot span:hover { color: #e9c46e; }
        .ea-info { margin: 12px 0 0; padding: 10px 12px; border: 1px solid rgba(233, 196, 110, 0.3); border-radius: 10px; background: rgba(233, 196, 110, 0.07); color: #e9d9a8; font-size: 12.5px; line-height: 1.5; }
        .ea-error { margin: 14px 0 0; font-size: 13px; line-height: 1.5; color: #e58a7d; }

        .ea-submit {
          width: 100%;
          margin-top: 22px;
          padding: 14px 18px;
          border: 0;
          border-radius: 12px;
          background: linear-gradient(180deg, #f4dc8e 0%, #e3bd62 50%, #c99a3e 100%);
          color: #17120a;
          font: inherit;
          font-size: 14.5px;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 10px 30px -12px rgba(233, 196, 110, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.4);
          transition: transform 0.15s ease, filter 0.15s ease;
        }
        .ea-submit:hover:not(:disabled) { filter: brightness(1.06); }
        .ea-submit:active:not(:disabled) { transform: translateY(1px); }
        .ea-submit:disabled { opacity: 0.6; cursor: wait; }

        .ea-or {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-top: 22px;
          font-size: 12.5px;
          color: #77776f;
        }
        .ea-or::before, .ea-or::after { content: ''; flex: 1; height: 1px; background: rgba(255, 255, 255, 0.08); }
        .ea-social { display: flex; gap: 10px; margin-top: 14px; }
        .ea-social-btn {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 12px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.03);
          color: #f3f1ea;
          font: inherit;
          font-size: 13px;
          cursor: pointer;
          transition: border-color 0.2s ease, background 0.2s ease;
        }
        .ea-social-btn:hover { border-color: rgba(233, 196, 110, 0.4); background: rgba(255, 255, 255, 0.06); }
        .ea-ico { width: 16px; height: 16px; }

        .ea-legal { margin: 18px 0 0; text-align: center; font-size: 11.5px; line-height: 1.6; color: #66665f; }
        .ea-legal a { color: #8f8f8a; text-decoration: none; }
        .ea-legal a:hover { color: #e9c46e; }

        .ea-agree { display: flex; gap: 10px; align-items: flex-start; margin-top: 18px; font-size: 12.5px; line-height: 1.5; color: #b9b8b1; cursor: pointer; } .ea-agree input { width: 16px; height: 16px; margin: 1px 0 0; accent-color: #e9c46e; flex: none; } .ea-agree a { color: #e9c46e; }
.ea-tab:focus-visible,
        .ea-submit:focus-visible,
        .ea-eye:focus-visible,
        .ea-social-btn:focus-visible,
        .ea-legal a:focus-visible { outline: 2px solid #f0cd83; outline-offset: 3px; }

        .ea-draw {
          stroke-dasharray: 1;
          stroke-dashoffset: 1;
          animation: ea-draw var(--d, 1.6s) cubic-bezier(0.6, 0, 0.2, 1) var(--delay, 0s) forwards;
        }
        .ea-fade { opacity: 0; animation: ea-in var(--d, 0.9s) ease var(--delay, 0s) forwards; }
        .ea-glowlayer { opacity: 0; animation: ea-glowmid 4.6s ease 0s forwards; }
        .ea-circuit { animation: ea-out 0.8s ease 9s forwards; }
        @keyframes ea-draw { to { stroke-dashoffset: 0; } }
        @keyframes ea-in { to { opacity: 1; } }
        @keyframes ea-glowmid { 0% { opacity: 0; } 42% { opacity: 0.95; } 100% { opacity: 0.2; } }
        @keyframes ea-out { to { opacity: 0; } }

        @media (prefers-reduced-motion: reduce) {
          .ea-draw { animation: none; stroke-dashoffset: 0; }
          .ea-fade { animation: none; opacity: 1; }
          .ea-glowlayer { animation: none; opacity: 0.2; }
          .ea-circuit { animation: none; }
          .ea-tagline { animation: none; }
        }

        @media (max-width: 900px) {
          .ea-root { grid-template-columns: 1fr; }
          .ea-stage { padding: 28px 24px 8px; }
          .ea-figure { max-width: 480px; }
          .ea-panelwrap { padding: 16px 20px 40px; }
        }
      `}</style>
    </div>
  );
}