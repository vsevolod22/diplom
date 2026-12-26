import {
  publicOs,
  publicPackageName,
  publicPackageVersion,
  publicResultEcosystem,
  type PackageEcosystem,
} from './public-image-evidence.js';
import { PUBLIC_VULN_SOURCES } from './vuln-findings.js';

// The opt-in diagnostic emits aggregate counters only. All labels are fixed:
// never use package names, paths, provider keys or scanner strings as labels.
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
type Count = (label: string) => void;

function counter() {
  const counts: Record<string, number> = {};
  const add: Count = (label) => {
    counts[label] = (counts[label] ?? 0) + 1;
  };

  return { counts, add };
}

function inspectQualifiers(params: URLSearchParams, os: ReturnType<typeof publicOs>, add: Count) {
  if ([...params].length !== 2) {
    add('QUALIFIER_COUNT');
  }

  for (const key of params.keys()) {
    switch (key) {
      case 'arch':
        add('QUALIFIER_ARCH');
        break;
      case 'distro':
        add('QUALIFIER_DISTRO');
        break;
      case 'epoch':
        add('QUALIFIER_EPOCH');
        break;
      default:
        add('QUALIFIER_OTHER');
    }
  }

  if (!['amd64', 'all'].includes(params.get('arch') ?? '')) {
    add('ARCH_MISMATCH');
  }

  if (![os?.version, `${os?.name}-${os?.version}`].includes(params.get('distro') ?? '')) {
    add('DISTRO_MISMATCH');
  }

  if (params.has('epoch')) {
    add(/^[0-9]+$/.test(params.get('epoch') ?? '') ? 'EPOCH_NUMERIC' : 'EPOCH_INVALID');
  }
}

