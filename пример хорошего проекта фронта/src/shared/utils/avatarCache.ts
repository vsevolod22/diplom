export const normalizeAvatarUrl = (url: string | null | undefined): string => {
  if (!url || url === '' || url === 'null' || url === 'undefined') {
    return '';
  }

  if (url.toLowerCase().includes('none') || url.toLowerCase().includes('null')) {
    return '';
  }

  if (url.startsWith('https:/') && !url.startsWith('https://')) {
    return url.replace('https:/', 'https://');
  }

  return url;
};

const createUrlInstance = (value: string): URL | null => {
  try {
    if (value.startsWith('http://') || value.startsWith('https://')) {
      return new URL(value);
    }

    if (typeof window !== 'undefined' && window.location) {
      return new URL(value, window.location.origin);
    }

    return new URL(value, 'http://localhost');
  } catch (error) {
    console.warn('[avatarCache] Failed to construct URL instance', { value, error });
    return null;
  }
};

export const buildAvatarCacheBustedUrl = (
  url: string | null | undefined,
  version: number | string,
): string => {
  const normalized = normalizeAvatarUrl(url);

  if (!normalized) {
    return '';
  }

  const urlInstance = createUrlInstance(normalized);

  if (!urlInstance) {
    return normalized;
  }

  urlInstance.searchParams.delete('cb');
  urlInstance.searchParams.set('cb', String(version));

  return urlInstance.toString();
};
