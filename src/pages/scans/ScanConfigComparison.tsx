import { useId, type ReactNode } from 'react';
import { imageConfigReport, wireConfigCoverage } from '@/shared/api/scans/imageConfigReport';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabel, isSavedScan, pinnedTarget, type ScanSnapshot } from './scanComparison';
import './scan-comparison.css';

const RULE_ID = 'IMGCFG_USER_ROOT';
const labels = {
  DEFAULT_ROOT: 'USER не задан или пуст: root по умолчанию',
  NUMERIC_ROOT: 'В USER указан числовой UID 0',
  NONZERO_UID: 'Проверено: в USER указан ненулевой числовой UID',
} as const;

type Target = ReturnType<typeof pinnedTarget>;
type Evidence =
  | { label: keyof typeof labels; checksVersion: string; resourcePolicyVersion: string }
  | { unavailable: string };

function configTarget(status: ScanStatus): Target {
  const target = pinnedTarget(status);
  return target && pinnedPublicImage.safeParse(target.image).success ? target : null;
}

function readUserEvidence(status: ScanStatus, target: Target): Evidence {
  if (status.checks && !status.checks.includes('config')) {
    return { unavailable: 'Проверка USER не запрашивалась.' };
  }
  if (!isSavedScan(status)) return { unavailable: 'Сканирование ещё не завершено.' };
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
  if (config.outcome !== 'checked') return { unavailable: `${coverageLabel(config)}.` };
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
  return { label: finding?.classification ?? 'NONZERO_UID', checksVersion, resourcePolicyVersion };
}

function evidenceLabel(evidence: Evidence): ReactNode {
  if ('unavailable' in evidence) return evidence.unavailable;
  return (
    <>
      {labels[evidence.label]}
      {evidence.label === 'NONZERO_UID' ? (
        '.'
      ) : (
        <>
          {' '}
          (<code>{evidence.label}</code>).
        </>
      )}
    </>
  );
}

function comparisonLabel(targetA: Target, targetB: Target, a: Evidence, b: Evidence) {
  if (!targetA || !targetB) return 'Не подтверждены закреплённые цели.';
  if (targetA.repository !== targetB.repository) return 'Проверки относятся к разным репозиториям.';
  if (targetA.platform !== targetB.platform) return 'Платформы сборок различаются.';
  if ('unavailable' in a || 'unavailable' in b) return 'Нет двух подтверждённых результатов проверки USER.';
  if (a.checksVersion !== b.checksVersion || a.resourcePolicyVersion !== b.resourcePolicyVersion) {
    return 'Различаются версии правила USER или ресурсной политики.';
  }
  return null;
}

export function ScanConfigComparison({ a, b }: { a: ScanSnapshot; b: ScanSnapshot }) {
  const headingId = useId();
  const targets = [configTarget(a.status), configTarget(b.status)] as const;
  // Omit only when neither side explicitly requested the check.
  if ([a.status, b.status].every((status) => status.checks && !status.checks.includes('config'))) {
    return null;
  }

  const before = readUserEvidence(a.status, targets[0]);
  const after = readUserEvidence(b.status, targets[1]);
  const reason = comparisonLabel(...targets, before, after);
  return (
    <section className="scan-compare__delta" aria-labelledby={headingId}>
      <h2 id={headingId}>Настройки образа: USER</h2>
      <p>
        Сравниваются только метаданные USER образа. Права и пользователь запущенного контейнера не
        проверялись.
      </p>
      <dl className="scan-compare__columns">
        <div>
          <dt>
            <strong>A</strong> — исходная проверка
          </dt>
          <dd>{evidenceLabel(before)}</dd>
        </div>
        <div>
          <dt>
            <strong>B</strong> — повторная проверка
          </dt>
          <dd>{evidenceLabel(after)}</dd>
        </div>
      </dl>
      {reason ? (
        <p>
          <strong>Несопоставимо.</strong> {reason}
        </p>
      ) : (
        <p>
          {'label' in before && 'label' in after && before.label === after.label
            ? 'Классификация метаданных USER не изменилась.'
            : 'Классификация метаданных USER изменилась.'}
        </p>
      )}
    </section>
  );
}
