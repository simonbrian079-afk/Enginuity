interface PulseLoaderProps {
  size?: number;
}

export default function PulseLoader({ size = 24 }: PulseLoaderProps) {
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 64 48">
      <polyline
        points="0.157 23.954, 14 23.954, 21.843 48, 43 0, 50 24, 64 24"
        fill="none"
        stroke="#F0C46E33"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="0.157 23.954, 14 23.954, 21.843 48, 43 0, 50 24, 64 24"
        fill="none"
        stroke="#F0C46E"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          strokeDasharray: '48, 144',
          strokeDashoffset: 192,
          animation: 'enginuityPulseDash 1.4s linear infinite',
        }}
      />
      <style>{`
        @keyframes enginuityPulseDash {
          72.5% { opacity: 0; }
          to { stroke-dashoffset: 0; }
        }
      `}</style>
    </svg>
  );
}