import { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCw, ChevronDown } from "lucide-react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("UI ErrorBoundary caught an error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetState = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div
          role="alert"
          className="min-h-[420px] flex flex-col items-center justify-center p-8 bg-surface/90 dark:bg-slate-950 border border-rose-500/50 rounded-2xl text-center shadow-2xl max-w-xl mx-auto my-8"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mb-4 text-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.3)]">
            <AlertTriangle className="w-6 h-6" />
          </div>

          <h2 className="text-base font-bold font-display uppercase tracking-wider text-slate-100">
            Interface Rendering Fault
          </h2>

          <p className="text-xs text-slate-400 mt-2 max-w-md leading-relaxed">
            The surveillance console encountered an unexpected interface error. Video capture and background incident telemetry processes continue running unaffected.
          </p>

          <div className="flex items-center gap-3 mt-5">
            <button
              onClick={this.handleResetState}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Rendering</span>
            </button>
            <button
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl shadow-lg transition"
            >
              <span>Reload Console</span>
            </button>
          </div>

          {/* Expandable Technical Details for Engineers */}
          <details className="mt-6 text-left w-full bg-slate-900/80 border border-slate-800 rounded-xl p-3 text-[11px] font-mono text-slate-400">
            <summary className="cursor-pointer text-slate-300 font-bold hover:text-white flex items-center justify-between select-none">
              <span>Diagnostic Technical Details</span>
              <ChevronDown className="w-4 h-4 text-slate-500" />
            </summary>
            <div className="mt-2.5 pt-2 border-t border-slate-800 space-y-2 overflow-x-auto text-[10px] text-rose-300">
              <p><strong>Error:</strong> {this.state.error?.message || "Unknown error"}</p>
              {this.state.error?.stack && (
                <pre className="whitespace-pre-wrap text-slate-400 bg-black/40 p-2 rounded max-h-36 overflow-y-auto">
                  {this.state.error.stack}
                </pre>
              )}
            </div>
          </details>
        </div>
      );
    }

    return this.props.children;
  }
}
