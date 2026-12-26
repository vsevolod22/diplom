import { createHash } from 'node:crypto';
import type { PackageEcosystem } from './public-image-evidence.js';

type VulnLocation = {
  ecosystem: PackageEcosystem;
  provenanceRef: string;
  cveId: string;
  packageName: string;
  installedVersion: string;
};

const apkNamePattern = /^[a-z0-9][a-z0-9._+-]{0,127}$/;
const npmNamePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)$/;

export function legacyPackageName(name: unknown, ecosystem: PackageEcosystem): name is string {
  if (ecosystem !== 'apk' && ecosystem !== 'npm') {
    return false;
  }

  return (
    typeof name === 'string' &&
    name.length <= 128 &&
    (ecosystem === 'apk' ? apkNamePattern : npmNamePattern).test(name)
  );
}

// Only bound archives include the image in this persisted key. Neither the
// chosen severity nor later changes to optional advisory text affect identity.
export function vulnLocationKey(
  location: VulnLocation,
  archive?: { image: string; platform: string },
): string {
  return JSON.stringify([
    ...(archive ? [archive.image, archive.platform, 'vuln'] : []),
    location.ecosystem,
    location.provenanceRef,
    location.cveId,
    location.packageName,
    location.installedVersion,
  ]);
}

export const vulnFindingId = (key: string) => `vuln-${createHash('sha256').update(key).digest('hex')}`;
