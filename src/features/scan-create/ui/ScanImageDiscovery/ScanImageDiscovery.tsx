import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  AlertCircle, ArrowLeft, Box, Check, ChevronDown, Inbox, Loader2, Search, Tag, X,
} from 'lucide-react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { ListboxMotion } from '@/shared/ui/fields/ListboxMotion';
import { repositoryFromReference, tagFromReference, validDiscoveryQuery } from '../../model/imageSelection';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';
import type { ImageSuggestion } from '../../scanCreateSchema';
import './scan-image-discovery.css';

type Option = { id: string; label: string; target?: ImageSuggestion };

const listId = 'image-search-options';
const optionId = (index: number) => `${listId}-${index}`;
const recentLimit = 5;
const hubPrefix = 'registry-1.docker.io/';
const emptyRecent: readonly string[] = [];

function isPublicHubRepository(name: string) {
  return name.length > 0 && repositoryFromReference(`${hubPrefix}${name}:latest`) === name;
}

function parseRecentRepositories(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return emptyRecent;
  const repositories: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string' || repositories.includes(value) || !isPublicHubRepository(value)) continue;
    repositories.push(value);
    if (repositories.length === recentLimit) break;
  }
  return repositories.length ? repositories : emptyRecent;
}

function rememberRepository(current: readonly string[], name: string) {
  return [name, ...current.filter(item => item !== name)].slice(0, recentLimit);
}

const eligibilityLabels: Record<NonNullable<ImageSuggestion['eligibility']>, string> = {
  'alpine-only': 'Доступность уточним при запуске',
  'isolated-exact-profile': 'Закреплённая сборка',
  'qualified-exact-profile': 'Закреплённая сборка',
  'public-hub-profile': 'Доступность уточним при запуске',
  unsupported: 'Проверка недоступна',
};

function repositoryMeta(name: string) {
  const separator = name.indexOf('/');
  const owner = separator > 0 ? name.slice(0, separator) : 'Docker Hub';
  return {
    badge: owner === 'library' ? 'Официальный образ' : owner,
    detail: null,
  };
}

function tagMeta(target: ImageSuggestion) {
  const badge = target.eligibility ? eligibilityLabels[target.eligibility]
    : target.scannable ? 'готов к проверке' : 'требует проверки';
  // Backend reason codes are diagnostics, not useful row copy. Human reasons are shown as-is.
  const humanReason = target.reason && !/^[A-Z][A-Z0-9_]*$/.test(target.reason) ? target.reason : null;
  return { badge, detail: humanReason };
}

