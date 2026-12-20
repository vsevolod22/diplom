import type { ScanSbom, ScanStatus, ScanVuln } from '@/shared/api/scans/scanTransport';

export type Check = 'vuln' | 'sbom';
export type CheckStatus = NonNullable<NonNullable<ScanStatus['perCheck']>[Check]>;
export type CheckedVuln = Extract<ScanVuln, { outcome: 'checked' }>;
export type CheckedSbom = Extract<ScanSbom, { outcome: 'checked' }>;
export type SbomRow = CheckedSbom['components'][number];
type WithoutVulnRows<T> = T extends CheckedVuln
  ? Omit<T, 'findings' | 'page' | 'nextCursor' | 'analystReviewKeys'>
  : never;
export type VulnMetadata = WithoutVulnRows<CheckedVuln>;
export type SbomMetadata = Omit<CheckedSbom, 'components' | 'page' | 'nextCursor'>;
export type Dataset<Metadata, Row> = { metadata: Metadata; rows: Row[] };
