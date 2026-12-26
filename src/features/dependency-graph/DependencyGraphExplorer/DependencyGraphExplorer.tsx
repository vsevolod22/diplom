import { useMemo } from 'react';
import { IMAGE_NODE, type PreparedGraph } from '@/features/scans/report/model/scanDependencyPathGraph';
import { DependencyGraphCanvas } from '../DependencyGraphCanvas/DependencyGraphCanvas';
import { indexGraph, visibleGraph } from '../dependencyGraphModel';
import { GraphControls } from '../GraphControls/GraphControls';
import { GraphSearch } from '../GraphSearch/GraphSearch';
import { GraphTextView } from '../GraphTextView/GraphTextView';
import { useGraphView } from '../useGraphView';

export function DependencyGraphExplorer({ graph }: { graph: PreparedGraph }) {
  const view = useGraphView();
  const { selected, focus, search, setSearch, selectNode, textView, zoom, viewport } = view;
  const index = useMemo(() => indexGraph(graph), [graph]);
  const subgraph = useMemo(
    () => visibleGraph(graph, index, selected, focus),
    [graph, index, selected, focus],
  );
  const nodes = subgraph.ids.flatMap((id) => index.byId.get(id) ?? []);

  return (
    <div className="dependency-graph__explorer">
      <p className="dependency-graph__note">
        Стрелка идёт от образа или компонента к связанному узлу. Связи из сохранённого SBOM могут описывать
        состав образа или зависимости пакетов.
      </p>
      <GraphSearch
        index={index}
        selected={selected}
        onSelect={selectNode}
        search={search}
        onSearch={setSearch}
      />
      <GraphControls view={view} />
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
        <GraphTextView
          nodes={nodes}
          edges={subgraph.edges}
          byId={index.byId}
          selected={selected}
          focus={focus}
          onSelect={selectNode}
        />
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
