import { validateArchiveSbom, type ArchiveBinding } from '../oci/archive-identity.js';
import { isPublicReceipt } from '../oci/public-image-policy.js';
import {
  PUBLIC_ECOSYSTEMS,
  PUBLIC_OS_ECOSYSTEMS,
  publicOs,
  publicPackageName,
  publicPackageVersion,
  publicDebianVersion,
  type PackageEcosystem,
} from './public-image-evidence.js';
import {
  isSbomDependencyGraph,
  MAX_SBOM_DEPENDENCY_EDGES,
  MAX_SBOM_DEPENDENCY_ROWS,
  type SbomDependencyGraph,
} from './sbom-dependency-graph.js';

// Allowlist for a future SBOM stage: no raw Trivy JSON, URLs, paths or properties cross into results.
export type SbomComponent = { ecosystem: PackageEcosystem; name: string; version: string };
export type ImageSbom = {
  image: string;
  platform: 'linux/amd64';
  os: { name: string; version: string };
  components: SbomComponent[];
  dependencyGraph?: SbomDependencyGraph;
};

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const identifier = (value: unknown, max: number): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= max &&
  /^[A-Za-z0-9@][A-Za-z0-9@._+/-]*$/.test(value);

type Bom = Record<string, unknown> & {
  metadata: { component: Record<string, unknown> };
  components: unknown[];
};
type PackageIdentity = { ecosystem: PackageEcosystem; distro?: string; name?: string };
type DependencyRefs = Map<string, number>;
type PublicOS = ReturnType<typeof publicOs>;

function decodePackage(match: RegExpExecArray, message: string) {
  try {
    return { path: decodeURIComponent(match[2]), version: decodeURIComponent(match[3]) };
  } catch {
    throw new Error(message);
  }
}

function publicQualifiers(
  query: string | undefined,
  kind: PackageEcosystem,
  encodedVersion: string,
  version: string,
) {
  const qualifiers = new Map<string, string>();
  for (const part of query?.split('&') ?? []) {
    const pair = /^([a-z_]+)=([A-Za-z0-9._+-]+)$/.exec(part);

    if (!pair || qualifiers.has(pair[1])) {
      throw new Error('Invalid SBOM qualifiers');
    }

    qualifiers.set(pair[1], pair[2]);
  }
  const epoch = qualifiers.get('epoch');

  if (epoch !== undefined && (kind !== 'deb' || !/^[1-9][0-9]{0,9}$/.test(epoch))) {
    throw new Error('Invalid SBOM epoch');
  }

  const identityVersion =
    epoch === undefined ? encodedVersion : publicDebianVersion(encodedVersion, Number(epoch));

  if (identityVersion !== version) {
    throw new Error('Mismatched public SBOM identity');
  }

  return { qualifiers, epoch };
}

