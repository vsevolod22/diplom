import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { focusScanCreateStep } from '../focusScanCreateStep';
import { discoveryRepositories, type ImageSuggestion } from '../scanCreateSchema';
import { validDiscoveryQuery } from './imageSelection';
import { imageDiscoveryErrorCode, parseImageDiscoveryPage } from './parseImageDiscoveryPage';
import type { ScanImageDiscoveryProps } from './viewTypes';

type ImageDiscoveryOptions = {
  demo: boolean;
  subject: string | null;
  epoch: number;
  sessionIdentity: string;
  busy: boolean;
  isSubmitting: () => boolean;
  onOwnerChange: (resetDiscoveryInputs: () => void) => void;
  onNavigateStep: () => void;
};

type ImageDiscoveryView = Pick<ScanImageDiscoveryProps,
  'repository' | 'search' | 'tagFilter' | 'pickerInput' | 'suggestions' | 'repositories' |
  'searchState' | 'pageState' | 'nextCursor' | 'retainedResults' |
  'changeDiscovery' | 'onMore' | 'onRestart'
>;

function newDiscoveryGeneration() {
  // The catalog accepts an opaque token. getRandomValues is also available on HTTP origins.
  return crypto.randomUUID?.()
    ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function useImageDiscovery({
  demo, subject, epoch, sessionIdentity, busy, isSubmitting, onOwnerChange, onNavigateStep,
}: ImageDiscoveryOptions): ImageDiscoveryView {
  const [search, setSearch] = useState('');
  const [repository, setRepository] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const pickerInput = useRef<HTMLInputElement>(null);
  const focusPicker = useRef(false);
  const [suggestions, setSuggestions] = useState<ImageSuggestion[]>([]);
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'ready' | 'error' | 'expired'>('idle');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageState, setPageState] = useState<'more-available' | 'terminal' | 'quota-exhausted' | null>(null);
  const [pageRequest, setPageRequest] = useState(0);
  const searchGeneration = useRef(0);
  const loadedSuggestions = useRef<ImageSuggestion[]>([]);
  const restarting = useRef(false);
  const [retainedResults, setRetainedResults] = useState(false);

  const discovery = useRef<{ generation: string; cursor: string | null; identity: string; query: string; repository: string | null; pages: number }>({ generation: '', cursor: null, identity: '', query: '', repository: null, pages: 0 });

  useEffect(() => {
    const query = repository === null ? search.trim().replace(/ +/g, ' ') : tagFilter;
    const generation = ++searchGeneration.current;
    const identity = sessionIdentity;
    if (discovery.current.identity !== identity) {
      onOwnerChange(() => {
        setRepository(null); setTagFilter(''); setSearch('');
      });
    }
    const sameSearch = discovery.current.identity === identity && discovery.current.query === query && discovery.current.repository === repository;
    const append = pageRequest > 0 && discovery.current.cursor !== null && sameSearch;
    const restart = restarting.current && sameSearch;
    restarting.current = false;
    if (!append) {
      discovery.current = { generation: restart ? discovery.current.generation : newDiscoveryGeneration(), cursor: null, identity, query, repository, pages: 0 };
      loadedSuggestions.current = [];
      if (!restart) { setSuggestions([]); setRetainedResults(false); }
      setNextCursor(null); setPageState(null);
    }
    if (demo || !subject || !validDiscoveryQuery(query, repository)) {
      setSuggestions([]);
      setSearchState('idle');
      return;
    }
    setSearchState('loading');
    const controller = new AbortController();
    const current = () => {
      const session = scanSession();
      return searchGeneration.current === generation && !controller.signal.aborted && session.generation === epoch && session.subject === subject;
    };
    const cursor = append ? discovery.current.cursor : null;
    const serverGeneration = discovery.current.generation;

    let deadline: number | undefined;
    const timer = window.setTimeout(async () => {
      if (!current()) return;
      try {
        const response = await Promise.race([
          fetch(`/api/v1/browser/scans/images?q=${encodeURIComponent(query)}${repository ? `&repository=${encodeURIComponent(repository)}` : ''}&generation=${encodeURIComponent(serverGeneration)}${cursor ? `&cursor=${cursor}` : ''}`, {
            credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal, headers: { accept: 'application/json' },
          }).then(async response => ({ ok: response.ok, status: response.status, data: await response.json() as unknown })),
          new Promise<never>((_, reject) => {
            deadline = window.setTimeout(() => reject(new Error('Image catalog read timed out')), 15_000);
          }),
        ]);
        if (!response.ok) {
          const code = imageDiscoveryErrorCode(response.data);
          if (!current()) return;
          discovery.current.cursor = null;
          setNextCursor(null); setPageState(null); setRetainedResults(true);
          setSearchState(response.status === 410 && code === 'IMAGE_SEARCH_EXPIRED' ? 'expired' : 'error');
          return;
        }
        const page = parseImageDiscoveryPage(response.data, repository);
        if (!current()) return;
        const merged = [...new Map([...(append ? loadedSuggestions.current : []), ...page.items].map(item => [item.reference, item])).values()];
        if (page.pages !== (append ? discovery.current.pages + 1 : 1) || page.loaded !== merged.length || (page.state === 'more-available' && page.pages >= 5)) throw new Error('Invalid page sequence');
        setSuggestions(merged);
        loadedSuggestions.current = merged;
        discovery.current.pages = page.pages;
        setNextCursor(page.nextCursor); setPageState(page.state);
        discovery.current.cursor = page.nextCursor;
        setRetainedResults(false);
        setSearchState('ready');
      } catch {
        if (current()) {
          discovery.current.cursor = null;
          setNextCursor(null); setPageState(null); setRetainedResults(true); setSearchState('error');
        }
      } finally {
        window.clearTimeout(deadline);
        controller.abort();
      }
    }, append ? 0 : 350);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearTimeout(deadline); };
  }, [search, repository, tagFilter, demo, subject, epoch, sessionIdentity, pageRequest, onOwnerChange]);
  useLayoutEffect(() => {
    if (!focusPicker.current) return;
    focusPicker.current = false;
    focusScanCreateStep(pickerInput.current);
  }, [repository]);
  function restartSearch() {
    ++searchGeneration.current;
    discovery.current = { ...discovery.current, generation: newDiscoveryGeneration(), cursor: null, pages: 0 };
    loadedSuggestions.current = [];
    restarting.current = true;
    setRetainedResults(true); setNextCursor(null); setPageState(null);
    setPageRequest(value => value + 1);
  }
  function changeDiscovery(nextRepository: string | null, nextQuery: string, navigateStep = false) {
    if (busy || isSubmitting()) return;
    if (!navigateStep && nextRepository === repository && nextQuery === (repository ? tagFilter : search)) return;
    ++searchGeneration.current;
    discovery.current.cursor = null;
    restarting.current = false;
    setSuggestions([]); setNextCursor(null); setPageState(null); setPageRequest(0); setSearchState('idle'); setRetainedResults(false);
    setRepository(nextRepository);
    if (nextRepository === null) setSearch(nextQuery); else setTagFilter(nextQuery);
    if (navigateStep) {
      onNavigateStep();
      focusPicker.current = true;
    }
  }

  return {
    repository,
    search,
    tagFilter,
    pickerInput,
    suggestions,
    repositories: discoveryRepositories(suggestions),
    searchState,
    pageState,
    nextCursor,
    retainedResults,
    changeDiscovery,
    onMore: () => setPageRequest(value => value + 1),
    onRestart: restartSearch,
  };
}
