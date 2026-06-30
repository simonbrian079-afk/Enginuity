/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#e0fffe',
          100: '#b3fffd',
          200: '#66fffc',
          300: '#00fff9',
          400: '#00e5e2',
          500: '#00c5c2',
          600: '#009b99',
          700: '#007876',
          800: '#005453',
          900: '#003130',
        },
        dark: {
          900: '#040810',
          800: '#070e1a',
          700: '#0a1525',
          600: '#0d1c31',
          500: '#112340',
        },
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      animation: {
        'pulse-glow': 'pulseGlow 2s ease-in-out infinite',
        'scan': 'scan 2s linear infinite',
        'float': 'float 6s ease-in-out infinite',
      },
      keyframes: {
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(0,197,194,0.3)' },
          '50%': { boxShadow: '0 0 24px rgba(0,197,194,0.7)' },
        },
        scan: {
          '0%': { top: '0%' },
          '100%': { top: '100%' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-12px)' },
        },
      },
    },
  },
  plugins: [],
};
