export const sanitizeAvatar = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const normalized = trimmed.toLowerCase();
  if (normalized === 'null' || normalized === 'undefined' || normalized.includes('/none')) {
    return null;
  }

  if (trimmed.startsWith('https:/') && !trimmed.startsWith('https://')) {
    return trimmed.replace('https:/', 'https://');
  }

  return trimmed;
};
