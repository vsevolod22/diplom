import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';

export function questionDrafts(sources: SummarySource[]) {
  const questions = [
    {
      label: 'С чего начать?',
      text: 'Что в этом отчёте стоит проверить в первую очередь? Назови находку, объясни приоритет и предложи следующий шаг.',
    },
  ];
  for (const { check, finding, label } of sources) {
    if (check !== 'vuln') {
      continue;
    }

    const id = finding?.check === 'vuln' ? finding.cveId : label.split(' · ', 1)[0];

    if (!/^(?:CVE-\d{4}-\d{4,}|GHSA-[a-z0-9-]{14})$/i.test(id)) {
      continue;
    }

    questions.push({
      label: `Разобрать ${id}`,
      text: `Какой пакет и версия связаны с ${id}? Есть ли в отчёте версия с исправлением и что проверить после обновления?`,
    });
    break;
  }

  if (sources.some(({ check }) => check === 'secret')) {
    questions.push({
      label: 'Как проверить возможный секрет?',
      text: 'Что именно подтверждает находка возможного секрета? Как проверить её, не раскрывая значение?',
    });
  } else if (sources.some(({ check }) => check === 'config')) {
    questions.push({
      label: 'Что изменить в настройках?',
      text: 'Какое замечание к настройкам есть в отчёте? Что можно изменить и как проверить результат?',
    });
  }

  return questions;
}
