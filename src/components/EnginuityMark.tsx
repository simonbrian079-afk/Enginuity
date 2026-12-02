import { useId } from 'react';
import type { CSSProperties } from 'react';

interface Props {
  size?: number;
  /** Draw every line in the current text colour (small icons, buttons). */
  mono?: boolean;
  /** Colour of the E traces when not mono. */
  ink?: string;
  /** Draw the mark on, then let the output node breathe. */
  animated?: boolean;
  className?: string;
}

const delay = (seconds: number) => ({ '--delay': `${seconds}s` }) as CSSProperties;

// A hexagon (the machine) holding an E made of circuit traces. Two branches end in rings,
// the middle trace ends in a glowing node: the answer.
export default function EnginuityMark({ size = 40, mono = false, ink = '#f3efe4', animated = false, className }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gid = `em-g-${uid}`;
  const hex = mono ? 'currentColor' : `url(#${gid})`;
  const trace = mono ? 'currentColor' : ink;
  const node = mono ? 'currentColor' : '#f4dc8e';
  const k = size < 32 ? 1.45 : 1;
  const draw = animated ? 'em-draw' : undefined;
  const at = (seconds: number) => (animated ? delay(seconds) : undefined);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Enginuity"
      style={{ overflow: 'visible' }}
    >
      {!mono && (
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fbeab4" />
            <stop offset="0.35" stopColor="#ecc96f" />
            <stop offset="0.7" stopColor="#c99a3e" />
            <stop offset="1" stopColor="#f4dc8e" />
          </linearGradient>
        </defs>
      )}
      {animated && (
        <style>{`
          .em-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: em-draw 1.1s cubic-bezier(0.6, 0, 0.2, 1) var(--delay, 0s) forwards; }
          .em-pop { opacity: 0; animation: em-pop 0.5s ease var(--delay, 0s) forwards; }
          .em-halo { opacity: 0; transform-box: fill-box; transform-origin: center; animation: em-halo-in 0.6s ease var(--delay, 0s) forwards, em-breathe 3.2s ease-in-out calc(var(--delay, 0s) + 0.8s) infinite; }
          @keyframes em-draw { to { stroke-dashoffset: 0; } }
          @keyframes em-pop { to { opacity: 1; } }
          @keyframes em-halo-in { to { opacity: 0.2; } }
          @keyframes em-breathe { 0%, 100% { opacity: 0.2; transform: scale(1); } 50% { opacity: 0.4; transform: scale(1.15); } }
          @media (prefers-reduced-motion: reduce) {
            .em-draw { animation: none; stroke-dashoffset: 0; }
            .em-pop { animation: none; opacity: 1; }
            .em-halo { animation: none; opacity: 0.2; }
          }
        `}</style>
      )}

      <path
        d="M32 4 L56.2 18 V46 L32 60 L7.8 46 V18 Z"
        fill="none"
        stroke={hex}
        strokeWidth={2.4 * k}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className={draw}
        style={at(0)}
      />
      <g fill="none" stroke={trace} strokeWidth={3 * k} strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21 V43" pathLength={1} className={draw} style={at(0.7)} />
        <path d="M20 21 H31" pathLength={1} className={draw} style={at(1.0)} />
        <circle cx="34" cy="21" r="2.4" strokeWidth={2.2 * k} pathLength={1} className={draw} style={at(1.2)} />
        <path d="M20 43 H31" pathLength={1} className={draw} style={at(1.1)} />
        <circle cx="34" cy="43" r="2.4" strokeWidth={2.2 * k} pathLength={1} className={draw} style={at(1.3)} />
        <path d="M20 32 H37" pathLength={1} className={draw} style={at(1.4)} />
      </g>
      {!mono && (
        <circle
          cx="41"
          cy="32"
          r="8"
          fill="#ecc96f"
          opacity={animated ? undefined : 0.2}
          className={animated ? 'em-halo' : undefined}
          style={at(1.9)}
        />
      )}
      <circle cx="41" cy="32" r="3.6" fill={node} className={animated ? 'em-pop' : undefined} style={at(1.7)} />
    </svg>
  );
}