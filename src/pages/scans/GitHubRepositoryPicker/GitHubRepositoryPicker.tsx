import { Search, Star } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import type { useRepositoryPicker } from '../useRepositoryPicker';

type Props = {
  picker: ReturnType<typeof useRepositoryPicker>;
  disabled: boolean;
  onChange: (value: string) => void;
};

function description({ error, head, commit, results, page, name }: Props['picker'], invalid: boolean) {
  if (error) return error;
  if (invalid) return 'Укажите owner/repo, ссылку на репозиторий или коммит с полным SHA без параметров.';
  if (head)
    return (
      <>
        Последний коммит основной ветки <strong>{head.branch}</strong>
      </>
    );
  if (commit) return 'Выбран конкретный коммит.';
  if (name) return 'Получаем последний коммит…';
  if (results)
    return results.items.length
      ? `Результаты GitHub · страница ${page}`
      : 'Репозитории не найдены. Уточните название.';
  if (page) return 'Ищем на GitHub…';
  return 'Ищите по названию или вставьте ссылку. Для репозитория выберем последний коммит основной ветки.';
}

export function GitHubRepositoryPicker({ picker, disabled, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { input, name, head, results, page, error, searchable, search, commit } = picker;
  const invalid = input.length > 1 && !name && !commit && !searchable;
  const loading = !!(name || page) && !error && !head && !results;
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
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && searchable && !loading && !event.nativeEvent.isComposing) {
              event.preventDefault();
              search(1);
            }
          }}
        />
        {searchable && (
          <Button type="button" variant="secondary" disabled={loading} onClick={() => search(1)}>
            <Search size={16} aria-hidden="true" /> Найти
          </Button>
        )}
      </div>
      <p id="github-url-help" role="status">
        {description(picker, invalid)}
      </p>
      {name && !loading && (
        <Button type="button" variant="secondary" disabled={disabled} onClick={() => onChange(input)}>
          {error ? 'Повторить запрос' : 'Обновить коммит'}
        </Button>
      )}
      {results && (
        <div className="github-picker__results">
          {results.items.map((repo) => (
            <button
              type="button"
              key={repo.full_name}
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
              <Button type="button" variant="secondary" onClick={() => search(page - 1)}>
                Назад
              </Button>
            )}
            {results.more && (
              <Button type="button" variant="secondary" onClick={() => search(page + 1)}>
                Далее
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
