import { useId, useLayoutEffect, useRef, useState } from 'react';
import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { ScanSelect } from '@/shared/ui/ScanSelect';
import { REPORT_ECOSYSTEMS, reportEcosystem } from '@/shared/api/scans/publicImageProfile';
import type { KeyboardEvent, ReactNode } from 'react';
import type { ScanSbom } from '@/shared/api/scans/scanTransport';
import { REPORT_LIMITS, REPORT_RULE_ID_PATTERN, REPORT_SEVERITIES } from '@/shared/api/scans/reportView';
import type {
  ReportLimit,
  SbomReportQuery,
  SecretReportQuery,
  VulnReportQuery,
} from '@/shared/api/scans/reportView';

const REPORT_NAME_PATTERN = /^[A-Za-z0-9@._+:/-]{1,128}$/;

const SORT_LABELS: Record<string, string> = {
  'severity:desc': 'Сначала критические',
  'severity:asc': 'Сначала низкие',
  'name:asc': 'Имя: А → Я',
  'name:desc': 'Имя: Я → А',
  'ecosystem:asc': 'Экосистема: А → Я',
  'ecosystem:desc': 'Экосистема: Я → А',
  'ruleId:asc': 'Правило: А → Я',
  'ruleId:desc': 'Правило: Я → А',
  'line:asc': 'Строка: по возрастанию',
  'line:desc': 'Строка: по убыванию',
};
const SEVERITY_LABELS = {
  UNKNOWN: 'Не определён',
  LOW: 'Низкий',
  MEDIUM: 'Средний',
  HIGH: 'Высокий',
  CRITICAL: 'Критический',
};

