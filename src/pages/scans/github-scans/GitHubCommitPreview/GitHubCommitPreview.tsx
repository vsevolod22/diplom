import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { GitHubScanTransport } from '@/shared/api/scans/githubScanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { gitHubCommitIdentity } from '../../github-compare/githubComparison';
import { GITHUB_SCANS } from '../scanQueries';

type Props = {
  commitUrl: string;
  transport: GitHubScanTransport;
  previousScanId?: string;
};

export function GitHubCommitPreview({ commitUrl, transport, previousScanId }: Props) {
  const { repository, sha } = gitHubCommitIdentity(commitUrl);
  const [fullSha, setFullSha] = useState(false);
  const shaField = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (fullSha) {
      shaField.current?.focus();
      shaField.current?.select();
    }
  }, [fullSha]);
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const operation = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      operation.current = null;
    },
    [],
  );

  async function copySha() {
    if (operation.current || !transport.isCurrent()) {
      return;
    }

    const attempt = Symbol();
    operation.current = attempt;
    setCopyState('copying');
    let copied = false;
    try {
      await navigator.clipboard.writeText(sha);
      copied = true;
    } catch {
      /* The SHA can also be selected in the address field. */
    }

    if (operation.current !== attempt) {
      return;
    }

    operation.current = null;

    if (!transport.isCurrent()) {
      return;
    }

    setCopyState(copied ? 'copied' : 'failed');

    if (!copied) {
      toast.error('Не удалось скопировать SHA');
    }
  }

  return (
    <div className="github-scans__target">
      <div
        className="github-scans__target-actions"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFullSha(false);
          }
        }}
      >
        <p>
          <strong>{repository}</strong>
          {' · '}
          {fullSha ? (
            <input
              ref={shaField}
              readOnly
              aria-label="Полный SHA"
              value={sha}
              className="max-w-full font-mono"
              size={40}
            />
          ) : (
            <button
              type="button"
              className="underline underline-offset-4"
              aria-label="Выделить полный SHA"
              onClick={() => setFullSha(true)}
            >
              <code>{sha.slice(0, 7)}</code>
            </button>
          )}
        </p>
        <GuardedButton aria-disabled={copyState === 'copying' || undefined} onClick={() => void copySha()}>
          Скопировать полный SHA
        </GuardedButton>
        {previousScanId ? <Link to={`${GITHUB_SCANS}/${previousScanId}`}>Предыдущая проверка</Link> : null}
      </div>
      <InlineStatus className="github-scans__copy-status">
        {copyState === 'copied' ? 'SHA скопирован.' : null}
      </InlineStatus>
    </div>
  );
}
