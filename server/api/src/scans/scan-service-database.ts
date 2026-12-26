import { CURRENT_DB_POLICY } from '../worker/cve-db-policy.mjs';
import {
  assertDbFreshness,
  preflightVulnDbBundle,
  type VerifiedDbIdentity,
} from '../worker/vuln-db-bundle.js';
import { configuredDbRelease, dbReleaseTrust } from '../worker/vuln-db-config.js';
import type { DbTrustAnchor } from '../worker/vuln-db-trust.js';

// Older service overrides can return booleans. Only an authenticated identity
// may authorize a new scan, and it must still be fresh just before enqueue.
export type DbReadiness = Readonly<VerifiedDbIdentity> | boolean;

export function dbStillUsable(identity: DbReadiness | undefined): boolean {
  if (!identity || typeof identity !== 'object') {
    return false;
  }

  try {
    assertDbFreshness(identity, Date.now(), CURRENT_DB_POLICY);

    return true;
  } catch {
    return false;
  }
}

export async function verifyCurrentDb(anchor: () => DbTrustAnchor): Promise<DbReadiness> {
  const release = configuredDbRelease('api');

  if (!release) {
    return false;
  }

  try {
    const verified = await preflightVulnDbBundle({
      directory: release.directory,
      ...dbReleaseTrust(release, anchor()),
      policy: CURRENT_DB_POLICY,
    });

    return verified.identity;
  } catch {
    return false;
  }
}

// Share only concurrent reads of the same operator release within a service.
// Neither success nor failure survives settlement. No user state is shared.
export class PendingDbChecks {
  private readonly checks = new Map<string, Promise<DbReadiness>>();

  run(anchor: () => DbTrustAnchor, verify: () => Promise<DbReadiness>): Promise<DbReadiness> {
    const release = JSON.stringify([
      process.env.SCAN_VULN_RELEASE_DIR,
      process.env.SCAN_VULN_MANIFEST_DIGEST,
      process.env.SCAN_VULN_ARTIFACT_SHA256,
      anchor(),
    ]);
    const pending = this.checks.get(release);

    if (pending) {
      return pending;
    }

    const check = verify().finally(() => {
      this.checks.delete(release);
    });
    this.checks.set(release, check);

    return check;
  }
}
