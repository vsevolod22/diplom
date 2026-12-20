import { evaluateUser } from '../image-config/user-rule.js';
import type { ArchiveCheck, ArchiveFinding, ArchiveImage, ImageEntry } from './contract.js';
import { defaultPolicy, type ArchivePolicy } from './rules-policy.js';

export { defaultPolicy, parsePolicy, type ArchivePolicy } from './rules-policy.js';

function checked(id: ArchiveCheck['id'], summary: string, findings: ArchiveFinding[] = []): ArchiveCheck {
  return { id, state: findings.length ? 'findings' : 'passed', summary, findings };
}

function partial(id: ArchiveCheck['id'], summary: string): ArchiveCheck {
  return { id, state: 'partial', summary, findings: [] };
}

function checkUser(user: string): ArchiveCheck {
  const { classification, coverage } = evaluateUser(user);

  if (classification === 'DEFAULT_ROOT') {
    return checked('user', 'USER не задан.', [{ severity: 'high', title: 'По умолчанию выбран root.' }]);
  }

  if (classification === 'NUMERIC_ROOT' || /^0{1,10}:[a-z_][a-z0-9_-]*$/i.test(user)) {
    return checked('user', 'Проверен USER образа.', [{ severity: 'high', title: 'Задан UID 0.' }]);
  }

  if (/^root(?::[^:\s]+)?$/.test(user)) {
    return checked('user', 'UID по имени не определялся.', [
      { severity: 'high', title: 'В USER указано имя root.' },
    ]);
  }

  if (coverage.outcome !== 'checked') {
    return partial('user', 'По USER нельзя подтвердить ненулевой UID.');
  }

  return checked('user', 'В USER задан ненулевой UID.');
}

const developmentTools = new Set(
  'build-base build-essential gcc g++ clang make cmake binutils gdb strace git vim nano curl wget'.split(' '),
);

function checkPackages(packages: ArchiveImage['packages'], policy: ArchivePolicy) {
  const forbidden = new Set(policy.forbiddenPackages.map((name) => name.toLowerCase()));
  let banned = 0;
  let candidates = 0;
  for (const pkg of packages) {
    const name = pkg.name.toLowerCase();

    if (forbidden.has(name)) {
      banned++;
    } else if (developmentTools.has(name) || /-(?:dev|devel|dbg)$/.test(name)) {
      candidates++;
    }
  }
  const findings: ArchiveFinding[] = [];

  if (banned) {
    findings.push({ severity: 'high', title: `Запрещённых пакетов: ${banned}.` });
  }

  if (candidates) {
    findings.push({
      severity: 'low',
      title: `Пакетов разработки или вспомогательных утилит: ${candidates}.`,
      detail: 'Эвристика по имени. Проверьте, нужны ли они при запуске.',
    });
  }

  const check = packages.length
    ? checked('packages', `Проверено записей по имени: ${packages.length}.`, findings)
    : partial('packages', 'Нет данных об установленных пакетах.');

  return { check, banned };
}

function checkPermissions(entries: ImageEntry[]): ArchiveCheck {
  let inspected = 0;
  let writable = 0;
  let privileged = 0;
  for (const { type, mode } of entries) {
    if (type === 'link') {
      continue;
    }

    inspected++;

    if (mode & 0o002 && (type === 'file' || !(mode & 0o1000))) {
      writable++;
    }

    if (type === 'file' && mode & 0o111 && mode & 0o6000) {
      privileged++;
    }
  }

  if (!inspected) {
    return partial('permissions', 'Нет файлов или каталогов для проверки прав.');
  }

  const findings: ArchiveFinding[] = [];

  if (writable) {
    findings.push({ severity: 'high', title: `Объектов с записью для всех: ${writable}.` });
  }

  if (privileged) {
    findings.push({ severity: 'medium', title: `Исполняемых файлов с SUID или SGID: ${privileged}.` });
  }

  return checked('permissions', `Проверено файлов и каталогов: ${inspected}.`, findings);
}

// Exact release families only. Keep the snapshot date and coverage table in rules.md in sync.
const supportSnapshot = '01.12.2026';
const ubuntuEol = new Set(
  '14.04 16.04 16.10 17.04 17.10 18.04 18.10 19.04 19.10 20.04 20.10 21.04 21.10 22.10 23.04 23.10 24.10 25.04 25.10'.split(
    ' ',
  ),
);

function endOfSupport({ id, version }: NonNullable<ArchiveImage['os']>): boolean | undefined {
  switch (id.toLowerCase()) {
    case 'alpine':
      if (!/^3\.(?:[0-9]|1[0-9]|2[0-4])(?:\.\d{1,3})?$/.test(version)) {
        return;
      }

      return Number(version.split('.')[1]) <= 21;
    case 'debian':
      if (!/^(?:[7-9]|1[0-3])(?:\.\d{1,3})?$/.test(version)) {
        return;
      }

      return Number(version.split('.')[0]) <= 11;
    case 'ubuntu':
      if (ubuntuEol.has(version)) {
        return true;
      }

      if (['22.04', '24.04', '26.04'].includes(version)) {
        return false;
      }

      return;
    case 'centos':
      if (['6', '7', '8'].includes(version)) {
        return true;
      }
  }
}

function checkBase(os: ArchiveImage['os']): ArchiveCheck {
  const eol = os && endOfSupport(os);

  if (eol === undefined) {
    return partial('base', 'Нет точного совпадения ОС и версии в таблице поддержки.');
  }

  return checked(
    'base',
    `Стандартная поддержка ОС на ${supportSnapshot}.`,
    eol ? [{ severity: 'high', title: 'Стандартная поддержка выпуска завершена (EOL).' }] : [],
  );
}

