import {
  IMAGE_NODE,
  OS_NODE,
  type PreparedGraph,
} from '@/features/scans/report/model/scanDependencyPathGraph';

const MAX_VISIBLE_NODES = 25;
const MAX_VISIBLE_EDGES = 48;
export const MAX_SEARCH_RESULTS = 10;

export type GraphFocus = 'overview' | 'neighbors' | 'path';
export type GraphNode = { id: number; name: string; detail: string };
export type GraphEdge = readonly [from: number, to: number];
type VisibleGraph = {
  ids: number[];
  edges: GraphEdge[];
  clipped?: boolean;
  pathProblem?: 'limit' | 'unrooted';
};

export function indexGraph(graph: PreparedGraph) {
  const { components, image, os, dependencyGraph } = graph.data;
  const nodes: GraphNode[] = [
    { id: IMAGE_NODE, name: 'Образ', detail: image },
    { id: OS_NODE, name: 'ОС', detail: `${os.name} ${os.version}` },
    ...components.map(({ name, ecosystem, version }, id) => ({
      id,
      name,
      detail: `${ecosystem} / ${version}`,
    })),
  ];
  const incoming = new Map<number, number[]>();
  for (const [from, to] of dependencyGraph.edges) {
    const sources = incoming.get(to);

    if (sources) {
      sources.push(from);
    } else {
      incoming.set(to, [from]);
    }
  }

  return {
    incoming,
    nodes,
    byId: new Map(nodes.map((node) => [node.id, node])),
    search: nodes.map((node) => ({ node, text: `${node.name} ${node.detail}`.toLowerCase() })),
  };
}

export function visibleGraph(
  graph: PreparedGraph,
  index: ReturnType<typeof indexGraph>,
  selected: number,
  focus: GraphFocus,
): VisibleGraph {
  if (focus === 'overview') {
    return overview(graph);
  }

  if (focus === 'path') {
    return pathFromImage(graph, selected);
  }

  const incoming = index.incoming.get(selected) ?? [];
  const outgoing = graph.adjacent.get(selected) ?? [];
  const ids = new Set([selected]);
  const edges: GraphEdge[] = [];
  // Give both directions space, even when one side has hundreds of neighbors.
  for (let i = 0; i < Math.max(incoming.length, outgoing.length) && edges.length < MAX_VISIBLE_EDGES; i++) {
    const from = incoming[i];

    if (from !== undefined && (ids.has(from) || ids.size < MAX_VISIBLE_NODES)) {
      ids.add(from);
      edges.push([from, selected]);
    }

    const to = outgoing[i];

    if (
      to !== undefined &&
      edges.length < MAX_VISIBLE_EDGES &&
      (ids.has(to) || ids.size < MAX_VISIBLE_NODES)
    ) {
      ids.add(to);
      edges.push([selected, to]);
    }
  }

  return { ids: [...ids], edges, clipped: edges.length < incoming.length + outgoing.length };
}

function overview({ adjacent, data }: PreparedGraph): VisibleGraph {
  const ids = new Set([IMAGE_NODE]);
  const discoveredFrom = new Map<number, number>();
  // A Set iterates newly inserted entries too, giving a bounded breadth-first traversal.
  for (const from of ids) {
    if (ids.size === MAX_VISIBLE_NODES) {
      break;
    }

    for (const to of adjacent.get(from) ?? []) {
      if (ids.has(to)) {
        continue;
      }

      ids.add(to);
      discoveredFrom.set(to, from);

      if (ids.size === MAX_VISIBLE_NODES) {
        break;
      }
    }
  }

  const allEdges = data.dependencyGraph.edges;
  // Keep SBOM edges outside the image's connected region discoverable as well.
  for (const [from, to] of allEdges) {
    const extra = Number(!ids.has(from)) + Number(!ids.has(to));

    if (ids.size + extra > MAX_VISIBLE_NODES) {
      continue;
    }

    ids.add(from);
    ids.add(to);

    if (ids.size === MAX_VISIBLE_NODES) {
      break;
    }
  }
  const edges: GraphEdge[] = Array.from(discoveredFrom, ([to, from]) => [from, to]);
  for (const [from, to] of allEdges) {
    if (edges.length === MAX_VISIBLE_EDGES) {
      break;
    }

    if (ids.has(from) && ids.has(to) && discoveredFrom.get(to) !== from) {
      edges.push([from, to]);
    }
  }

  return {
    ids: [...ids],
    edges,
    clipped: ids.size < data.components.length + 2 || edges.length < allEdges.length,
  };
}

function pathFromImage({ tree }: PreparedGraph, selected: number): VisibleGraph {
  const ids = [selected];
  const edges: GraphEdge[] = [];
  let node = selected;
  // Reuse the report's bounded shortest-path tree, including its direction and tie-breaking.
  while (node !== IMAGE_NODE && ids.length < MAX_VISIBLE_NODES) {
    const parent = tree.parent.get(node);

    if (parent === undefined) {
      return { ids: [selected], edges: [], pathProblem: tree.depthLimited ? 'limit' : 'unrooted' };
    }

    ids.push(parent);
    edges.push([parent, node]);
    node = parent;
  }

  if (node !== IMAGE_NODE) {
    return { ids: [selected], edges: [], pathProblem: 'limit' };
  }

  return { ids: ids.reverse(), edges: edges.reverse() };
}
