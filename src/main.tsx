import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Keep failure visible instead of unmounting to a blank screen
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center bg-[#110E09] text-[#F6EEDC]">
          <p className="text-sm tracking-widest uppercase text-[#E3B23C]">
            Developed by KUNAL
          </p>
          <p className="text-base opacity-80 max-w-md">{this.state.message}</p>
          <button
            type="button"
            className="px-6 py-2 rounded-full border border-[#E3B23C] text-[#E3B23C] text-xs tracking-widest uppercase cursor-pointer"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
