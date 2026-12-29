import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Terminal, Calculator, CircuitBoard, FlaskConical,
  History, CreditCard, Sun, Moon, LogOut, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { useTheme } from '../lib/theme';
import EnginuityMark from './EnginuityMark';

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
  { id: 'billing', icon: CreditCard, label: 'Plans' },
];

export default function Sidebar({ activePage, onNavigate, onSignOut }: SidebarProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const [collapsed, setCollapsed] = useState(false);
  const asideRef = useRef<HTMLElement>(null);

  // each comet in the sky leaves a soft glint that travels down the glass
  useEffect(() => {
    const onComet = (event: Event) => {
      const el = asideRef.current;
      const d = (event as CustomEvent<{ y0: number; y1: number; life: number }>).detail;
      if (!el || !d) return;
      el.style.setProperty('--glint-y0', `${d.y0 - 12 - 90}px`);
      el.style.setProperty('--glint-y1', `${d.y1 - 12 - 90}px`);
      el.style.setProperty('--glint-dur', `${d.life}s`);
      el.classList.remove('is-glinting');
      void el.offsetWidth;
      el.classList.add('is-glinting');
    };
    window.addEventListener('enginuity-comet', onComet);
    return () => window.removeEventListener('enginuity-comet', onComet);
  }, []);

  return (
    <motion.aside
      initial={{ x: -60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: 'easeOut', delay: 0.2 }}
      ref={asideRef}
      className="eng-sidebar fixed left-0 top-0 h-full z-30 flex flex-col pt-8 pb-6 px-3"
      data-collapsed={collapsed ? 'true' : 'false'}
    >
      {/* Logo mark */}
      <div className="eng-sidebar-brand flex items-center justify-between mb-10">
        <div
          className="eng-sidebar-logo w-9 h-9 rounded-lg flex items-center justify-center"
        >
          <EnginuityMark size={28} ink={isDark ? '#f3efe4' : '#26262a'} />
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
              <Icon size={18} strokeWidth={1.8} />
              <span className="text-[9px] font-medium leading-none text-center">
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </nav>

      {/* Brand-coloured theme switch */}
      <div className="eng-sidebar-bottom">
        <div className="eng-theme-row">
          <span className="eng-theme-label">{isDark ? 'Dark appearance' : 'Light appearance'}</span>
          <button
            type="button"
            role="switch"
            aria-checked={!isDark}
            onClick={toggleTheme}
            title={isDark ? 'Switch to light appearance' : 'Switch to dark appearance'}
            aria-label={isDark ? 'Switch to light appearance' : 'Switch to dark appearance'}
            className="eng-theme-switch"
          >
            <span className="eng-theme-switch-track">
              <Sun className="eng-theme-sun" size={12} />
              <Moon className="eng-theme-moon" size={12} />
              <span className="eng-theme-switch-thumb" />
            </span>
          </button>
        </div>
        <button type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out" className="eng-sidebar-utility eng-sidebar-signout">
          <LogOut size={16} strokeWidth={1.8} />
          <span>Sign out</span>
        </button>
      </div>

      {/* Version */}
      <p className={`text-center text-[9px] mt-3 font-mono ${isDark ? 'text-slate-700' : 'text-slate-400'}`}>
        v0.1-α
      </p>
    </motion.aside>
  );
}