import i18n from '@/shared/config/i18n/i18n';

export const formatFileSize = (bytes: number): string => {
  const units = i18n.t('global:file_size.units', {
    returnObjects: true,
    defaultValue: ['Б', 'КБ', 'МБ', 'ГБ'],
  }) as string[];

  if (bytes === 0) return `0 ${units[0] ?? ''}`.trim();
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const size = bytes / 1024 ** exponent;
  const digits = size < 10 && exponent > 0 ? 1 : 0;
  return `${size.toFixed(digits)} ${units[exponent] ?? ''}`.trim();
};
