import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { focusScanCreateStep } from '../focusScanCreateStep';
import { discoveryRepositories, type ImageSuggestion } from '../scanCreateSchema';
import { validDiscoveryQuery } from './imageSelection';
import { imageDiscoveryErrorCode, parseImageDiscoveryPage } from './parseImageDiscoveryPage';
import type { ScanImageDiscoveryProps } from './viewTypes';

type FocusActivation = { element: HTMLButtonElement; keyboard: boolean; moved: boolean; stop: () => void };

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
  'discoveryStatus' | 'restartButton' | 'searchState' | 'pageState' | 'nextCursor' | 'retainedResults' |
  'changeDiscovery' | 'onMore' | 'onRestart'
>;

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
  const discoveryStatus = useRef<HTMLParagraphElement>(null);
  const restartButton = useRef<HTMLButtonElement>(null);
  const activatedControl = useRef<FocusActivation | null>(null);
  const focusHandoff = useRef<{ activation: FocusActivation; generation: number; subject: string; epoch: number } | null>(null);
  const discovery = useRef<{ generation: string; cursor: string | null; identity: string; query: string; repository: string | null; pages: number }>({ generation: '', cursor: null, identity: '', query: '', repository: null, pages: 0 });

  useEffect(() => {
    const query = repository === null ? search.trim().replace(/ +/g, ' ') : tagFilter;
    const generation = ++searchGeneration.current;
    const activation = activatedControl.current;
    activatedControl.current = null;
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
      discovery.current = { generation: restart ? discovery.current.generation : crypto.randomUUID(), cursor: null, identity, query, repository, pages: 0 };
      loadedSuggestions.current = [];
      if (!restart) { setSuggestions([]); setRetainedResults(false); }
      setNextCursor(null); setPageState(null);
    }
    if (demo || !subject || !validDiscoveryQuery(query, repository)) {
      setSuggestions([]);
      setSearchState('idle');
      activation?.stop();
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
    const handoff = () => {
      if (current() && activation) focusHandoff.current = { activation, generation, subject, epoch };
    };
    if (restart) handoff();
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
          handoff();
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
        handoff();
      } catch {
        if (current()) {
          discovery.current.cursor = null;
          setNextCursor(null); setPageState(null); setRetainedResults(true); setSearchState('error');
          handoff();
        }
      } finally {
        window.clearTimeout(deadline);
        controller.abort();
      }
    }, append ? 0 : 350);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearTimeout(deadline); activation?.stop(); };
  }, [search, repository, tagFilter, demo, subject, epoch, sessionIdentity, pageRequest, onOwnerChange]);
  useLayoutEffect(() => {
    if (!focusPicker.current) return;
    focusPicker.current = false;
    focusScanCreateStep(pickerInput.current);
  }, [repository]);
  useLayoutEffect(() => {
    const pending = focusHandoff.current;
    if (!pending) return;
    focusHandoff.current = null;
    const { activation } = pending;
    // A surviving control is still disabled during the loading commit.
    if (activation.element.isConnected && activation.element.disabled && searchState === 'loading') {
      focusHandoff.current = pending;
      return;
    }
    activation.stop();
    const session = scanSession();
    if (pending.generation !== searchGeneration.current || session.subject !== pending.subject || session.generation !== pending.epoch || activation.moved) return;
    const active = document.activeElement;
    if (active !== activation.element && active !== document.body) return;
    if (!activation.element.isConnected) {
      (restartButton.current ?? discoveryStatus.current)?.focus({ preventScroll: true });
    } else if (activation.keyboard && !activation.element.disabled && active === document.body) {
      activation.element.focus({ preventScroll: true });
    }
  }, [searchState, nextCursor]);
  function captureActivation(element: HTMLButtonElement, keyboard: boolean) {
    activatedControl.current?.stop();
    activatedControl.current = null;
    if (document.activeElement !== element) return;
    const activation: FocusActivation = { element, keyboard, moved: false, stop: () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    } };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== element && event.target !== document.body) activation.moved = true;
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Tab') activation.moved = true; };
    const onPointer = () => { activation.moved = true; };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    activatedControl.current = activation;
  }
  function restartSearch(element: HTMLButtonElement) {
    ++searchGeneration.current;
    captureActivation(element, false);
    discovery.current = { ...discovery.current, generation: crypto.randomUUID(), cursor: null, pages: 0 };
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
    discoveryStatus,
    restartButton,
    searchState,
    pageState,
    nextCursor,
    retainedResults,
    changeDiscovery,
    onMore: event => {
      captureActivation(event.currentTarget, event.detail === 0);
      setPageRequest(value => value + 1);
    },
    onRestart: event => restartSearch(event.currentTarget),
  };
}
