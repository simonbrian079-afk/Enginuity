import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Terminal, Calculator, CircuitBoard, FlaskConical,
  History, Sun, Moon, LogOut, ChevronLeft, ChevronRight,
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
  const [collapsed, setCollapsed] = useState(false);

  return (
    <motion.aside
      initial={{ x: -60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: 'easeOut', delay: 0.2 }}
      className="eng-sidebar fixed left-0 top-0 h-full z-30 flex flex-col pt-8 pb-6 px-3"
      data-collapsed={collapsed ? 'true' : 'false'}
    >
      {/* Logo mark */}
      <div className="eng-sidebar-brand flex items-center justify-between mb-10">
        <div
          className="eng-sidebar-logo w-9 h-9 rounded-lg flex items-center justify-center"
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
        <button
          type="button"
          onClick={() => setCollapsed(value => !value)}
          className="eng-sidebar-collapse"
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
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
              data-active={isActive ? 'true' : 'false'}
              className="eng-sidebar-item group relative flex flex-col items-center gap-1 px-2 py-3 rounded-xl transition-all duration-200"
            >
              {isActive && (
                <motion.div
                  layoutId="sidebar-active"
                  className="eng-sidebar-active-indicator"
                />
              )}
              <Icon size={18} strokeWidth={1.8} />
              <span className="text-[9px] font-medium leading-none text-center">
                {item.label}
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
        className={`eng-sidebar-utility flex flex-col items-center gap-1 px-2 py-3 rounded-xl transition-all duration-200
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
        className={`eng-sidebar-utility flex items-center justify-center gap-1 px-2 py-3 rounded-xl transition-all duration-200 ${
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