export const getInitials = (rawValue: string | null | undefined) => {
  if (!rawValue) {
    return '';
  }
  return rawValue
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((segment) => segment[0])
    .join('')
    .toUpperCase();
};
