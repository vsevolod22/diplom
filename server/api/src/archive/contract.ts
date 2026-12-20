export const MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
export const MAX_DOCKERFILE_BYTES = 128 * 1024;
export const MAX_SIGNATURE_BYTES = 16 * 1024;
export const MAX_UPLOAD_BYTES = MAX_ARCHIVE_BYTES + MAX_DOCKERFILE_BYTES + MAX_SIGNATURE_BYTES + 32 * 1024;
export const MAX_RESULT_BYTES = 4 * 1024 * 1024;

export const checkIds = [
  'user',
  'packages',
  'permissions',
  'base',
  'secrets',
  'healthcheck',
  'layers',
  'policy',
  'trivy',
  'grype',
  'syft',
  'hadolint',
  'dockle',
  'clamav',
  'cosign',
  'conftest',
] as const;
export type CheckId = (typeof checkIds)[number];
export type CheckState = 'passed' | 'findings' | 'partial' | 'unavailable' | 'failed';
export type ArchiveFinding = {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  title: string;
  detail?: string;
};
export type ArchiveCheck = {
  id: CheckId;
  state: CheckState;
  summary: string;
  findings: ArchiveFinding[];
  total?: number;
};
export type ArchivePackage = { name: string; version: string; type: string };
export type LayerInfo = { size: number; files: number; wastedBytes: number };
// Ephemeral input to the local rules only. Never return paths or file bytes to the browser.
export type ImageEntry = {
  path: string;
  mode: number;
  type: 'file' | 'directory' | 'link';
  size: number;
  layer: number;
  privateKey?: boolean;
};
export type ArchiveImage = {
  imageId: string;
  platform: string;
  user: string;
  healthcheck: boolean;
  layers: LayerInfo[];
  entries: ImageEntry[];
  os?: { id: string; version: string };
  packages: ArchivePackage[];
};
export type ToolInput = {
  archivePath: string;
  dockerfilePath?: string;
  signaturePath?: string;
  directory: string;
  signal: AbortSignal;
  image: ArchiveImage;
};
export type ToolOutput = { checks: ArchiveCheck[]; packages: ArchivePackage[] };
export type ArchiveReport = {
  scanId: string;
  createdAt: string;
  imageReference: string;
  imageId: string;
  platform: string;
  archiveBytes: number;
  layers: LayerInfo[];
  checks: ArchiveCheck[];
  packages: ArchivePackage[];
};
