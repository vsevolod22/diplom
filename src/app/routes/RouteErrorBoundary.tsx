import { Component, type ReactNode } from 'react';
import { PageLoadFailure } from './PageLoadFailure';

export class RouteErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }

    // No raw exception, automatic reload or mutation replay. React.lazy rejects through this boundary too.
    return this.props.fallback ?? <PageLoadFailure />;
  }
}
