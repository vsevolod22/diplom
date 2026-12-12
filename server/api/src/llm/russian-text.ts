import { isDebianDlaId } from '../worker/public-image-evidence.js';
import type { SafeFinding } from './report-context.js';
import { tokenWitness, type GroundingWitness } from './grounding-witness.js';
import { insufficientRussian, type LanguageRejection, type LanguageTokenClass } from './language-rejection.js';

// This is a bounded script/identifier guard, not a language model or semantic-fidelity proof.
const tokenPattern = /(?<![\p{L}\p{N}_.])(?:C#|C\+\+|Node\.js|(?:CVE|TEMP|DLA)-[A-Za-z0-9-]+|[A-Za-z][A-Za-z0-9_+-]{0,79}|[0-9]+(?:\.[0-9]+)*(?:[-+][A-Za-z0-9.]+)?)(?![\p{L}\p{N}_]|\.(?=[\p{L}\p{N}_./]))/gu;
const names = new Set(['API', 'CPU', 'CVE', 'HTTP', 'HTTPS', 'JSON', 'RCE', 'SQL', 'SSL', 'TEMP', 'TLS', 'UTF', 'XML', 'XSS',
  'C#', 'C++', 'Node.js', 'OpenSSL', 'libxml2', 'Linux', 'Windows', 'Debian', 'Alpine', 'Phala']);
// Spelling is not authority: arbitrary CamelCase, snake_case and letter/digit words remain prose.
// Unknown technical proper names may fail closed rather than exempt untranslated English.
const technical = (token: string) => names.has(token) || /^CVE-\d{4}-\d{4,12}$/i.test(token) ||
  /^TEMP-\d{7}-[A-Fa-f0-9]{6}$/i.test(token) || isDebianDlaId(token) || /^[0-9]+(?:\.[0-9]+)*(?:-r[0-9]+)?$/.test(token);
export function technicalIdentifiers(text: string): string[] {
  return [...new Set((text.match(tokenPattern) ?? []).filter(technical))];
}
export function withoutPreservedIdentifiers(text: string, original: string): string {
  const allowed = new Set(technicalIdentifiers(original));
  return text.replace(tokenPattern, token => allowed.has(token) ? ' ' : token);
}
export function russianHumanText(text: string, reference: string): boolean {
  return russianHumanTextFailure(text, reference) === undefined;
}
// The boolean API and public diagnostics share this exact mask and acceptance
// decision, including the legacy identifier-only special case. Callback inputs
// are ephemeral positions in this local view, never diagnostic output.
export function russianHumanTextFailure(text: string, reference: string,
  classify?: (prose: string, firstLetter: number) => LanguageTokenClass): LanguageRejection | undefined {
  const prose = withoutPreservedIdentifiers(text, reference);
  const russian = prose.match(/[А-Яа-яЁё]/gu)?.length ?? 0;
  const other = prose.replace(/[А-Яа-яЁё]/gu, '').match(/\p{L}/gu) ?? [];
  if (!russian && !other.length) {
    if (reference.includes(text) && (technicalIdentifiers(text).length > 0 || /^[\d\s.,:+-]+$/.test(text))) return undefined;
  } else if (russian >= 3 && other.length === 0) return undefined;
  // Preserve the minimum-Russian predicate's priority. No token is blamed when
  // the text fails that predicate, even if non-Russian letters are also present.
  if (russian < 3) return insufficientRussian();
  const latin = other.some(letter => /\p{Script=Latin}/u.test(letter));
  const otherScript = other.some(letter => !/\p{Script=Latin}/u.test(letter));
  const first = /(?![А-Яа-яЁё])\p{L}/u.exec(prose);
  return Object.freeze({ reason: latin && otherScript ? 'mixed' : latin ? 'residual_latin' : 'residual_other_script',
    tokenClass: first && classify ? classify(prose, first.index) : 'indeterminate' });
}
export const advisoryIdentifiers = (text: string): string[] =>
  [...new Set(text.match(/\b(?:CVE|GHSA|TEMP|DLA)-[A-Za-z0-9-]+/gi) ?? [])].sort();
export function groundedIdentifiers(text: string, reference: unknown): boolean {
  return advisoryGroundingWitness(text, reference) === undefined;
}
// Only the structured fields of the cited rows identify packages and versions.
// Scanner summaries are free text and may mention unrelated releases or CVEs.
const sourceToken = /(?<![\p{L}\p{N}_./@+-])[@a-zA-Z0-9][a-zA-Z0-9._/@+-]*(?<!\.)(?=$|[\s,;:!?«»—–)`*\]]|\.(?![\p{L}\p{N}_.]))/gu;
const fixLabel = /(?:исправлен[аоы]?|исправление|исправленная версия|обновить|обновите|обновление)\s*(?:(?:в|до|на)\s+)?(?:верси[ияю]\s*)?[:—–\s«[`*]*$/iu;
const installedLabel = /(?:установлен[аоы]?|установленная версия|текущая версия)\s*(?:версия\s*)?[:—–\s«[`*]*$/iu;
const lineLabel = /(?:строк[аеуи]|стр\.)\s*[:№]?\s*$/iu;
const pairedFixes = /^\s*для\s+(\S+)\s+и\s+(\S+)\s+исправления\s+в\s+(\d+(?:\.\d+)+)\s+и\s+(\d+(?:\.\d+)+)\s+соответственно[.!]?\s*$/iu;
const reverseLine = /(?:^\s*|,\s*а\s+)на\s+(?:строке|стр\.)\s*[:№]?\s*$/iu;
const followingRule = /^\s+(?:сработало\s+правило\s+|[—–]\s*(?:правило\s+)?)([\w./@+-]+?)(?=[.,!]?$|[,\s])/iu;

function matchesSourceToken(token: string, prefix: string, row: SafeFinding) {
  if (lineLabel.test(prefix) && /^\d+$/u.test(token)) return token === String(row.line);
  if (token === row.packageName || token === row.advisoryId || token === row.ruleId) return true;
  const matches = (version: unknown) => typeof version === 'string' &&
    (token === version || (row.packageName && token === `${row.packageName}@${version}`));
  const installed = matches(row.installedVersion);
  const fixed = matches(row.fixedVersion) || (Array.isArray(row.fixedVersions) && row.fixedVersions.some(matches));
  if (fixLabel.test(prefix)) return fixed;
  if (installedLabel.test(prefix)) return installed;
  return installed || fixed;
}

export function withoutSourceIdentities(text: string, findings: readonly SafeFinding[]): string {
  // Keep a comparison's two clauses independent. A comma alone does not
  // release the current package: "у X, по данным отчёта, исправление в …".
  return text.split(/(?<=[!?;\n])|(?<!стр\.)(?<=\.)(?=\s)/iu).map(sentence => {
    const pair = pairedFixes.exec(sentence);
    if (pair) {
      const [, first, second, left, right] = pair;
      const fixed = (name: string, version: string) => findings.some(row =>
        row.packageName === name && (row.fixedVersion === version ||
          (Array.isArray(row.fixedVersions) && row.fixedVersions.includes(version))));
      if (!fixed(first, left) || !fixed(second, right)) return sentence;
      return sentence.replace(sourceToken, ' ');
    }
    const tokens = new Set(sentence.match(sourceToken));
    const subjects = new Map<string, SafeFinding[]>();
    for (const token of tokens) {
      const named = findings.filter(row => token === row.ruleId || token === row.packageName ||
        (row.packageName && token.startsWith(`${row.packageName}@`) && matchesSourceToken(token, '', row)));
      if (named.length) subjects.set(token, named);
    }
    let rows = subjects.values().next().value ?? findings;
    return sentence.replace(sourceToken, (token, offset: number) => {
      rows = subjects.get(token) ?? rows;
      const advisories = rows.filter(row => typeof row.advisoryId === 'string' && tokens.has(row.advisoryId));
      const candidates = advisories.length ? advisories : rows;
      const prefix = sentence.slice(0, offset);
      if (/^\d+$/u.test(token) && reverseLine.test(prefix)) {
        const rule = followingRule.exec(sentence.slice(offset + token.length))?.[1];
        if (rule) return findings.some(row => row.ruleId === rule && String(row.line) === token) ? ' ' : token;
      }
      return candidates.some(row => matchesSourceToken(token, prefix, row)) ? ' ' : token;
    });
  }).join('');
}

// Reject direct assertions of events which a static scan cannot observe.
// Questions, conditional advice and negated claims are not affirmative statements.
export function unsupportedStaticClaim(text: string, evidence: readonly SafeFinding[]) {
  const assertion = /(?:^|[.!?;]\s+)(?:утечка подтверждена|ключ (?:уже )?украден|(?:сервис|контейнер|процесс) (?:уже )?запущен(?: с правами суперпользователя)?|уязвимость (?:уже )?эксплуатируется|образ безопасен)(?=$|[.!;])/iu;
  if (assertion.test(text)) return true;
  return evidence.some(row => typeof row.summary === 'string' && row.summary.length >= 20 &&
    text.toLowerCase().includes(row.summary.toLowerCase()));
}

export function advisoryGroundingWitness(text: string, reference: unknown): GroundingWitness | undefined {
  const allowed = new Set(advisoryIdentifiers(JSON.stringify(reference)));
  // Preserve the existing sorted-unique check order, not textual occurrence order.
  // A deduplicated ID may have several occurrences with different boundaries.
  for (const id of advisoryIdentifiers(text)) {
    if (!allowed.has(id)) return tokenWitness(id, 'no_cited_value_match', 'indeterminate');
  }
  return undefined;
}
// Permit the exact standalone runtime brand, not domains, URLs, paths or differently cased hostnames.
export function withoutRuntimeBrand(text: string): string {
  return text.replace(/(?<![\p{L}\p{N}_./@])Node\.js(?=$|[\s,;!()]|\.(?=$|\s))/gu, 'Runtime');
}
