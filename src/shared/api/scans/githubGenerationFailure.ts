export type GitHubGenerationFailure = {
  stage: 'before-dispatch' | 'provider-http' | 'invalid-response' | 'accounting' | 'publication' | 'unknown';
  usage: 'not-dispatched' | 'unconfirmed' | 'estimated';
  providerStatus?: string;
  validation?: 'version' | 'sources' | 'length' | 'language';
};

// Read only finite same-origin diagnostics; bytes, provider bodies and free text
// are never used as instructions or displayed.
export function readGitHubGenerationFailure(headers: Headers): GitHubGenerationFailure | undefined {
  const usage = headers.get('X-LLM-Attempt-Usage');
  const phase = headers.get('X-LLM-Failure-Phase');
  const reason = headers.get('X-LLM-Failure-Reason');
  const status = headers.get('X-LLM-Provider-Status');
  const providerStatus =
    phase === 'headers' &&
    reason === 'http_error' &&
    status &&
    /^[2-5]\d{2}$/.test(status) &&
    status !== '200'
      ? status
      : undefined;

  if (phase === 'publication' && reason === 'rejected') {
    return {
      stage: 'publication',
      usage: usage === 'not-dispatched' || usage === 'estimated' ? usage : 'unconfirmed',
    };
  }

  if (usage === 'not-dispatched' && !providerStatus) {
    return { stage: 'before-dispatch', usage };
  }

  const expense = usage === 'estimated' ? usage : 'unconfirmed';

  if (providerStatus) {
    return { stage: 'provider-http', usage: expense, providerStatus };
  }

  if (phase === 'usage' || phase === 'accounting') {
    return { stage: 'accounting', usage: expense };
  }

  const invalidHeadersOrBody =
    (phase === 'headers' || phase === 'body') &&
    (reason === 'invalid_type' || reason === 'limit' || reason === 'invalid_shape');

  if (phase === 'grounding') {
    const predicate = headers.get('X-LLM-Grounding-Predicate');
    const version =
      predicate === 'version_label' ||
      predicate === 'update_target' ||
      predicate === 'unmasked_dotted_number';

    return { stage: 'invalid-response', usage: expense, validation: version ? 'version' : 'sources' };
  }

  if (phase === 'language') {
    return { stage: 'invalid-response', usage: expense, validation: 'language' };
  }

  if (phase === 'content') {
    const predicate = headers.get('X-LLM-Content-Predicate');

    if (predicate === 'chat_text_length') {
      return { stage: 'invalid-response', usage: expense, validation: 'length' };
    }

    if (
      predicate === 'chat_citation_unknown' ||
      predicate === 'chat_citation_count' ||
      predicate === 'chat_citation_duplicate'
    ) {
      return { stage: 'invalid-response', usage: expense, validation: 'sources' };
    }
  }

  if (invalidHeadersOrBody || ['json', 'model', 'envelope', 'finish', 'content'].includes(phase ?? '')) {
    return { stage: 'invalid-response', usage: expense };
  }

  if (expense === 'estimated' || usage === 'unconfirmed') {
    return { stage: 'unknown', usage: expense };
  }

  return undefined;
}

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
