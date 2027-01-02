import { useState, useCallback, lazy, Suspense } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { motion, AnimatePresence } from 'framer-motion';
import GalaxyBackground from './components/GalaxyBackground';
import { ErrorBoundary, OfflineBanner } from './components/AppSafety';
import PasswordReset from './components/PasswordReset';
import Sidebar from './components/Sidebar';
import PulseLoader from './components/.PulseLoader';
import AskEnginuity from './pages/AskEnginuity';
import Auth from './pages/Auth';
import Terms from './pages/Terms';
import { ThemeProvider, useTheme } from './lib/theme';
import { AuthProvider, useAuth } from './lib/auth';
import type { PipelineResult } from './lib/pipeline';

// Heavy pages are fetched only when someone opens them, so the first screen loads fast on a phone
const SolutionWorkspace = lazy(() => import('./components/SolutionWorkspace'));
const FormulaEngine = lazy(() => import('./pages/FormulaEngine'));
const CircuitAnalysis = lazy(() => import('./pages/CircuitAnalysis'));
const EngineeringLab = lazy(() => import('./pages/EngineeringLab'));
const History = lazy(() => import('./pages/History'));
const Billing = lazy(() => import('./pages/Billing'));

type Page = 'ask' | 'formula' | 'circuit' | 'lab' | 'history' | 'billing';

interface SolutionState {
  query: string;
  result: PipelineResult;
}

function AppInner() {
  const [page, setPage] = useState<Page>(() => (new URLSearchParams(window.location.search).has('payment') ? 'billing' : 'ask'));
  const [solution, setSolution] = useState<SolutionState | null>(null);
  const { theme } = useTheme();
  const { user, loading, signOut } = useAuth();
  const isDark = theme === 'dark';

  const handleSolve = useCallback((query: string, result: PipelineResult) => {
    setSolution({ query, result });
  }, []);

  const handleBack = useCallback(() => {
    setSolution(null);
  }, []);

  const handleNavigate = useCallback((p: string) => {
    setPage(p as Page);
    setSolution(null);
  }, []);

  if (loading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${
        isDark ? 'bg-dark-900' : 'bg-slate-100'
      }`}>
        <PulseLoader size={40} />
      </div>
    );
  }

  if (!user) {
    return <Auth />;
  }

  const pageContent: Record<Page, React.ReactNode> = {
    ask: <AskEnginuity onSolve={handleSolve} />,
    formula: <FormulaEngine />,
    circuit: <CircuitAnalysis />,
    lab: <EngineeringLab onSolve={handleSolve} />,
    history: <History onOpen={handleSolve} />,
    billing: <Billing />,
  };

  return (
    <div className={`relative min-h-screen overflow-hidden ${isDark ? 'bg-dark-900' : 'bg-slate-100'}`}>
      {/* One background for every screen: it fills the window, sits behind the sidebar and the pages, and paints its own sky */}
      <GalaxyBackground fixed />
      <PasswordReset />

      {/* Main workspace */}
      <Sidebar activePage={page} onNavigate={handleNavigate} onSignOut={signOut} />

      <main
        className="eng-app-main relative z-10 min-h-screen overflow-y-auto"
      >
        <Suspense fallback={<div className="grid min-h-[60vh] place-items-center"><PulseLoader size={32} /></div>}>
        <AnimatePresence mode="wait">
          {solution ? (
            <SolutionWorkspace
              key="solution"
              query={solution.query}
              pipelineResult={solution.result}
              onBack={handleBack}
            />
          ) : (
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3, ease: 'easeInOut' }}
            >
              {pageContent[page]}
            </motion.div>
          )}
        </AnimatePresence>
        </Suspense>
      </main>
    </div>
  );
}

export default function App() {
  if (new URLSearchParams(window.location.search).get('page') === 'terms') return <Terms />;
  return (
    <ThemeProvider>
      <AuthProvider>
        <ErrorBoundary>
          <OfflineBanner />
          <AppInner />
          <Analytics />
        </ErrorBoundary>
      </AuthProvider>
    </ThemeProvider>
  );
}
