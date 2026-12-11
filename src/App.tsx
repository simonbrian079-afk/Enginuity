import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import GalaxyBackground from './components/GalaxyBackground';
import PasswordReset from './components/PasswordReset';
import Sidebar from './components/Sidebar';
import SolutionWorkspace from './components/SolutionWorkspace';
import PulseLoader from './components/.PulseLoader';
import AskEnginuity from './pages/AskEnginuity';
import FormulaEngine from './pages/FormulaEngine';
import CircuitAnalysis from './pages/CircuitAnalysis';
import EngineeringLab from './pages/EngineeringLab';
import History from './pages/History';
import Auth from './pages/Auth';
import { ThemeProvider, useTheme } from './lib/theme';
import { AuthProvider, useAuth } from './lib/auth';
import type { PipelineResult } from './lib/pipeline';

type Page = 'ask' | 'formula' | 'circuit' | 'lab' | 'history';

interface SolutionState {
  query: string;
  result: PipelineResult;
}

function AppInner() {
  const [page, setPage] = useState<Page>('ask');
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
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppInner />
      </AuthProvider>
    </ThemeProvider>
  );
}