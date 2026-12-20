import { z } from 'zod';
import { pinnedPublicImage, reportEcosystem } from '@/shared/api/scans/publicImageProfile';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { PACKAGE_LOOKUP_LIMIT, type PackageSource } from '@/features/saved-package-lookup';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';

export type BulletinDraft = { query: PackageQuery; images: { image: string; platform: string }[] };

const version = 1;
const platform = z
  .string()
  .max(80)
  .regex(/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/);
const scanId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const query = z
  .strictObject({ ecosystem: reportEcosystem, name: z.string(), version: z.string() })
  .refine((value) => {
    const parsed = parsePackageQuery(value.ecosystem, value.name, value.version);

    return parsed?.name === value.name && parsed.version === value.version;
  });
const original = z.strictObject({ image: pinnedPublicImage, platform });
const target = z.strictObject({ image: pinnedPublicImage, scanId: scanId.nullable() });
const row = z
  .strictObject({ original, target: target.nullable() })
  .refine((value) => value.target === null || differentDigest(value.original.image, value.target.image));
const sheet = z.strictObject({
  version: z.literal(version),
  query,
  rows: z.array(row).min(1).max(PACKAGE_LOOKUP_LIMIT),
});

export type BulletinSheet = z.infer<typeof sheet>;
export type BulletinRow = z.infer<typeof row>;
export type BulletinTarget = z.infer<typeof target>;
export type BulletinCandidate = PackageSource & { date?: string };
export type BulletinEdits = { base: BulletinSheet; sheet: BulletinSheet };

export function sameTarget(a: BulletinTarget | null, b: BulletinTarget | null) {
  return a?.image === b?.image && a?.scanId === b?.scanId;
}

function sameRelease(a: BulletinSheet, b: BulletinSheet) {
  return (
    a.query.name === b.query.name &&
    a.query.version === b.query.version &&
    a.query.ecosystem === b.query.ecosystem &&
    a.rows.length === b.rows.length &&
    a.rows.every(({ original }, index) => {
      const other = b.rows[index].original;

      return original.image === other.image && original.platform === other.platform;
    })
  );
}

export function sameSheet(a: BulletinSheet | null, b: BulletinSheet | null) {
  if (!a || !b) {
    return a === b;
  }

  return sameRelease(a, b) && a.rows.every(({ target }, index) => sameTarget(target, b.rows[index].target));
}

// An assignment belongs to a position in this specific release, including repeated image rows.
export function mergeBulletinEdits({ base, sheet }: BulletinEdits, latest: BulletinSheet) {
  if (!sameRelease(base, latest) || !sameRelease(base, sheet)) {
    return null;
  }

  const conflicts: number[] = [];
  const rows = sheet.rows.map((row, index) => {
    const saved = latest.rows[index];
    const previous = base.rows[index].target;

    if (sameTarget(row.target, previous)) {
      return saved;
    }

    if (!sameTarget(saved.target, previous) && !sameTarget(saved.target, row.target)) {
      conflicts.push(index + 1);
    }

    return row;
  });

  return { merged: { ...sheet, rows }, conflicts };
}

function repository(image: string) {
  return image.split('@')[0];
}

function differentDigest(source: string, replacement: string) {
  return source !== replacement && repository(source) === repository(replacement);
}

export function manualBulletinTarget(source: BulletinRow['original'], input: string): BulletinTarget | null {
  const parsed = pinnedPublicImage.safeParse(input.trim());

  return parsed.success && differentDigest(source.image, parsed.data)
    ? { image: parsed.data, scanId: null }
    : null;
}

export function makeBulletinSheet(draft: BulletinDraft): BulletinSheet | null {
  if (draft.images.length > PACKAGE_LOOKUP_LIMIT) {
    return null;
  }

  const parsed = sheet.safeParse({
    version,
    query: draft.query,
    rows: draft.images.map((image) => ({ original: image, target: null })),
  });

  return parsed.success ? parsed.data : null;
}

export function bulletinStorageKey(owner: string) {
  return `diplom:scan-bulletin:${JSON.stringify(owner)}`;
}

export function decodeBulletinSheet(raw: string): BulletinSheet | null {
  if (raw.length > 32_768) {
    return null;
  }

  try {
    const parsed = sheet.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function historyKey(image: string, platform: string) {
  return JSON.stringify([repository(image), platform]);
}

export function indexBulletinHistory(scans: readonly ScanSummary[]) {
  const index = new Map<string, BulletinCandidate[]>();
  for (const scan of scans) {
    if (scan.state !== 'completed' || !scan.digest || !scanId.safeParse(scan.scanId).success) {
      continue;
    }

    const parsed = original.safeParse({ image: scan.targetLabel, platform: scan.platform });

    if (!parsed.success || !parsed.data.image.endsWith(`@${scan.digest}`)) {
      continue;
    }

    const { image, platform } = parsed.data;
    const key = historyKey(image, platform);
    const candidates = index.get(key) ?? [];
    candidates.push({ scanId: scan.scanId, image, platform, date: scan.createdAt ?? scan.updatedAt });
    index.set(key, candidates);
  }

  return index;
}

export function bulletinCandidates(
  index: ReturnType<typeof indexBulletinHistory>,
  source: BulletinRow['original'],
) {
  return (index.get(historyKey(source.image, source.platform)) ?? []).filter(
    (candidate) => candidate.image !== source.image,
  );
}

export function resolveBulletinSource(
  target: BulletinTarget | null,
  candidates: readonly BulletinCandidate[],
): PackageSource | null {
  if (!target) {
    return null;
  }

  const found = candidates.find(
    (candidate) =>
      candidate.image === target.image && (target.scanId === null || target.scanId === candidate.scanId),
  );

  return found ? { scanId: found.scanId, image: found.image, platform: found.platform } : null;
}
