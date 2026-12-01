// Декодирует payload JWT без проверки подписи, чтобы прочитать `exp`.
export const parseJwtPayload = (token: string) => {
  try {
    const [, payloadPart] = token.split('.');

    if (!payloadPart) {
      return null;
    }

    const normalizedPayload = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const paddedPayload = normalizedPayload.padEnd(Math.ceil(normalizedPayload.length / 4) * 4, '=');

    return JSON.parse(atob(paddedPayload)) as { exp?: unknown };
  } catch {
    return null;
  }
};

// Проверяет, что access token уже истёк по полю `exp`.
export const isAccessTokenExpired = (token: string) => {
  const payload = parseJwtPayload(token);

  if (!payload || typeof payload.exp !== 'number') {
    return true;
  }

  return payload.exp * 1000 <= Date.now();
};