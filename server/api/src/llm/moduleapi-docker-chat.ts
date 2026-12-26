import type { ReportContext } from './report-contract.js';

// Guard specific regressions in new Docker prose. The scanner can observe image
// metadata; neither process privileges nor the UI's score are in the chat data.
const transliteratedDirective =
  /(?:^|, |: | и )(?:в [^,]+ )?(?:задайте|укажите|добавьте|используйте|напишите) (?:[^,]+ )?«?юзер(?!\p{L})|^«?юзер (?:сто|ноль|тысяча)»?$/u;
const checkedLaunch = new RegExp(
  '^(?:(?:реально |фактически |действительно )?проверен[ыо]?|сканер проверил) ' +
    '(?:(?:секреты|конфигураци[яю]|уязвимости)(?:, | и ))*' +
    'запуск(?: (?:образа|контейнера|процесса))? с правами суперпользователя$',
  'u',
);
const assertedRoot = new RegExp(
  '(?:^|[,—:] |, (?:а |и ))(?:также |при этом |по умолчанию |по данным отчета )?' +
    '(?:(?:контейнер|процесс|образ) (?:(?:действительно|фактически|реально|уже|по умолчанию) )?' +
    '(?:запускается|запущен|работает|выполняется)|' +
    '(?:(?:(?:текущая |проверенная )?(?:проверка|конфигурация|сканер|отчет)' +
    '(?: (?:образа|конфигурации|пользователя))? (?:уже проверена и )?' +
    '(?:выявил|обнаружил|показал|подтвердил)[ао]?|найден|выявлен|обнаружен|подтвержден) )' +
    'запуск(?: (?:образа|контейнера|процесса))?) ' +
    '(?:с правами|от(?: имени)?|под учетной записью) суперпользователя(?!\\p{L})',
  'u',
);
const contradictoryCheck =
  /(?:^| )проверьте, что [^,]+ непривилегированного пользователя, (?:а |и )?(?:процесс|контейнер) действительно запускается с правами суперпользователя(?:,|$)/u;
const clauseBoundary =
  /, (?:поэтому |(?:а )?(?=(?:проверка конфигурации|конфигурация (?:уже |выявила|обнаружила|проверена)|индекс безопасности )))/u;

const score = '(?:индекс безопасности|значение индекса(?: безопасности)?)(?: образа)?';
const reportOrUi = 'в (?:(?:самом |полном )?отчете|интерфейсе|карточке отчета)';
const absent = '(?:отсутствует|не (?:указано?|отображается|показано?|приведено?))';
const missingScore = new RegExp(
  `^(?:(?:${reportOrUi} )?${score}(?: ${reportOrUi})? ${absent}(?: ${reportOrUi})?|` +
    `${reportOrUi} (?:${absent} ${score}|нет (?:значения )?индекса безопасности(?: образа)?))$`,
  'u',
);
const deniedCalculation =
  /(?:^|: |, )(?:в отчете|в нем) (?:нет (?:подтвержденного индекса|расчета индекса)|не предусмотрен (?:подтвержденный )?расчет (?:такого )?индекса)(?!\p{L})/u;
const refersToScore = /индекс[а-я]* безопасности(?!\p{L})/u;
const deniesMentionedScore = new RegExp(
  `^(?:(?:${reportOrUi} )?он(?: ${reportOrUi})? ${absent}(?: ${reportOrUi})?|${reportOrUi} (?:его нет|он не указан))$`,
  'u',
);
const claimedScoreInChat = new RegExp(
  `^(?:${score} (?:есть|указан|приведен|доступен) в (?:переданных данных|данных чата)|` +
    `в (?:переданных данных|данных чата) (?:есть|указан|приведен|доступен) ${score})$`,
  'u',
);
// Spelled-out dotted or revision versions are not usable package identifiers.
const versionInWords =
  /(?:^| )верси[ияю] [а-я ]{1,72} (?:точка|целых|(?:— |минус |дефис )?эр) (?:ноль|од[иу]|дв|тр|четыр|пят|шест|сем|восем|дев|десят)/u;
const advisoryInWords =
  /(?<![а-я])(?:све|цве|си[ -]ви[ -]и|джи[ -]эйч[ -]эс[ -]эй)[ -]+(?:нол|од[ни]|дв|тр|четыр|пят|шест|сем|восем|дев|десят|тысяч)/u;
const unsupportedVulnerabilityStatus =
  /^(?:проверка уязвимостей (?:успешно (?:выполнена|завершена|прошла)|завершилась успешно)|(?:уязвимостей не (?:найдено|обнаружено)|уязвимости не (?:найдены|обнаружены)))(?:$|, )/u;

export function unsupportedModuleApiDockerClaim(text: string, report: ReportContext): boolean {
  const prose = text
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .replace(/[#*_`]/gu, '');

  if (
    advisoryInWords.test(prose) ||
    /(?:^|[ «])(?:геддаусер|юзерадд|аддюзер|юзерэдд)(?!\p{L})/u.test(prose)
  ) {
    return true;
  }

  const vulnerability = report.coverage.vuln;
  const vulnChecked =
    vulnerability &&
    typeof vulnerability === 'object' &&
    'outcome' in vulnerability &&
    vulnerability.outcome === 'checked';
  let scoreMentioned = false;
  for (const sentence of prose.match(/[^.!?;\n]+[.!?;]?/gu) ?? []) {
    // Keep questions, negation, conditional advice and scoped limits outside the
    // guard. Only match specific affirmative clauses, not keywords anywhere.
    if (sentence.endsWith('?')) {
      continue;
    }

    const normalized = sentence
      .replace(/[.!;]$/u, '')
      .trim()
      .replace(/\s+/gu, ' ')
      .replace(/администратора(?!\p{L})/gu, 'суперпользователя');

    if (
      transliteratedDirective.test(normalized) ||
      contradictoryCheck.test(normalized) ||
      deniedCalculation.test(normalized) ||
      versionInWords.test(normalized)
    ) {
      return true;
    }

    // Preserve internal lists and attribution (e.g. «секреты, конфигурация и
    // запуск»). Only split independent findings and a following consequence.
    for (const clause of normalized.split(clauseBoundary)) {
      if (
        checkedLaunch.test(clause) ||
        assertedRoot.test(clause) ||
        missingScore.test(clause) ||
        claimedScoreInChat.test(clause) ||
        (scoreMentioned && deniesMentionedScore.test(clause)) ||
        (!vulnChecked && unsupportedVulnerabilityStatus.test(clause))
      ) {
        return true;
      }

      scoreMentioned = refersToScore.test(clause);
    }
  }

  return false;
}
