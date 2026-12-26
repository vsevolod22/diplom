import { ChevronLeft, ChevronRight, RefreshCw, Search, Star } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import type { useRepositoryPicker } from '../useRepositoryPicker';

type Props = {
  picker: ReturnType<typeof useRepositoryPicker>;
  disabled: boolean;
  onChange: (value: string) => void;
  onRefresh: () => void;
  onCommitEnter: () => void;
};

function description({ draft, head, commit, results, page, name, loading }: Props['picker']) {
  if (loading) {
    return name ? 'Получаем последний коммит…' : 'Ищем на GitHub…';
  }

  if (head) {
    return (
      <>
        {draft.headStale ? 'Сохранённый коммит ветки' : 'Последний коммит основной ветки'}{' '}
        <strong>{head.branch}</strong>
      </>
    );
  }

  if (commit) {
    return 'Выбран конкретный коммит.';
  }

  if (results?.incomplete) {
    return `Поиск не завершён · страница ${page}`;
  }

  if (results) {
    return results.items.length
      ? `Результаты GitHub · страница ${page}`
      : 'Репозитории не найдены. Уточните название.';
  }

  return null;
}

function inputIssue({ input, name, commit, searchable }: Props['picker'], attempted: boolean) {
  const query = input.trim();

  if (name || commit || searchable || (!attempted && query.length <= 1)) {
    return null;
  }

  if (!query) {
    return 'Укажите репозиторий или коммит.';
  }

  return query.length === 1
    ? 'Для поиска введите хотя бы два символа.'
    : 'Укажите owner/repo, ссылку на репозиторий или коммит с полным SHA без параметров.';
}

function usePickerErrorToast(
  { error, name, search }: Props['picker'],
  disabled: boolean,
  onRefresh: () => void,
) {
  const retryRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    retryRef.current = error && !disabled ? () => (name ? onRefresh() : search(error.page)) : null;

    return () => {
      retryRef.current = null;
    };
  });
  useEffect(() => {
    if (!error) {
      return;
    }

    // A fast retry can fail before the previous toast finishes closing.
    const id = toast.error(error.message, {
      closeButton: true,
      action: { label: 'Повторить', onClick: () => retryRef.current?.() },
    });

    return () => {
      toast.dismiss(id);
    };
  }, [error]);
}

export function GitHubRepositoryPicker({ picker, disabled, onChange, onRefresh, onCommitEnter }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [attempted, setAttempted] = useState(false);
  const { input, name, head, results, page, error, searchable, search, commit, loading } = picker;
  usePickerErrorToast(picker, disabled, onRefresh);
  const issue = inputIssue(picker, attempted);
  const invalid = issue !== null;

  function withStatusFocus(action: () => void) {
    return (event: MouseEvent<HTMLButtonElement>) => {
      if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
        statusRef.current?.focus();
      }

      action();
    };
  }

  return (
    <>
      <label htmlFor="github-commit-url">Репозиторий или коммит GitHub</label>
      <div className="github-picker__row">
        <input
          id="github-commit-url"
          ref={inputRef}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          required
          readOnly={disabled}
          value={input}
          aria-invalid={invalid}
          placeholder="Название, owner/repo или ссылка"
          aria-describedby="github-url-help"
          onChange={(event) => {
            setAttempted(false);
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') {
              return;
            }

            event.preventDefault();

            if (disabled || loading || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
              return;
            }

            if (searchable) {
              search(1);
            } else if (error && !head) {
              onRefresh();
            } else if (commit) {
              onCommitEnter();
            } else {
              setAttempted(true);
            }
          }}
        />
        {searchable && (
          <GuardedButton disabled={disabled} aria-disabled={loading || undefined} onClick={() => search(1)}>
            <Search size={16} aria-hidden="true" /> Найти
          </GuardedButton>
        )}
      </div>
      <div className="github-picker__status">
        <p id="github-url-help" ref={statusRef} role="status" tabIndex={-1} data-invalid={invalid}>
          {issue ?? description(picker)}
        </p>
        {name && !loading && head && (
          <Button type="button" variant="ghost" disabled={disabled} onClick={withStatusFocus(onRefresh)}>
            <RefreshCw size={16} aria-hidden="true" /> Обновить коммит
          </Button>
        )}
        {results?.incomplete && !loading && (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={withStatusFocus(() => search(page))}
          >
            Повторить поиск
          </Button>
        )}
      </div>
      {results && (
        <div className="github-picker__results">
          {results.items.map((repo) => (
            <button
              type="button"
              key={repo.full_name}
              disabled={disabled}
              onClick={() => {
                onChange(repo.full_name);
                inputRef.current?.focus();
              }}
            >
              <strong>{repo.full_name}</strong>
              <span>
                {repo.language} <Star size={14} aria-label="Звёзды" />{' '}
                {repo.stargazers_count.toLocaleString('ru')}
              </span>
            </button>
          ))}
          <div className="github-scans__actions">
            {page > 1 && (
              <Button
                type="button"
                variant="secondary"
                disabled={disabled || loading}
                onClick={withStatusFocus(() => search(page - 1))}
              >
                <ChevronLeft size={16} aria-hidden="true" /> Назад
              </Button>
            )}
            {results.more && (
              <Button
                type="button"
                variant="secondary"
                disabled={disabled || loading}
                onClick={withStatusFocus(() => search(page + 1))}
              >
                Далее <ChevronRight size={16} aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
