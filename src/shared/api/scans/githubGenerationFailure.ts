import type { GitHubGenerationFailure } from './githubGenerationDiagnostics';

export type { GitHubGenerationFailure };
export { readGitHubGenerationFailure } from './githubGenerationDiagnostics';

export function githubGenerationFailureReason(failure: GitHubGenerationFailure) {
  switch (failure.stage) {
    case 'before-dispatch':
      return 'Запрос остановлен до отправки в ModuleAPI.';
    case 'provider-http':
      return `ModuleAPI вернул ошибку HTTP ${failure.providerStatus}.`;
    case 'invalid-response':
      if (failure.validation === 'version') {
        return 'Не удалось сверить числа или версии из ответа ИИ с отчётом.';
      }

      if (failure.validation === 'sources') {
        return 'Не удалось подтвердить ответ ИИ по источникам из отчёта.';
      }

      if (failure.validation === 'length') {
        return 'Ответ ИИ превысил допустимую длину. Сузьте вопрос до одной находки.';
      }

      if (failure.validation === 'language') {
        return 'Ответ ИИ не прошёл проверку языка.';
      }

      return 'Ответ ModuleAPI не прошёл проверку.';
    case 'accounting':
      return 'Сервис не подтвердил данные об использовании токенов.';
    case 'publication':
      return 'Не удалось подтвердить, что результат сохранён и доступен.';
    case 'unknown':
      return 'Не удалось подтвердить исход запроса к ModuleAPI.';
  }
}

export function githubGenerationUsageMessage(usage: GitHubGenerationFailure['usage']) {
  if (usage === 'not-dispatched') {
    return 'Эта попытка не дошла до провайдера.';
  }

  if (usage === 'estimated') {
    return 'Расход учтён в лимите ИИ по оценке на основе токенов.';
  }

  return 'Расход не подтверждён. Сумма в резерве не означает списание.';
}
