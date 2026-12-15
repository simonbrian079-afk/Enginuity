import { Component, useEffect, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

// If something in the app crashes, show a calm screen with a way back instead of a blank page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Enginuity crashed:', error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: 24, background: '#060606', color: '#f1f0ec', fontFamily: "'Geist','Inter',system-ui,sans-serif" }}>
        <div style={{ maxWidth: 420, textAlign: 'center' }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 650, letterSpacing: '-0.02em' }}>Something went wrong</h1>
          <p style={{ margin: '12px 0 22px', color: '#9a9aa0', fontSize: 14, lineHeight: 1.6 }}>Enginuity hit a problem it could not recover from. Your saved history is safe. Reloading usually fixes it.</p>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: '10px 22px', border: 0, borderRadius: 12, background: 'linear-gradient(135deg, #F0C46E, #C99A3E)', color: '#1E1208', font: '650 14px inherit', cursor: 'pointer' }}>Reload Enginuity</button>
        </div>
      </div>
    );
  }
}

// Phones lose signal often. Say so, instead of letting questions fail with a vague error.
export function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  if (online) return null;
  return (
    <div role="status" style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 90, padding: '8px 14px', background: '#3a2a0c', color: '#f4dc8e', fontSize: 13, textAlign: 'center' }}>
      You are offline. Questions the program solves itself still need the page to be loaded; AI answers and history need a connection.
    </div>
  );
}
