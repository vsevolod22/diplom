import assert from 'node:assert/strict';
import test from 'node:test';
import { isSbomDependencyGraph } from './sbom-dependency-graph.js';

const graph = (
  edges: unknown = [
    [-2, 0],
    [-1, -2],
  ],
): unknown => ({ version: 1, edges });

test('graph validator accepts canonically sorted wire pairs, including package cycles', () => {
  assert.equal(
    isSbomDependencyGraph(
      graph([
        [-2, 0],
        [-1, -2],
        [-1, 10],
        [0, 2],
        [2, 0],
      ]),
      11,
    ),
    true,
  );
  assert.equal(isSbomDependencyGraph(graph([[-1, 999]]), 1000), true);
  assert.equal(isSbomDependencyGraph(graph([[-1, -2]]), 0), true);
  // Only use targets at least 5 for this dense graph, to avoid self edges.
  const dense = Array.from({ length: 4097 }, (_, i) => [Math.floor(i / 995) - 2, (i % 995) + 5]);
  assert.equal(isSbomDependencyGraph(graph(dense.slice(0, 4096)), 1000), true);
  assert.equal(isSbomDependencyGraph(graph(dense), 1000), false);
  const sources = Array.from({ length: 1002 }, (_, i) => [i - 2, i < 2 ? 0 : -2]);
  assert.equal(isSbomDependencyGraph(graph(sources.slice(0, 1001)), 1000), true);
  assert.equal(isSbomDependencyGraph(graph(sources), 1000), false);
});

test('graph validator rejects invalid bounds, tuple shapes, directions and numeric order', () => {
  for (const count of [-1, 1.1, NaN, Infinity, 1001]) {
    assert.equal(isSbomDependencyGraph(graph(), count), false);
  }
  const sparsePair = [-1];
  sparsePair.length = 2;
  for (const edges of [
    null,
    [],
    [[-1, -2, 0]],
    [[-1]],
    [[-1, '0']],
    [[-1, 0.5]],
    [[-1, Infinity]],
    [[-1, -0]],
    [[-3, 0]],
    [[-1, 11]],
    [
      [-1, 0],
      [-1, 0],
    ],
    [
      [-1, 10],
      [-1, 2],
    ],
    [
      [0, 1],
      [-1, 0],
    ],
    [[0, -1]],
    [[1, 1]],
    Array(1),
    [sparsePair],
    Array(4097),
  ]) {
    assert.equal(isSbomDependencyGraph(graph(edges), 11), false);
  }
});

test('graph validator requires exactly enumerable own data fields on plain wire objects and arrays', () => {
  const edges = [[-1, 0]];
  const getter = () => assert.fail('Graph validation must not execute accessors');
  const valid = { version: 1, edges };
  for (const value of [
    null,
    [],
    { version: 2, edges },
    { version: 1 },
    { ...valid, raw: '/private' },
    { ...valid, [Symbol('hidden')]: true },
    Object.defineProperty({ ...valid }, 'hidden', { value: true }),
    Object.defineProperty({ edges }, 'version', { value: 1 }),
    {
      get version() {
        return getter();
      },
      edges,
    },
    Object.create({ version: 1, edges }),
    new (class {
      version = 1;
      edges = [[-1, 0]];
    })(),
    graph(Object.assign([[-1, 0]], { raw: true })),
    graph(Object.setPrototypeOf([[-1, 0]], null)),
    graph([Object.defineProperty([-1, 0], '1', { get: getter })]),
    graph([Object.defineProperty([-1, 0], '0', { enumerable: false })]),
    graph(Object.defineProperty([[-1, 0]], '0', { get: getter })),
    graph([Object.assign([-1, 0], { raw: true })]),
  ]) {
    assert.equal(isSbomDependencyGraph(value, 1), false);
  }
});
