import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import type { FormValues } from '../scanCreateSchema';

export function canonicalChecks(values: readonly unknown[]): FormValues['checks'] {
  return scanChecks.filter((check) => values.includes(check));
}

export function checksFromIdentity(identity: string) {
  return canonicalChecks(identity.split(','));
}

// Keep the typed address for editing, but only expose a validated address to preflight and receipts.
export function scanFormSelection(imageReference: string, checks: FormValues['checks']) {
  const canonicalSelected = canonicalChecks(checks);

  return {
    imageReference,
    eligibilityReference: publicImageReference.safeParse(imageReference).success ? imageReference : null,
    canonicalSelected,
    checkIdentity: canonicalSelected.join(','),
  };
}

export type ScanFormSelection = ReturnType<typeof scanFormSelection>;

// Drafts may be incomplete. A template, unlike a draft, must include a check.
export function parseStoredChecks(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > scanChecks.length) {
    return null;
  }

  const checks = canonicalChecks(raw);

  // Unknown and duplicate values both shorten the canonical list.
  return checks.length === raw.length ? checks : null;
}

export function parseCheckTemplate(raw: unknown) {
  const checks = parseStoredChecks(raw);

  return checks?.length ? checks : null;
}
