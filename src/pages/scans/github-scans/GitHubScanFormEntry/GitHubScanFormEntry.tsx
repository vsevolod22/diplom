import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { GitHubRepositoryPicker } from '../../GitHubRepositoryPicker/GitHubRepositoryPicker';
import { gitHubCommitIdentity } from '../../github-compare/githubComparison';
import { GitHubCommitPreview } from '../GitHubCommitPreview/GitHubCommitPreview';
import { useGitHubFormEntry, type GitHubScanFormProps } from '../formDraft';
import type { GitHubScanSession } from '../scanQueries';
import { useGitHubLaunch } from '../useGitHubLaunch';

const PUBLIC_REPOSITORY_EXAMPLES = [
  {
    label: 'GitHub Hello World',
    commitUrl: 'https://github.com/octocat/hello-world/commit/7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
  },
  {
    label: 'Bootstrap 5.3.8',
    commitUrl: 'https://github.com/twbs/bootstrap/commit/25aa8cc0b32f0d1a54be575347e6d84b70b1acd7',
  },
  {
    label: 'Vite 7.3.1',
    commitUrl: 'https://github.com/vitejs/vite/commit/95e8923f35d0252c9f6eb2d5e358c084542706f1',
  },
] as const;

export function GitHubScanFormEntry(props: GitHubScanSession) {
  const entry = useGitHubFormEntry(props);

  if (!entry) {
    return <InlineStatus>Загружаем коммит из проверки…</InlineStatus>;
  }

  const { entryKey, ...draft } = entry;

  return <GitHubScanForm key={entryKey} {...props} {...draft} />;
}

function GitHubScanForm(props: GitHubScanFormProps) {
  const { transport, previous, repeatFailed } = props;
  const form = useGitHubLaunch(props);
  const { picker, permission, submitting, unconfirmed, otherPending } = form;
  const normalized = picker.commit;

  return (
    <form
      ref={form.formRef}
      className="github-scans__panel"
      aria-label="Проверка коммита GitHub"
      noValidate
      onSubmit={(event) => event.preventDefault()}
    >
      <fieldset>
        {repeatFailed ? (
          <Alert tone="neutral">
            Ссылка из отчёта недоступна в этой сессии. Откройте отчёт заново или укажите коммит вручную.
          </Alert>
        ) : null}
        <GitHubRepositoryPicker
          picker={picker}
          disabled={Boolean(submitting)}
          onChange={form.changeCommitUrl}
          onRefresh={form.refreshHead}
          onCommitEnter={permission.require}
        />
        {normalized ? (
          <GitHubCommitPreview
            key={normalized}
            commitUrl={normalized}
            transport={transport}
            previousScanId={previous?.commitUrl === normalized ? previous.scanId : undefined}
          />
        ) : null}
        <details>
          <summary>Примеры коммитов</summary>
          <div className="github-scans__examples">
            {PUBLIC_REPOSITORY_EXAMPLES.map(({ label, commitUrl }) => (
              <Button
                key={commitUrl}
                type="button"
                variant="secondary"
                disabled={Boolean(submitting)}
                onClick={() => form.changeCommitUrl(commitUrl)}
              >
                {label}
              </Button>
            ))}
          </div>
        </details>
        <label className="github-scans__consent">
          <input
            ref={permission.ref}
            type="checkbox"
            required
            aria-invalid={permission.error}
            aria-describedby={permission.error ? 'github-permission-error' : undefined}
            disabled={Boolean(submitting) || !form.commitReady}
            checked={permission.authorized}
            onChange={(event) => permission.change(event.target.checked)}
          />
          У меня есть разрешение на проверку этого публичного репозитория.
        </label>
        {permission.error ? (
          <p id="github-permission-error" role="alert">
            Подтвердите разрешение на проверку.
          </p>
        ) : null}
        {!submitting && unconfirmed ? (
          <p id="github-create-receipt" role="status">
            <strong>Запуск не подтверждён</strong>. Если первый запрос не принят, повтор создаст новую
            проверку.
          </p>
        ) : null}
        <GuardedButton
          className="workbench-v2__primary"
          variant="primary"
          disabled={!form.commitReady || !permission.authorized}
          aria-disabled={Boolean(submitting) || undefined}
          aria-describedby={unconfirmed && !submitting ? 'github-create-receipt' : undefined}
          onClick={form.launch}
        >
          {submitting === 'receipt'
            ? 'Повторяем запуск…'
            : submitting === 'launch'
              ? 'Запускаем…'
              : unconfirmed || form.limitedTarget
                ? 'Повторить запуск'
                : 'Запустить проверку'}
        </GuardedButton>
        {!submitting && otherPending.length > 0 ? (
          <div className="github-scans__pending" role="group" aria-labelledby="github-pending-label">
            <strong id="github-pending-label">Неподтверждённые запуски</strong>
            {otherPending.map((url) => {
              const { repository, sha } = gitHubCommitIdentity(url);

              return (
                <Button
                  key={url}
                  type="button"
                  variant="secondary"
                  title={url}
                  aria-label={`Выбрать ${repository} · ${sha}`}
                  onClick={(event) => {
                    if (event.currentTarget === document.activeElement) {
                      form.formRef.current?.querySelector<HTMLInputElement>('#github-commit-url')?.focus();
                    }

                    form.changeCommitUrl(url);
                  }}
                >
                  {repository} · {sha.slice(0, 12)}
                </Button>
              );
            })}
          </div>
        ) : null}
      </fieldset>
      <InlineStatus className="sr-only">
        {submitting === 'receipt' ? 'Повторяем запуск…' : submitting ? 'Запускаем проверку…' : ''}
      </InlineStatus>
    </form>
  );
}
