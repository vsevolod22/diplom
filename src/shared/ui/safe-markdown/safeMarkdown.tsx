import { Component, lazy, Suspense, type ReactNode } from 'react';
import { CopyText } from './CopyText';
import { unfinishedFence } from './safeMarkdownPolicy';
import './chat-conversation.css';

export { CopyText };

const Markdown = lazy(() => import('./SafeMarkdownRenderer'));
const plainStyle = { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%' } as const;

function PlainMessage({ text }: { text: string }) {
  return <pre style={plainStyle}>{text}</pre>;
}

class MarkdownBoundary extends Component<{ children: ReactNode; text: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <PlainMessage text={this.props.text} /> : this.props.children;
  }
}
export function SafeMarkdown({
  text,
  showCopy = true,
  copyInHeader = false,
}: {
  text: string;
  showCopy?: boolean;
  copyInHeader?: boolean;
}) {
  // Unclosed fences and HTML-like input stay inert and exactly copyable, even during future delivery chunks.
  const plain = unfinishedFence(text) || /[<>]/.test(text);

  return (
    <div className="scan-markdown" style={{ minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}>
      {plain ? (
        <PlainMessage text={text} />
      ) : (
        <MarkdownBoundary key={text} text={text}>
          <Suspense fallback={<PlainMessage text={text} />}>
            <Markdown text={text} showCopy={showCopy} />
          </Suspense>
        </MarkdownBoundary>
      )}
      {showCopy && !copyInHeader ? <CopyText key={`copy:${text}`} text={text} /> : null}
    </div>
  );
}
