import { describe, expect, it } from 'vitest';
import { indexGraph, visibleGraph } from '@/features/dependency-graph/dependencyGraphModel';
import {
  IMAGE_NODE,
  prepareDependencyGraph,
  type AvailableGraph,
} from '@/features/scans/report/model/scanDependencyPathGraph';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';

const status = compareDemoStatus(compareDemoIds.a);
type Edges = AvailableGraph['dependencyGraph']['edges'];

function prepare(edges: Edges, count: number) {
  const data: AvailableGraph = {
    outcome: 'available',
    scanId: status.scanId,
    image: status.imageReference!,
    platform: 'linux/amd64',
    os: { name: 'debian', version: '12' },
    components: Array.from({ length: count }, (_, id) => ({
      ecosystem: 'npm',
      name: `pkg-${id}`,
      version: '1',
    })),
    dependencyGraph: { version: 1, edges },
  };
  const result = prepareDependencyGraph(data, status);

  if (typeof result === 'string') {
    throw new Error(result);
  }

  return result;
}

describe('visible dependency subgraph', () => {
  it('caps dense graphs and prioritizes actual discovery edges', () => {
    const edges: Edges = Array.from({ length: 950 }, (_, id) => [IMAGE_NODE, id]);
    for (let from = 0; from < 40; from++) {
      for (let to = 0; to < 40; to++) {
        if (from !== to) {
          edges.push([from, to]);
        }
      }
    }
    const graph = prepare(edges, 1000);
    const index = indexGraph(graph);
    const overview = visibleGraph(graph, index, IMAGE_NODE, 'overview');
    expect(overview.ids).toHaveLength(25);
    expect(overview.edges).toHaveLength(48);
    expect(overview.clipped).toBe(true);
    expect(overview.edges.filter(([from]) => from === IMAGE_NODE)).toHaveLength(24);
    expect(index.search.find(({ node }) => node.id === 999)?.text).toBe('pkg-999 npm / 1');
    expect(visibleGraph(graph, index, 999, 'neighbors')).toEqual({ ids: [999], edges: [], clipped: false });
  });

  it('preserves cycles and incoming/outgoing directions but never makes up an image path', () => {
    const graph = prepare(
      [
        [IMAGE_NODE, 0],
        [0, 1],
        [1, 0],
        [2, 3],
      ],
      4,
    );
    const index = indexGraph(graph);
    expect(visibleGraph(graph, index, 0, 'neighbors').edges).toEqual([
      [IMAGE_NODE, 0],
      [0, 1],
      [1, 0],
    ]);
    expect(visibleGraph(graph, index, 1, 'path')).toEqual({
      ids: [IMAGE_NODE, 0, 1],
      edges: [
        [IMAGE_NODE, 0],
        [0, 1],
      ],
    });
    expect(visibleGraph(graph, index, 3, 'path')).toEqual({ ids: [3], edges: [], pathProblem: 'unrooted' });
    expect(visibleGraph(graph, index, IMAGE_NODE, 'overview').edges).toContainEqual([2, 3]);
  });

  it('keeps the complete longest confirmed path and reports a depth bound beyond it', () => {
    const edges: Edges = Array.from({ length: 26 }, (_, id) => [id - 1, id]);
    const graph = prepare(edges, 26);
    const index = indexGraph(graph);
    const path = visibleGraph(graph, index, 23, 'path');
    expect(path.ids).toHaveLength(25);
    expect(path.edges).toHaveLength(24);
    expect(visibleGraph(graph, index, 24, 'path')).toEqual({ ids: [24], edges: [], pathProblem: 'limit' });
  });
});
