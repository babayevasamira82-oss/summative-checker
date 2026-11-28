import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Tətbiqdə gözlənilməz xəta baş verdi.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center shadow-sm">
            <AlertTriangle className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="mt-3 text-lg font-bold text-slate-900">
              Texniki xəta baş verdi
            </h1>
            <p className="mt-2 text-sm text-slate-600 break-words">
              Zəhmət olmasa səhifəni yenidən yükləyin. Problem davam edərsə, hesabdan çıxıb yenidən daxil olun.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Səhifəni yenilə</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
