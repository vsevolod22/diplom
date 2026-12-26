import { useEffect, useRef, useState } from 'react';
import { scheduleImageDiscovery } from './imageDiscoveryRequest';
import {
  canRestoreRepositories,
  catalogReadGuard,
  emptyCatalogSession,
  prepareCatalogRead,
  type CatalogSnapshot,
} from './imageDiscoverySession';
import { discoverySearch } from './imageSelection';
import { mergeImageDiscoveryPage } from './parseImageDiscoveryPage';
import type { ScanImageDiscoveryProps } from './viewTypes';

type PageOptions = Pick<ScanImageDiscoveryProps, 'demo' | 'repository' | 'search' | 'tagFilter'> & {
  subject: string | null;
  epoch: number;
  sessionIdentity: string;
  resetOwner: () => void;
};

type Results = Pick<
  ScanImageDiscoveryProps,
  'suggestions' | 'nextCursor' | 'pageState' | 'searchState' | 'retainedResults'
>;

function idleResults(): Results {
  return {
    suggestions: [],
    nextCursor: null,
    pageState: null,
    searchState: 'idle',
    retainedResults: false,
  };
}

function ready({ session, state }: CatalogSnapshot): Results {
  return {
    suggestions: session.items,
    nextCursor: session.cursor,
    pageState: state,
    searchState: 'ready',
    retainedResults: false,
  };
}

// A restart keeps the displayed rows but never uses them to merge the next response.
function retain(results: Results): Results {
  return { ...results, nextCursor: null, pageState: null, retainedResults: true };
}

export function useImageDiscoveryPages({
  demo,
  subject,
  epoch,
  sessionIdentity,
  search,
  repository,
  tagFilter,
  resetOwner,
}: PageOptions) {
  const [results, setResults] = useState(idleResults);
  const [pageRequest, setPageRequest] = useState(0);
  const version = useRef(0);
  const restarting = useRef(false);
  const active = useRef(emptyCatalogSession({ identity: '', query: '', repository: null }, ''));
  const parent = useRef<CatalogSnapshot | null>(null);
  const { query, repository: catalogRepository, searchable } = discoverySearch(search, repository, tagFilter);

  useEffect(() => {
    const isCurrent = catalogReadGuard(version, subject, epoch);

    if (active.current.identity !== sessionIdentity) {
      parent.current = null;
      resetOwner();
    }

    if (repository === null && parent.current) {
      const saved = parent.current;
      parent.current = null;

      if (!demo && subject && canRestoreRepositories(saved, sessionIdentity, query)) {
        active.current = saved.session;
        setResults(ready(saved));

        return;
      }
    }

    const { session, mode } = prepareCatalogRead(
      active.current,
      { identity: sessionIdentity, query, repository: catalogRepository },
      pageRequest,
      restarting.current,
    );
    restarting.current = false;
    active.current = session;
    const enabled = !demo && !!subject && searchable;
    setResults((previous) => {
      const base = mode === 'first' ? idleResults() : previous;

      return enabled
        ? { ...base, searchState: 'loading' }
        : { ...base, suggestions: [], searchState: 'idle' };
    });

    if (!enabled) {
      return;
    }

    const { generation, cursor } = session;
    const request = { query, repository: catalogRepository, generation, cursor };

    return scheduleImageDiscovery(request, {
      isCurrent,
      onFailure(searchState) {
        active.current = { ...session, cursor: null };
        setResults((previous) => ({ ...retain(previous), searchState }));
      },
      onPage(page) {
        const items = mergeImageDiscoveryPage(page, mode === 'append' ? session : null);
        active.current = {
          ...session,
          items,
          loadedAt: Date.now(),
          pages: page.pages,
          cursor: page.nextCursor,
        };
        setResults(ready({ session: active.current, state: page.state }));
      },
    });
    // A raw edit retires the previous generation even if normalization yields the same query.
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
    resetOwner,
  ]);

  function rememberRepositories() {
    if (results.pageState && !catalogRepository) {
      parent.current = {
        session: { ...active.current, items: results.suggestions },
        state: results.pageState,
      };
    }
  }

  function clearSearch() {
    ++version.current;
    active.current = { ...active.current, cursor: null };
    restarting.current = false;
    setResults(idleResults());
    setPageRequest(0);
  }

  function onMore() {
    setPageRequest((value) => value + 1);
  }

  function onRestart() {
    ++version.current;
    active.current = emptyCatalogSession(active.current);
    restarting.current = true;
    setResults(retain);
    onMore();
  }

  return { results, rememberRepositories, hasParent: () => !!parent.current, clearSearch, onMore, onRestart };
}
