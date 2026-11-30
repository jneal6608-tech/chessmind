// If one screen crashes, show a way out instead of a blank app. A failed
// chunk load right after a new version was deployed is fixed by reloading.
import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) {
    const stale = /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(error.message);
    if (stale && !sessionStorage.getItem('cm-reloaded')) { try { sessionStorage.setItem('cm-reloaded', '1'); } catch { /* private mode */ } location.reload(); }
  }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-lg p-6 fade-in">
        <div className="card-hi p-5">
          <h2 className="h-display text-xl">Something went wrong on this screen</h2>
          <p className="mt-2 text-sm text-ink-300">Your data is safe. Try again, or go back to Today.</p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-lg bg-ink-900 p-2 text-[11px] text-ink-400 whitespace-pre-wrap">{this.state.error.message}</pre>
          <div className="mt-4 flex gap-2">
            <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>Try again</button>
            <a className="btn" href="#/today" onClick={() => this.setState({ error: null })}>Go to Today</a>
            <button className="btn btn-ghost" onClick={() => location.reload()}>Reload</button>
          </div>
        </div>
      </div>
    );
  }
}
