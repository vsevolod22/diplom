import { discoverySearch, normalizeDockerHubReference, tagFromReference } from '../../model/imageSelection';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';
import type { ImageSuggestion } from '../../scanCreateSchema';

export type Option = { id: string; label: string; target?: ImageSuggestion };

type DiscoveryInput = Pick<
  ScanImageDiscoveryProps,
  'repository' | 'search' | 'tagFilter' | 'suggestions' | 'repositories' | 'imageReference' | 'searchState'
>;

export function discoveryOptions(
  { repository, search, tagFilter, suggestions, repositories, imageReference, searchState }: DiscoveryInput,
  chosen: Option | null,
) {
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

  return {
    query,
    catalog,
    selectedTag,
    isDigest,
    searchingTags,
    requestedReference,
    label,
    invalid,
    exactTag,
    options,
    exactOption,
  };
}
