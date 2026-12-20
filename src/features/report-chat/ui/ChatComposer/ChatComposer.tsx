import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { ChatComposerProps } from '../ChatMarkdownComposer/ChatMarkdownComposer';

const MarkdownComposer = lazy(() =>
  import('../ChatMarkdownComposer/ChatMarkdownComposer').then(({ ChatMarkdownComposer }) => ({
    default: ChatMarkdownComposer,
  })),
);

class ComposerErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }

    return (
      <div className="scan-chat-editor-fallback">
        <p role="alert">Не удалось загрузить чат. Обновите страницу.</p>
      </div>
    );
  }
}

export function ChatComposer({ children, ...props }: ChatComposerProps & { children: ReactNode }) {
  return (
    <ComposerErrorBoundary>
      <Suspense
        fallback={<div className="scan-chat-editor-skeleton" role="status" aria-label="Загрузка редактора" />}
      >
        <MarkdownComposer {...props} />
        {children}
      </Suspense>
    </ComposerErrorBoundary>
  );
}
