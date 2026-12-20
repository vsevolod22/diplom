import { imageConfigReport, wireConfigCoverage } from '@/shared/api/scans/imageConfigReport';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabel } from '@/features/scans/report/outcomeLabel';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';

const RULE_ID = 'IMGCFG_USER_ROOT';
export const userComparisonAnchor = 'compare-user';

type Target = ReturnType<typeof pinnedTarget>;
export type UserClassification = 'DEFAULT_ROOT' | 'NUMERIC_ROOT' | 'NONZERO_UID';
type VerifiedUser = {
  classification: UserClassification;
  checksVersion: string;
  resourcePolicyVersion: string;
};
export type UserEvidence = VerifiedUser | { unavailable: string };
export type UserComparison = { visible: boolean } & (
  | { comparable: true; before: VerifiedUser; after: VerifiedUser }
  | { comparable: false; before: UserEvidence; after: UserEvidence; reason: string }
);

function configTarget(status: ScanStatus): Target {
  const target = pinnedTarget(status);

  return target && pinnedPublicImage.safeParse(target.image).success ? target : null;
}

function readUserEvidence(status: ScanStatus, target: Target): UserEvidence {
  if (status.checks && !status.checks.includes('config')) {
    return { unavailable: 'Проверка USER не запрашивалась.' };
  }

  if (!isSavedScan(status)) {
    return { unavailable: 'Сканирование ещё не завершено.' };
  }

  if (!status.config) {
    return {
      unavailable: status.checks
        ? 'Нет сохранённого результата проверки USER.'
        : 'Неизвестно, запрашивалась ли проверка USER.',
    };
  }

  const parsed = imageConfigReport.safeParse(status.config);

  if (!parsed.success) {
    return { unavailable: 'Не подтверждены правило, охват или версия проверки USER.' };
  }

  const {
    config,
    rules,
    completedRuleIds,
    supportedRuleIds,
    findings,
    checksVersion,
    resourcePolicyVersion,
  } = parsed.data;

  if (config.outcome !== 'checked') {
    return { unavailable: `${coverageLabel(config)}.` };
  }

  if (
    !supportedRuleIds.includes(RULE_ID) ||
    completedRuleIds[0] !== RULE_ID ||
    !rules.some((rule) => rule.ruleId === RULE_ID && rule.outcome === 'checked')
  ) {
    return { unavailable: 'Выполнение правила USER не подтверждено.' };
  }

  // The saved report carries the rule evidence; a supplied status projection must agree with it.
  const coverage = status.perCheck?.config;

  if (coverage !== undefined) {
    const projected = wireConfigCoverage.safeParse(coverage);

    if (
      !projected.success ||
      projected.data.outcome !== 'checked' ||
      projected.data.reason !== undefined ||
      projected.data.checksVersion !== checksVersion ||
      projected.data.resourcePolicyVersion !== resourcePolicyVersion ||
      projected.data.completedRuleIds[0] !== RULE_ID ||
      projected.data.findingCount !== findings.length
    ) {
      return { unavailable: 'Сохранённый результат не согласован со статусом проверки USER.' };
    }
  }

  // The v1 config report wire contract supports only linux/amd64, including finding-free reports.
  if (!target || target.platform !== 'linux/amd64') {
    return { unavailable: 'Не подтверждена закреплённая цель проверки USER.' };
  }

  const finding = findings[0];

  if (
    finding &&
    (finding.manifestDigest !== target.digest ||
      `${finding.platform.os}/${finding.platform.architecture}` !== target.platform)
  ) {
    return { unavailable: 'Находка USER не соответствует закреплённой цели.' };
  }

  return { classification: finding?.classification ?? 'NONZERO_UID', checksVersion, resourcePolicyVersion };
}

export function compareSavedUser(a: ScanStatus, b: ScanStatus): UserComparison {
  const targetA = configTarget(a);
  const targetB = configTarget(b);
  const before = readUserEvidence(a, targetA);
  const after = readUserEvidence(b, targetB);
  // Omit the detail section only when neither side explicitly requested the check.
  const visible = ![a, b].every((status) => status.checks && !status.checks.includes('config'));
  const unavailable = (reason: string): UserComparison => ({
    comparable: false,
    visible,
    before,
    after,
    reason,
  });

  if (!targetA || !targetB) {
    return unavailable('Не подтверждены закреплённые цели.');
  }

  if (targetA.repository !== targetB.repository) {
    return unavailable('Проверки относятся к разным репозиториям.');
  }

  if (targetA.platform !== targetB.platform) {
    return unavailable('Платформы сборок различаются.');
  }

  if ('unavailable' in before || 'unavailable' in after) {
    return unavailable('Нет двух подтверждённых результатов проверки USER.');
  }

  if (
    before.checksVersion !== after.checksVersion ||
    before.resourcePolicyVersion !== after.resourcePolicyVersion
  ) {
    return unavailable('Различаются версии правила USER или ресурсной политики.');
  }

  return { comparable: true, visible, before, after };
}
