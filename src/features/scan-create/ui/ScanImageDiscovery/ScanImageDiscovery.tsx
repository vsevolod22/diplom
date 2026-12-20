import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ArrowLeft, Box, Check, ChevronDown, Loader2, Search, Tag, X } from 'lucide-react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ListboxMotion } from '@/shared/ui/fields/ListboxMotion';
import {
  discoverySearch,
  normalizeDockerHubReference,
  repositoryFromReference,
  tagFromReference,
} from '../../model/imageSelection';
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
  if (!Array.isArray(raw)) {
    return emptyRecent;
  }

  const repositories: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string' || repositories.includes(value) || !isPublicHubRepository(value)) {
      continue;
    }

    repositories.push(value);

    if (repositories.length === recentLimit) {
      break;
    }
  }

  return repositories.length ? repositories : emptyRecent;
}

function rememberRepository(current: readonly string[], name: string) {
  return [name, ...current.filter((item) => item !== name)].slice(0, recentLimit);
}

function repositoryMeta(name: string) {
  const separator = name.indexOf('/');
  const owner = separator > 0 ? name.slice(0, separator) : 'Docker Hub';

  return owner === 'library' ? 'Официальный образ' : owner;
}

export function ScanImageDiscovery({
  demo,
  busy,
  repository,
  search,
  tagFilter,
  returnRepository,
  pickerInput,
  suggestions,
  repositories,
  imageReference,
  searchState,
  pageState,
  nextCursor,
  retainedResults,
  changeDiscovery,
  selectTarget,
  onMore,
  onRestart,
  onOpenManual,
}: ScanImageDiscoveryProps & { onOpenManual?: () => void }) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(returnRepository ?? null);
  const [chosen, setChosen] = useState<Option | null>(null);
  const [recent, setRecent] = useWorkspacePreference(
    'recent-images',
    demo,
    emptyRecent,
    parseRecentRepositories,
  );
  const root = useRef<HTMLDivElement>(null);
  const pointerPress = useRef(false);
  const list = useRef<HTMLUListElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  const recentBox = useRef<HTMLDivElement>(null);
  const pendingRecentFocus = useRef<{ index: number } | 'input' | null>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const searchFocusTarget = useCallback(
    () => (status.current?.textContent?.trim() ? status.current : pickerInput.current),
    [pickerInput],
  );
  const moreRef = useCallback(
    (button: HTMLButtonElement | null) => {
      more.current = button;

      if (!button) {
        return;
      }

      const onRemoval = trackRemoval(button, () => restart.current ?? searchFocusTarget());

      return () => {
        more.current = null;
        onRemoval?.();
      };
    },
    [searchFocusTarget, trackRemoval],
  );
  const restartRef = useCallback(
    (button: HTMLButtonElement | null) => {
      restart.current = button;

      if (!button) {
        return;
      }

      const onRemoval = trackRemoval(button, () => more.current ?? searchFocusTarget());

      return () => {
        restart.current = null;
        onRemoval?.();
      };
    },
    [searchFocusTarget, trackRemoval],
  );

  const disabled = busy || demo;
  const loading = searchState === 'loading';
  const showRestart =
    searchState === 'error' ||
    searchState === 'expired' ||
    searchState === 'limited' ||
    (loading && retainedResults);
  const query = repository ? tagFilter : search;
  const catalog = discoverySearch(search, repository, tagFilter);
  const selectedTag = chosen?.id === imageReference ? chosen : null;
  const isDigest = catalog.reference?.includes('@sha256:') === true;
  const searchingTags = catalog.repository !== null && !isDigest;
  const requestedReference =
    selectedTag?.id ??
    catalog.reference ??
    (repository && catalog.query ? normalizeDockerHubReference(`${repository}:${catalog.query}`) : null);
  const label = repository
    ? 'Версия образа (тег)'
    : isDigest
      ? 'Адрес Docker Hub с SHA-256'
      : searchingTags
        ? 'Адрес Docker Hub с тегом'
        : 'Репозиторий Docker Hub';
  const invalid =
    !requestedReference && !catalog.searchable && (repository !== null || query.trim().length >= 2);
  const exactTag = requestedReference ? tagFromReference(requestedReference) : null;
  const catalogOptions: Option[] = searchingTags
    ? suggestions.flatMap((target) => {
        const tag = tagFromReference(target.reference);

        return tag && tag.includes(catalog.query)
          ? [{ id: target.reference, label: repository ? tag : `${catalog.repository}:${tag}`, target }]
          : [];
      })
    : repositories.map((name) => ({ id: name, label: name }));
  const exactInCatalog =
    !!requestedReference && catalogOptions.some((option) => option.id === requestedReference);
  const preferred = catalogOptions.findIndex((option) =>
    requestedReference ? option.id === requestedReference : !query && option.label === 'latest',
  );

  if (preferred > 0) {
    catalogOptions.unshift(...catalogOptions.splice(preferred, 1));
  }

  const exactLabel = repository ? (exactTag ?? query) : `${catalog.repository}:${exactTag ?? query}`;
  // A valid tag may exceed the catalog's filter bound. It can still be selected for preflight.
  const options: Option[] =
    searchingTags && requestedReference && (searchState === 'ready' || !catalog.searchable) && !exactInCatalog
      ? [
          {
            id: requestedReference,
            label: exactLabel,
            target: { label: 'Введённый адрес', reference: requestedReference, scannable: false },
          },
          ...catalogOptions,
        ]
      : catalogOptions;
  const exactOption = options[0]?.id === requestedReference ? options[0] : null;
  const expanded = open && !disabled && options.length > 0;
  const longTag = expanded && !selectedTag && exactTag && exactTag.length > 64;
  const activeIndex = expanded ? options.findIndex((option) => option.id === highlight) : -1;
  const displayedValue = selectedTag?.label ?? query;
  useErrorToast(
    searchState === 'expired'
      ? 'Срок поиска истёк.'
      : searchState === 'limited'
        ? 'Docker Hub временно ограничил поиск.'
        : searchState === 'error'
          ? options.length
            ? 'Не удалось загрузить продолжение каталога.'
            : 'Каталог недоступен.'
          : null,
  );
  const canClear = !disabled && !loading && displayedValue.length > 0;
  const menuVisible = open && !disabled;
  const recentVisible =
    !repository &&
    menuVisible &&
    searchState === 'idle' &&
    !options.length &&
    !query.trim() &&
    recent.length > 0;
  const showManualLink =
    !disabled &&
    (isDigest ||
      (!requestedReference &&
        !selectedTag &&
        (showRestart || pageState === 'quota-exhausted' || (searchState === 'ready' && !options.length))));
  const emptyHint =
    !options.length &&
    menuVisible &&
    !recentVisible &&
    !requestedReference &&
    !invalid &&
    searchState === 'idle';

  const close = useCallback(() => {
    setOpen(false);
    setHighlight(null);
  }, []);

  useEffect(() => {
    if (!open || !root.current) {
      return;
    }

    const doc = root.current.ownerDocument;
    // On pointer focus changes, leave the inline list in place until the target
    // receives its click. Collapsing on blur moves the target between down and up.
    const start = (event: PointerEvent) => {
      pointerPress.current = event.isPrimary && event.button === 0;
    };
    const release = () => {
      pointerPress.current = false;
    };
    const finish = (event: Event) => {
      release();

      if (!root.current?.contains(event.target as Node)) {
        close();
      }
    };
    // Keep pointerPress through a touch tap's synthesized mouse events: releasing
    // on pointerup let the compatibility mousedown blur close the list and move
    // the target before click. Click capture releases it after the target is fixed.
    doc.addEventListener('pointerdown', start, true);
    // Capture before the click can remount the picker (for example, Back from tags).
    doc.addEventListener('click', finish, true);
    doc.addEventListener('pointercancel', finish);

    return () => {
      release();
      doc.removeEventListener('pointerdown', start, true);
      doc.removeEventListener('click', finish, true);
      doc.removeEventListener('pointercancel', finish);
    };
  }, [open, close]);

  useLayoutEffect(() => {
    restoreFocus(!disabled);
  });

  // Pasting can position the caret before the input reserves space for the spinner.
  useLayoutEffect(() => {
    const input = pickerInput.current;

    if (loading && input && input === document.activeElement && input.selectionStart === input.value.length) {
      input.scrollLeft = input.scrollWidth;
    }
  }, [loading, pickerInput]);

  useLayoutEffect(() => {
    const pending = pendingRecentFocus.current;

    if (!pending) {
      return;
    }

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

    if (!box || !option) {
      return;
    }

    option.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, [activeIndex, highlight]);

  function choose(option: Option) {
    if (disabled) {
      return;
    }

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
    if (!isPublicHubRepository(name)) {
      return;
    }

    setRecent((current) => rememberRepository(current, name));
  }

  function repeatRecent(name: string) {
    if (disabled || !isPublicHubRepository(name)) {
      return;
    }

    remember(name);
    changeDiscovery(name, '', true);
    close();
  }

  function removeRecent(name: string) {
    const index = recent.indexOf(name);

    if (index < 0) {
      return;
    }

    pendingRecentFocus.current = { index };
    setRecent((current) => current.filter((item) => item !== name));
  }

  function clearRecent() {
    pendingRecentFocus.current = 'input';
    setRecent(emptyRecent);
  }

  function clearOrChange() {
    setChosen(null);
    setOpen(true);
    setHighlight(null);
    changeDiscovery(repository, '');
    pickerInput.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Enter') {
      // This field is a search, never a shortcut to submit the outer form.
      event.preventDefault();

      if (event.repeat) {
        return;
      }

      if (activeIndex >= 0) {
        choose(options[activeIndex]);
      } else if (open && exactOption && !selectedTag) {
        choose(exactOption);
      }

      return;
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();

      return;
    }

    if (
      (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
      disabled ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    if (!options.length) {
      return;
    }

    event.preventDefault();
    setOpen(true);
    const last = options.length - 1;
    const next =
      event.key === 'ArrowDown'
        ? activeIndex === last
          ? 0
          : activeIndex + 1
        : activeIndex <= 0
          ? last
          : activeIndex - 1;
    setHighlight(options[next].id);
  }

  return (
    <div
      ref={root}
      className="scan-image-discovery sid"
      role="group"
      aria-label={
        isDigest ? 'Точная сборка образа' : searchingTags ? 'Выбор версии образа' : 'Выбор репозитория'
      }
      data-mode={repository ? 'tags' : 'repositories'}
      onBlur={(event) => {
        if (pointerPress.current || event.currentTarget.contains(event.relatedTarget)) {
          return;
        }

        if (!event.relatedTarget && event.target instanceof HTMLButtonElement && event.target.disabled) {
          return;
        }

        close();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open || event.nativeEvent.isComposing || event.keyCode === 229) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        pickerInput.current?.focus({ preventScroll: true });
        close();
      }}
    >
      {repository ? (
        <div className="sid__repo">
          <button
            type="button"
            className="sid__back"
            disabled={busy}
            onClick={() => changeDiscovery(null, search, true)}
          >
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

      <label className="sid__label" htmlFor="image-search">
        {label}
      </label>

      <div className="sid__input" data-open={open || undefined} data-clear={canClear || loading || undefined}>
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
          onChange={(event) => {
            setChosen(null);
            setOpen(true);
            setHighlight(null);
            changeDiscovery(repository, event.target.value);
          }}
          onKeyDown={handleKey}
          placeholder={repository ? '1.24 или alpine' : 'nginx или nginx:alpine'}
          maxLength={repository ? 128 : 512}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
        />
        {loading ? (
          <span className="sid__spinner" aria-hidden="true">
            <Loader2 size={17} />
          </span>
        ) : null}
        {canClear ? (
          <button
            type="button"
            className="sid__clear"
            disabled={disabled}
            aria-label={selectedTag ? 'Изменить выбор' : 'Очистить поиск'}
            onClick={clearOrChange}
          >
            <X size={15} aria-hidden="true" />
          </button>
        ) : null}
        <ChevronDown className="scan-image-discovery__chevron sid__chevron" size={18} aria-hidden="true" />
      </div>

      {!demo ? (
        <p
          className={invalid || isDigest || longTag ? 'sid__help' : 'sr-only'}
          id="image-search-help"
          data-invalid={invalid || undefined}
        >
          {isDigest
            ? 'Для точной сборки укажите адрес с SHA-256 вручную.'
            : longTag
              ? 'Поиск по тегу ограничен 64 символами. Нажмите Enter, чтобы выбрать этот адрес.'
              : invalid
                ? 'Проверьте написание или укажите полный адрес вручную.'
                : searchingTags && !repository
                  ? 'Укажите репозиторий и тег полностью, например nginx:alpine.'
                  : searchingTags
                    ? 'Регистр тега важен.'
                    : query.trim().length < 2 && !requestedReference
                      ? 'Введите хотя бы два символа или полный адрес с тегом.'
                      : 'Можно искать репозиторий или сразу указать адрес с тегом.'}
        </p>
      ) : null}

      {recentVisible ? (
        <div ref={recentBox} className="sid__recent" role="group" aria-label="Недавние запросы">
          <div className="sid__recent-head">
            <span className="sid__recent-title">Недавние</span>
            <button type="button" className="sid__recent-clear" onClick={clearRecent}>
              Очистить
            </button>
          </div>
          <ul className="sid__recent-list">
            {recent.map((name) => (
              <li key={name} className="sid__recent-item">
                <button
                  type="button"
                  className="sid__recent-query"
                  title={name}
                  onClick={() => repeatRecent(name)}
                >
                  {name}
                </button>
                <button
                  type="button"
                  className="sid__recent-remove"
                  aria-label={`Удалить ${name} из недавних`}
                  onClick={() => removeRecent(name)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!options.length && menuVisible && loading ? (
        <div className="sid__state" data-state="loading" aria-hidden="true">
          <span className="sid__skeleton" />
          <span className="sid__skeleton" />
          <span className="sid__skeleton" />
        </div>
      ) : null}
      {emptyHint ? (
        <div className="sid__state">
          <span className="sid__state-icon">
            <Search size={17} aria-hidden="true" />
          </span>
          <span className="sid__state-copy">
            <span className="sid__state-title">{repository ? 'Ищите тег' : 'Ищите репозиторий'}</span>
            <span className="sid__state-hint">
              {repository ? 'Например, 1.24 или alpine.' : 'Например, nginx или owner/name.'}
            </span>
          </span>
        </div>
      ) : null}

      <ListboxMotion
        open={expanded}
        ref={list}
        id={listId}
        className="sid__list"
        role="listbox"
        aria-label={searchingTags && !repository ? `Теги репозитория ${catalog.repository}` : label}
        tabIndex={-1}
      >
        {options.map((option, index) => {
          const selected = !!option.target && option.id === imageReference;
          const exact = option.id === requestedReference;
          const badge = exact ? null : option.target ? null : repositoryMeta(option.label);
          const OptionIcon = option.target ? Tag : Box;

          return (
            <li
              key={option.id}
              id={optionId(index)}
              role="option"
              aria-selected={selected}
              className="sid__option"
              data-exact={exact ? 'true' : undefined}
              data-highlighted={index === activeIndex || undefined}
              data-selected={selected || undefined}
              title={option.label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              <span className="sid__option-icon" aria-hidden="true">
                <OptionIcon size={15} />
              </span>
              <span className="sid__option-text">
                <span className="sid__option-name">{option.label}</span>
                {badge ? (
                  <span className="sid__option-meta" aria-hidden="true">
                    <span className="sid__option-badge">{badge}</span>
                  </span>
                ) : null}
              </span>
              {selected ? (
                <span className="sid__option-check" aria-hidden="true">
                  <Check size={16} />
                  <span className="sid__option-check-label">Выбрано</span>
                </span>
              ) : null}
            </li>
          );
        })}
      </ListboxMotion>

      <p
        ref={status}
        className="sid__status"
        role="status"
        tabIndex={-1}
        aria-label="Состояние поиска Docker Hub"
        data-tone={showRestart || pageState === 'quota-exhausted' ? 'warn' : undefined}
      >
        {loading
          ? `Загружаем ${searchingTags ? 'теги' : 'репозитории'}…`
          : pageState === 'quota-exhausted'
            ? 'Достигнут лимит страниц поиска. Уточните запрос или укажите адрес вручную.'
            : searchState === 'ready' && pageState === 'terminal' && options.length === 0
              ? searchingTags
                ? 'Теги не найдены.'
                : 'Репозитории не найдены.'
              : ''}
      </p>

      {nextCursor || showRestart || showManualLink ? (
        <div className="sid__actions">
          {showManualLink && onOpenManual ? (
            <button type="button" className="sid__action" onClick={onOpenManual}>
              Открыть ручной ввод
            </button>
          ) : null}
          {nextCursor ? (
            <GuardedButton
              ref={moreRef}
              disabled={disabled}
              aria-disabled={loading || undefined}
              className="sid__action"
              onClick={() => {
                setOpen(true);
                onMore();
              }}
            >
              Показать ещё
            </GuardedButton>
          ) : null}
          {showRestart ? (
            <GuardedButton
              ref={restartRef}
              disabled={disabled}
              aria-disabled={loading || undefined}
              className="sid__action"
              onClick={() => {
                setOpen(true);
                onRestart();
              }}
            >
              Начать новый поиск
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
