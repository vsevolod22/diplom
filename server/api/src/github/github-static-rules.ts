export const GITHUB_STATIC_RULE_DESCRIPTIONS = Object.freeze({
  'dockerfile-root-user': 'A Dockerfile USER instruction explicitly selects root or UID 0.',
  'compose-privileged': 'A Compose service directly declares privileged: true.',
  'github-token-format': 'A string matches a supported GitHub token format.',
  'stripe-secret-key-format': 'A string matches a Stripe live secret-key format.',
  'private-key-format': 'A private-key header is followed by a Base64-shaped line.',
});

export type RuleId = keyof typeof GITHUB_STATIC_RULE_DESCRIPTIONS;
type RecordMatch = (ruleId: RuleId, line: number) => void;
// False means the file is outside the checker's supported syntax; discard any tentative matches.
export type FileInspector = (lines: readonly string[], record: RecordMatch) => boolean;

const DOCKER_DIRECTIVE = /^#[ \t]*(escape|syntax)[ \t]*=[ \t]*(.*)$/i;
const STANDARD_DOCKER_SYNTAX = /^docker\/dockerfile:1(?:\.\d+(?:\.\d+)?)?[ \t]*$/;
const DOCKER_CONTINUATION = /(^|[^\\])\\[ \t]*$/;
const DOCKER_INSTRUCTION = /^([a-z]+)[ \t]+(\S.*)$/i;
const DOCKER_ROOT = /^(?:root|0)(?::[\w.-]+)?[ \t]*$/;

function supportedDockerComment(line: string): boolean {
  const directive = DOCKER_DIRECTIVE.exec(line);

  if (!directive) {
    return true;
  }

  return directive[1].toLowerCase() === 'escape'
    ? /^\\[ \t]*$/.test(directive[2])
    : STANDARD_DOCKER_SYNTAX.test(directive[2]);
}

export function inspectDockerfile(lines: readonly string[], record: RecordMatch): boolean {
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
      if (!supportedDockerComment(line)) {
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
type ComposeParent = { key: string | undefined } | null;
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

function composeEntry(line: string) {
  if (/[\t\r\u2028\u2029]/.test(line)) {
    return null;
  }

  const mapping = COMPOSE_MAPPING.exec(line);
  const sequence = mapping === null ? COMPOSE_SEQUENCE.exec(line) : null;

  if (mapping === null && sequence === null) {
    return null;
  }

  const value = composeValue(mapping?.[2] ?? sequence?.[1] ?? '');

  return supportedComposeValue(value) ? { key: mapping?.[1], value } : null;
}

function registerComposeEntry(
  levels: ComposeLevel[],
  indent: number,
  parent: ComposeParent,
  key: string | undefined,
): boolean {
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
    return level.keys === null;
  }

  if (level.keys === null || level.keys.has(key)) {
    return false;
  }

  level.keys.add(key);

  return true;
}

// Recognize a block-map subset. Complex syntax is unsupported rather than guessed or resolved.
export function inspectCompose(lines: readonly string[], record: RecordMatch): boolean {
  const levels: ComposeLevel[] = [{ indent: 0, keys: new Set() }];
  let parent: ComposeParent = null;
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

    const entry = composeEntry(line);

    if (!entry || !registerComposeEntry(levels, indent, parent, entry.key)) {
      return false;
    }

    const { key, value } = entry;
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

export function inspectSecrets(lines: readonly string[], record: RecordMatch): boolean {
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
