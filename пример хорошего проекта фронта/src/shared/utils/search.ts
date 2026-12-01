export const normalizeSearchQuery = (value: string | null | undefined): string =>
  (value ?? '').trim().toLowerCase();
