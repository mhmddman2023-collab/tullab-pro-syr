import React from 'react';
import { AlertCircle, Home, RefreshCw } from 'lucide-react';
import type { Language } from '../types';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  lang?: Language;
  resetKey?: string;
  onGoHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error ?? '');
    return {
      hasError: true,
      errorMessage: message || null,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] caught rendering error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: null });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: null });
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    this.props.onGoHome?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = this.props.lang ?? 'ar';
    const isAr = lang === 'ar';

    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="min-h-[50vh] flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#191327] rounded-3xl p-7 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {isAr ? 'حدث خطأ أثناء عرض هذه الصفحة' : 'Something went wrong displaying this page'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] leading-relaxed">
              {isAr
                ? 'تعذر عرض المحتوى المطلوب مؤقتاً. يمكنك إعادة المحاولة أو العودة إلى الصفحة الرئيسية.'
                : 'We could not display the requested content right now. You can retry or return to the home page.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
            </button>
            {this.props.onGoHome && (
              <button
                type="button"
                onClick={this.handleGoHome}
                className="min-h-[40px] px-4 rounded-xl border border-[#4F2987] dark:border-[#D4B46A] text-[#4F2987] dark:text-[#E4C981] hover:bg-[#F6F2FC] dark:hover:bg-[#261D3A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                <span>{isAr ? 'الرئيسية' : 'Home'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
