import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { REPORT_ECOSYSTEMS, reportEcosystem } from '@/shared/api/scans/publicImageProfile';
import type { SbomReportQuery } from '@/shared/api/scans/reportView';
import type { ScanSbom } from '@/shared/api/scans/scanTransport';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { ListboxMotion } from '@/shared/ui/fields/ListboxMotion';
import { Controls } from '../Controls/Controls';

const REPORT_NAME_PATTERN = /^[A-Za-z0-9@._+:/-]{1,128}$/;

type SbomComponent = ScanSbom['components'][number];

export function SbomReportControls({
  query,
  onChange,
  disabled,
  currentPage,
}: {
  query: SbomReportQuery;
  onChange: (query: SbomReportQuery) => void;
  disabled: boolean;
  currentPage?: readonly SbomComponent[] | null;
}) {
  const [name, setName] = useState(query.name ?? '');
  const [nameError, setNameError] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<SbomComponent | null>(null);
  const [selected, setSelected] = useState<SbomComponent | null>(null);
  const nameId = useId();
  const listId = `${nameId}-suggestions`;
  const listRef = useRef<HTMLUListElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const outsidePress = useRef(false);
  const words = name.toLowerCase().trim().split(/\s+/);
  // report-v1 already bounds the confirmed page to at most 50 rows.
  const suggestions =
    !disabled && currentPage
      ? currentPage.filter((item) => {
          const text = `${item.name} ${item.version}`.toLowerCase();

          return words.every((word) => text.includes(word));
        })
      : [];
  const expanded = open && suggestions.length > 0;
  const activeIndex = expanded && highlighted ? suggestions.indexOf(highlighted) : -1;
  const localSelection = selected && currentPage?.includes(selected) ? selected : null;

  useLayoutEffect(() => {
    const list = listRef.current;

    if (!list || !expanded) {
      return;
    }

    const option = list.children[activeIndex];

    if (!option) {
      list.scrollTop = 0;

      return;
    }

    const viewportTop = list.getBoundingClientRect().top + list.clientTop;
    const row = option.getBoundingClientRect();

    if (row.top < viewportTop) {
      list.scrollTop += row.top - viewportTop;
    } else if (row.bottom > viewportTop + list.clientHeight) {
      list.scrollTop += row.bottom - viewportTop - list.clientHeight;
    }
  }, [activeIndex, highlighted, name, expanded]);

  const closeSuggestions = useCallback(() => {
    setOpen(false);
    setHighlighted(null);
  }, []);

  // Collapsing the inline results on pointer blur moves the pager before mouseup.
  // Wait for the click target to be fixed, including a tap's synthesized click.
  useEffect(() => {
    if (!open) {
      return;
    }

    const start = (event: PointerEvent) => {
      outsidePress.current = event.button === 0 && !formRef.current?.contains(event.target as Node);
    };
    const finish = () => {
      if (outsidePress.current) {
        closeSuggestions();
      }

      outsidePress.current = false;
    };
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('click', finish, true);
    document.addEventListener('pointercancel', finish, true);
    document.addEventListener('keydown', finish, true);

    return () => {
      outsidePress.current = false;
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('click', finish, true);
      document.removeEventListener('pointercancel', finish, true);
      document.removeEventListener('keydown', finish, true);
    };
  }, [open, closeSuggestions]);

  function choose(item: SbomComponent) {
    if (disabled) {
      return;
    }

    setName(item.name);
    setNameError(false);
    setSelected(item);
    closeSuggestions();
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeSuggestions();

      return;
    }

    if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      choose(suggestions[activeIndex]);

      return;
    }

    if (
      (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    event.preventDefault();
    setOpen(true);

    if (!suggestions.length) {
      return;
    }

    const last = suggestions.length - 1;
    const next =
      event.key === 'ArrowDown'
        ? activeIndex === last
          ? 0
          : activeIndex + 1
        : activeIndex <= 0
          ? last
          : activeIndex - 1;
    setHighlighted(suggestions[next]);
  }

  return (
    <>
      {query.name || query.ecosystem ? (
        <div className="my-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--a1-line)] p-3 text-sm">
          {query.name ? (
            <span className="wrap-anywhere">Применённое название пакета: {query.name}</span>
          ) : null}
          {query.ecosystem ? (
            <>
              <span>Тип пакетов: {query.ecosystem}</span>
              <button
                type="button"
                className="scan-a1__link min-h-11"
                disabled={disabled}
                onClick={(event) => {
                  if (event.currentTarget === document.activeElement) {
                    formRef.current?.closest('details')?.querySelector('summary')?.focus();
                  }

                  onChange({ ...query, ecosystem: null });
                }}
              >
                Сбросить тип
              </button>
            </>
          ) : null}
          {!disabled && currentPage?.length === 0 ? <strong>По фильтрам пакеты не найдены.</strong> : null}
        </div>
      ) : null}
      <Controls
        label="Пакеты"
        focusQueryKey={JSON.stringify(query)}
        limit={query.limit ?? 25}
        sort={query.sort ?? 'name:asc'}
        sorts={['name:asc', 'name:desc', 'ecosystem:asc', 'ecosystem:desc']}
        disabled={disabled}
        onLimit={(limit) => onChange({ ...query, limit })}
        onSort={(sort) => onChange({ ...query, sort: sort as SbomReportQuery['sort'] })}
      >
        <label>
          Тип пакетов
          <ScanSelect
            value={query.ecosystem ?? ''}
            onValueChange={(value) =>
              onChange({ ...query, ecosystem: reportEcosystem.safeParse(value).data ?? null })
            }
            options={[
              { value: '', label: 'Все типы' },
              ...REPORT_ECOSYSTEMS.map((value) => ({ value, label: value })),
            ]}
          />
        </label>
        <form
          ref={formRef}
          noValidate
          onBlur={(event) => {
            // Keep the in-flow list in place while focus moves to Search or Reset.
            if (!outsidePress.current && !event.currentTarget.contains(event.relatedTarget)) {
              closeSuggestions();
            }
          }}
          onSubmit={(event) => {
            event.preventDefault();

            if (disabled) {
              return;
            }

            closeSuggestions();

            if (name && !REPORT_NAME_PATTERN.test(name)) {
              setNameError(true);

              return;
            }

            setNameError(false);
            setSelected(null);
            onChange({ ...query, name: name || null });
          }}
        >
          <label>
            Название пакета
            <input
              value={name}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={expanded}
              aria-controls={expanded ? listId : undefined}
              aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
              aria-invalid={nameError}
              aria-describedby={nameError ? `${nameId}-error` : undefined}
              autoComplete="off"
              spellCheck={false}
              maxLength={128}
              onFocus={() => setOpen(!query.name || name !== query.name)}
              onClick={() => setOpen(true)}
              onKeyDown={handleSearchKey}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(false);
                setSelected(null);
                setHighlighted(null);
                setOpen(true);
              }}
              placeholder="Например, openssl или 3.0"
            />
          </label>
          {/* An empty search replaces the list immediately, without a fading block above the pager. */}
          <ListboxMotion
            key={open && !expanded ? 'empty' : 'suggestions'}
            open={expanded}
            id={listId}
            ref={listRef}
            role="listbox"
            aria-label="Пакеты на текущей странице"
            className="m-0 max-h-56 w-full list-none overflow-y-auto rounded-lg border border-[var(--a1-line)] bg-[var(--a1-surface)] p-1"
          >
            {suggestions.map((item, index) => (
              <li
                key={sbomRowKey(item)}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className="cursor-pointer rounded px-3 py-2 wrap-anywhere hover:underline aria-selected:bg-[var(--a1-accent)] aria-selected:text-[var(--a1-surface)]"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
              >
                <strong>{item.name}</strong> · версия {item.version} · {item.ecosystem}
              </li>
            ))}
          </ListboxMotion>
          {open && !disabled && !expanded ? (
            <p role="status">
              {currentPage
                ? 'На текущей странице нет совпадений.'
                : 'Нет загруженной страницы для подсказок.'}
            </p>
          ) : null}
          {localSelection ? (
            <p role="status">
              Пакет на текущей странице: {localSelection.name} · версия {localSelection.version} ·{' '}
              {localSelection.ecosystem}
            </p>
          ) : null}
          {nameError ? (
            <p id={`${nameId}-error`} role="alert">
              Название пакета: от 1 до 128 символов — латинские буквы, цифры и @ . _ + : / - без пробелов.
            </p>
          ) : null}
          <button type="submit">Найти пакет</button>
          <button
            type="button"
            onClick={() => {
              setName('');
              setNameError(false);
              setSelected(null);
              closeSuggestions();

              if (query.name) {
                onChange({ ...query, name: null });
              }
            }}
          >
            Сбросить название
          </button>
        </form>
      </Controls>
    </>
  );
}
