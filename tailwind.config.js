/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#FDF6E8',
          100: '#FAEACB',
          200: '#F5DBA0',
          300: '#F0C46E',
          400: '#E0B355',
          500: '#C99A3E',
          600: '#AD7F2E',
          700: '#8C6522',
          800: '#6B4B18',
          900: '#4A340F',
        },
        dark: {
          900: '#0C0A08',
          800: '#100D0A',
          700: '#161310',
          600: '#1D1912',
          500: '#251F16',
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
          '0%, 100%': { boxShadow: '0 0 8px rgba(240,196,110,0.3)' },
          '50%': { boxShadow: '0 0 24px rgba(240,196,110,0.7)' },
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