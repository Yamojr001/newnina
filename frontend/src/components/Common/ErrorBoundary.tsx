import React, { Component, ErrorInfo, ReactNode } from 'react';
import { WarningTriangle, Refresh } from 'iconoir-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 bg-white border border-rose-200 rounded-lg shadow-sm text-center space-y-4 my-4 max-w-lg mx-auto">
          <div className="w-12 h-12 bg-rose-50 border border-rose-200 rounded-full flex items-center justify-center mx-auto text-rose-600">
            <WarningTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {this.props.fallbackTitle || 'Unable to display view'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {this.state.error?.message || 'A temporary display error occurred while rendering this module.'}
            </p>
          </div>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#091426] hover:bg-[#122442] text-white text-xs font-bold rounded cursor-pointer transition-colors"
          >
            <Refresh className="w-3.5 h-3.5" />
            Retry View
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
