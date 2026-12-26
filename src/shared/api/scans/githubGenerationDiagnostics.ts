export type GitHubGenerationFailure = {
  stage: 'before-dispatch' | 'provider-http' | 'invalid-response' | 'accounting' | 'publication' | 'unknown';
  usage: 'not-dispatched' | 'unconfirmed' | 'estimated';
  providerStatus?: string;
  validation?: 'version' | 'sources' | 'length' | 'language';
};

function readValidation(headers: Headers, phase: string | null): GitHubGenerationFailure['validation'] {
  if (phase === 'grounding') {
    const predicate = headers.get('X-LLM-Grounding-Predicate');
    const version =
      predicate === 'version_label' ||
      predicate === 'update_target' ||
      predicate === 'unmasked_dotted_number';

    return version ? 'version' : 'sources';
  }

  if (phase === 'language') {
    return 'language';
  }

  if (phase === 'content') {
    switch (headers.get('X-LLM-Content-Predicate')) {
      case 'chat_text_length':
        return 'length';
      case 'chat_citation_unknown':
      case 'chat_citation_count':
      case 'chat_citation_duplicate':
        return 'sources';
    }
  }

  return undefined;
}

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

  const validation = readValidation(headers, phase);

  if (validation !== undefined) {
    return { stage: 'invalid-response', usage: expense, validation };
  }

  if (invalidHeadersOrBody || ['json', 'model', 'envelope', 'finish', 'content'].includes(phase ?? '')) {
    return { stage: 'invalid-response', usage: expense };
  }

  if (expense === 'estimated' || usage === 'unconfirmed') {
    return { stage: 'unknown', usage: expense };
  }

  return undefined;
}
