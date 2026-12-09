import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { tagFromReference, validDiscoveryQuery } from '../../model/imageSelection';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';
import type { ImageSuggestion } from '../../scanCreateSchema';

type Option = { id: string; label: string; target?: ImageSuggestion };

const listId = 'image-search-options';
const optionId = (index: number) => `${listId}-${index}`;

export function ScanImageDiscovery({
  demo, busy, repository, search, tagFilter, pickerInput, suggestions, repositories, imageReference,
  searchState, pageState, nextCursor, retainedResults,
  changeDiscovery, selectTarget, onMore, onRestart,
}: ScanImageDiscoveryProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Option | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const moreRef = useCallback((button: HTMLButtonElement | null) => {
    more.current = button;
    if (!button) return;
    const onRemoval = trackRemoval(button, () => restart.current ?? status.current);
    return () => {
      more.current = null;
      onRemoval?.();
    };
  }, [trackRemoval]);
  const restartRef = useCallback((button: HTMLButtonElement | null) => {
    restart.current = button;
    if (!button) return;
    const onRemoval = trackRemoval(button, () => more.current ?? status.current);
    return () => {
      restart.current = null;
      onRemoval?.();
    };
  }, [trackRemoval]);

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
  const displayedValue = chosen?.id === imageReference ? chosen.label : query;
  const hasRetainedOptions = retainedResults && options.length > 0;

  useLayoutEffect(() => {
    restoreFocus(!disabled);
  });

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
      changeDiscovery(option.id, '', true);
    }
    close();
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
    <div className="scan-image-discovery" role="group" aria-label={repository ? 'Выбор версии образа' : 'Выбор репозитория'}
      onBlur={event => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (!event.relatedTarget && event.target instanceof HTMLButtonElement && event.target.disabled) return;
        close();
      }}>
      {repository ? <div className="scan-image-selection__step">
        <button type="button" disabled={busy} onClick={() => changeDiscovery(null, search, true)}>Назад к репозиториям</button>
        <strong>{repository}</strong>
      </div> : null}
      <label htmlFor="image-search">{label}</label>
      <div className="scan-image-discovery__input">
        <Search size={19} aria-hidden="true" />
        <input
          id="image-search"
          ref={pickerInput}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-invalid={invalid}
          aria-describedby="image-search-help"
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
          placeholder={repository ? 'Например, 1.24 или Alpine' : 'nginx, node, owner/name…'}
          maxLength={64}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
        />
        <ChevronDown className="scan-image-discovery__chevron" size={18} aria-hidden="true" />
      </div>
      {expanded ? <ul ref={list} id={listId} className="scan-image-discovery__options" role="listbox" aria-label={label} tabIndex={-1}>
        {options.map((option, index) => {
          const selected = !!option.target && option.id === imageReference;
          return <li key={option.id} id={optionId(index)} role="option" aria-selected={selected}
            data-highlighted={index === activeIndex || undefined}
            onMouseDown={event => event.preventDefault()}
            onClick={() => choose(option)}>
            <strong>{option.label}</strong>
            <span>{repository ? 'Проверить доступность этой версии' : 'Выбрать версию'}</span>
            {selected ? <Check size={18} aria-hidden="true" /> : null}
          </li>;
        })}
      </ul> : null}
      <p id="image-search-help">{demo
        ? 'В демо поиск отключён. Выберите тестовый образ или укажите адрес вручную ниже — без запросов и запуска.'
        : !repository ? 'Введите минимум два символа. Каталог содержит только публичные репозитории.'
          : invalid ? 'В фильтре допустимы латинские буквы, цифры, точка, дефис и подчёркивание, без пробелов; до 64 символов.'
            : 'Введите тег для поиска; регистр важен. Наличие тега не подтверждает возможность сканирования.'}</p>
      <p ref={status} role="status" tabIndex={-1} aria-label="Состояние поиска Docker Hub">
        {searchState === 'expired' ? 'Поиск истёк. Повторите вручную; выбранная версия сохранена.' :
          searchState === 'error' ? hasRetainedOptions
            ? 'Каталог недоступен. Загруженные результаты могут быть неполными; повторите вручную.'
            : 'Каталог недоступен. Повторите поиск вручную.' :
          loading ? `Загружаем ${repository ? 'теги' : 'репозитории'}…${hasRetainedOptions ? ' Предыдущие результаты неполные.' : ''}` :
          pageState === 'quota-exhausted' ? 'Достигнут предел поиска: до 5 страниц / 60 записей. Уточните запрос; список неполный.' :
          searchState === 'ready' && pageState === 'terminal' ? suggestions.length ? 'Список загружен.' : repository ? 'Тегов по этому фильтру нет. Измените фильтр или вернитесь к репозиториям.' : 'Репозитории не найдены. Попробуйте другое название.' : ''}
      </p>
      {nextCursor ? <GuardedButton ref={moreRef} disabled={disabled} aria-disabled={loading || undefined}
        className="aria-disabled:opacity-75" onClick={() => {
          setOpen(true);
          onMore();
        }}>Показать ещё</GuardedButton> : null}
      {showRestart ? <GuardedButton ref={restartRef} disabled={disabled} aria-disabled={loading || undefined}
        className="aria-disabled:opacity-75" onClick={() => {
          setOpen(true);
          onRestart();
        }}>Начать новый поиск</GuardedButton> : null}
    </div>
  );
}
