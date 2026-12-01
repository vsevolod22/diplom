export const hasSameOriginReferrer = (referrer: string, currentOrigin: string): boolean => {
  const normalizedReferrer = referrer.trim();

  if (
    !normalizedReferrer ||
    (!normalizedReferrer.startsWith('http://') && !normalizedReferrer.startsWith('https://'))
  ) {
    return false;
  }

  try {
    return new URL(normalizedReferrer, currentOrigin).origin === currentOrigin;
  } catch {
    return false;
  }
};
