import { z } from 'zod';
import { pinnedPublicImage, reportEcosystem, reportOs } from './publicImageProfile';
import { assertPlainWire } from './vulnAdvisory';

export const MAX_DEPENDENCY_COMPONENTS = 1000;
export const MAX_DEPENDENCY_EDGES = 4096;

const scanId = z.string().min(1).max(64);
const nodeIndex = z
  .number()
  .int()
  .min(-2)
  .max(MAX_DEPENDENCY_COMPONENTS - 1);
const component = z.strictObject({
  ecosystem: reportEcosystem,
  name: z.string().min(1).max(128),
  version: z.string().min(1).max(80),
});
const response = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal('available'),
    scanId,
    image: pinnedPublicImage,
    platform: z.literal('linux/amd64'),
    os: reportOs,
    components: z.array(component).min(1).max(MAX_DEPENDENCY_COMPONENTS),
    dependencyGraph: z.strictObject({
      version: z.literal(1),
      edges: z
        .array(z.tuple([nodeIndex, nodeIndex]))
        .min(1)
        .max(MAX_DEPENDENCY_EDGES),
    }),
  }),
  z.strictObject({
    outcome: z.literal('unavailable'),
    scanId,
    reason: z.enum(['NO_GRAPH', 'SBOM_NOT_CHECKED']),
  }),
]);

export type ScanDependencies = z.infer<typeof response>;

export function parseScanDependencies(value: unknown, expectedScanId: string): ScanDependencies {
  assertPlainWire(value);
  const parsed = response.parse(value);

  if (parsed.scanId !== expectedScanId) {
    throw new Error('Graph does not match the requested scan');
  }

  if (parsed.outcome === 'unavailable') {
    return parsed;
  }

  const size = parsed.components.length;
  const distinct = new Set(
    parsed.components.map(({ ecosystem, name, version }) => JSON.stringify([ecosystem, name, version])),
  );

  if (distinct.size !== size) {
    throw new Error('Ambiguous dependency component identity');
  }

  let previous = -1;
  const columns = size + 2;
  for (const [from, to] of parsed.dependencyGraph.edges) {
    const index = (from + 2) * columns + to + 2;

    if (
      from >= size ||
      to >= size ||
      to === -1 ||
      from === to ||
      Object.is(from, -0) ||
      Object.is(to, -0) ||
      index <= previous
    ) {
      throw new Error('Invalid dependency graph edge');
    }

    previous = index;
  }

  return parsed;
}
