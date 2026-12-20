import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { focusScanCreateStep } from '../focusScanCreateStep';
import { discoveryRepositories, type ImageSuggestion } from '../scanCreateSchema';
import { discoverySearch } from './imageSelection';
import { imageDiscoveryErrorCode, parseImageDiscoveryPage } from './parseImageDiscoveryPage';
import type { ScanImageDiscoveryProps } from './viewTypes';

type ImageDiscoveryOptions = {
  demo: boolean;
  subject: string | null;
  epoch: number;
  sessionIdentity: string;
  busy: boolean;
  isSubmitting: () => boolean;
  onOwnerChange: (resetDiscoveryInputs: (search?: string) => void) => void;
  onChangeQuery: (navigateStep: boolean) => void;
};

type ImageDiscoveryView = Pick<
  ScanImageDiscoveryProps,
  | 'repository'
  | 'search'
  | 'tagFilter'
  | 'returnRepository'
  | 'pickerInput'
  | 'suggestions'
  | 'repositories'
  | 'searchState'
  | 'pageState'
  | 'nextCursor'
  | 'retainedResults'
  | 'changeDiscovery'
  | 'onMore'
  | 'onRestart'
>;

type CatalogSession = {
  generation: string;
  cursor: string | null;
  identity: string;
  query: string;
  repository: string | null;
  pages: number;
};

// The server retires an idle search after five minutes. Keep only the parent list in memory.
const CATALOG_IDLE_MS = 300_000;

function newDiscoveryGeneration() {
  // The catalog accepts an opaque token. getRandomValues is also available on HTTP origins.
  return (
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(
      '',
    )
  );
}

