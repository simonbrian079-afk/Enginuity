import { motion } from 'framer-motion';
import {
  Terminal, Calculator, CircuitBoard, FlaskConical,
  History, Sun, Moon, LogOut,
} from 'lucide-react';
import { useTheme } from '../lib/theme';

interface SidebarProps {
  activePage: string;
  onNavigate: (page: string) => void;
  onSignOut: () => void;
}

const navItems = [
  { id: 'ask', icon: Terminal, label: 'Ask Enginuity' },
  { id: 'formula', icon: Calculator, label: 'Formula Engine' },
  { id: 'circuit', icon: CircuitBoard, label: 'Circuit Analysis' },
  { id: 'lab', icon: FlaskConical, label: 'Engineering Lab' },
  { id: 'history', icon: History, label: 'History' },
];

export default function Sidebar({ activePage, onNavigate, onSignOut }: SidebarProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <motion.aside
      initial={{ x: -60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: 'easeOut', delay: 0.2 }}
      className="eng-sidebar fixed left-0 top-0 h-full z-30 flex flex-col pt-8 pb-6 px-3"
      style={{ width: '72px' }}
    >
      {/* Logo mark */}
      <div className="flex justify-center mb-10">
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center border
            ${isDark
              ? 'border-primary-500/40 bg-primary-900/20'
              : 'border-primary-600/40 bg-primary-100/60'
            }`}
          style={{ boxShadow: isDark ? '0 0 10px rgba(240,196,110,0.2)' : undefined }}
        >
          <svg width="18" height="14" viewBox="0 0 64 48">
            <polyline
              points="0.157 23.954, 14 23.954, 21.843 48, 43 0, 50 24, 64 24"
              fill="none"
              stroke={isDark ? '#F0C46E' : '#C99A3E'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      {/* Nav items */}
      <nav className="flex flex-col gap-1 flex-1">
        {navItems.map((item, i) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <motion.button
              key={item.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + i * 0.07, duration: 0.4 }}
              onClick={() => onNavigate(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`group relative flex flex-col items-center gap-1 px-2 py-3 rounded-xl transition-all duration-200
                ${isActive
                  ? isDark
                    ? 'text-primary-400 bg-primary-900/30'
                    : 'text-primary-700 bg-primary-100/70'
                  : isDark
                    ? 'text-slate-500 hover:text-primary-300 hover:bg-white/5'
                    : 'text-slate-400 hover:text-primary-700 hover:bg-primary-50/60'
                }`}
              style={isActive ? { boxShadow: isDark ? '0 0 12px rgba(240,196,110,0.15)' : undefined } : undefined}
            >
              {isActive && (
                <motion.div
                  layoutId="sidebar-active"
                  className={`absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-6 rounded-r
                    ${isDark ? 'bg-primary-400' : 'bg-primary-600'}`}
                />
              )}
              <Icon size={18} strokeWidth={1.8} />
              <span className="text-[9px] font-medium leading-none text-center">
                {item.label.split(' ')[0]}
              </span>
            </motion.button>
          );
        })}
      </nav>

      {/* Theme toggle */}
      <motion.button
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8 }}
        onClick={toggleTheme}
        title={isDark ? 'Light mode' : 'Dark mode'}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className={`flex flex-col items-center gap-1 px-2 py-3 rounded-xl transition-all duration-200
          ${isDark
            ? 'text-slate-500 hover:text-amber-400 hover:bg-amber-400/10'
            : 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
          }`}
      >
        {isDark ? <Sun size={16} strokeWidth={1.8} /> : <Moon size={16} strokeWidth={1.8} />}
        <span className="text-[9px]">{isDark ? 'Light' : 'Dark'}</span>
      </motion.button>

      {/* Sign out */}
      <motion.button
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.85 }}
        onClick={onSignOut}
        title="Sign out"
        aria-label="Sign out"
        className={`flex items-center justify-center gap-1 px-2 py-3 rounded-xl transition-all duration-200 ${
          isDark
            ? 'text-slate-500 hover:text-red-400 hover:bg-red-400/10'
            : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
        }`}
      >
        <LogOut size={16} strokeWidth={1.8} />
        <span className="text-[9px]">Sign out</span>
      </motion.button>

      {/* Version */}
      <p className={`text-center text-[9px] mt-3 font-mono ${isDark ? 'text-slate-700' : 'text-slate-400'}`}>
        v0.1-α
      </p>
    </motion.aside>
  );
}