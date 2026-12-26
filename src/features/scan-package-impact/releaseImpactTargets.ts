import {
  MAX_RELEASE_INPUT_LENGTH,
  MAX_RELEASE_LINES,
  parseReleaseImages,
} from '@/features/release-verification/images';
import { impactTargetKey, type ImpactTarget } from './scanPackageImpactModel';

const lineErrors = {
  format: 'укажите образ и платформу через пробел',
  image: 'нужна полная ссылка Docker Hub с SHA-256 и без тега',
  platform: 'нужна платформа в формате ос/архитектура или ос/архитектура/вариант',
};

export function resolveReleaseTargets(
  input: string,
  history: ReadonlyMap<string, ImpactTarget>,
): { targets: ImpactTarget[] } | { message: string } {
  const parsed = parseReleaseImages(input);

  if (parsed.kind !== 'lines') {
    return {
      message: {
        empty: 'Вставьте хотя бы одну строку с образом и платформой.',
        'too-long': `Сократите ввод до ${MAX_RELEASE_INPUT_LENGTH} символов.`,
        'too-many-lines': `Оставьте не больше ${MAX_RELEASE_LINES} непустых строк.`,
      }[parsed.kind],
    };
  }

  const targets: ImpactTarget[] = [];
  const errors: string[] = [];
  for (const line of parsed.lines) {
    if (line.kind === 'invalid') {
      errors.push(`Строка ${line.line}: ${lineErrors[line.reason]}.`);
      continue;
    }

    const { image, platform } = line;
    const match = history.get(impactTargetKey(line));
    targets.push({ image, platform, line: line.line, scanId: match?.scanId, hasHistory: Boolean(match) });
  }

  return errors.length ? { message: `Исправьте весь список. ${errors.join(' ')}` } : { targets };
}
