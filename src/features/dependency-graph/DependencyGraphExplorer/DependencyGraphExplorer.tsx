import { useDeferredValue, useId, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { IMAGE_NODE, type PreparedGraph } from '@/features/scans/report/model/scanDependencyPathGraph';
import { DependencyGraphCanvas } from '../DependencyGraphCanvas/DependencyGraphCanvas';
import {
  indexGraph,
  MAX_SEARCH_RESULTS,
  visibleGraph,
  type GraphFocus,
  type GraphNode,
} from '../dependencyGraphModel';

const ZOOM_DEFAULT = 100;
const ZOOM_STEP = 25;
const ZOOM_MIN = 50;
const ZOOM_MAX = 175;
const nodeLabel = ({ name, detail }: GraphNode) => `${name} · ${detail}`;

export function DependencyGraphExplorer({ graph }: { graph: PreparedGraph }) {
  const [selected, setSelected] = useState(IMAGE_NODE);
  const [focus, setFocus] = useState<GraphFocus>('overview');
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);
  const [textView, setTextView] = useState(false);
  const searchId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const index = useMemo(() => indexGraph(graph), [graph]);
  const subgraph = useMemo(
    () => visibleGraph(graph, index, selected, focus),
    [graph, index, selected, focus],
  );
  const term = useDeferredValue(search.trim().toLowerCase());
  const results = useMemo(() => {
    if (!term) {
      return [];
    }

    return index.search.filter(({ text }) => text.includes(term));
  }, [index, term]);
  const nodes = subgraph.ids.flatMap((id) => index.byId.get(id) ?? []);
  const active = index.byId.get(selected);
  const singleSelection = results.length === 1 && results[0].node.id === selected;
  const nodeLink = (node: GraphNode) => (
    <button type="button" aria-pressed={node.id === selected} onClick={() => selectNode(node.id)}>
      {nodeLabel(node)}
    </button>
  );

  function resetViewport() {
    if (!viewport.current) {
      return;
    }

    viewport.current.scrollTop = 0;
    viewport.current.scrollLeft = 0;
  }

  function selectNode(id: number) {
    setSelected(id);

    if (focus === 'overview') {
      setFocus('neighbors');
    }

    resetViewport();
  }

  function changeFocus(next: GraphFocus) {
    setFocus(next);
    resetViewport();
  }

  function reset() {
    setSelected(IMAGE_NODE);
    setSearch('');
    setZoom(ZOOM_DEFAULT);
    changeFocus('overview');
  }

  return (
    <div className="dependency-graph__explorer">
      <p className="dependency-graph__note">
        Стрелка идёт от образа или компонента к связанному узлу. Связи из сохранённого SBOM могут описывать
        состав образа или зависимости пакетов.
      </p>
      <div className="dependency-graph__search">
        <label htmlFor={searchId}>Поиск узла по имени, версии или экосистеме</label>
        <input
          id={searchId}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {term ? (
          <>
            <p className="dependency-graph__note" role="status">
              {results.length === 0
                ? 'Узлы не найдены.'
                : results.length > MAX_SEARCH_RESULTS
                  ? `Показано ${MAX_SEARCH_RESULTS} из ${results.length}.`
                  : `Найдено: ${results.length}.`}
            </p>
            {results.length > 0 ? (
              <ul className="dependency-graph__node-list" aria-label="Результаты поиска узлов">
                {results.slice(0, MAX_SEARCH_RESULTS).map(({ node }) => (
                  <li key={node.id}>{nodeLink(node)}</li>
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
      <div className="dependency-graph__controls" role="group" aria-label="Фокус графа">
        <button type="button" aria-pressed={focus === 'overview'} onClick={() => changeFocus('overview')}>
          Обзор
        </button>
        <button type="button" aria-pressed={focus === 'neighbors'} onClick={() => changeFocus('neighbors')}>
          Соседние узлы
        </button>
        <button type="button" aria-pressed={focus === 'path'} onClick={() => changeFocus('path')}>
          Путь от образа
        </button>
      </div>
      <div className="dependency-graph__controls" role="group" aria-label="Представление графа">
        {!textView ? (
          <>
            <button
              type="button"
              aria-label="Уменьшить масштаб"
              disabled={zoom === ZOOM_MIN}
              onClick={() => setZoom((value) => Math.max(ZOOM_MIN, value - ZOOM_STEP))}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <output aria-label="Масштаб графа">{zoom}%</output>
            <button
              type="button"
              aria-label="Увеличить масштаб"
              disabled={zoom === ZOOM_MAX}
              onClick={() => setZoom((value) => Math.min(ZOOM_MAX, value + ZOOM_STEP))}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </>
        ) : null}
        <button type="button" aria-pressed={textView} onClick={() => setTextView(!textView)}>
          Текстовый вид
        </button>
        <button type="button" onClick={reset}>
          <RotateCcw size={16} aria-hidden="true" /> Сбросить вид
        </button>
      </div>
      <div role="status" className="dependency-graph__note">
        <p>
          В текущем виде: {nodes.length} узл. (из {index.nodes.length}) · {subgraph.edges.length} связ. (из{' '}
          {graph.data.dependencyGraph.edges.length})
        </p>
        {subgraph.clipped ? (
          <p>Показана часть графа. Чтобы перейти к другому узлу, воспользуйтесь поиском.</p>
        ) : null}
        {subgraph.pathProblem === 'limit' ? (
          <p>Путь от образа не подтверждён в пределах глубины поиска.</p>
        ) : null}
        {subgraph.pathProblem === 'unrooted' ? (
          <p>В сохранённом графе путь от образа к этому узлу не найден.</p>
        ) : null}
        {focus === 'path' && subgraph.edges.length > 0 ? <p>Показан один кратчайший путь по SBOM.</p> : null}
        {focus === 'path' && selected === IMAGE_NODE ? (
          <p>Выберите другой узел, чтобы увидеть путь от образа.</p>
        ) : null}
        {focus === 'neighbors' && subgraph.edges.length === 0 ? (
          <p>В сохранённом графе нет связей с этим узлом.</p>
        ) : null}
      </div>
      {textView ? (
        <div className="dependency-graph__text">
          <ol
            className="dependency-graph__node-list"
            aria-label={focus === 'path' ? 'Узлы пути' : 'Узлы текущего вида'}
          >
            {nodes.map((node) => (
              <li key={node.id}>{nodeLink(node)}</li>
            ))}
          </ol>
          {subgraph.edges.length > 0 ? (
            <ul className="dependency-graph__edge-list" aria-label="Связи текущего вида">
              {subgraph.edges.map(([from, to]) => {
                const start = index.byId.get(from);
                const end = index.byId.get(to);

                if (!start || !end) {
                  return null;
                }

                return (
                  <li key={`${from}:${to}`}>
                    {nodeLabel(start)} <span aria-hidden="true">→</span>
                    <span className="sr-only"> — связь к узлу </span> {nodeLabel(end)}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : (
        <DependencyGraphCanvas
          nodes={nodes}
          edges={subgraph.edges}
          selected={selected}
          zoom={zoom}
          onSelect={selectNode}
          viewportRef={viewport}
        />
      )}
    </div>
  );
}