export function useImageDiscovery({
  demo,
  subject,
  epoch,
  sessionIdentity,
  busy,
  isSubmitting,
  onOwnerChange,
  onChangeQuery,
}: ImageDiscoveryOptions): ImageDiscoveryView {
  const [search, setSearch] = useState('');
  const [repository, setRepository] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const pickerInput = useRef<HTMLInputElement>(null);
  const focusPicker = useRef(false);
  const [suggestions, setSuggestions] = useState<ImageSuggestion[]>([]);
  const [searchState, setSearchState] = useState<ScanImageDiscoveryProps['searchState']>('idle');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageState, setPageState] = useState<'more-available' | 'terminal' | 'quota-exhausted' | null>(null);
  const [pageRequest, setPageRequest] = useState(0);
  const searchGeneration = useRef(0);
  const loadedSuggestions = useRef<ImageSuggestion[]>([]);
  const restarting = useRef(false);
  const [retainedResults, setRetainedResults] = useState(false);

  const discovery = useRef<CatalogSession>({
    generation: '',
    cursor: null,
    identity: '',
    query: '',
    repository: null,
    pages: 0,
  });
  const loadedAt = useRef(0);
  const parentList = useRef<{
    session: CatalogSession;
    suggestions: ImageSuggestion[];
    state: NonNullable<typeof pageState>;
    loadedAt: number;
  } | null>(null);
  const [returnRepository, setReturnRepository] = useState<string | null>(null);

  const { query, repository: catalogRepository, searchable } = discoverySearch(search, repository, tagFilter);
  useEffect(() => {
    const generation = ++searchGeneration.current;
    const identity = sessionIdentity;

    if (discovery.current.identity !== identity) {
      parentList.current = null;
      setReturnRepository(null);
      onOwnerChange((initialSearch = '') => {
        setRepository(null);
        setTagFilter('');
        setSearch(initialSearch);
      });
    }

    if (repository === null && parentList.current) {
      const saved = parentList.current;
      parentList.current = null;

      if (
        !demo &&
        subject &&
        saved.session.identity === identity &&
        saved.session.query === query &&
        Date.now() - saved.loadedAt < CATALOG_IDLE_MS
      ) {
        discovery.current = saved.session;
        loadedAt.current = saved.loadedAt;
        loadedSuggestions.current = saved.suggestions;
        setSuggestions(saved.suggestions);
        setNextCursor(saved.session.cursor);
        setPageState(saved.state);
        setSearchState('ready');

        return;
      }
    }

    const sameSearch =
      discovery.current.identity === identity &&
      discovery.current.query === query &&
      discovery.current.repository === catalogRepository;
    const append = pageRequest > 0 && discovery.current.cursor !== null && sameSearch;
    const restart = restarting.current && sameSearch;
    restarting.current = false;

    if (!append) {
      discovery.current = {
        generation: restart ? discovery.current.generation : newDiscoveryGeneration(),
        cursor: null,
        identity,
        query,
        repository: catalogRepository,
        pages: 0,
      };
      loadedSuggestions.current = [];

      if (!restart) {
        setSuggestions([]);
        setRetainedResults(false);
      }

      setNextCursor(null);
      setPageState(null);
    }

    if (demo || !subject || !searchable) {
      setSuggestions([]);
      setSearchState('idle');

      return;
    }

    setSearchState('loading');
    const controller = new AbortController();
    const current = () => {
      const session = scanSession();

      return (
        searchGeneration.current === generation &&
        !controller.signal.aborted &&
        session.generation === epoch &&
        session.subject === subject
      );
    };
    const cursor = append ? discovery.current.cursor : null;
    const serverGeneration = discovery.current.generation;

    let deadline: number | undefined;
    const timer = window.setTimeout(
      async () => {
        if (!current()) {
          return;
        }

        try {
          const response = await Promise.race([
            fetch(
              `/api/v1/browser/scans/images?q=${encodeURIComponent(query)}${catalogRepository ? `&repository=${encodeURIComponent(catalogRepository)}` : ''}&generation=${encodeURIComponent(serverGeneration)}${cursor ? `&cursor=${cursor}` : ''}`,
              {
                credentials: 'same-origin',
                cache: 'no-store',
                redirect: 'error',
                signal: controller.signal,
                headers: { accept: 'application/json' },
              },
            ).then(async (response) => ({
              ok: response.ok,
              status: response.status,
              data: (await response.json()) as unknown,
            })),
            new Promise<never>((_, reject) => {
              deadline = window.setTimeout(() => reject(new Error('Image catalog read timed out')), 15_000);
            }),
          ]);

          if (!response.ok) {
            const code = imageDiscoveryErrorCode(response.data);

            if (!current()) {
              return;
            }

            discovery.current.cursor = null;
            setNextCursor(null);
            setPageState(null);
            setRetainedResults(true);
            setSearchState(
              response.status === 410 && code === 'IMAGE_SEARCH_EXPIRED'
                ? 'expired'
                : response.status === 429
                  ? 'limited'
                  : 'error',
            );

            return;
          }

          const page = parseImageDiscoveryPage(response.data, catalogRepository);

          if (!current()) {
            return;
          }

          const merged = [
            ...new Map(
              [...(append ? loadedSuggestions.current : []), ...page.items].map((item) => [
                item.reference,
                item,
              ]),
            ).values(),
          ];

          if (
            page.pages !== (append ? discovery.current.pages + 1 : 1) ||
            page.loaded !== merged.length ||
            (page.state === 'more-available' && page.pages >= 5)
          ) {
            throw new Error('Invalid page sequence');
          }

          setSuggestions(merged);
          loadedAt.current = Date.now();
          loadedSuggestions.current = merged;
          discovery.current.pages = page.pages;
          setNextCursor(page.nextCursor);
          setPageState(page.state);
          discovery.current.cursor = page.nextCursor;
          setRetainedResults(false);
          setSearchState('ready');
        } catch {
          if (current()) {
            discovery.current.cursor = null;
            setNextCursor(null);
            setPageState(null);
            setRetainedResults(true);
            setSearchState('error');
          }
        } finally {
          window.clearTimeout(deadline);
          controller.abort();
        }
      },
      append ? 0 : 350,
    );

    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
    };
    // Keep the raw fields in the dependencies: two different spellings can map to the
    // same query, but editing still retires the previous generation and its cursor.
  }, [
    search,
    repository,
    tagFilter,
    query,
    catalogRepository,
    searchable,
    demo,
    subject,
    epoch,
    sessionIdentity,
    pageRequest,
    onOwnerChange,
  ]);
  useLayoutEffect(() => {
    if (!focusPicker.current) {
      return;
    }

    focusPicker.current = false;
    focusScanCreateStep(pickerInput.current);
  }, [repository]);
  function restartSearch() {
    ++searchGeneration.current;
    discovery.current = {
      ...discovery.current,
      generation: newDiscoveryGeneration(),
      cursor: null,
      pages: 0,
    };
    loadedSuggestions.current = [];
    restarting.current = true;
    setRetainedResults(true);
    setNextCursor(null);
    setPageState(null);
    setPageRequest((value) => value + 1);
  }

  function changeDiscovery(nextRepository: string | null, nextQuery: string, navigateStep = false) {
    if (busy || isSubmitting()) {
      return;
    }

    // Editing a picked tag back to the original filter still invalidates the pick.
    onChangeQuery(navigateStep);

    if (!navigateStep && nextRepository === repository && nextQuery === (repository ? tagFilter : search)) {
      return;
    }

    if (navigateStep && nextRepository && !repository && pageState && !catalogRepository) {
      parentList.current = {
        session: { ...discovery.current },
        suggestions,
        state: pageState,
        loadedAt: loadedAt.current,
      };
    }

    setReturnRepository(navigateStep && !nextRepository && parentList.current ? repository : null);
    ++searchGeneration.current;
    discovery.current.cursor = null;
    restarting.current = false;
    setSuggestions([]);
    setNextCursor(null);
    setPageState(null);
    setPageRequest(0);
    setSearchState('idle');
    setRetainedResults(false);
    setRepository(nextRepository);

    if (nextRepository === null) {
      setSearch(nextQuery);
    } else {
      setTagFilter(nextQuery);
    }

    if (navigateStep) {
      focusPicker.current = true;
    }
  }

  return {
    repository,
    search,
    tagFilter,
    returnRepository,
    pickerInput,
    suggestions,
    repositories: discoveryRepositories(suggestions),
    searchState,
    pageState,
    nextCursor,
    retainedResults,
    changeDiscovery,
    onMore: () => setPageRequest((value) => value + 1),
    onRestart: restartSearch,
  };
}
