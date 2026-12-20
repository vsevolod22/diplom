import {
  MAX_DEPENDENCY_COMPONENTS,
  MAX_DEPENDENCY_EDGES,
  type ScanDependencies,
} from '@/shared/api/scans/scanDependencies';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

export const IMAGE_NODE = -1;
export const OS_NODE = -2;
const MAX_DEPTH = 24;

export type AvailableGraph = Extract<ScanDependencies, { outcome: 'available' }>;
export type ComponentIdentity = AvailableGraph['components'][number];
type GraphProblem = Extract<ScanDependencies, { outcome: 'unavailable' }>['reason'] | 'mismatch' | 'invalid';
type SearchTree = { parent: ReadonlyMap<number, number>; depthLimited: boolean };
type PathResult = number[] | 'limit' | 'unrooted';
export type PreparedGraph = {
  data: AvailableGraph;
  targets: ReadonlyMap<string, number | null>;
  adjacent: ReadonlyMap<number, readonly number[]>;
  tree: SearchTree;
};

export const componentKey = ({ ecosystem, name, version }: ComponentIdentity) =>
  JSON.stringify([ecosystem, name, version]);

export function prepareDependencyGraph(
  data: ScanDependencies,
  status: ScanStatus,
): PreparedGraph | GraphProblem | 'limit' {
  if (data.scanId !== status.scanId) {
    return 'mismatch';
  }

  if (data.outcome === 'unavailable') {
    return data.reason;
  }

  if (
    !status.digest ||
    !status.platform ||
    data.platform !== status.platform ||
    data.image !== status.imageReference ||
    !data.image.endsWith(`@${status.digest}`)
  ) {
    return 'mismatch';
  }

  const {
    components,
    dependencyGraph: { version, edges },
  } = data;

  if (version !== 1) {
    return 'invalid';
  }

  if (components.length > MAX_DEPENDENCY_COMPONENTS || edges.length > MAX_DEPENDENCY_EDGES) {
    return 'limit';
  }

  const adjacent = new Map<number, number[]>();
  const validNode = (index: number) =>
    Number.isInteger(index) && !Object.is(index, -0) && index >= OS_NODE && index < components.length;
  for (const [from, to] of edges) {
    if (!validNode(from) || !validNode(to)) {
      return 'invalid';
    }

    const outgoing = adjacent.get(from);

    if (outgoing) {
      outgoing.push(to);
    } else {
      adjacent.set(from, [to]);
    }
  }
  // Break equal-length ties by node index, independent of edge order.
  for (const outgoing of adjacent.values()) {
    outgoing.sort((a, b) => a - b);
  }

  const targets = new Map<string, number | null>();
  components.forEach((component, index) => {
    const key = componentKey(component);
    targets.set(key, targets.has(key) ? null : index);
  });

  return { data, targets, adjacent, tree: searchTree(adjacent) };
}

export function findDependencyPath(
  graph: PreparedGraph,
  target: ComponentIdentity,
): PathResult | 'missing' | 'ambiguous' {
  const index = graph.targets.get(componentKey(target));

  if (index === undefined) {
    return 'missing';
  }

  if (index === null) {
    return 'ambiguous';
  }

  return pathTo(graph.tree, index);
}

export function findDependencyDetour(
  graph: PreparedGraph,
  chain: readonly number[],
  excluded: number,
): PathResult | null {
  const position = chain.indexOf(excluded);

  if (chain[0] !== IMAGE_NODE || position <= 0 || position === chain.length - 1) {
    return null;
  }

  return pathTo(searchTree(graph.adjacent, excluded), chain[chain.length - 1]);
}

// Both searches start at the image. Even the OS is reachable only through explicit edges.
function searchTree(adjacent: PreparedGraph['adjacent'], excluded?: number): SearchTree {
  const parent = new Map<number, number>([[IMAGE_NODE, IMAGE_NODE]]);
  const queue = [{ node: IMAGE_NODE, depth: 0 }];
  let depthLimited = false;
  for (let index = 0; index < queue.length; index++) {
    const { node, depth } = queue[index];
    for (const next of adjacent.get(node) ?? []) {
      if (next === excluded || parent.has(next)) {
        continue;
      }

      if (depth === MAX_DEPTH) {
        // BFS has already discovered every node within the depth bound.
        depthLimited = true;
        continue;
      }

      parent.set(next, node);
      queue.push({ node: next, depth: depth + 1 });
    }
  }

  return { parent, depthLimited };
}

function pathTo({ parent, depthLimited }: SearchTree, index: number): PathResult {
  const path = [index];
  let node = index;
  while (node !== IMAGE_NODE) {
    const previous = parent.get(node);

    if (previous === undefined) {
      return depthLimited ? 'limit' : 'unrooted';
    }

    path.push(previous);
    node = previous;
  }

  return path.reverse();
}