const sensitiveNames = new Set([
  '.env',
  '.npmrc',
  '.netrc',
  '.pypirc',
  '.git-credentials',
  '.htpasswd',
  '.dockercfg',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'id_ecdsa_sk',
  'id_ed25519_sk',
  'credentials',
  'credentials.json',
  'service-account.json',
  'kubeconfig',
  'secrets.json',
  'secrets.yml',
  'secrets.yaml',
]);

function hasSensitiveName(path: string): boolean {
  const normalized = path.toLowerCase();
  const name = normalized.slice(normalized.lastIndexOf('/') + 1);

  return (
    sensitiveNames.has(name) ||
    (name.startsWith('.env.') && !/^\.env\.(?:example|sample|template)$/.test(name)) ||
    /\.(?:key|p12|pfx|jks)$/.test(name) ||
    /(?:^|[-_.])(?:private|privkey|key)\.pem$/.test(name) ||
    /(?:^|\/)(?:\.docker\/config\.json|\.kube\/config)$/.test(normalized)
  );
}

function checkSecrets(entries: ImageEntry[]): ArchiveCheck {
  let files = 0;
  let keys = 0;
  let suspicious = 0;
  for (const entry of entries) {
    if (entry.type !== 'file') {
      continue;
    }

    files++;

    if (entry.privateKey) {
      keys++;
    } else if (hasSensitiveName(entry.path)) {
      suspicious++;
    }
  }

  if (!files) {
    return partial('secrets', 'Нет файлов для проверки признаков секретов.');
  }

  const findings: ArchiveFinding[] = [];

  if (keys) {
    findings.push({ severity: 'critical', title: `Файлов с признаком закрытого ключа: ${keys}.` });
  }

  if (suspicious) {
    findings.push({
      severity: 'medium',
      title: `Потенциально конфиденциальных файлов по имени: ${suspicious}.`,
      detail: 'Имя файла не подтверждает наличие секрета.',
    });
  }

  return checked('secrets', 'Проверены имена файлов и признаки закрытых ключей.', findings);
}

function checkHealthcheck(enabled: boolean): ArchiveCheck {
  if (enabled) {
    return checked('healthcheck', 'HEALTHCHECK задан. Команда не запускалась.');
  }

  return checked('healthcheck', 'Проверена конфигурация образа.', [
    { severity: 'low', title: 'В образе нет активного HEALTHCHECK.' },
  ]);
}

function checkLayers(layers: ArchiveImage['layers'], policy: ArchivePolicy): ArchiveCheck {
  if (!layers.length) {
    return partial('layers', 'Нет данных о слоях.');
  }

  let size = 0;
  let wasted = 0;
  let oversized = 0;
  for (const layer of layers) {
    size += layer.size;
    wasted += layer.wastedBytes;

    if (layer.size > policy.maxLayerBytes) {
      oversized++;
    }
  }
  const findings: ArchiveFinding[] = [];

  if (oversized) {
    findings.push({ severity: 'medium', title: `Слоёв больше ${policy.maxLayerBytes} Б: ${oversized}.` });
  }

  if (wasted > policy.maxWastedBytes) {
    findings.push({ severity: 'low', title: `Потери превышают лимит ${policy.maxWastedBytes} Б.` });
  }

  return checked('layers', `Слоёв: ${layers.length}. Объём: ${size} Б. Потери: ${wasted} Б.`, findings);
}

export function inspectImage(image: ArchiveImage, policy: ArchivePolicy = defaultPolicy): ArchiveCheck[] {
  const user = checkUser(image.user);
  const packages = checkPackages(image.packages, policy);
  const permissions = checkPermissions(image.entries);
  const base = checkBase(image.os);
  const secrets = checkSecrets(image.entries);
  const healthcheck = checkHealthcheck(image.healthcheck);
  const layers = checkLayers(image.layers, policy);

  const violations: ArchiveFinding[] = [];
  let unknown = 0;
  function requireCheck(enabled: boolean, check: ArchiveCheck, title: string) {
    if (!enabled) {
      return;
    }

    if (check.state === 'findings') {
      violations.push({ severity: check.findings[0].severity, title });
    } else if (check.state !== 'passed') {
      unknown++;
    }
  }

  requireCheck(policy.requireNonRoot, user, 'Запрещён root.');
  requireCheck(policy.requireHealthcheck, healthcheck, 'Требуется HEALTHCHECK.');
  requireCheck(policy.requireSupportedBase, base, 'Требуется поддерживаемый выпуск ОС.');
  requireCheck(policy.forbidUnsafePermissions, permissions, 'Нарушены требования к правам доступа.');
  requireCheck(policy.forbidSecretIndicators, secrets, 'Запрещены признаки секретов.');
  // Advisory package matches alone are never a policy violation.
  const checkBan = policy.forbiddenPackages.length > 0 && (packages.banned > 0 || !image.packages.length);
  requireCheck(checkBan, packages.check, 'Обнаружены запрещённые пакеты.');
  requireCheck(true, layers, 'Превышены ограничения на слои.');

  const summary = `Нарушений: ${violations.length}. Непроверенных требований: ${unknown}.`;
  const compliance =
    unknown && !violations.length ? partial('policy', summary) : checked('policy', summary, violations);

  return [user, packages.check, permissions, base, secrets, healthcheck, layers, compliance];
}