function publicPackageIdentity(
  purl: string,
  name: string,
  version: string,
  os: PublicOS,
  group?: unknown,
): PackageIdentity {
  const match = /^pkg:([a-z]+)\/([^?#]+)@([^/?#]+)(?:\?([^#]+))?$/.exec(purl);

  if (!match || !os) {
    throw new Error('Invalid public SBOM identity');
  }

  const ecosystem = match[1] === 'golang' ? 'gomod' : match[1];
  const kind = PUBLIC_ECOSYSTEMS.find((candidate) => candidate === ecosystem);

  if (!kind) {
    throw new Error('Unsupported SBOM ecosystem');
  }

  const { path, version: encodedVersion } = decodePackage(match, 'Invalid SBOM encoding');
  const osPackage = ['apk', 'deb', 'rpm'].includes(kind);
  const slash = path.indexOf('/');
  const namespace = path.slice(0, slash),
    packageName = path.slice(slash + 1);
  const normalizedName = kind === 'maven' ? path.replace('/', ':') : osPackage ? packageName : path;
  const displayName =
    typeof group === 'string' && ['maven', 'npm', 'composer'].includes(kind)
      ? `${group}${kind === 'maven' ? ':' : '/'}${name}`
      : name;

  if (
    normalizedName !== displayName ||
    !publicPackageName(displayName, kind) ||
    !publicPackageVersion(version)
  ) {
    throw new Error('Mismatched public SBOM identity');
  }

  const { qualifiers, epoch } = publicQualifiers(match[4], kind, encodedVersion, version);

  if (osPackage) {
    const architectures = kind === 'deb' ? ['amd64', 'all'] : ['x86_64', 'noarch'];

    if (
      PUBLIC_OS_ECOSYSTEMS[os.name] !== kind ||
      namespace !== os.name ||
      slash < 1 ||
      qualifiers.size !== (epoch === undefined ? 2 : 3) ||
      !architectures.includes(qualifiers.get('arch') ?? '') ||
      ![os.version, `${os.name}-${os.version}`].includes(qualifiers.get('distro') ?? '')
    ) {
      throw new Error('Unbound public SBOM OS package');
    }

    return { ecosystem: kind, distro: os.version };
  }

  // Other qualifiers (download URLs, paths, custom fields) are not supported evidence.
  if (qualifiers.size) {
    throw new Error('Unsupported SBOM qualifiers');
  }

  return { ecosystem: kind, name: displayName };
}

function packageIdentity(
  purl: string,
  name: string,
  version: string,
): { ecosystem: 'apk' | 'npm'; distro?: string } {
  // Compare the identity encoded in the purl rather than trusting unrelated display fields.
  const match = /^pkg:(apk|npm)\/([^?#]+)@([^/?#]+)(?:\?([^#]+))?$/.exec(purl);

  if (!match) {
    throw new Error('Invalid SBOM package identity');
  }

  const { path, version: purlVersion } = decodePackage(match, 'Invalid SBOM package encoding');

  if (
    purlVersion !== version ||
    (match[1] === 'apk' ? path !== `alpine/${name}` : path !== name) ||
    !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._+-]*$/.test(name)
  ) {
    throw new Error('Mismatched SBOM package identity');
  }

  const qualifiers = match[4];

  if (!qualifiers) {
    if (match[1] === 'apk') {
      throw new Error('Unbound SBOM package identity');
    }

    return { ecosystem: 'npm' };
  }

  // Actual Alpine Trivy output includes these two qualifiers. Bind them to the
  // selected architecture and the OS component, rejecting arbitrary metadata.
  const q = /^(?:arch=x86_64&distro=|distro=)([0-9]+(?:\.[0-9]+){2})(?:&arch=x86_64)?$/.exec(qualifiers);

  if (match[1] !== 'apk' || !q || !qualifiers.includes('arch=x86_64') || qualifiers.split('&').length !== 2) {
    throw new Error('Invalid SBOM package qualifiers');
  }

  return { ecosystem: 'apk', distro: q[1] };
}

function registerDependencyRef(
  refs: DependencyRefs,
  component: Record<string, unknown>,
  index: number,
): DependencyRefs | undefined {
  if (!Object.hasOwn(component, 'bom-ref')) {
    return refs;
  }

  const ref = component['bom-ref'];

  if (typeof ref !== 'string' || !ref.trim() || refs.has(ref)) {
    return undefined;
  }

  refs.set(ref, index);

  return refs;
}

// Include arrays and nested data properties without invoking accessors or following cycles.
function* nestedObjects(bom: Record<string, unknown>) {
  const pending: object[] = [bom];
  const visited = new WeakSet<object>();
  while (pending.length) {
    const node = pending.pop()!;

    if (visited.has(node)) {
      continue;
    }

    visited.add(node);
    yield node;

    for (const field of Object.values(Object.getOwnPropertyDescriptors(node))) {
      if ('value' in field && field.value && typeof field.value === 'object') {
        pending.push(field.value);
      }
    }
  }
}

function hasAmbiguousRefs(bom: Record<string, unknown>, refs: DependencyRefs): boolean {
  // Nested nodes can invalidate a known reference but never provide an edge endpoint.
  const seen = new Set<string>();
  for (const node of nestedObjects(bom)) {
    const ref: unknown = Object.getOwnPropertyDescriptor(node, 'bom-ref')?.value;

    if (typeof ref !== 'string' || !refs.has(ref)) {
      continue;
    }

    if (seen.has(ref)) {
      return true;
    }

    seen.add(ref);
  }

  return false;
}

function appendDependencyTargets(
  row: Record<string, unknown>,
  from: number,
  refs: DependencyRefs,
  edges: SbomDependencyGraph['edges'],
): boolean {
  // CycloneDX can omit dependsOn for a leaf. Other fields are not edges.
  if (!Object.hasOwn(row, 'dependsOn')) {
    return true;
  }

  if (!Array.isArray(row.dependsOn) || row.dependsOn.length > MAX_SBOM_DEPENDENCY_EDGES - edges.length) {
    return false;
  }

  for (const ref of row.dependsOn) {
    const to = typeof ref === 'string' ? refs.get(ref) : undefined;

    if (to === undefined) {
      return false;
    }

    edges.push([from, to]);
  }

  return true;
}

function parseDependencyGraph(
  bom: Record<string, unknown>,
  refs: DependencyRefs,
  componentCount: number,
): SbomDependencyGraph | undefined {
  const rows = bom.dependencies;

  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_SBOM_DEPENDENCY_ROWS) {
    return undefined;
  }

  const sources = new Set<number>();
  const edges: SbomDependencyGraph['edges'] = [];
  for (const row of rows) {
    if (!object(row) || !Object.hasOwn(row, 'ref') || typeof row.ref !== 'string') {
      return undefined;
    }

    const from = refs.get(row.ref);

    if (from === undefined || sources.has(from)) {
      return undefined;
    }

    sources.add(from);

    if (!appendDependencyTargets(row, from, refs, edges)) {
      return undefined;
    }
  }
  edges.sort(([fromA, toA], [fromB, toB]) => fromA - fromB || toA - toB);
  const graph: SbomDependencyGraph = { version: 1, edges };

  return isSbomDependencyGraph(graph, componentCount) && !hasAmbiguousRefs(bom, refs) ? graph : undefined;
}

export class MissingPackageInventory extends Error {}

function assertBoundBom(
  value: unknown,
  image: string,
  platform: string,
  binding?: ArchiveBinding,
): asserts value is Bom {
  if (binding) {
    validateArchiveSbom(value, binding);

    if (
      image !== `${binding.receipt.registry}/${binding.receipt.repository}@${binding.receipt.digest}` ||
      platform !== binding.receipt.platform
    ) {
      throw new Error('Unbound archive SBOM');
    }
  }

  if (
    (!binding && !/^registry-1\.docker\.io\/library\/alpine@sha256:[a-f0-9]{64}$/.test(image)) ||
    platform !== 'linux/amd64' ||
    !object(value) ||
    value.bomFormat !== 'CycloneDX' ||
    value.specVersion !== '1.6' ||
    !object(value.metadata) ||
    !object(value.metadata.component) ||
    value.metadata.component.type !== 'container' ||
    value.metadata.component.name !== (binding?.archivePath ?? image) ||
    !Array.isArray(value.components) ||
    value.components.length > 1000
  ) {
    throw new Error('Invalid or unbound SBOM');
  }
}

// Actual CycloneDX OS components are not ordered ahead of libraries.
function findPublicOs(items: unknown[]): PublicOS {
  const osItems = items.filter((entry) => object(entry) && entry.type === 'operating-system');

  return osItems.length === 1 && object(osItems[0])
    ? publicOs({ Family: osItems[0].name, Name: osItems[0].version })
    : undefined;
}

function validOs(
  item: Record<string, unknown>,
  publicImage: boolean,
): item is Record<string, unknown> & ImageSbom['os'] {
  return publicImage
    ? !!publicOs({ Family: item.name, Name: item.version })
    : item.name === 'alpine' && identifier(item.version, 80);
}

function assertLibrary(
  item: Record<string, unknown>,
  publicImage: boolean,
): asserts item is Record<string, unknown> & { name: string; version: string; purl: string } {
  if (
    item.type !== 'library' ||
    (publicImage
      ? typeof item.name !== 'string' || !publicPackageVersion(item.version)
      : !identifier(item.name, 128) || !identifier(item.version, 80)) ||
    typeof item.purl !== 'string' ||
    item.purl.length > 512
  ) {
    throw new Error('Invalid SBOM package');
  }
}

function readLibrary(item: Record<string, unknown>, publicImage: boolean, publicOS: PublicOS) {
  assertLibrary(item, publicImage);
  const identity: PackageIdentity = publicImage
    ? publicPackageIdentity(item.purl, item.name, item.version, publicOS, item.group)
    : packageIdentity(item.purl, item.name, item.version);

  const component: SbomComponent = {
    ecosystem: identity.ecosystem,
    name: identity.name ?? item.name,
    version: item.version,
  };

  return { component, distro: identity.distro };
}

function collectInventory(value: Bom, publicImage: boolean) {
  let os: ImageSbom['os'] | undefined;
  const components: SbomComponent[] = [];
  const seen = new Set<string>();
  const distros: string[] = [];
  let refs = publicImage && Object.hasOwn(value, 'dependencies') ? new Map<string, number>() : undefined;

  refs = refs && registerDependencyRef(refs, value.metadata.component, -1);
  const publicOS = publicImage ? findPublicOs(value.components) : undefined;
  for (const item of value.components) {
    if (!object(item)) {
      throw new Error('Invalid SBOM component');
    }

    if (item.type === 'operating-system') {
      if (os || !validOs(item, publicImage)) {
        throw new Error('Invalid SBOM OS');
      }

      os = { name: item.name, version: item.version };
      refs = refs && registerDependencyRef(refs, item, -2);
      continue;
    }

    const { component, distro } = readLibrary(item, publicImage, publicOS);

    if (distro) {
      distros.push(distro);
    }

    const key = JSON.stringify(component);

    if (seen.has(key)) {
      // A single normalized row cannot represent two distinct raw dependency nodes.
      refs = undefined;
      continue;
    }

    refs = refs && registerDependencyRef(refs, item, components.length);
    seen.add(key);
    components.push(component);
  }

  if (!os || components.length === 0 || distros.some((distro) => distro !== os.version)) {
    throw new Error('No verified SBOM packages');
  }

  return { os, components, refs };
}

export function parseImageSbom(
  value: unknown,
  image: string,
  platform: string,
  binding?: ArchiveBinding,
): ImageSbom {
  const publicImage = !!binding && isPublicReceipt(binding.receipt);

  assertBoundBom(value, image, platform, binding);

  // A bound, empty CycloneDX document is not a scanner crash or evidence
  // that the image contains no software. Missing/malformed arrays still fail.
  if (publicImage && value.components.length === 0) {
    throw new MissingPackageInventory();
  }

  const { os, components, refs } = collectInventory(value, publicImage);
  const dependencyGraph = refs && parseDependencyGraph(value, refs, components.length);

  return { image, platform: 'linux/amd64', os, components, ...(dependencyGraph ? { dependencyGraph } : {}) };
}
