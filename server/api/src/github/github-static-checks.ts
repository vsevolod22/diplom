import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';

import type { GitHubStaticCoverage, GitHubStaticFinding, GitHubStaticResult } from './github-report.js';

export const GITHUB_STATIC_RULE_DESCRIPTIONS = Object.freeze({
  'dockerfile-root-user': 'A Dockerfile USER instruction explicitly selects root or UID 0.',
  'compose-privileged': 'A Compose service directly declares privileged: true.',
  'github-token-format': 'A string matches a supported GitHub token format.',
  'stripe-secret-key-format': 'A string matches a Stripe live secret-key format.',
  'private-key-format': 'A private-key header is followed by a Base64-shaped line.',
});

export type GitHubSourceFile = Readonly<{ path: string; bytes: Buffer }>;
type RuleId = keyof typeof GITHUB_STATIC_RULE_DESCRIPTIONS;
type RecordMatch = (ruleId: RuleId, line: number) => void;
// False means the file is outside the checker's supported syntax; discard any tentative matches.
type FileInspector = (lines: readonly string[], record: RecordMatch) => boolean;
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

function inspectBoundedFiles(files: readonly GitHubSourceFile[], policy: CheckPolicy): DetailedStaticResult {
  const candidates: InspectionCandidate[] = [];
  const findings: GitHubStaticFinding[] = [];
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
  let candidateBytes = 0;
  let limited = false;
  let skippedUnsupported = false;
  let findingsComplete = true;

  for (const file of files) {
    const name = relativeFileName(file.path);

    if (name === undefined) {
      skippedUnsupported = true;
      coverage.invalidName += 1;
      continue;
    }

    const inspect = policy.selectInspector(name);

    if (inspect === undefined) {
      if (policy.unknownTypesAffectCoverage) {
        skippedUnsupported = true;
      }

      coverage.outOfScope += 1;
      continue;
    }

    coverage.inScope += 1;
    const bytes = file.bytes;

    if (bytes.length > policy.fileBytes) {
      limited = true;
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

  let attempts = 0;
  let bytesRemaining = policy.totalBytes;
  let inspectedFiles = 0;
  for (const [index, { path, bytes, inspect }] of candidates.entries()) {
    if (attempts === policy.files) {
      limited = true;
      coverage.fileLimit += candidates.length - index;
      break;
    }

    if (bytes.length > bytesRemaining) {
      limited = true;
      coverage.totalBytesLimit += 1;
      continue;
    }

    // Failed decoding and unsupported syntax still consume the attempt's budgets.
    attempts += 1;
    bytesRemaining -= bytes.length;
    const lines = readTextLines(bytes);

    if (lines === null) {
      skippedUnsupported = true;
      coverage.unsupportedFormat += 1;
      continue;
    }

    const remaining = policy.findings - findings.length;
    const matches: { ruleId: RuleId; line: number }[] = [];
    const inspected = inspect(lines, (ruleId, line) => {
      // Keep at most one extra match to distinguish an exact cap from omitted findings.
      if (matches.length <= remaining) {
        matches.push({ ruleId, line });
      }
    });

    if (!inspected) {
      skippedUnsupported = true;
      coverage.unsupportedFormat += 1;
      continue;
    }

    inspectedFiles += 1;

    if (matches.length > remaining) {
      limited = true;
      findingsComplete = false;
      matches.pop();
    }

    if (matches.length === 0) {
      continue;
    }

    const reference = `git-file-${createHash('sha256').update(path).digest('hex')}`;
    for (const { ruleId, line } of matches) {
      findings.push({ ruleId, path: reference, line });
    }
  }

  const outcome = limited
    ? 'partial'
    : inspectedFiles === 0
      ? 'unsupported'
      : skippedUnsupported
        ? 'partial'
        : 'checked';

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

const DOCKER_DIRECTIVE = /^#[ \t]*(escape|syntax)[ \t]*=[ \t]*(.*)$/i;
const STANDARD_DOCKER_SYNTAX = /^docker\/dockerfile:1(?:\.\d+(?:\.\d+)?)?[ \t]*$/;
const DOCKER_CONTINUATION = /(^|[^\\])\\[ \t]*$/;
const DOCKER_INSTRUCTION = /^([a-z]+)[ \t]+(\S.*)$/i;
const DOCKER_ROOT = /^(?:root|0)(?::[\w.-]+)?[ \t]*$/;

function inspectDockerfile(lines: readonly string[], record: RecordMatch): boolean {
  const parts: string[] = [];
  let instructionLine = 0;
  let hasStage = false;

  for (const [index, raw] of lines.entries()) {
    if (/[\r\u2028\u2029]/.test(raw)) {
      return false;
    }

    const line = raw.replace(/^[ \t]+/, '');

    if (line === '') {
      continue;
    }

    if (line.startsWith('#')) {
      const directive = DOCKER_DIRECTIVE.exec(line);

      if (directive?.[1].toLowerCase() === 'escape' && !/^\\[ \t]*$/.test(directive[2])) {
        return false;
      }

      if (directive?.[1].toLowerCase() === 'syntax' && !STANDARD_DOCKER_SYNTAX.test(directive[2])) {
        return false;
      }

      continue;
    }

    const part = parts.length === 0 ? line : raw;

    if (parts.length === 0) {
      instructionLine = index + 1;
    }

    const continuation = DOCKER_CONTINUATION.exec(part);

    if (continuation) {
      parts.push(part.slice(0, continuation.index + continuation[1].length));
      continue;
    }

    parts.push(part);
    const logicalLine = parts.join('');
    parts.length = 0;

    // Heredoc bodies can contain instructions as literal data. Leave this syntax unsupported.
    if (logicalLine.includes('<<')) {
      return false;
    }

    const instruction = DOCKER_INSTRUCTION.exec(logicalLine);

    if (instruction === null) {
      return false;
    }

    const verb = instruction[1].toUpperCase();

    if (verb === 'FROM') {
      hasStage = true;
    }

    if (!hasStage && verb !== 'ARG') {
      return false;
    }

    if (verb === 'USER' && DOCKER_ROOT.test(instruction[2])) {
      record('dockerfile-root-user', instructionLine);
    }
  }

  return hasStage && parts.length === 0;
}

type ComposeLevel = { indent: number; parentKey?: string; keys: Set<string> | null };
const COMPOSE_MAPPING = /^([\w.-]+):(?: +(.*))?$/;
const COMPOSE_SEQUENCE = /^-(?: +(.*))?$/;
const COMPOSE_BLOCK_SCALAR = /^[|>][-+]?$/;
const COMPOSE_QUOTED_SCALAR = /^(?:"[^"\\]*"|'[^']*')$/;

function composeValue(raw: string): string {
  const comment = raw.startsWith('#') ? 0 : raw.indexOf(' #');
  let end = comment === -1 ? raw.length : comment;
  while (end > 0 && raw[end - 1] === ' ') {
    end -= 1;
  }

  return raw.slice(0, end);
}

function supportedComposeValue(value: string): boolean {
  if (value === '' || value === '[]' || value === '{}') {
    return true;
  }

  if (COMPOSE_BLOCK_SCALAR.test(value) || COMPOSE_QUOTED_SCALAR.test(value)) {
    return true;
  }

  return /^(?:[A-Za-z0-9_./$+]|-(?=[^ ]))/.test(value) && !/:(?: |$)/.test(value);
}

// Recognize a block-map subset. Complex syntax is unsupported rather than guessed or resolved.
function inspectCompose(lines: readonly string[], record: RecordMatch): boolean {
  const levels: ComposeLevel[] = [{ indent: 0, keys: new Set() }];
  let parent: { key: string | undefined } | null = null;
  let blockIndent: number | null = null;
  let serviceCount = 0;

  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/^ +/, '');

    if (line === '' || line.startsWith('#')) {
      continue;
    }

    const indent = raw.length - line.length;

    if (blockIndent !== null && indent > blockIndent) {
      continue;
    }

    blockIndent = null;

    if (/[\t\r\u2028\u2029]/.test(line)) {
      return false;
    }

    const mapping = COMPOSE_MAPPING.exec(line);
    const sequence = mapping === null ? COMPOSE_SEQUENCE.exec(line) : null;

    if (mapping === null && sequence === null) {
      return false;
    }

    const key = mapping?.[1];
    const value = composeValue(mapping?.[2] ?? sequence?.[1] ?? '');

    if (!supportedComposeValue(value)) {
      return false;
    }

    let level = levels[levels.length - 1];

    if (indent > level.indent) {
      if (parent === null) {
        return false;
      }

      level = { indent, parentKey: parent.key, keys: key === undefined ? null : new Set() };
      levels.push(level);
    } else {
      while (indent < level.indent) {
        levels.pop();
        level = levels[levels.length - 1];
      }

      if (indent !== level.indent) {
        return false;
      }
    }

    if (key === undefined) {
      if (level.keys !== null) {
        return false;
      }
    } else {
      if (level.keys === null || level.keys.has(key)) {
        return false;
      }

      level.keys.add(key);
    }

    parent = value === '' ? { key } : null;

    if (COMPOSE_BLOCK_SCALAR.test(value)) {
      blockIndent = indent;
    }

    if (levels.length === 1 && key === 'services' && value !== '') {
      return false;
    }

    if (levels[1]?.parentKey !== 'services') {
      continue;
    }

    if (levels.length === 2) {
      if (key === undefined || value !== '') {
        return false;
      }

      serviceCount += 1;
    }

    if (levels.length === 3 && key === 'privileged') {
      if (value !== 'true' && value !== 'false') {
        return false;
      }

      if (value === 'true') {
        record('compose-privileged', index + 1);
      }
    }
  }

  return serviceCount > 0;
}

const GITHUB_TOKEN =
  /(?:^|[^A-Za-z0-9_])(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59})(?![A-Za-z0-9_])/;
const STRIPE_SECRET_KEY = /(?:^|[^A-Za-z0-9_])sk_live_[A-Za-z0-9]{24,99}(?![A-Za-z0-9_])/;
const PRIVATE_KEY_HEADER = /^[ \t]*-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[ \t]*$/;
const PRIVATE_KEY_BODY = /^[ \t]*[A-Za-z0-9+/]{32,100}={0,2}[ \t]*$/;

function inspectSecrets(lines: readonly string[], record: RecordMatch): boolean {
  for (const [index, line] of lines.entries()) {
    if (GITHUB_TOKEN.test(line)) {
      record('github-token-format', index + 1);
    }

    if (STRIPE_SECRET_KEY.test(line)) {
      record('stripe-secret-key-format', index + 1);
    }

    if (PRIVATE_KEY_HEADER.test(line) && PRIVATE_KEY_BODY.test(lines[index + 1] ?? '')) {
      record('private-key-format', index + 1);
    }
  }

  return true;
}
