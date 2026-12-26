import type { GraphNode, GraphEdge, GraphFocus } from '../dependencyGraphModel';
import { GraphNodeItem } from '../GraphNodeItem/GraphNodeItem';
import { nodeLabel } from '../nodeLabel';

export function GraphTextView({
  nodes,
  edges,
  byId,
  focus,
  selected,
  onSelect,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  byId: ReadonlyMap<number, GraphNode>;
  focus: GraphFocus;
  selected: number;
  onSelect: (id: number) => void;
}) {
  return (
    <div className="dependency-graph__text">
      <ol
        className="dependency-graph__node-list"
        aria-label={focus === 'path' ? 'Узлы пути' : 'Узлы текущего вида'}
      >
        {nodes.map((node) => (
          <GraphNodeItem key={node.id} node={node} selected={selected} onSelect={onSelect} />
        ))}
      </ol>
      <EdgeList edges={edges} byId={byId} />
    </div>
  );
}

function EdgeList({ edges, byId }: { edges: GraphEdge[]; byId: ReadonlyMap<number, GraphNode> }) {
  if (!edges.length) {
    return null;
  }

  return (
    <ul className="dependency-graph__edge-list" aria-label="Связи текущего вида">
      {edges.map(([from, to]) => {
        const start = byId.get(from);
        const end = byId.get(to);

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
  );
}
