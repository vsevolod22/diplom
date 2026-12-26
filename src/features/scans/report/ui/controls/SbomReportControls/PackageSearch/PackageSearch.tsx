import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { ListboxMotion } from '@/shared/ui/fields/ListboxMotion';
import type { SbomComponent } from '../model/packageSearch';
import type { PackageSearchState } from '../model/usePackageSearch';

function optionId(listId: string, index: number) {
  return `${listId}-${index}`;
}

function PackageVersion({ item }: { item: SbomComponent }) {
  return (
    <>
      {' · версия '}
      {item.version} · {item.ecosystem}
    </>
  );
}

function PackageSuggestions({ list }: { list: PackageSearchState['list'] }) {
  const { open, expanded, activeIndex, suggestions, listRef, listId, choose } = list;

  // An empty search replaces the list immediately, without a fading block above the pager.
  return (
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
          id={optionId(listId, index)}
          role="option"
          aria-selected={index === activeIndex}
          className="cursor-pointer rounded px-3 py-2 wrap-anywhere hover:underline aria-selected:bg-[var(--a1-accent)] aria-selected:text-[var(--a1-surface)]"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(item)}
        >
          <strong>{item.name}</strong>
          <PackageVersion item={item} />
        </li>
      ))}
    </ListboxMotion>
  );
}

export function PackageSearch({ search }: { search: PackageSearchState }) {
  const { name, nameId, nameError, localSelection, emptyMessage, list } = search;
  const { expanded, activeIndex, listId } = list;

  return (
    <form ref={search.formRef} noValidate onBlur={search.handleBlur} onSubmit={search.submit}>
      <label>
        Название пакета
        <input
          value={name}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={activeIndex >= 0 ? optionId(listId, activeIndex) : undefined}
          aria-invalid={nameError}
          aria-describedby={nameError ? `${nameId}-error` : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
          onFocus={search.onFocus}
          onClick={search.onClick}
          onKeyDown={search.handleSearchKey}
          onChange={(event) => search.edit(event.target.value)}
          placeholder="Например, openssl или 3.0"
        />
      </label>

      <PackageSuggestions list={list} />
      {emptyMessage ? <p role="status">{emptyMessage}</p> : null}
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
      <button type="button" onClick={search.reset}>
        Сбросить название
      </button>
    </form>
  );
}