function useReportControlFocus(disabled: boolean, queryKey: string) {
  const fieldset = useRef<HTMLFieldSetElement>(null);
  const disabledFocus = useRef<{ target: HTMLElement; queryKey: string | null } | null>(null);

  useLayoutEffect(() => {
    const cancel = () => { disabledFocus.current = null; };
    const node = fieldset.current;
    // React suppresses synthetic focus events during its disabled-property commit.
    const onDisabledBlur = (event: FocusEvent) => {
      const target = event.target;
      disabledFocus.current = node?.disabled && event.relatedTarget === null &&
        document.activeElement === document.body && target instanceof HTMLElement &&
        target.matches('input:disabled, select:disabled, button:disabled')
        ? { target, queryKey: null } : null;
    };
    node?.addEventListener('focusout', onDisabledBlur, true);
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      cancel();
      node?.removeEventListener('focusout', onDisabledBlur, true);
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  useLayoutEffect(() => {
    const lost = disabledFocus.current;
    if (!lost) return;
    if (lost.queryKey === null && disabled) lost.queryKey = queryKey;
    if (lost.queryKey !== queryKey) {
      disabledFocus.current = null;
      return;
    }
    if (disabled) return;
    disabledFocus.current = null;
    const { target } = lost;
    if (document.activeElement === document.body && document.hasFocus() &&
      target.isConnected && fieldset.current?.contains(target) &&
      !target.matches(':disabled') && !target.closest('[hidden], [inert], [aria-hidden="true"]') &&
      target.getClientRects().length > 0) {
      target.focus({ preventScroll: true });
    }
  }, [disabled, queryKey]);

  return fieldset;
}

function Controls({
  label,
  limit,
  sort,
  sorts,
  disabled,
  focusQueryKey,
  onLimit,
  onSort,
  children,
}: {
  label: string;
  limit: ReportLimit;
  sort: string;
  sorts: readonly string[];
  disabled: boolean;
  focusQueryKey: string;
  onLimit: (limit: ReportLimit) => void;
  onSort: (sort: string) => void;
  children: ReactNode;
}) {
  const fieldset = useReportControlFocus(disabled, focusQueryKey);

  return (
    <details className="scan-report-filters">
      <summary>Фильтры и сортировка · {label}</summary>
      <fieldset ref={fieldset} className="scan-report-view-controls" disabled={disabled}>
        <legend className="sr-only">Весь отчёт {label} · фильтры и сортировка</legend>
        {label === 'Уязвимости' ? (
          <p className="scan-report-view-controls__page-size">По 7 находок на странице</p>
        ) : (
          <label>
            Строк на странице · {label}
            <ScanSelect
              value={String(limit)}
              onValueChange={(value) => onLimit(Number(value) as ReportLimit)}
              options={REPORT_LIMITS.map((size) => ({ value: String(size), label: String(size) }))}
            />
          </label>
        )}
        <label>
          Сортировка · {label}
          <ScanSelect
            value={sort}
            onValueChange={onSort}
            options={sorts.map((value) => ({ value, label: SORT_LABELS[value] }))}
          />
        </label>
        {children}
        <p className="scan-report-view-controls__hint">
          Фильтры применяются ко всему отчёту. При изменении открывается первая страница.
        </p>
      </fieldset>
    </details>
  );
}
export function UnsupportedReportControls() {
  return (
    <p className="scan-a1__muted">
      Демонстрационные данные. Фильтры и размер страницы в этом режиме недоступны.
    </p>
  );
}
export function VulnReportControls({
  query,
  onChange,
  disabled,
  label = 'CVE',
}: {
  query: VulnReportQuery;
  onChange: (query: VulnReportQuery) => void;
  disabled: boolean;
  label?: string;
}) {
  const selected = query.severity?.join(',') ?? '';
  const focusQueryKey = JSON.stringify(query);
  const quickFilters = useReportControlFocus(disabled, focusQueryKey);

  return (
    <>
      <fieldset ref={quickFilters} className="scan-report-quick-filters" disabled={disabled}>
        <legend>Показать уязвимости</legend>
        <button
          type="button"
          aria-pressed={selected === ''}
          onClick={() => onChange({ ...query, severity: null })}
        >
          Все уровни
        </button>
        <button
          type="button"
          aria-pressed={
            (query.severity?.length === 2 &&
              query.severity.includes('HIGH') &&
              query.severity.includes('CRITICAL')) ||
            false
          }
          onClick={() => onChange({ ...query, severity: ['HIGH', 'CRITICAL'] })}
        >
          Высокие и критические
        </button>
        <button
          type="button"
          aria-pressed={selected === 'UNKNOWN'}
          onClick={() => onChange({ ...query, severity: ['UNKNOWN'] })}
        >
          Опасность неизвестна
        </button>
      </fieldset>
      <Controls
        label={label}
        focusQueryKey={focusQueryKey}
        limit={query.limit ?? 25}
        sort={query.sort ?? 'severity:desc'}
        sorts={['severity:desc', 'severity:asc']}
        disabled={disabled}
        onLimit={(limit) => onChange({ ...query, limit })}
        onSort={(sort) => onChange({ ...query, sort: sort as VulnReportQuery['sort'] })}
      >
        <label>
          Уровень опасности · {label}
          <ScanSelect
            value={selected}
            onValueChange={(value) =>
              onChange({
                ...query,
                severity: value
                  ? REPORT_SEVERITIES.filter((item) => value.split(',').includes(item))
                  : null,
              })
            }
            options={[
              { value: '', label: 'Все уровни опасности' },
              { value: 'HIGH,CRITICAL', label: 'Высокие и критические' },
              ...REPORT_SEVERITIES.map((value) => ({ value, label: SEVERITY_LABELS[value] })),
            ]}
          />
        </label>
        <p className="scan-report-view-controls__hint">
          {query.sort === 'severity:asc' ? 'Сначала низкие оценки.' : 'Сначала критические оценки.'} Находки с
          неизвестным уровнем опасности — в конце списка.
        </p>
      </Controls>
    </>
  );
}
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
  const words = name.toLowerCase().trim().split(/\s+/);
  // report-v1 already bounds the confirmed page to at most 50 rows.
  const suggestions = !disabled && currentPage ? currentPage.filter(item => {
    const text = `${item.name} ${item.version}`.toLowerCase();
    return words.every(word => text.includes(word));
  }) : [];
  const expanded = open && suggestions.length > 0;
  const activeIndex = expanded && highlighted ? suggestions.indexOf(highlighted) : -1;
  const localSelection = selected && currentPage?.includes(selected) ? selected : null;

  useLayoutEffect(() => {
    const list = listRef.current;
    const option = list?.children[activeIndex];
    if (!list || !option) return;
    const viewportTop = list.getBoundingClientRect().top + list.clientTop;
    const row = option.getBoundingClientRect();
    if (row.top < viewportTop) list.scrollTop += row.top - viewportTop;
    else if (row.bottom > viewportTop + list.clientHeight) {
      list.scrollTop += row.bottom - viewportTop - list.clientHeight;
    }
  }, [activeIndex, highlighted]);

  function closeSuggestions() {
    setOpen(false);
    setHighlighted(null);
  }

  function choose(item: SbomComponent) {
    if (disabled) return;
    setName(item.name);
    setNameError(false);
    setSelected(item);
    closeSuggestions();
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled || event.nativeEvent.isComposing || event.keyCode === 229) return;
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
    if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    setOpen(true);
    if (!suggestions.length) return;
    const last = suggestions.length - 1;
    const next = event.key === 'ArrowDown'
      ? (activeIndex === last ? 0 : activeIndex + 1)
      : (activeIndex <= 0 ? last : activeIndex - 1);
    setHighlighted(suggestions[next]);
  }
  return (
    <>
      {query.name ? <p className="scan-a1__muted">Применённое название пакета: {query.name}</p> : null}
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
          noValidate
          onBlur={(event) => {
            // Keep the in-flow list in place while focus moves to Search or Reset.
            if (!event.currentTarget.contains(event.relatedTarget)) closeSuggestions();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled) return;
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
              aria-describedby={`${nameId}-help${nameError ? ` ${nameId}-error` : ''}`}
              autoComplete="off"
              spellCheck={false}
              maxLength={128}
              onFocus={() => setOpen(true)}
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
          {expanded ? (
            <ul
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
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => choose(item)}
                >
                  <strong>{item.name}</strong> · версия {item.version} · {item.ecosystem}
                </li>
              ))}
            </ul>
          ) : null}
          {open && !disabled && !expanded ? (
            <p role="status">{currentPage
              ? 'На текущей странице нет совпадений.'
              : 'Нет загруженной страницы для подсказок.'}</p>
          ) : null}
          {localSelection ? (
            <p role="status">
              Пакет на текущей странице: {localSelection.name} · версия {localSelection.version} · {localSelection.ecosystem}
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
              onChange({ ...query, name: null });
            }}
          >
            Сбросить название
          </button>
          <small id={`${nameId}-help`}>
            Подсказки ищут по названию и версии на текущей странице. Выбор подставляет название, но не
            меняет фильтр. «Найти пакет» ищет по названию или его части во всём отчёте с учётом фильтров.
          </small>
        </form>
      </Controls>
    </>
  );
}
export function SecretReportControls({
  query,
  onChange,
  disabled,
}: {
  query: SecretReportQuery;
  onChange: (query: SecretReportQuery) => void;
  disabled: boolean;
}) {
  const [ruleId, setRuleId] = useState(query.ruleId ?? '');
  const [ruleError, setRuleError] = useState(false);
  const ruleIdPrefix = useId();
  return (
    <Controls
      label="Возможные секреты"
      focusQueryKey={JSON.stringify(query)}
      limit={query.limit ?? 25}
      sort={query.sort ?? 'ruleId:asc'}
      sorts={['ruleId:asc', 'ruleId:desc', 'line:asc', 'line:desc']}
      disabled={disabled}
      onLimit={(limit) => onChange({ ...query, limit })}
      onSort={(sort) => onChange({ ...query, sort: sort as SecretReportQuery['sort'] })}
    >
      <label>
        Номер строки
        <ScanSelect
          value={query.linePresence ?? ''}
          onValueChange={(value) =>
            onChange({
              ...query,
              linePresence: value === 'known' || value === 'unknown' ? value : null,
            })
          }
          options={[
            { value: '', label: 'Все строки' },
            { value: 'known', label: 'Известен' },
            { value: 'unknown', label: 'Неизвестен' },
          ]}
        />
      </label>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled) return;
          if (ruleId && !REPORT_RULE_ID_PATTERN.test(ruleId)) {
            setRuleError(true);
            return;
          }
          setRuleError(false);
          onChange({ ...query, ruleId: ruleId || null });
        }}
      >
        <label>
          Код правила
          <input
            value={ruleId}
            maxLength={80}
            pattern={'[A-Za-z0-9._\\-]{1,80}'}
            aria-invalid={ruleError}
            aria-describedby={`${ruleIdPrefix}-help${ruleError ? ` ${ruleIdPrefix}-error` : ''}`}
            onChange={(event) => {
              setRuleId(event.target.value);
              setRuleError(false);
            }}
          />
        </label>
        {ruleError ? (
          <p id={`${ruleIdPrefix}-error`} role="alert">
            Код правила: от 1 до 80 символов — буквы, цифры, точка, подчёркивание или дефис.
          </p>
        ) : null}
        <button type="submit">Найти по правилу</button>
        <button
          type="button"
          onClick={() => {
            setRuleId('');
            setRuleError(false);
            onChange({ ...query, ruleId: null });
          }}
        >
          Сбросить правило
        </button>
        <small id={`${ruleIdPrefix}-help`}>
          Поиск по точному коду правила. Значения секретов не показываются.
        </small>
      </form>
    </Controls>
  );
}
