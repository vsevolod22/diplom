import { z } from 'zod';

// Report rows and chat citations share field formats but have different envelopes.
// In particular the 214-character package name limit belongs to the report.
export const packageNamePattern = /^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i;
export const packageVersion = z.string().regex(/^[0-9][a-z0-9._+-]{0,127}$/i);
export const advisoryId = z.string().regex(/^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i);
export const ruleId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i);
export const line = z.int().min(1).max(5_000_000).nullable();
export const severity = z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export const advisorySummary = z
  .string()
  .min(1)
  .max(400)
  .refine(
    (value) =>
      // eslint-disable-next-line no-control-regex -- Intentionally reject control characters.
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value) &&
      !/\b(?:https?:\/\/|www\.)\S+/i.test(value) &&
      !/[<>]/.test(value),
  );
export const advisoryVersions = {
  installedVersion: packageVersion,
  fixedVersion: packageVersion.nullable(),
  fixedVersions: z.array(packageVersion).min(2).max(12).optional(),
};

export function consistentFixes({
  fixedVersion,
  fixedVersions,
}: {
  fixedVersion: string | null;
  fixedVersions?: string[];
}) {
  return (
    fixedVersions === undefined ||
    (fixedVersion === null && new Set(fixedVersions).size === fixedVersions.length)
  );
}
