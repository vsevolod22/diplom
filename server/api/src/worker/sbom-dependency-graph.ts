export type SbomDependencyGraph = { version: 1; edges: [number, number][] };

export const MAX_SBOM_DEPENDENCY_EDGES = 4096;
export const MAX_SBOM_DEPENDENCY_ROWS = 1001;

function wireField(value: object, key: string): unknown {
  const field = Object.getOwnPropertyDescriptor(value, key);

  return field?.enumerable && 'value' in field ? field.value : undefined;
}

function plainArray(value: unknown, min: number, max: number): value is unknown[] {
  return (
    Array.isArray(value) &&
    Object.getPrototypeOf(value) === Array.prototype &&
    value.length >= min &&
    value.length <= max &&
    Reflect.ownKeys(value).length === value.length + 1
  );
}

/** Indices refer to the validated OS (-2), pinned image (-1), or the unchanged package order. */
export function isSbomDependencyGraph(value: unknown, componentCount: number): value is SbomDependencyGraph {
  if (
    !Number.isSafeInteger(componentCount) ||
    componentCount < 0 ||
    componentCount >= MAX_SBOM_DEPENDENCY_ROWS ||
    !value ||
    typeof value !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
    Reflect.ownKeys(value).length !== 2 ||
    wireField(value, 'version') !== 1
  ) {
    return false;
  }

  const edges = wireField(value, 'edges');

  if (!plainArray(edges, 1, MAX_SBOM_DEPENDENCY_EDGES)) {
    return false;
  }

  const isIndex = (index: unknown): index is number =>
    typeof index === 'number' &&
    Number.isSafeInteger(index) &&
    !Object.is(index, -0) &&
    index >= -2 &&
    index < componentCount;
  let previousFrom = -3,
    previousTo = -3,
    sourceCount = 0;
  for (let i = 0; i < edges.length; i++) {
    const pair = wireField(edges, String(i));

    if (!plainArray(pair, 2, 2)) {
      return false;
    }

    const from = wireField(pair, '0'),
      to = wireField(pair, '1');

    if (
      !isIndex(from) ||
      !isIndex(to) ||
      from === to ||
      to === -1 ||
      from < previousFrom ||
      (from === previousFrom && to <= previousTo)
    ) {
      return false;
    }

    if (from !== previousFrom && ++sourceCount > MAX_SBOM_DEPENDENCY_ROWS) {
      return false;
    }

    previousFrom = from;
    previousTo = to;
  }

  return true;
}
