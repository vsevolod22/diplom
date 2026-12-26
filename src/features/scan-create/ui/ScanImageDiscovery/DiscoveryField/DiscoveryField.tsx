import type { KeyboardEventHandler } from 'react';
import { ArrowLeft, Box, ChevronDown, Loader2, Search, X } from 'lucide-react';
import type { ScanImageDiscoveryProps } from '../../../model/viewTypes';
import { listId, optionId } from '../useDiscoveryNavigation';
import type { DiscoveryFieldState } from '../discoveryState';

type DiscoveryFieldProps = Pick<ScanImageDiscoveryProps, 'demo' | 'busy' | 'repository' | 'pickerInput'> & {
  field: DiscoveryFieldState;
  open: boolean;
  expanded: boolean;
  activeIndex: number;
  onBack: () => void;
  onOpen: () => void;
  onChange: (value: string) => void;
  handleKey: KeyboardEventHandler<HTMLInputElement>;
};

export function DiscoveryField({
  demo,
  busy,
  repository,
  pickerInput,
  open,
  expanded,
  activeIndex,
  onBack,
  onOpen,
  onChange,
  handleKey,
  field,
}: DiscoveryFieldProps) {
  const { label, invalid, disabled, loading, displayedValue, canClear, selectedTag, help, showHelp } = field;

  function clearOrChange() {
    onChange('');
    pickerInput.current?.focus({ preventScroll: true });
  }

  return (
    <>
      {repository ? (
        <div className="sid__repo">
          <button type="button" className="sid__back" disabled={busy} onClick={onBack}>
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
          onFocus={onOpen}
          onClick={onOpen}
          onChange={(event) => onChange(event.target.value)}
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
          className={showHelp ? 'sid__help' : 'sr-only'}
          id="image-search-help"
          data-invalid={invalid || undefined}
        >
          {help}
        </p>
      ) : null}
    </>
  );
}
