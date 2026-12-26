const DOCKERFILE_NAME = /^(?:Dockerfile(?:\.[\w.-]+)?|[\w.-]+\.Dockerfile)$/i;
const COMPOSE_NAME = /^(?:docker-)?compose(?:\.[\w.-]+)?\.ya?ml$/i;

export function configurationInspector(name: string) {
  if (DOCKERFILE_NAME.test(name) && !name.toLowerCase().endsWith('.dockerignore')) {
    return inspectDockerfile;
  }

  if (COMPOSE_NAME.test(name)) {
    return inspectCompose;
  }

  return undefined;
}

const DOCKER_DIRECTIVE = /^#[ \t]*(escape|syntax)[ \t]*=[ \t]*(.*)$/i;
const STANDARD_DOCKER_SYNTAX = /^docker\/dockerfile:1(?:\.\d+(?:\.\d+)?)?[ \t]*$/;
const DOCKER_CONTINUATION = /(^|[^\\])\\[ \t]*$/;
const DOCKER_INSTRUCTION = /^([a-z]+)[ \t]+(\S.*)$/i;

function supportedDirective(line: string) {
  const directive = DOCKER_DIRECTIVE.exec(line);
  switch (directive?.[1].toLowerCase()) {
    case 'escape':
      return /^\\[ \t]*$/.test(directive[2]);
    case 'syntax':
      return STANDARD_DOCKER_SYNTAX.test(directive[2]);
    default:
      return true;
  }
}

function inspectDockerfile(lines: string[]) {
  const parts: string[] = [];
  let hasStage = false;
  for (const raw of lines) {
    if (/[\r\u2028\u2029]/.test(raw)) {
      return false;
    }

    const line = raw.replace(/^[ \t]+/, '');

    if (line === '') {
      continue;
    }

    if (line.startsWith('#')) {
      if (!supportedDirective(line)) {
        return false;
      }

      continue;
    }

    const part = parts.length === 0 ? line : raw;
    const continuation = DOCKER_CONTINUATION.exec(part);

    if (continuation) {
      parts.push(part.slice(0, continuation.index + continuation[1].length));
      continue;
    }

    parts.push(part);
    const logicalLine = parts.join('');
    parts.length = 0;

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
  }

  return hasStage && parts.length === 0;
}

const COMPOSE_MAPPING = /^([\w.-]+):(?: +(.*))?$/;
const COMPOSE_SEQUENCE = /^-(?: +(.*))?$/;
const COMPOSE_BLOCK_SCALAR = /^[|>][-+]?$/;
const COMPOSE_QUOTED_SCALAR = /^(?:"[^"\\]*"|'[^']*')$/;

function composeValue(raw: string) {
  const comment = raw.startsWith('#') ? 0 : raw.indexOf(' #');
  let end = comment === -1 ? raw.length : comment;
  while (end > 0 && raw[end - 1] === ' ') {
    end -= 1;
  }

  return raw.slice(0, end);
}

function supportedComposeValue(value: string) {
  if (value === '' || value === '[]' || value === '{}') {
    return true;
  }

  if (COMPOSE_BLOCK_SCALAR.test(value) || COMPOSE_QUOTED_SCALAR.test(value)) {
    return true;
  }

  return /^(?:[A-Za-z0-9_./$+]|-(?=[^ ]))/.test(value) && !/:(?: |$)/.test(value);
}

type ComposeLevel = { indent: number; keys: Set<string> | null; parentKey?: string };
type ComposeParent = { key: string | undefined } | null;

function acceptComposeEntry(
  levels: ComposeLevel[],
  indent: number,
  parent: ComposeParent,
  key: string | undefined,
) {
  let level = levels.at(-1)!;

  if (indent > level.indent) {
    if (parent === null) {
      return false;
    }

    level = { indent, parentKey: parent.key, keys: key === undefined ? null : new Set() };
    levels.push(level);
  } else {
    while (indent < level.indent) {
      levels.pop();
      level = levels.at(-1)!;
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

function inspectCompose(lines: string[]) {
  const levels: ComposeLevel[] = [{ indent: 0, keys: new Set() }];
  let parent: ComposeParent = null;
  let blockIndent: number | null = null;
  let serviceCount = 0;
  for (const raw of lines) {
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

    if (!supportedComposeValue(value) || !acceptComposeEntry(levels, indent, parent, key)) {
      return false;
    }

    parent = value === '' ? { key } : null;

    if (COMPOSE_BLOCK_SCALAR.test(value)) {
      blockIndent = indent;
    }

    if (levels.length === 1 && key === 'services' && value !== '') {
      return false;
    }

    if (levels[1]?.parentKey === 'services' && levels.length === 2) {
      if (key === undefined || value !== '') {
        return false;
      }

      serviceCount += 1;
    }
  }

  return serviceCount > 0;
}
