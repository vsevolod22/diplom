import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';

import type { GitHubStaticCoverage, GitHubStaticFinding, GitHubStaticResult } from './github-report.js';

import {
  inspectDockerfile,
  inspectCompose,
  inspectSecrets,
  type FileInspector,
  type RuleId,
} from './github-static-rules.js';
export { GITHUB_STATIC_RULE_DESCRIPTIONS } from './github-static-rules.js';

export type GitHubSourceFile = Readonly<{ path: string; bytes: Buffer }>;
type CheckPolicy = {
  files: number;
  fileBytes: number;
  totalBytes: number;
  findings: number;
  unknownTypesAffectCoverage: boolean;
  selectInspector: (name: string) => FileInspector | undefined;
};
type InspectionCandidate = GitHubSourceFile & { inspect: FileInspector; priority: number };

const CONFIGURATION_POLICY: CheckPolicy = {
  files: 1_024,
  fileBytes: 64 * 1024,
  totalBytes: 512 * 1024,
  findings: 32,
  unknownTypesAffectCoverage: false,
  selectInspector: configurationInspector,
};
const SECRET_POLICY: CheckPolicy = {
  files: 512,
  fileBytes: 128 * 1024,
  totalBytes: 2 * 1024 * 1024,
  findings: 64,
  unknownTypesAffectCoverage: true,
  selectInspector: secretInspector,
};
const MAX_PATH_LENGTH = 512;
const DOCKERFILE_NAME = /^(?:Dockerfile(?:\.[\w.-]+)?|[\w.-]+\.Dockerfile)$/i;
const COMPOSE_NAME = /^(?:docker-)?compose(?:\.[\w.-]+)?\.ya?ml$/i;
const CREDENTIAL_NAME =
  /^(?:\.env(?:\.[\w.-]+)?|\.npmrc|\.netrc|credentials|id_(?:rsa|dsa|ecdsa|ed25519))$|\.(?:env|key|pem)$/i;
const SECRET_TEXT_NAME = /^(?:readme|makefile)$/i;
const SECRET_TEXT_EXTENSION =
  /\.(?:bash|cfg|conf|cs|go|hcl|html?|ini|java|js|json|jsonc|jsx|md|mjs|php|py|rb|rs|sh|sql|tf|toml|ts|tsx|txt|xml|ya?ml|zsh)$/i;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

/**
 * Inspects supported candidates from the supplied commit files. Under pressure, prefer
 * credential files for secret checks and smaller complete files within each priority.
 * A section is partial if a limit cut coverage or if some in-scope files could not be inspected.
 * The report's path field contains an opaque reference; line numbers are one-based. Findings
 * identify source facts or format indicators without establishing runtime settings or credential validity.
 */
type DetailedStaticResult = {
  result: GitHubStaticResult;
  findingsComplete: boolean;
  coverage?: GitHubStaticCoverage;
};

export function inspectGitHubSourceFiles(files: readonly GitHubSourceFile[]): {
  secrets: GitHubStaticResult;
  configuration: GitHubStaticResult;
} {
  const detailed = inspectGitHubSourceFilesDetailed(files);

  return {
    secrets: detailed.secrets.result,
    configuration: detailed.configuration.result,
  };
}

export function inspectGitHubSourceFilesDetailed(files: readonly GitHubSourceFile[]): {
  secrets: DetailedStaticResult;
  configuration: DetailedStaticResult;
} {
  return {
    secrets: inspectSection(files, SECRET_POLICY),
    configuration: inspectSection(files, CONFIGURATION_POLICY),
  };
}

function configurationInspector(name: string): FileInspector | undefined {
  if (DOCKERFILE_NAME.test(name) && !name.toLowerCase().endsWith('.dockerignore')) {
    return inspectDockerfile;
  }

  if (COMPOSE_NAME.test(name)) {
    return inspectCompose;
  }
}

// Classify a name on its own for coverage, or with a byte size for archive selection.
export function githubStaticInputKind(
  name: string,
  fileBytes = 0,
): 'configuration' | 'credential' | 'text' | 'other' {
  if (fileBytes > SECRET_POLICY.fileBytes) {
    return 'other';
  }

  if (configurationInspector(name)) {
    return fileBytes <= CONFIGURATION_POLICY.fileBytes ? 'configuration' : 'text';
  }

  if (CREDENTIAL_NAME.test(name)) {
    return 'credential';
  }

  if (SECRET_TEXT_NAME.test(name) || SECRET_TEXT_EXTENSION.test(name)) {
    return 'text';
  }

  return 'other';
}

function secretInspector(name: string): FileInspector | undefined {
  if (githubStaticInputKind(name) !== 'other') {
    return inspectSecrets;
  }
}

function inspectSection(files: readonly GitHubSourceFile[], policy: CheckPolicy): DetailedStaticResult {
  try {
    return inspectBoundedFiles(files, policy);
  } catch {
    // Keep an unexpected failure isolated to this section; errors may contain source data.
    return { result: { outcome: 'failed', inspectedFiles: 0, findings: [] }, findingsComplete: false };
  }
}

