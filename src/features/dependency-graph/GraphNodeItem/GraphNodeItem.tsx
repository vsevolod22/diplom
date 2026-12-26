import type { GraphNode } from '../dependencyGraphModel';
import { nodeLabel } from '../nodeLabel';

export function GraphNodeItem({
  node,
  selected,
  onSelect,
}: {
  node: GraphNode;
  selected: number;
  onSelect: (id: number) => void;
}) {
  return (
    <li>
      <button type="button" aria-pressed={node.id === selected} onClick={() => onSelect(node.id)}>
        {nodeLabel(node)}
      </button>
    </li>
  );
}
