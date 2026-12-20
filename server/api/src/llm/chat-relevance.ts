import { reportBinding, type HistoryHead, type ReportBinding } from './history-contract.js';
import type { ReportContext, SafeFinding } from './report-context.js';
import { compareFindings } from './summary-context.js';

const checkTerms = {
  config:
    /^(?:config(?:uration)?|dockerfile|iac|root|uid|user|конфиг[а-яё]*|настрой[а-яё]*|(?:супер)?пользовател[а-яё]*|привилег[а-яё]*|прав(?:а|ам|ами|ах)?)$/iu,
  secret:
    /^(?:secrets?|credentials?|tokens?|passwords?|секрет[а-яё]*|утеч[а-яё]*|ключ[а-яё]*|токен[а-яё]*|парол[а-яё]*)$/iu,
  vuln: /^(?:vuln(?:erabilit(?:y|ies))?|cve|ghsa|dla|cvss|уязвимост[а-яё]*)$/iu,
};
const previousAnswer =
  /(?:^|[^\p{L}\p{N}_])(?:предыдущ[а-яё]*|выше|прошл[а-яё]*\s+(?:ответ[а-яё]*|вопрос[а-яё]*)|эт[а-яё]*\s+(?:находк[а-яё]*|уязвимост[а-яё]*|пакет[а-яё]*|совет[а-яё]*)|ты\s+(?:сказал[аи]?|ответил[аи]?|назвал[аи]?|упомянул[аи]?)|previous|last\s+(?:answer|reply)|earlier|that|those)(?![\p{L}\p{N}_])|^\s*(?:а\s|почему[?!.\s]*$|подробнее[?!.\s]*$|why[?!.\s]*$)/iu;
const followUp =
  /(?:^|\s)(?:это|он|она|оно|они|его|е[её]|него|не[её]|ним|ней|ними|этим|теперь|дальше|подробнее|уточни|поясни|почему)(?=$|[\s?.!,])|^\s*как\s+(?:исправить|устранить|проверить|обновить)[?!.\s]*$/iu;
const unnamedVersion =
  /(?:какая|какой|какую|до\s+какой|which|what)\s+(?:исправленн[а-яё]*\s+|установленн[а-яё]*\s+|fixed\s+|installed\s+)?(?:верси[а-яё]*|version)/iu;
const specificTarget = /\b(?:cve|ghsa|dla|temp)-|\bpackage\s+[@a-z0-9]|(?:^|\s)пакет[а-яё]*\s+[@a-z0-9]/iu;

function searchTerms(text: string) {
  const terms = new Set<string>();
  const withoutLabels = text.replace(
    /(?<![\p{L}\p{N}_@./-])(?:cve|ghsa|package|version|пакет[а-яё]*|верси[а-яё]*):/giu,
    ' ',
  );
  for (const match of withoutLabels.matchAll(/[@/]?[\p{L}\p{N}_][\p{L}\p{N}_.+~:!,/@-]*/gu)) {
    const token = match[0].replace(/[.,:!]+$/u, '');
    terms.add(token);
    // Both halves of npm's name@version syntax are independently searchable.
    const versionAt = token.indexOf('@', 1);

    if (versionAt !== -1) {
      terms.add(token.slice(0, versionAt));
      terms.add(token.slice(versionAt + 1));
    }

    // Commas also occur inside allowed Docker versions. Keep the token itself.
    for (const id of token.split(',').filter((part) => /^(?:cve|ghsa|temp|dla)-/iu.test(part))) {
      terms.add(id);
    }
  }

  return terms;
}

function questionFocus(question: string) {
  const terms = searchTerms(question);
  const folded = new Set([...terms].map((term) => term.toLowerCase()));
  const versionQuestion = /верси|version|релиз/iu.test(question);
  const noFix = /(?:без|нет)\s+(?:известн[а-яё]*\s+)?исправ|(?:no|without)\s+(?:known\s+)?fix|unfixed/iu.test(
    question,
  );

  return {
    terms,
    folded,
    checks: new Set(
      Object.entries(checkTerms)
        .filter(([, pattern]) => [...folded].some((term) => pattern.test(term)))
        .map(([check]) => check),
    ),
    previous:
      previousAnswer.test(question) ||
      (!specificTarget.test(question) && (unnamedVersion.test(question) || followUp.test(question))),
    versionQuestion,
    fixQuestion: noFix || (versionQuestion && /исправ|обнов|fix|upgrad|patch/iu.test(question)),
    noFix,
  };
}

