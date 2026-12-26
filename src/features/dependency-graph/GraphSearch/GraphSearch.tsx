import { useDeferredValue, useId, useMemo } from 'react';
import { MAX_SEARCH_RESULTS, type indexGraph } from '../dependencyGraphModel';
import { GraphNodeItem } from '../GraphNodeItem/GraphNodeItem';
import { nodeLabel } from '../nodeLabel';

function searchStatus(count: number) {
  if (count === 0) {
    return 'Узлы не найдены.';
  }

  return count > MAX_SEARCH_RESULTS ? `Показано ${MAX_SEARCH_RESULTS} из ${count}.` : `Найдено: ${count}.`;
}

export function GraphSearch({
  index,
  selected,
  onSelect,
  search,
  onSearch,
}: {
  index: ReturnType<typeof indexGraph>;
  selected: number;
  onSelect: (id: number) => void;
  search: string;
  onSearch: (value: string) => void;
}) {
  const searchId = useId();
  const term = useDeferredValue(search.trim().toLowerCase());
  const results = useMemo(() => {
    if (!term) {
      return [];
    }

    return index.search.filter(({ text }) => text.includes(term));
  }, [index, term]);
  const active = index.byId.get(selected);
  const singleSelection = results.length === 1 && results[0].node.id === selected;

  return (
    <>
      <div className="dependency-graph__search">
        <label htmlFor={searchId}>Поиск узла по имени, версии или экосистеме</label>
        <input
          id={searchId}
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
        {term ? (
          <>
            <p className="dependency-graph__note" role="status">
              {searchStatus(results.length)}
            </p>
            {results.length > 0 ? (
              <ul className="dependency-graph__node-list" aria-label="Результаты поиска узлов">
                {results.slice(0, MAX_SEARCH_RESULTS).map(({ node }) => (
                  <GraphNodeItem key={node.id} node={node} selected={selected} onSelect={onSelect} />
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
      {active ? (
        <p className={singleSelection ? 'sr-only' : 'dependency-graph__selection'} role="status">
          Выбранный узел: <strong>{nodeLabel(active)}</strong>
        </p>
      ) : null}
    </>
  );
}
