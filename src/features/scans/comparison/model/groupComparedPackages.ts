import type { SbomRow } from '@/features/saved-report';
import type {
  AmbiguousRow,
  compareInventories,
  compareVulnerabilities,
  OneSidedRow,
  PairedRow,
  VulnRow,
} from './scanComparison';

export type PackageComparisonResults = {
  inventory: ReturnType<typeof compareInventories>;
  cve: ReturnType<typeof compareVulnerabilities>;
};

type InventoryEvidence = {
  before: readonly SbomRow[];
  after: readonly SbomRow[];
  state: 'changed' | 'unchanged' | 'ambiguous';
};

export type ComparedPackage = {
  key: string;
  ecosystem: string;
  name: string;
  inventory?: InventoryEvidence;
  added: OneSidedRow<VulnRow>[];
  retained: (PairedRow<VulnRow> & { changed: boolean })[];
  removed: OneSidedRow<VulnRow>[];
  ambiguous: AmbiguousRow<VulnRow>[];
};

// Project each comparison independently: a CVE row is not evidence of an SBOM version match.
export function groupComparedPackages({ inventory, cve }: PackageComparisonResults) {
  const packages = new Map<string, ComparedPackage>();
  const packageFor = (ecosystem: string, name: string) => {
    const key = JSON.stringify([ecosystem, name]);
    let item = packages.get(key);

    if (!item) {
      item = { key, ecosystem, name, added: [], retained: [], removed: [], ambiguous: [] };
      packages.set(key, item);
    }

    return item;
  };

  const sbom = inventory.delta;

  if (sbom) {
    for (const { row } of sbom.added) {
      packageFor(row.ecosystem, row.name).inventory = { before: [], after: [row], state: 'changed' };
    }
    for (const { row } of sbom.removed) {
      packageFor(row.ecosystem, row.name).inventory = { before: [row], after: [], state: 'changed' };
    }
    for (const state of ['changed', 'unchanged'] as const) {
      for (const { before, after } of sbom[state]) {
        packageFor(before.ecosystem, before.name).inventory = { before: [before], after: [after], state };
      }
    }
    for (const { before, after } of sbom.ambiguous) {
      const row = before[0] ?? after[0];
      packageFor(row.ecosystem, row.name).inventory = { before, after, state: 'ambiguous' };
    }
  }

  const vuln = cve.delta;

  if (vuln) {
    const packageForFinding = (row: VulnRow) => packageFor(row.ecosystem, row.packageName);
    for (const entry of vuln.added) {
      packageForFinding(entry.row).added.push(entry);
    }
    for (const entry of vuln.removed) {
      packageForFinding(entry.row).removed.push(entry);
    }
    for (const entry of vuln.changed) {
      packageForFinding(entry.before).retained.push({ ...entry, changed: true });
    }
    for (const entry of vuln.unchanged) {
      packageForFinding(entry.before).retained.push({ ...entry, changed: false });
    }
    for (const entry of vuln.ambiguous) {
      packageForFinding(entry.before[0] ?? entry.after[0]).ambiguous.push(entry);
    }
  }

  return [...packages.values()].sort(
    (a, b) => a.ecosystem.localeCompare(b.ecosystem) || a.name.localeCompare(b.name),
  );
}
