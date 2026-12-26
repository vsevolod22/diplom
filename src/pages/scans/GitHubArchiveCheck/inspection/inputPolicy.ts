import { configurationInspector } from './configuration';

export const STAGE_LIMITS = {
  configuration: { files: 1_024, fileBytes: 64 * 1024, totalBytes: 512 * 1024 },
  secrets: { files: 512, fileBytes: 128 * 1024, totalBytes: 2 * 1024 * 1024 },
} as const;

export type Stage = keyof typeof STAGE_LIMITS;
export type ArchiveFile = { path: string; bytes: Uint8Array };
export type RankedFile = ArchiveFile & { priority: number };

export function comparePriority(left: RankedFile, right: RankedFile) {
  return left.priority - right.priority || left.bytes.length - right.bytes.length;
}

const CREDENTIAL_NAME =
  /^(?:\.env(?:\.[\w.-]+)?|\.npmrc|\.netrc|credentials|id_(?:rsa|dsa|ecdsa|ed25519))$|\.(?:env|key|pem)$/i;
const SECRET_TEXT_NAME = /^(?:readme|makefile)$/i;
const SECRET_TEXT_EXTENSION =
  /\.(?:bash|cfg|conf|cs|go|hcl|html?|ini|java|js|json|jsonc|jsx|md|mjs|php|py|rb|rs|sh|sql|tf|toml|ts|tsx|txt|xml|ya?ml|zsh)$/i;

type StaticInputKind = 'configuration' | 'credential' | 'text' | 'other';

// Scope uses just the name. Archive priority also accounts for the stage size limits.
export function staticInputKind(name: string, fileBytes = 0): StaticInputKind {
  if (fileBytes > STAGE_LIMITS.secrets.fileBytes) {
    return 'other';
  }

  if (configurationInspector(name)) {
    return fileBytes <= STAGE_LIMITS.configuration.fileBytes ? 'configuration' : 'text';
  }

  if (CREDENTIAL_NAME.test(name)) {
    return 'credential';
  }

  if (SECRET_TEXT_NAME.test(name) || SECRET_TEXT_EXTENSION.test(name)) {
    return 'text';
  }

  return 'other';
}

export function stagePriority(check: Stage, name: string, size: number) {
  if (size === 0) {
    return 2;
  }

  return check === 'secrets' && CREDENTIAL_NAME.test(name) ? 0 : 1;
}

// The secrets stage only needs the result of reading text to determine coverage.
const acceptText = () => true;

export function stageInspector(check: Stage, name: string) {
  if (check === 'secrets') {
    return staticInputKind(name) !== 'other' ? acceptText : undefined;
  }

  return configurationInspector(name);
}
