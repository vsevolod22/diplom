import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import { isDebianDlaId } from '../worker/public-image-evidence.js';
import type { ReportContext, SafeFinding } from './report-context.js';
import { tokenWitness, type GroundingWitness } from './grounding-witness.js';
import {
  insufficientRussian,
  type LanguageRejection,
  type LanguageTokenClass,
} from './language-rejection.js';

// This is a bounded script/identifier guard, not a language model or semantic-fidelity proof.
const tokenPattern =
  /(?<![\p{L}\p{N}_.])(?:C#|C\+\+|Node\.js|(?:CVE|TEMP|DLA)-[A-Za-z0-9-]+|[A-Za-z][A-Za-z0-9_+-]{0,79}|[0-9]+(?:\.[0-9]+)*(?:[-+][A-Za-z0-9.]+)?)(?![\p{L}\p{N}_]|\.(?=[\p{L}\p{N}_./]))/gu;
const names = new Set([
  'API',
  'CPU',
  'CVE',
  'HTTP',
  'HTTPS',
  'JSON',
  'RCE',
  'SQL',
  'SSL',
  'TEMP',
  'TLS',
  'UTF',
  'XML',
  'XSS',
  'C#',
  'C++',
  'Node.js',
  'OpenSSL',
  'libxml2',
  'Linux',
  'Windows',
  'Debian',
  'Alpine',
  'Phala',
]);
// Spelling is not authority: arbitrary CamelCase, snake_case and letter/digit words remain prose.
// Unknown technical proper names may fail closed rather than exempt untranslated English.
const technical = (token: string) =>
  names.has(token) ||
  /^CVE-\d{4}-\d{4,12}$/i.test(token) ||
  /^TEMP-\d{7}-[A-Fa-f0-9]{6}$/i.test(token) ||
  isDebianDlaId(token) ||
  /^[0-9]+(?:\.[0-9]+)*(?:-r[0-9]+)?$/.test(token);
export function technicalIdentifiers(text: string): string[] {
  return [...new Set((text.match(tokenPattern) ?? []).filter(technical))];
}
export function withoutPreservedIdentifiers(text: string, original: string): string {
  const allowed = new Set(technicalIdentifiers(original));

  return text.replace(tokenPattern, (token) => (allowed.has(token) ? ' ' : token));
}
export function russianHumanText(text: string, reference: string): boolean {
  return russianHumanTextFailure(text, reference) === undefined;
}
// The boolean API and public diagnostics share this exact mask and acceptance
// decision, including the legacy identifier-only special case. Callback inputs
// are ephemeral positions in this local view, never diagnostic output.
export function russianHumanTextFailure(
  text: string,
  reference: string,
  classify?: (prose: string, firstLetter: number) => LanguageTokenClass,
): LanguageRejection | undefined {
  const prose = withoutPreservedIdentifiers(text, reference);
  const russian = prose.match(/[А-Яа-яЁё]/gu)?.length ?? 0;
  const other = prose.replace(/[А-Яа-яЁё]/gu, '').match(/\p{L}/gu) ?? [];

  if (!russian && !other.length) {
    if (reference.includes(text) && (technicalIdentifiers(text).length > 0 || /^[\d\s.,:+-]+$/.test(text))) {
      return undefined;
    }
  } else if (russian >= 3 && other.length === 0) {
    return undefined;
  }

  // Preserve the minimum-Russian predicate's priority. No token is blamed when
  // the text fails that predicate, even if non-Russian letters are also present.
  if (russian < 3) {
    return insufficientRussian();
  }

  const latin = other.some((letter) => /\p{Script=Latin}/u.test(letter));
  const otherScript = other.some((letter) => !/\p{Script=Latin}/u.test(letter));
  const first = /(?![А-Яа-яЁё])\p{L}/u.exec(prose);

  return Object.freeze({
    reason: latin && otherScript ? 'mixed' : latin ? 'residual_latin' : 'residual_other_script',
    tokenClass: first && classify ? classify(prose, first.index) : 'indeterminate',
  });
}
export const advisoryIdentifiers = (text: string): string[] =>
  [...new Set(text.match(/\b(?:CVE|GHSA|TEMP|DLA)-[A-Za-z0-9-]+/gi) ?? [])].sort();
export function groundedIdentifiers(text: string, reference: unknown): boolean {
  return advisoryGroundingWitness(text, reference) === undefined;
}
// Only the structured fields of the cited rows identify packages and versions.
// Scanner summaries are free text and may mention unrelated releases or CVEs.
const sourceToken =
  /(?<![\p{L}\p{N}_./@+-])[@a-zA-Z0-9][a-zA-Z0-9._/@+-]*(?<!\.)(?=$|[\s,;:!?«»“”„"—–→)`*\]]|\.(?![\p{L}\p{N}_.]))/gu;
const dockerIdentityToken =
  /(?<![\p{L}\p{N}_./@+~:-])[@a-zA-Z0-9](?:[a-zA-Z0-9._/@+~-]|[:!,](?=[A-Za-z0-9]))*(?<!\.)(?=$|[\s,;:!?«»“”„"—–→)`*\]]|\.(?![\p{L}\p{N}_.]))/gu;
const fixLabel =
  /(?:^|[\s:])(?:(?:(?:исправлен[аоы]?|исправление|исправленн(?:ая версия|ую версию|ой версии)|(?:верси[ияю] )?с исправлением|обновить|обновите|обновление)(?:\s+указан[оаы]?\s+как)?\s*(?:(?:в|до|на)\s+)?|до\s+)(?:верси[ияю]\s*)?)[:—–\s«“„"[`*]*$|→\s*$/iu;
const installedLabel =
  /(?:установлен[аоы]?|установленная версия|текущая версия)\s*(?:версия\s*)?[:—–\s«[`*]*$/iu;
const versionLabel = /(?:^|[^\p{L}])верси[ияю]\s*[:—–\s«“„"[`*]*$/iu;
const packageVersionLabel = /^\s+верси[ияю]\s+[:—–\s«“„"[`*]*$/iu;
const upgradeTail = /^[»”"`*\]]*(?:\s+(?:до|с исправлением)\s+(?=[«“„"[`*]*[0-9])|\s*→\s*|,\s*исправлен)/iu;
const lineLabel = /(?:строк[аеуи]|стр\.)\s*[:№]?\s*$/iu;
const pairedFixes =
  /^\s*для\s+(\S+)\s+и\s+(\S+)\s+исправления\s+в\s+(\d+(?:\.\d+)+)\s+и\s+(\d+(?:\.\d+)+)\s+соответственно[.!]?\s*$/iu;
const reverseLine = /(?:^\s*|,\s*а\s+)на\s+(?:строке|стр\.)\s*[:№]?\s*$/iu;
const followingRule = /^\s+(?:сработало\s+правило\s+|[—–]\s*(?:правило\s+)?)([\w./@+-]+?)(?=[.,!]?$|[,\s])/iu;
// Permit an OS name in a translated advisory only. Free-form scanner text
// is never an authority for package names, identifiers or versions.
const platformTerm = /(?<![\p{L}\p{N}_./@:+-])(?:Windows|Linux|macOS)(?=$|[\s,;!?()]|\.(?=$|\s))/gu;
const platformContext =
  /(?:^|\s)(?:в|на|под|для|команд(?:ы|у|ами)?|сценари(?:й|я|и|ев)|систем(?:а|е|ы|у)|платформ(?:а|е|ы|у)|ОС)\s+[«“"]?$/iu;

function matchesSourceToken(
  token: string,
  prefix: string,
  row: SafeFinding,
  advisoryId: unknown,
  installedClaim: boolean,
) {
  // In "обновите пакет с X до Y", the verb governs the target release,
  // not the package name that immediately follows the verb.
  if (token === row.packageName && /[A-Za-z]/u.test(token) && /(?:^|\s)обнови(?:те|ть)\s+$/iu.test(prefix)) {
    return true;
  }

  if (lineLabel.test(prefix) && /^\d+$/u.test(token)) {
    return token === String(row.line);
  }

  const matches = (version: unknown) =>
    typeof version === 'string' &&
    (token === version || (row.packageName && token === `${row.packageName}@${version}`));
  const installed = matches(row.installedVersion);
  const fixed =
    matches(row.fixedVersion) || (Array.isArray(row.fixedVersions) && row.fixedVersions.some(matches));

  if (fixLabel.test(prefix)) {
    return fixed;
  }

  if (installedClaim || installedLabel.test(prefix)) {
    return installed;
  }

  // An integer can be an exact scanner version. Require a version/identity
  // phrase before attributing it to a package, never to a count or score.
  if (/^\d+$/u.test(token) && !versionLabel.test(prefix)) {
    return false;
  }

  return installed || fixed || token === row.packageName || token === advisoryId || token === row.ruleId;
}

// Some answers give the identifiers (or fixes) as a second list. Pair them
// in prose order, never in the provider's arbitrary citation order. Return the
// original sentence on a mismatch so that its unverified numbers remain visible.
function bindParallelLists(sentence: string, findings: readonly SafeFinding[]) {
  const suffix =
    /(: обнаружены (критические )?|; сканер сообщает исправления |; исправления указаны как |; для них указаны версии исправления )([^:;]+?)(?: соответственно)?[.!]?$/iu.exec(
      sentence,
    );

  if (!suffix) {
    return sentence;
  }

  const claims = sentence.slice(0, suffix.index);
  const tokens = claims.match(sourceToken) ?? [];
  const packages = tokens.filter((token) => findings.some((row) => row.packageName === token));

  if (packages.length < 2) {
    return sentence;
  }

  const values = suffix[3].split(/, | и /u);
  const fixes = suffix[1].startsWith(';');
  const critical = suffix[2] || /: это критические уязвимости$/iu.test(claims);
  const ids = tokens.filter((token) => findings.some((row) => row.advisoryId === token));
  const valid =
    packages.length === values.length &&
    (!fixes || ids.length === packages.length) &&
    packages.every((name, i) =>
      findings.some(
        (row) =>
          row.packageName === name &&
          (!critical || row.severity === 'CRITICAL') &&
          (fixes
            ? row.advisoryId === ids[i] &&
              (row.fixedVersion === values[i] ||
                (Array.isArray(row.fixedVersions) && row.fixedVersions.includes(values[i])))
            : row.advisoryId === values[i]),
      ),
    );

  return valid ? claims + suffix[1] : null;
}

export function withoutSourceIdentities(
  text: string,
  findings: readonly SafeFinding[],
  publicImage = false,
): string {
  // Keep a comparison's two clauses independent. A comma alone does not
  // release the current package: "у X, по данным отчёта, исправление в …".
  const sentences: string[] = [];
  // Keep the relative clause with its antecedent for positional validation.
  const clauses = publicImage
    ? text
    : text.replace(/\. Для них указаны версии исправления /gu, '; для них указаны версии исправления ');
  // The GitHub report calls dependency manifests «lock-файл». Recognise
  // only this Russian compound, not a path, filename, or standalone "lock".
  const prose =
    !publicImage && findings.some((row) => row.check === 'vuln')
      ? clauses.replace(
          /(^|[\s(«“"])lock[-‑](файл(?:а|у|е|ом|ы|ов|ам|ами|ах)?)(?=$|[\s,;:!?»”")]|\.(?:\s|$))/giu,
          '$1$2',
        )
      : clauses;
  for (const raw of prose.split(/(?<=[!?\n])|(?<!стр\.)(?<=\.)(?=\s)/iu)) {
    const bound = publicImage ? raw : bindParallelLists(raw, findings);

    if (bound === null) {
      return text;
    }

    sentences.push(...bound.split(/(?<=;)/u));
  }
  const nextAdvisory = /(?:,\s+|\s+и\s+)(?=(?:CVE|GHSA|DLA|TEMP)-[A-Za-z0-9])/giu;
  const chunks = sentences.flatMap((sentence) => {
    let start = 0;
    const claims: string[] = [];
    for (const delimiter of sentence.matchAll(nextAdvisory)) {
      const before = sentence.slice(start, delimiter.index);

      if (!advisoryIdentifiers(before).length) {
        continue;
      }

      claims.push(before);
      start = delimiter.index + delimiter[0].length;
    }

    return [...claims, sentence.slice(start)];
  });
  const identityToken = publicImage ? dockerIdentityToken : sourceToken;
  let prevCandidates = findings;

  return chunks
    .map((sentence, index) => {
      const pair = publicImage ? null : pairedFixes.exec(sentence);

      if (pair) {
        const [, first, second, left, right] = pair;
        const fixed = (name: string, version: string) =>
          findings.some(
            (row) =>
              row.packageName === name &&
              (row.fixedVersion === version ||
                (Array.isArray(row.fixedVersions) && row.fixedVersions.includes(version))),
          );

        if (!fixed(first, left) || !fixed(second, right)) {
          return sentence;
        }

        return sentence.replace(sourceToken, ' ');
      }

      const tokens = new Set(sentence.match(identityToken));
      const advisoryId = (row: SafeFinding) => (publicImage ? row.cveId : row.advisoryId);
      const subjects = new Map<string, SafeFinding[]>();
      for (const token of tokens) {
        const named = findings.filter(
          (row) =>
            token === row.ruleId ||
            token === row.packageName ||
            (row.packageName &&
              token.startsWith(`${row.packageName}@`) &&
              matchesSourceToken(token, '', row, advisoryId(row), false)),
        );

        if (named.length) {
          subjects.set(token, named);
        }
      }
      const carry = chunks[index - 1]?.endsWith(';') && /^\s*исправлен/iu.test(sentence);
      // "Обновить A, B и C с X до Y" attributes both releases to every
      // package. Bind the pair together, not just to the last name in the list.
      const names = [...subjects.keys()];
      const list = `${names.slice(0, -1).join(', ')} и ${names.at(-1)}`;

      if (names.length > 1 && sentence.includes(list)) {
        const upgrade =
          /^(?: с (?:версии )?([\w.+~-]+))? до (?:версии )?([\w.+~-]+)(?<!\.)(?=$|[,;!\s]|\.(?:\s|$))/u.exec(
            sentence.slice(sentence.indexOf(list) + list.length),
          );

        if (
          upgrade &&
          ![...subjects.values()].every((group) =>
            group.some(
              (row) =>
                (!upgrade[1] || row.installedVersion === upgrade[1]) &&
                (row.fixedVersion === upgrade[2] ||
                  (Array.isArray(row.fixedVersions) && row.fixedVersions.includes(upgrade[2]))),
            ),
          )
        ) {
          return sentence;
        }
      }

      let rows = subjects.values().next().value ?? (carry ? prevCandidates : findings);
      let subjectEnd = -1;

      return sentence.replace(identityToken, (token, offset: number) => {
        const subject = subjects.get(token);

        if (subject) {
          rows = subject;
          subjectEnd = offset + token.length;
        }

        const advisories = rows.filter((row) => tokens.has(String(advisoryId(row))));
        const candidates = advisories.length ? advisories : rows;
        prevCandidates = candidates;
        const prefix = sentence.slice(0, offset);
        const suffix = sentence.slice(offset + token.length);

        if (
          !publicImage &&
          !subject &&
          platformContext.test(prefix) &&
          (token === 'Windows' || token === 'Linux' || token === 'macOS') &&
          candidates.some(
            (row) =>
              row.check === 'vuln' &&
              typeof row.summary === 'string' &&
              row.summary.match(platformTerm)?.includes(token),
          )
        ) {
          return ' ';
        }

        // A standalone severity-qualified CVE is a category, not an identifier
        // or a package. Require that category in the bound rows for this clause.
        if (token === 'CVE' && /(?:^|\s)критическ(?:ая|ий|ие|их|ими|ой|ую)\s+$/iu.test(prefix)) {
          const critical = (row: SafeFinding) =>
            row.severity === 'CRITICAL' && /^CVE-\d{4}-\d{4,}$/u.test(String(advisoryId(row)));

          if (candidates.some(critical) && [...subjects.values()].every((group) => group.some(critical))) {
            return ' ';
          }
        }

        if (!publicImage && /^\d+$/u.test(token) && reverseLine.test(prefix)) {
          const rule = followingRule.exec(suffix)?.[1];

          if (rule) {
            return findings.some((row) => row.ruleId === rule && String(row.line) === token) ? ' ' : token;
          }
        }

        const afterSubject = subjectEnd >= 0 ? sentence.slice(subjectEnd, offset) : undefined;
        // In "package X с CVE-…, исправление Y" the advisory before the
        // comma isn't a version. It still has to match this package's row.
        const identity =
          subject?.some((row) => token === row.packageName && /[A-Za-z]/u.test(token)) ||
          candidates.some((row) => token === advisoryId(row));
        const installedClaim =
          (!identity && upgradeTail.test(suffix)) ||
          (afterSubject !== undefined &&
            (packageVersionLabel.test(afterSubject) ||
              (/^\d+$/u.test(token) && /^\s+$/u.test(afterSubject))));

        return candidates.some(
          (row) =>
            (!publicImage || row.check === 'vuln') &&
            matchesSourceToken(token, prefix, row, advisoryId(row), installedClaim),
        )
          ? ' '
          : token;
      });
    })
    .join(' ');
}

// Numeric report metadata and cited package versions are different authorities.
// Only these bounded coverage phrases may use the report's omission counts.
export function withoutSourceOmissionCounts(text: string, report: ReportContext): string {
  if (report.scope !== GITHUB_SCAN_SCOPE) {
    return text;
  }

  const { omittedFiles, contextSelection } = report;
  const fileCount =
    /(?<![\p{L}\p{N}]|не )((?:пропущен|исключен)[оы] |не (?:проверен|проанализирован)[оы] )([0-9]+)( фай(?:л|ла|лов))(?!\p{L})/giu;
  const filesExcluded =
    /(?<![\p{L}\p{N}_./@:+~!,-]|не )([0-9]+)( фай(?:л|ла|лов) (?:(?:пропущен|исключ[её]н)[оы]|не (?:проверен|проанализирован)[оы]))(?!\p{L})/giu;
  const omittedTogether =
    /(?<![\p{L}\p{N}]|не )(пропущен[оы] )([0-9]+)( фай(?:л|ла|лов) и )([0-9]+)( наход(?:ка|ки|ок))(?!\p{L})/giu;
  const findingCount =
    /(?<![\p{L}\p{N}_./@:+~!,-]|не )([0-9]+)( (?:не показанн(?:ая|ые|ых)|не включ[её]нн(?:ая|ые|ых) в контекст) наход(?:ка|ки|ок))(?!\p{L})/giu;
  const missingResults =
    /(?<![\p{L}\p{N}])(результаты по )([0-9]+)( находкам не (?:приведены|показаны))(?!\p{L})/giu;
  const shownInChat =
    /(?<![\p{L}\p{N}]|не )((?:(?:в (?:чате|контексте чата) (?:показан[оы]|приведен[оы]|доступн[оы]))|в чат (?:вошл[ои]|включен[оы])) (?:только )?)([0-9]+)( из )([0-9]+)( наход(?:ка|ки|ок))(?!\p{L})/giu;
  const selectedInContext =
    /(?<![\p{L}\p{N}]|не )(в контексте отч[её]та выбран[оы] )([0-9]+)( наход(?:ка|ки|ок) из )([0-9]+)(?=$|[,;!?]|\.(?:\s|$))/giu;
  const mask = (value: string, expected: number | undefined) => (value === String(expected) ? ' ' : value);

  return text
    .replace(
      omittedTogether,
      (_all, prefix, files, middle, findings, end) =>
        prefix + mask(files, omittedFiles) + middle + mask(findings, contextSelection?.omittedFindings) + end,
    )
    .replace(fileCount, (_all, prefix, files, end) => prefix + mask(files, omittedFiles) + end)
    .replace(filesExcluded, (_all, files, end) => mask(files, omittedFiles) + end)
    .replace(findingCount, (_all, findings, end) => mask(findings, contextSelection?.omittedFindings) + end)
    .replace(
      missingResults,
      (_all, prefix, findings, end) => prefix + mask(findings, contextSelection?.omittedFindings) + end,
    )
    .replace(
      selectedInContext,
      (_all, prefix, selected, middle, total) =>
        prefix +
        mask(selected, contextSelection?.selectedFindings) +
        middle +
        mask(total, contextSelection?.totalFindings),
    )
    .replace(
      shownInChat,
      (_all, prefix, selected, middle, total, end) =>
        prefix +
        mask(selected, contextSelection?.selectedFindings) +
        middle +
        mask(total, contextSelection?.totalFindings) +
        end,
    );
}

// Two known provider spellings have unambiguous Russian equivalents. These
// replacements run after checking raw text; they never mask IDs or other Latin.
export function localizeSourceChatTerms(text: string, report: ReportContext): string {
  const sbom = report.coverage.sbom;
  const compositionExcluded =
    sbom && typeof sbom === 'object' && 'outcome' in sbom && sbom.outcome === 'excluded';
  const noRuntimeEvidence =
    /^(?:(?:,\s+| и )(?:эксплуатация|утечки?|исправления между коммитами))* не (?:доказан[оы]?|подтвержд[её]н[оы]?|проверялся)(?!\p{L})/iu;

  return text.replace(
    /(?<![\p{L}\p{N}_/@.:-])(?:runtime[-‑ ]доступ|SBOM исключ[её]н)(?![\p{L}\p{N}_/@:-])/giu,
    (phrase, offset: number) => {
      let russian: string;

      if (/^runtime/iu.test(phrase)) {
        if (!noRuntimeEvidence.test(text.slice(offset + phrase.length))) {
          return phrase;
        }

        russian = 'доступ при работе';
      } else {
        if (!compositionExcluded) {
          return phrase;
        }

        russian = 'состав исключён';
      }

      return !offset || /[.!?]\s+$/u.test(text.slice(0, offset))
        ? russian[0].toUpperCase() + russian.slice(1)
        : russian;
    },
  );
}

// Reject direct assertions of events which a static scan cannot observe.
// Questions, conditional advice and negated claims are not affirmative statements.
export function unsupportedStaticClaim(text: string, evidence: readonly SafeFinding[]) {
  const assertion =
    /(?:^|[.!?;]\s+)(?:утечка подтверждена|ключ (?:уже )?украден|(?:сервис|контейнер|процесс) (?:уже )?запущен(?: с правами суперпользователя)?|уязвимость (?:уже )?эксплуатируется|образ безопасен|доступ при (?:работе|выполнении) (?:подтвержд[её]н|доказан))(?=$|[.!;])/iu;

  if (assertion.test(text)) {
    return true;
  }

  return evidence.some(
    (row) =>
      typeof row.summary === 'string' &&
      row.summary.length >= 20 &&
      text.toLowerCase().includes(row.summary.toLowerCase()),
  );
}

export function advisoryGroundingWitness(text: string, reference: unknown): GroundingWitness | undefined {
  const allowed = new Set(advisoryIdentifiers(JSON.stringify(reference)));
  // Preserve the existing sorted-unique check order, not textual occurrence order.
  // A deduplicated ID may have several occurrences with different boundaries.
  for (const id of advisoryIdentifiers(text)) {
    if (!allowed.has(id)) {
      return tokenWitness(id, 'no_cited_value_match', 'indeterminate');
    }
  }

  return undefined;
}
// Permit the exact standalone runtime brand, not domains, URLs, paths or differently cased hostnames.
export function withoutRuntimeBrand(text: string): string {
  return text.replace(/(?<![\p{L}\p{N}_./@])Node\.js(?=$|[\s,;!()]|\.(?=$|\s))/gu, 'Runtime');
}
