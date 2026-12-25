import { prepareModels } from './game/starterRigs';
import React, { Component, ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Nestlings Caught Error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen flex flex-col items-center justify-center bg-[#13101D] text-amber-50 p-6 font-['Plus_Jakarta_Sans']">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#181524] border border-amber-300/30 text-center shadow-2xl space-y-4">
            <div className="text-3xl">🐦</div>
            <h1 className="text-lg font-bold text-amber-300">Nestlings Encounter Restored</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              A temporary rendering glitch was caught. Your saved progress, caught Flickers, and Encyclopedia
              entries are safely preserved.
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-lg transition-transform active:scale-95"
            >
              Resume Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

prepareModels().then(() =>
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  ),
);