function selectCandidates(
  files: readonly GitHubSourceFile[],
  policy: CheckPolicy,
  coverage: GitHubStaticCoverage,
) {
  const candidates: InspectionCandidate[] = [];
  let candidateBytes = 0;

  for (const file of files) {
    const name = relativeFileName(file.path);

    if (name === undefined) {
      coverage.invalidName += 1;
      continue;
    }

    const inspect = policy.selectInspector(name);

    if (inspect === undefined) {
      coverage.outOfScope += 1;
      continue;
    }

    coverage.inScope += 1;
    const bytes = file.bytes;

    if (bytes.length > policy.fileBytes) {
      coverage.tooLarge += 1;
      continue;
    }

    let priority = 1;

    if (bytes.length === 0) {
      priority = 2;
    } else if (inspect === inspectSecrets && CREDENTIAL_NAME.test(name)) {
      priority = 0;
    }

    candidates.push({ path: file.path, bytes, inspect, priority });
    candidateBytes += bytes.length;
  }

  if (candidates.length > policy.files || candidateBytes > policy.totalBytes) {
    candidates.sort(
      (left, right) => left.priority - right.priority || left.bytes.length - right.bytes.length,
    );
  }

  return candidates;
}

function inspectCandidate({ bytes, inspect }: InspectionCandidate, remaining: number) {
  const lines = readTextLines(bytes);

  if (lines === null) {
    return null;
  }

  const matches: { ruleId: RuleId; line: number }[] = [];
  const inspected = inspect(lines, (ruleId, line) => {
    // Keep at most one extra match to distinguish an exact cap from omitted findings.
    if (matches.length <= remaining) {
      matches.push({ ruleId, line });
    }
  });

  return inspected ? matches : null;
}

function sectionOutcome(
  policy: CheckPolicy,
  coverage: GitHubStaticCoverage,
  inspectedFiles: number,
  findingsComplete: boolean,
): GitHubStaticResult['outcome'] {
  if (!findingsComplete || coverage.tooLarge || coverage.fileLimit || coverage.totalBytesLimit) {
    return 'partial';
  }

  if (inspectedFiles === 0) {
    return 'unsupported';
  }

  const skipped =
    coverage.invalidName ||
    coverage.unsupportedFormat ||
    (policy.unknownTypesAffectCoverage && coverage.outOfScope);

  return skipped ? 'partial' : 'checked';
}

function inspectBoundedFiles(files: readonly GitHubSourceFile[], policy: CheckPolicy): DetailedStaticResult {
  const coverage: GitHubStaticCoverage = {
    inScope: 0,
    outOfScope: 0,
    invalidName: 0,
    tooLarge: 0,
    fileLimit: 0,
    totalBytesLimit: 0,
    unsupportedFormat: 0,
    archiveOmitted: 0,
  };
  const candidates = selectCandidates(files, policy, coverage);
  const findings: GitHubStaticFinding[] = [];
  let findingsComplete = true;
  let attempts = 0;
  let bytesRemaining = policy.totalBytes;
  let inspectedFiles = 0;
  for (const [index, candidate] of candidates.entries()) {
    if (attempts === policy.files) {
      coverage.fileLimit += candidates.length - index;
      break;
    }

    if (candidate.bytes.length > bytesRemaining) {
      coverage.totalBytesLimit += 1;
      continue;
    }

    // Failed decoding and unsupported syntax still consume the attempt's budgets.
    attempts += 1;
    bytesRemaining -= candidate.bytes.length;
    const remaining = policy.findings - findings.length;
    const matches = inspectCandidate(candidate, remaining);

    if (matches === null) {
      coverage.unsupportedFormat += 1;
      continue;
    }

    inspectedFiles += 1;

    if (matches.length > remaining) {
      findingsComplete = false;
      matches.pop();
    }

    if (matches.length === 0) {
      continue;
    }

    const reference = `git-file-${createHash('sha256').update(candidate.path).digest('hex')}`;
    for (const { ruleId, line } of matches) {
      findings.push({ ruleId, path: reference, line });
    }
  }

  const outcome = sectionOutcome(policy, coverage, inspectedFiles, findingsComplete);

  return {
    result: { outcome, inspectedFiles, findings },
    findingsComplete,
    coverage,
  };
}

function relativeFileName(path: string): string | undefined {
  if (path.length === 0 || path.length > MAX_PATH_LENGTH || /[\\\p{Cc}]/u.test(path)) {
    return;
  }

  const segments = path.split('/');

  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return;
  }

  return segments.at(-1);
}

function readTextLines(bytes: Buffer): string[] | null {
  for (const byte of bytes) {
    // Allow tab, LF, and CR in text, but reject other ASCII control bytes.
    if ((byte < 32 && byte !== 9 && byte !== 10 && byte !== 13) || byte === 127) {
      return null;
    }
  }

  try {
    const text = UTF8.decode(bytes);

    if (/[\u0080-\u009f]/.test(text)) {
      return null;
    }

    return text.split(/\r?\n/);
  } catch {
    return null;
  }
}
