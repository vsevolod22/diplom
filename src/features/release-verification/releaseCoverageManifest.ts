import { scanChecks, type ScanCheck } from '@/shared/api/scans/scanTransport';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { MAX_RELEASE_INPUT_LENGTH, MAX_RELEASE_LINES, parseReleaseImages } from './images';

export const coverageChecks = [...scanChecks, 'vuln-os', 'vuln-node'] as const;
export type CoverageCheck = ScanCheck | 'vuln-os' | 'vuln-node';
export const coverageCheckLabels: Record<CoverageCheck, string> = {
  ...scanCheckLabels,
  'vuln-os': 'CVE пакетов ОС',
  'vuln-node': 'CVE пакетов Node.js',
};
export type ReleaseService = {
  line: number;
  service: string;
  image: string;
  platform: string;
  checks: CoverageCheck[];
};
type Manifest = { rows: ReleaseService[] } | { error: string };
const isCheck = (token: string): token is CoverageCheck => coverageChecks.some((check) => check === token);

export function parseCoverageManifest(input: string): Manifest {
  if (input.length > MAX_RELEASE_INPUT_LENGTH) {
    return { error: `Сократите ввод до ${MAX_RELEASE_INPUT_LENGTH} символов.` };
  }

  const rows: ReleaseService[] = [];
  for (const [i, raw] of input.split(/\r\n|\r|\n/).entries()) {
    if (!raw.trim()) {
      continue;
    }

    if (rows.length === MAX_RELEASE_LINES) {
      return { error: `Оставьте не больше ${MAX_RELEASE_LINES} строк с сервисами.` };
    }

    const fields = raw.trim().split(/[ \t]+/);
    const [service, image, platform, required] = fields;
    const invalid = (reason: string) => ({ error: `Строка ${i + 1}: ${reason}` });

    if (fields.length > 4 && /, | ,/.test(fields.slice(3).join(' '))) {
      return invalid('уберите пробелы между кодами проверок: sbom,vuln.');
    }

    if (fields.length !== 4) {
      return invalid('укажите сервис, образ, платформу и проверки через пробел.');
    }

    if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,63}$/u.test(service)) {
      return invalid(
        'начните имя сервиса с буквы или цифры. Далее допустимы также точки, дефисы и подчёркивания. Всего до 64 символов.',
      );
    }

    const parsed = parseReleaseImages(`${image} ${platform}`);
    const pair = parsed.kind === 'lines' && parsed.lines.length === 1 ? parsed.lines[0] : null;

    if (pair?.kind !== 'valid') {
      return invalid(
        pair?.kind === 'invalid' && pair.reason === 'platform'
          ? 'укажите платформу в формате ос/архитектура или ос/архитектура/вариант.'
          : 'нужна каноническая ссылка Docker Hub с полным digest SHA-256, без тега.',
      );
    }

    const checks = required.split(',');

    if (!checks.every(isCheck)) {
      return invalid('выберите проверки из списка и разделите их запятыми без пробелов.');
    }

    rows.push({
      line: i + 1,
      service,
      image: pair.image,
      platform: pair.platform,
      checks: [...new Set(checks)],
    });
  }

  return rows.length ? { rows } : { error: 'Добавьте хотя бы один сервис.' };
}
