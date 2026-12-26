import type { ScanImageDiscoveryProps } from '../../model/viewTypes';
import type { discoveryOptions } from './discoveryOptions';

type Results = ReturnType<typeof discoveryOptions>;
type Search = Pick<
  ScanImageDiscoveryProps,
  'searchState' | 'pageState' | 'retainedResults' | 'repository' | 'busy' | 'demo'
>;

function searchError(state: Search['searchState'], hasResults: boolean) {
  switch (state) {
    case 'expired':
      return 'Срок поиска истёк.';
    case 'limited':
      return 'Docker Hub временно ограничил поиск.';
    case 'error':
      return hasResults ? 'Не удалось загрузить продолжение каталога.' : 'Каталог недоступен.';
    default:
      return null;
  }
}

function statusMessage({ searchState, pageState }: Search, { searchingTags, options }: Results) {
  if (searchState === 'loading') {
    return `Загружаем ${searchingTags ? 'теги' : 'репозитории'}…`;
  }

  if (pageState === 'quota-exhausted') {
    return 'Достигнут лимит страниц поиска. Уточните запрос или укажите адрес вручную.';
  }

  if (searchState === 'ready' && pageState === 'terminal' && !options.length) {
    return searchingTags ? 'Теги не найдены.' : 'Репозитории не найдены.';
  }

  return '';
}

function fieldHelp(
  { isDigest, invalid, searchingTags, query, requestedReference }: Results,
  repository: string | null,
  longTag: boolean,
) {
  if (isDigest) {
    return 'Для точной сборки укажите адрес с SHA-256 вручную.';
  }

  if (longTag) {
    return 'Поиск по тегу ограничен 64 символами. Нажмите Enter, чтобы выбрать этот адрес.';
  }

  if (invalid) {
    return 'Проверьте написание или укажите полный адрес вручную.';
  }

  if (searchingTags) {
    return repository ? 'Регистр тега важен.' : 'Укажите репозиторий и тег полностью, например nginx:alpine.';
  }

  return query.trim().length < 2 && !requestedReference
    ? 'Введите хотя бы два символа или полный адрес с тегом.'
    : 'Можно искать репозиторий или сразу указать адрес с тегом.';
}

export function discoveryState(search: Search, results: Results, open: boolean, hasRecent: boolean) {
  const { busy, demo, searchState, pageState, retainedResults, repository } = search;
  const { options, selectedTag, query, requestedReference, isDigest, invalid, exactTag, label } = results;
  const disabled = busy || demo;
  const loading = searchState === 'loading';
  const hasResults = options.length > 0;
  const menuVisible = open && !disabled;
  const expanded = menuVisible && hasResults;
  const emptyMenu = menuVisible && !hasResults && searchState === 'idle';
  const recentVisible = emptyMenu && !repository && !query.trim() && hasRecent;
  const emptyHint = emptyMenu && !recentVisible && !requestedReference && !invalid;
  const longTag = expanded && !selectedTag && (exactTag?.length ?? 0) > 64;
  const displayedValue = selectedTag?.label ?? query;
  const error = searchError(searchState, hasResults);
  const showRestart = error !== null || (loading && retainedResults);
  const warning = showRestart || pageState === 'quota-exhausted';
  const showManualLink =
    !disabled &&
    (isDigest ||
      (!requestedReference && !selectedTag && (warning || (searchState === 'ready' && !hasResults))));

  return {
    error,
    expanded,
    recentVisible,
    showPlaceholder: emptyHint || (menuVisible && !hasResults && loading),
    field: {
      label,
      disabled,
      loading,
      invalid,
      displayedValue,
      selectedTag: !!selectedTag,
      canClear: !disabled && !loading && displayedValue.length > 0,
      showHelp: invalid || isDigest || longTag,
      help: fieldHelp(results, repository, longTag),
    },
    actions: {
      disabled,
      loading,
      showRestart,
      warning,
      showManualLink,
      message: statusMessage(search, results),
    },
  };
}

export type DiscoveryFieldState = ReturnType<typeof discoveryState>['field'];
export type DiscoveryActionState = ReturnType<typeof discoveryState>['actions'];
