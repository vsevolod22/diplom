import { isAbsolute } from 'node:path';
import type { BundlePreflightOptions } from './vuln-db-bundle.js';
import { readDbTrustPublicKey, type DbTrustAnchor } from './vuln-db-trust.js';

type Release = { directory: string; manifest: string; artifact: string };

// Workers check the switch at startup. The API checks it per request, after
// replaying any committed receipt and before starting expensive verification.
export function configuredDbRelease(caller: 'api' | 'worker'): Release | undefined {
  const directory = process.env.SCAN_VULN_RELEASE_DIR;
  const manifest = process.env.SCAN_VULN_MANIFEST_DIGEST;
  const artifact = process.env.SCAN_VULN_ARTIFACT_SHA256;

  if (
    (caller === 'worker' && process.env.SCAN_VULN_ENABLED !== 'true') ||
    !directory ||
    !isAbsolute(directory) ||
    !manifest ||
    !/^sha256:[a-f0-9]{64}$/.test(manifest) ||
    !artifact ||
    !/^[a-f0-9]{64}$/.test(artifact)
  ) {
    return undefined;
  }

  return { directory, manifest, artifact };
}

// Each composition selects its own anchor. Never take a key path from the release.
export function dbReleaseTrust(
  release: Release,
  anchor: DbTrustAnchor,
): Omit<BundlePreflightOptions, 'directory' | 'now' | 'policy'> {
  return {
    trustedPublicKeyPem: readDbTrustPublicKey(anchor),
    expectedSigner: 'local-db-operator-v1',
    expectedSource: `ghcr.io/aquasecurity/trivy-db@${release.manifest}`,
    expectedSchemaVersion: 2,
    expectedManifestDigest: release.manifest,
    expectedArtifactSha256: release.artifact,
  };
}