export function ScanImageDiscovery({
  demo, busy, repository, search, tagFilter, pickerInput, suggestions, repositories, imageReference,
  searchState, pageState, nextCursor, retainedResults,
  changeDiscovery, selectTarget, onMore, onRestart,
}: ScanImageDiscoveryProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Option | null>(null);
  const [recent, setRecent] = useWorkspacePreference('recent-images', demo, emptyRecent, parseRecentRepositories);
  const list = useRef<HTMLUListElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  const recentBox = useRef<HTMLDivElement>(null);
  const pendingRecentFocus = useRef<{ index: number } | 'input' | null>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const searchFocusTarget = useCallback(
    () => status.current?.textContent?.trim() ? status.current : pickerInput.current,
    [pickerInput],
  );
  const moreRef = useCallback((button: HTMLButtonElement | null) => {
    more.current = button;
    if (!button) return;
    const onRemoval = trackRemoval(button, () => restart.current ?? searchFocusTarget());
    return () => {
      more.current = null;
      onRemoval?.();
    };
  }, [searchFocusTarget, trackRemoval]);
  const restartRef = useCallback((button: HTMLButtonElement | null) => {
    restart.current = button;
    if (!button) return;
    const onRemoval = trackRemoval(button, () => more.current ?? searchFocusTarget());
    return () => {
      restart.current = null;
      onRemoval?.();
    };
  }, [searchFocusTarget, trackRemoval]);

  const disabled = busy || demo;
  const loading = searchState === 'loading';
  const showRestart = searchState === 'error' || searchState === 'expired' || (loading && retainedResults);
  const query = repository ? tagFilter : search;
  const label = repository ? 'Версия образа (тег)' : 'Репозиторий Docker Hub';
  const invalid = repository !== null && !validDiscoveryQuery(query, repository);
  // Results already correspond to the server query. Do not filter or synthesize entries here.
  const options: Option[] = repository
    ? suggestions.flatMap(target => {
      const tag = tagFromReference(target.reference);
      return tag ? [{ id: target.reference, label: tag, target }] : [];
    })
    : repositories.map(name => ({ id: name, label: name }));
  const expanded = open && !disabled && options.length > 0;
  const activeIndex = expanded ? options.findIndex(option => option.id === highlight) : -1;
  const selectedTag = chosen?.id === imageReference ? chosen : null;
  const displayedValue = selectedTag?.label ?? query;
  const hasRetainedOptions = retainedResults && options.length > 0;
  const canClear = !disabled && !loading && displayedValue.length > 0;
  const menuVisible = open && !disabled;
  const recentVisible = !repository && menuVisible && searchState === 'idle' && !options.length &&
    !query.trim() && recent.length > 0;
  const emptyState = !options.length && menuVisible && !recentVisible
    ? invalid ? 'invalid'
      : pageState === 'quota-exhausted' ? 'limit'
        : loading ? 'loading'
          : searchState === 'error' || searchState === 'expired' ? 'error'
            : searchState === 'ready' ? 'empty'
              : 'hint'
    : null;

  useLayoutEffect(() => {
    restoreFocus(!disabled);
  });

  useLayoutEffect(() => {
    const pending = pendingRecentFocus.current;
    if (!pending) return;
    pendingRecentFocus.current = null;
    if (pending === 'input' || !recentBox.current) {
      pickerInput.current?.focus({ preventScroll: true });
      return;
    }
    const buttons = recentBox.current.querySelectorAll<HTMLButtonElement>('.sid__recent-remove');
    const target = buttons[Math.min(pending.index, buttons.length - 1)];
    (target ?? pickerInput.current)?.focus({ preventScroll: true });
  }, [pickerInput, recent]);

  useLayoutEffect(() => {
    const box = list.current;
    const option = box?.children[activeIndex];
    if (!box || !option) return;
    // Scroll the option list, not the whole wizard, during keyboard navigation.
    const viewport = box.getBoundingClientRect();
    const row = option.getBoundingClientRect();
    const top = viewport.top + box.clientTop;
    const bottom = top + box.clientHeight;
    if (row.top < top) box.scrollTop += row.top - top;
    else if (row.bottom > bottom) box.scrollTop += row.bottom - bottom;
  }, [activeIndex, highlight]);

  function close() {
    setOpen(false);
    setHighlight(null);
  }

  function choose(option: Option) {
    if (disabled) return;
    if (option.target) {
      pickerInput.current?.focus({ preventScroll: true });
      setChosen(option);
      selectTarget(option.target);
    } else {
      remember(option.id);
      changeDiscovery(option.id, '', true);
    }
    close();
  }

  function remember(name: string) {
    if (!isPublicHubRepository(name)) return;
    setRecent(current => rememberRepository(current, name));
  }

  function repeatRecent(name: string) {
    if (disabled || !isPublicHubRepository(name)) return;
    remember(name);
    changeDiscovery(name, '', true);
    close();
  }

  function removeRecent(name: string) {
    const index = recent.indexOf(name);
    if (index < 0) return;
    pendingRecentFocus.current = { index };
    setRecent(current => current.filter(item => item !== name));
  }

  function clearRecent() {
    pendingRecentFocus.current = 'input';
    setRecent(emptyRecent);
  }

  function clearOrChange() {
    setChosen(null);
    setOpen(true);
    setHighlight(null);
    if (!selectedTag) changeDiscovery(repository, '');
    pickerInput.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      // This field is a search, never a shortcut to submit the outer form.
      event.preventDefault();
      if (activeIndex >= 0) choose(options[activeIndex]);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || disabled ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!options.length) return;
    event.preventDefault();
    setOpen(true);
    const last = options.length - 1;
    const next = event.key === 'ArrowDown'
      ? (activeIndex === last ? 0 : activeIndex + 1)
      : (activeIndex <= 0 ? last : activeIndex - 1);
    setHighlight(options[next].id);
  }

  return (
    <div
      className="scan-image-discovery sid"
      role="group"
      aria-label={repository ? 'Выбор версии образа' : 'Выбор репозитория'}
      data-mode={repository ? 'tags' : 'repositories'}
      onBlur={event => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (!event.relatedTarget && event.target instanceof HTMLButtonElement && event.target.disabled) return;
        close();
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        close();
        pickerInput.current?.focus({ preventScroll: true });
      }}
    >
      {repository ? (
        <div className="sid__repo">
          <button type="button" className="sid__back" disabled={busy}
            onClick={() => changeDiscovery(null, search, true)}>
            <ArrowLeft size={16} aria-hidden="true" />
            Назад к репозиториям
          </button>
          <span className="sid__repo-path" title={repository}>
            <Box size={15} aria-hidden="true" />
            <span>{repository}</span>
          </span>
          <span className="sid__repo-kind">теги</span>
        </div>
      ) : null}

      <label className="sid__label" htmlFor="image-search">{label}</label>

      <div className="sid__input" data-open={open || undefined} data-clear={canClear || undefined}>
        <Search size={19} aria-hidden="true" />
        <input
          id="image-search"
          ref={pickerInput}
          className="sid__control"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-invalid={invalid}
          aria-describedby={demo ? undefined : 'image-search-help'}
          disabled={disabled}
          value={displayedValue}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={event => {
            setChosen(null);
            setOpen(true);
            setHighlight(null);
            changeDiscovery(repository, event.target.value);
          }}
          onKeyDown={handleKey}
          placeholder={repository ? '1.24 или alpine' : 'nginx или owner/name'}
          maxLength={64}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
        />
        {loading ? <span className="sid__spinner" aria-hidden="true"><Loader2 size={17} /></span> : null}
        {canClear ? (
          <button type="button" className="sid__clear" disabled={disabled}
            aria-label={selectedTag ? 'Изменить выбор' : 'Очистить поиск'}
            onClick={clearOrChange}>
            <X size={15} aria-hidden="true" />
          </button>
        ) : null}
        <ChevronDown className="scan-image-discovery__chevron sid__chevron" size={18} aria-hidden="true" />
      </div>

      {!demo ? <p className="sid__help" id="image-search-help" data-invalid={invalid || undefined}>
        {!repository ? 'Введите хотя бы два символа.'
          : invalid ? 'До 64 символов: латиница, цифры, точка, дефис и подчёркивание.'
            : 'Регистр тега важен. Начните вводить имя или выберите из списка.'}
      </p> : null}

      {recentVisible ? (
        <div ref={recentBox} className="sid__recent" role="group" aria-label="Недавние запросы">
          <div className="sid__recent-head">
            <span className="sid__recent-title">Недавние</span>
            <button type="button" className="sid__recent-clear" onClick={clearRecent}>Очистить</button>
          </div>
          <ul className="sid__recent-list">
            {recent.map(name => (
              <li key={name} className="sid__recent-item">
                <button type="button" className="sid__recent-query" title={name}
                  onClick={() => repeatRecent(name)}>{name}</button>
                <button type="button" className="sid__recent-remove"
                  aria-label={`Удалить ${name} из недавних`} onClick={() => removeRecent(name)}>
                  <X size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {emptyState ? (
        <div className="sid__state" data-state={emptyState}>
          {emptyState === 'loading' ? (
            <>
              <span className="sid__skeleton" />
              <span className="sid__skeleton" />
              <span className="sid__skeleton" />
            </>
          ) : emptyState === 'empty' ? (
            <>
              <span className="sid__state-icon"><Inbox size={17} aria-hidden="true" /></span>
              <span className="sid__state-copy">
                <span className="sid__state-title">Нет совпадений</span>
                <span className="sid__state-hint">Проверьте написание или измените запрос.</span>
              </span>
            </>
          ) : emptyState === 'limit' ? (
            <>
              <span className="sid__state-icon"><AlertCircle size={17} aria-hidden="true" /></span>
              <span className="sid__state-copy">
                <span className="sid__state-title">Лимит поиска</span>
                <span className="sid__state-hint">Подождите минуту или уточните запрос.</span>
              </span>
            </>
          ) : emptyState === 'error' ? (
            <>
              <span className="sid__state-icon"><AlertCircle size={17} aria-hidden="true" /></span>
              <span className="sid__state-copy">
                <span className="sid__state-title">
                  {searchState === 'expired' ? 'Поиск истёк' : 'Docker Hub не ответил'}
                </span>
                <span className="sid__state-hint">Начните новый поиск, чтобы повторить.</span>
              </span>
            </>
          ) : emptyState === 'invalid' ? (
            <>
              <span className="sid__state-icon"><AlertCircle size={17} aria-hidden="true" /></span>
              <span className="sid__state-copy">
                <span className="sid__state-title">Недопустимый запрос</span>
                <span className="sid__state-hint">Разрешены латиница, цифры, точка, дефис и подчёркивание.</span>
              </span>
            </>
          ) : (
            <>
              <span className="sid__state-icon"><Search size={17} aria-hidden="true" /></span>
              <span className="sid__state-copy">
                <span className="sid__state-title">
                  {repository ? 'Ищите тег' : 'Ищите репозиторий'}
                </span>
                <span className="sid__state-hint">
                  {repository ? 'Введите часть имени, например 1.24 или alpine.'
                    : 'Введите минимум два символа, например nginx или owner/name.'}
                </span>
              </span>
            </>
          )}
        </div>
      ) : null}

      <ListboxMotion
        open={expanded}
        ref={list}
        id={listId}
        className="sid__list"
        role="listbox"
        aria-label={label}
        tabIndex={-1}
      >
        {options.map((option, index) => {
          const selected = !!option.target && option.id === imageReference;
          const meta = option.target ? tagMeta(option.target) : repositoryMeta(option.label);
          const OptionIcon = option.target ? Tag : Box;
          return <li key={option.id} id={optionId(index)} role="option" aria-selected={selected}
            className="sid__option"
            data-highlighted={index === activeIndex || undefined}
            data-selected={selected || undefined}
            title={option.label}
            onMouseDown={event => event.preventDefault()}
            onClick={() => choose(option)}>
            <span className="sid__option-icon" aria-hidden="true"><OptionIcon size={15} /></span>
            <span className="sid__option-text">
              <span className="sid__option-name">{option.label}</span>
              <span className="sid__option-meta" aria-hidden="true">
                <span className="sid__option-badge">{meta.badge}</span>
                {meta.detail ? <span className="sid__option-detail" title={meta.detail}>{meta.detail}</span> : null}
              </span>
            </span>
            {selected ? (
              <span className="sid__option-check" aria-hidden="true">
                <Check size={16} />
                <span className="sid__option-check-label">Выбрано</span>
              </span>
            ) : null}
          </li>;
        })}
      </ListboxMotion>

      <p ref={status} className="sid__status" role="status" tabIndex={-1}
        aria-label="Состояние поиска Docker Hub"
        data-tone={searchState === 'error' || searchState === 'expired' || pageState === 'quota-exhausted' ? 'warn' : undefined}>
        {searchState === 'expired' ? 'Срок поиска истёк.' :
          searchState === 'error' ? hasRetainedOptions
            ? 'Каталог недоступен. Показаны загруженные результаты.'
            : 'Каталог недоступен.' :
          loading ? `Загружаем ${repository ? 'теги' : 'репозитории'}…` :
          pageState === 'quota-exhausted' ? 'Достигнут лимит поиска. Уточните запрос.' :
          searchState === 'ready' && pageState === 'terminal' && options.length === 0
            ? repository ? 'Теги не найдены.' : 'Репозитории не найдены.'
            : ''}
      </p>

      {nextCursor || showRestart ? <div className="sid__actions">
        {nextCursor ? <GuardedButton ref={moreRef} disabled={disabled} aria-disabled={loading || undefined}
          className="sid__action" onClick={() => {
            setOpen(true);
            onMore();
          }}>Показать ещё</GuardedButton> : null}
        {showRestart ? <GuardedButton ref={restartRef} disabled={disabled} aria-disabled={loading || undefined}
          className="sid__action" onClick={() => {
            setOpen(true);
            onRestart();
          }}>Начать новый поиск</GuardedButton> : null}
      </div> : null}
    </div>
  );
}
