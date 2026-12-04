import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('AppErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] w-screen items-center justify-center bg-[#0B182E] p-6 text-center text-[#FAF6EE]">
          <div className="w-full max-w-sm rounded-3xl bg-[#FAF6EE] p-6 text-[#0B182E] shadow-2xl ring-1 ring-[#D99B26]/40">
            <h1 className="font-display text-lg font-bold">
              Terjadi Gangguan Sementara
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#525B6B]">
              Progres pelayaran murid tetap tersimpan aman di server. Ketuk tombol di bawah untuk memuat ulang.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 flex h-11 w-full items-center justify-center rounded-2xl bg-[#C83E2B] px-4 text-sm font-bold text-white transition-colors hover:bg-[#A9301F]"
            >
              Muat Ulang Permainan
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