function matchFinding(finding: SafeFinding, focus: ReturnType<typeof questionFocus>) {
  const targets = new Set<string>();
  const match = (kind: string, value: unknown, weight: number, caseInsensitive = false) => {
    if (typeof value !== 'string') {
      return 0;
    }

    const term = caseInsensitive ? value.toLowerCase() : value;

    if (!(caseInsensitive ? focus.folded : focus.terms).has(term)) {
      return 0;
    }

    targets.add(`${kind}:${term}`);

    return weight;
  };
  // An explicit advisory must outrank a different package plus version (8 + 4).
  const identity =
    match('finding', finding.findingId, 16, true) +
    match('advisory', finding.cveId ?? finding.advisoryId, 13, true);
  const packageName = match('package', finding.packageName, 8);
  const rule =
    match('rule', finding.ruleId, 8, true) +
    match('config', finding.classification, 8, true) +
    match('location', finding.location, 8, true);
  const version = (value: unknown) =>
    typeof value === 'string' && (focus.versionQuestion || packageName > 0 || !/^\d+$/u.test(value))
      ? match('version', value, 4)
      : 0;
  const versions = Math.max(
    version(finding.installedVersion),
    version(finding.fixedVersion),
    ...(Array.isArray(finding.fixedVersions) ? finding.fixedVersions.map(version) : []),
  );
  const check = focus.checks.has(finding.check);
  const ecosystem =
    typeof finding.ecosystem === 'string' && focus.folded.has(finding.ecosystem.toLowerCase());
  const fix = finding.fixedVersionReported ?? finding.reportedFix;
  const relevantFix = focus.fixQuestion && typeof fix === 'boolean' && fix !== focus.noFix;

  return {
    targets,
    exact: identity + packageName + rule + versions,
    topic: Number(check) + Number(ecosystem),
    relevantFix,
  };
}

export function sameChatReport(left: ReportBinding, right: ReportBinding): boolean {
  return (
    left.reportVersion === right.reportVersion &&
    left.scanId === right.scanId &&
    left.digest === right.digest &&
    left.platform === right.platform
  );
}

export function chatRelevance(report: ReportContext, head: HistoryHead, question: string) {
  const focus = questionFocus(question);
  const binding = reportBinding(report);
  const replies = head.turns.flatMap((turn, index) => {
    if (turn.state !== 'completed' || !turn.reply) {
      return [];
    }

    const matches = turn.reply.sources.map((source) => matchFinding(source.finding, focus));
    const exact = focus.folded.has(turn.id) ? 32 : Math.max(0, ...matches.map((match) => match.exact));
    const topic = focus.previous ? Math.max(0, ...matches.map((match) => match.topic)) : 0;

    return [{ turn, reply: turn.reply, index, exact, topic }];
  });
  replies.sort((a, b) => b.exact - a.exact || b.topic - a.topic || b.index - a.index);
  const reference = replies[0];
  const focusedReply = reference && (focus.previous || reference.exact > 0) ? reference : undefined;
  const matches = report.findings.map((finding) => ({ finding, ...matchFinding(finding, focus) }));
  // A newly named check takes precedence over a generic follow-up ("А что с ключами?").
  const usePreviousCitations = focus.previous && !matches.some((match) => match.exact > 0);
  const citedHere = new Set(
    (usePreviousCitations ? focusedReply : undefined)?.reply.sources
      .filter((source) => sameChatReport(source, binding))
      .map((source) => source.finding.findingId),
  );
  const ranked = matches.map((match) => ({
    ...match,
    previous:
      citedHere.has(match.finding.findingId) && (!focus.checks.size || focus.checks.has(match.finding.check)),
  }));
  ranked.sort(
    (a, b) =>
      b.exact - a.exact ||
      Number(b.previous) - Number(a.previous) ||
      b.topic - a.topic ||
      Number(b.relevantFix) - Number(a.relevantFix) ||
      compareFindings(a.finding, b.finding),
  );

  const explanations = replies.slice(0, 4).map(({ turn, reply, index }) => ({
    entry: { id: turn.id, text: reply.text, kind: 'hypothesis' as const },
    index,
    focused: turn.id === focusedReply?.turn.id,
  }));

  return { ranked, explanations };
}
