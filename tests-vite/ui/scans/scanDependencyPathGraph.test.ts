import { describe, expect, it } from 'vitest';
import {
  findDependencyDetour,
  findDependencyPath,
  IMAGE_NODE,
  OS_NODE,
  prepareDependencyGraph,
  type AvailableGraph,
} from '@/features/scans/report/model/scanDependencyPathGraph';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';

const status = compareDemoStatus(compareDemoIds.a);
const target = { ecosystem: 'npm', name: 'target', version: '1.0.0' } as const;

function prepare(components: AvailableGraph['components'], edges: [number, number][]) {
  const { imageReference } = status;

  if (!imageReference) {
    throw new Error('Expected a pinned image in the fixture');
  }

  const graph = prepareDependencyGraph(
    {
      outcome: 'available',
      scanId: status.scanId,
      platform: 'linux/amd64',
      image: imageReference,
      os: { name: 'debian', version: '12' },
      components,
      dependencyGraph: { version: 1, edges },
    },
    status,
  );

  if (typeof graph === 'string') {
    throw new Error(graph);
  }

  return graph;
}

function confirmedPath(graph: ReturnType<typeof prepare>) {
  const path = findDependencyPath(graph, target);

  if (!Array.isArray(path)) {
    throw new Error(path);
  }

  return path;
}

describe('findDependencyDetour', () => {
  it('only accepts intermediate nodes of the original path and leaves that path intact', () => {
    const graph = prepare(
      [target, { ...target, name: 'alternate' }],
      [
        [IMAGE_NODE, OS_NODE],
        [OS_NODE, 0],
        [IMAGE_NODE, 1],
        [1, 0],
      ],
    );
    const original = confirmedPath(graph);
    expect(original).toEqual([IMAGE_NODE, OS_NODE, 0]);
    expect(findDependencyDetour(graph, original, IMAGE_NODE)).toBeNull();
    expect(findDependencyDetour(graph, original, 0)).toBeNull();
    expect(findDependencyDetour(graph, original, 1)).toBeNull();
    expect(findDependencyDetour(graph, original, OS_NODE)).toEqual([IMAGE_NODE, 1, 0]);
    expect(confirmedPath(graph)).toEqual(original);
    expect(original).toEqual([IMAGE_NODE, OS_NODE, 0]);
  });

  it('only reports a depth limit if a new, non-excluded node remains beyond the boundary', () => {
    const components = Array.from({ length: 27 }, (_, i) =>
      i === 1 ? target : { ...target, name: `p-${i}` },
    );
    const edges: [number, number][] = [
      [IMAGE_NODE, 0],
      [0, 1],
      [IMAGE_NODE, 2],
      ...Array.from({ length: 23 }, (_, i): [number, number] => [i + 2, i + 3]),
      [25, 0],
      [25, 2],
    ];
    const exhausted = prepare(components, edges);
    expect(findDependencyDetour(exhausted, confirmedPath(exhausted), 0)).toBe('unrooted');

    const cutOff = prepare(components, [...edges, [25, 26], [26, 1]]);
    expect(findDependencyDetour(cutOff, confirmedPath(cutOff), 0)).toBe('limit');

    const found = prepare(components, [...edges, [25, 26], [2, 1]]);
    expect(findDependencyDetour(found, confirmedPath(found), 0)).toEqual([IMAGE_NODE, 2, 1]);
  });
});
