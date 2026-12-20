/**
 * RFC 9110 Retry-After has two wire forms: delay-seconds and an HTTP-date.
 * Return an absolute deadline in milliseconds, or null when the header is
 * absent or not a valid form (the caller must treat that as an unknown wait).
 */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | null {
  if (typeof value !== 'string') {
    return null;
  }

  const raw = value.trim();

  if (!raw) {
    return null;
  }

  if (/^\d+$/.test(raw)) {
    const seconds = Number(raw);

    if (!Number.isSafeInteger(seconds)) {
      return null;
    }

    const deadline = now + seconds * 1000;

    return Number.isSafeInteger(deadline) ? deadline : null;
  }

  // HTTP-date (IMF-fixdate or obsolete date forms accepted by Date.parse).
  if (!/[A-Za-z]/.test(raw)) {
    return null;
  }

  const parsed = Date.parse(raw);

  return Number.isFinite(parsed) ? parsed : null;
}

function headerValue(response: Response): string | null {
  const headers = response.headers as Headers | Record<string, string | undefined> | null | undefined;

  if (!headers) {
    return null;
  }

  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get('Retry-After');
  }

  const record = headers as Record<string, string | undefined>;
  const direct = record['Retry-After'] ?? record['retry-after'];

  return typeof direct === 'string' ? direct : null;
}

export function retryAfterDeadline(response: Response, now = Date.now()): number | null {
  return parseRetryAfter(headerValue(response), now);
}