function inspectComponent(item: unknown, os: ReturnType<typeof publicOs>, add: Count) {
  if (!object(item)) {
    return add('COMPONENT_NOT_OBJECT');
  }

  if (item.type === 'operating-system') {
    return;
  }

  if (item.type !== 'library') {
    add('COMPONENT_TYPE');
  }

  if (!publicPackageVersion(item.version)) {
    add('VERSION_GRAMMAR');
  }

  if (typeof item.purl !== 'string') {
    return add('PURL_MISSING');
  }

  const match = /^pkg:([a-z]+)\/([^?#]+)@([^/?#]+)(?:\?([^#]+))?$/.exec(item.purl);

  if (!match) {
    return add('PURL_SHAPE');
  }

  if (match[1] !== 'deb') {
    return add('NON_DEB_COMPONENT');
  }

  const path = decodeURIComponent(match[2]);
  const version = decodeURIComponent(match[3]);

  if (version !== item.version) {
    add('PURL_VERSION_MISMATCH');
  }

  const qualifiers = new URLSearchParams(match[4] ?? '');
  const epoch = qualifiers.get('epoch');

  if (epoch && `${epoch}:${version}` === item.version) {
    add('PURL_EPOCH_VERSION_MATCH');
  }

  if (path !== `${os?.name}/${item.name}`) {
    add('PURL_NAME_MISMATCH');
  }

  if (!publicPackageName(item.name, 'deb')) {
    add('NAME_GRAMMAR');
  }

  inspectQualifiers(qualifiers, os, add);
}

export function inspectDebianComponents(value: unknown) {
  const components = array(value);
  const osItems = components.filter(
    (item): item is Record<string, unknown> => object(item) && item.type === 'operating-system',
  );
  const os =
    osItems.length === 1 ? publicOs({ Family: osItems[0].name, Name: osItems[0].version }) : undefined;
  const { counts, add } = counter();

  for (const item of components) {
    inspectComponent(item, os, add);
  }

  return { components: components.length, osComponents: osItems.length, osSupported: !!os, issues: counts };
}

function inspectPackage(pkg: unknown, ecosystem: PackageEcosystem, add: Count) {
  if (!object(pkg)) {
    return add('PACKAGE_NOT_OBJECT');
  }

  if (!publicPackageName(pkg.Name, ecosystem)) {
    add('NAME_GRAMMAR');
  }

  if (!publicPackageVersion(pkg.Version)) {
    add('VERSION_GRAMMAR');
  }

  if (pkg.Epoch !== undefined) {
    add(
      typeof pkg.Epoch === 'number' && Number.isSafeInteger(pkg.Epoch)
        ? 'PACKAGE_EPOCH_INTEGER'
        : 'PACKAGE_EPOCH_OTHER',
    );
  }

  if (pkg.Release !== undefined) {
    add(
      typeof pkg.Release === 'string' && pkg.Release.length > 0
        ? 'PACKAGE_RELEASE_STRING'
        : 'PACKAGE_RELEASE_OTHER',
    );
  }
}

function inspectInventory(vuln: Record<string, unknown>, inventory: unknown[], add: Count) {
  const sameName = (pkg: unknown): pkg is Record<string, unknown> => object(pkg) && pkg.Name === vuln.PkgName;

  if (inventory.some((pkg) => sameName(pkg) && pkg.Version === vuln.InstalledVersion)) {
    return;
  }

  add('EXACT_INVENTORY_MISMATCH');

  if (
    inventory.some(
      (pkg) =>
        sameName(pkg) &&
        Number.isSafeInteger(pkg.Epoch) &&
        (pkg.Epoch as number) > 0 &&
        `${pkg.Epoch}:${pkg.Version}` === vuln.InstalledVersion,
    )
  ) {
    add('EPOCH_INVENTORY_MATCH');
  }

  // The diagnostic counts malformed versions too. Production normalization
  // applies a stricter grammar after this observational pass.
  const canonicalMatch = inventory.some((pkg) => {
    if (!sameName(pkg)) {
      return false;
    }

    const epoch = typeof pkg.Epoch === 'number' && pkg.Epoch > 0 ? `${pkg.Epoch}:` : '';
    const release = typeof pkg.Release === 'string' && pkg.Release ? `-${pkg.Release}` : '';

    return `${epoch}${pkg.Version}${release}` === vuln.InstalledVersion;
  });

  if (canonicalMatch) {
    add('CANONICAL_DEBIAN_INVENTORY_MATCH');
  }
}

function inspectFinding(vuln: unknown, inventory: unknown[], ecosystem: PackageEcosystem, add: Count) {
  if (!object(vuln)) {
    return add('VULN_NOT_OBJECT');
  }

  const id = String(vuln.VulnerabilityID);

  if (!/^CVE-[0-9]{4}-[0-9]{4,12}$/.test(id)) {
    add('NON_CVE_ID');
    add(
      /^TEMP-[0-9]{7}-[A-F0-9]{6}$/.test(id)
        ? 'DEBIAN_TEMP_ID'
        : /^GHSA-[a-z0-9-]+$/.test(id)
          ? 'GHSA_ID'
          : 'OTHER_ID',
    );
  }

  if (!publicPackageName(vuln.PkgName, ecosystem)) {
    add('VULN_NAME_GRAMMAR');
  }

  if (!publicPackageVersion(vuln.InstalledVersion)) {
    add('VULN_VERSION_GRAMMAR');
  }

  if (vuln.PkgPath !== undefined) {
    add(
      typeof vuln.PkgPath === 'string' && vuln.PkgPath.length === 0 ? 'PKG_PATH_EMPTY' : 'PKG_PATH_PRESENT',
    );
  }

  if (vuln.SeveritySource != null && !PUBLIC_VULN_SOURCES.includes(String(vuln.SeveritySource))) {
    add('SEVERITY_SOURCE_UNKNOWN');
  }

  if (object(vuln.VendorSeverity)) {
    for (const [source, level] of Object.entries(vuln.VendorSeverity)) {
      if (!PUBLIC_VULN_SOURCES.includes(source)) {
        add('VENDOR_SOURCE_UNKNOWN');
      }

      if (!Number.isInteger(level) || (level as number) < 0 || (level as number) > 4) {
        add('VENDOR_LEVEL_INVALID');
      }
    }
  }

  inspectInventory(vuln, inventory, add);
}

export function inspectDebianResults(value: unknown, family?: string) {
  const results = array(value);
  const { counts, add } = counter();
  let packages = 0;
  let vulnerabilities = 0;

  for (const result of results) {
    if (!object(result)) {
      add('RESULT_NOT_OBJECT');
      continue;
    }

    let ecosystem;
    try {
      ecosystem = publicResultEcosystem(result, family);
    } catch {
      add('RESULT_TYPE_UNSUPPORTED');
      continue;
    }

    add(ecosystem === 'deb' ? 'DEB_RESULT' : 'NON_DEB_RESULT');
    const inventory = array(result.Packages);
    packages += inventory.length;
    for (const pkg of inventory) {
      inspectPackage(pkg, ecosystem, add);
    }
    for (const vuln of array(result.Vulnerabilities)) {
      vulnerabilities++;
      inspectFinding(vuln, inventory, ecosystem, add);
    }
  }

  return { results: results.length, packages, vulnerabilities, issues: counts };
}
