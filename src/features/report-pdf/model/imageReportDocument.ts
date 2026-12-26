import {
  isSavedScan,
  loadSavedSecretFindings,
  loadSavedVulnerabilityReport,
  MAX_SAVED_REPORT_ROWS,
  pinnedTarget,
  vulnerabilityReportAccessLost,
} from '@/features/saved-report';
import { coverageLabels, vulnerabilityCoverageLabels } from '@/features/scans/report/coverageLabels';
import {
  imageConfigurationAdvice,
  imageSecretAdvice,
  imageVulnerabilityAdvice,
  verifyImageFix,
} from '@/features/scans/report/model/findingAdvice';
import {
  scanCheckLabels,
  scanCheckSnapshot,
  scanExecutionLabel,
  scanReasonLabel,
} from '@/features/scans/scanProgressPresentation';
import { presentImageFailure } from '@/shared/api/scans/imageFailure';
import {
  scanChecks,
  type ScanCheck,
  type ScanStatus,
  type ScanTransport,
} from '@/shared/api/scans/scanTransport';
import { checkedCoverage, type ReportDocument } from './reportDocument';

type CheckSnapshot = ReturnType<typeof scanCheckSnapshot>;
type CheckResult = CheckSnapshot['entries'][number]['result'];
type Omissions = Partial<Record<ScanCheck, string>>;

function imageCoverage(
  { entries, requested }: CheckSnapshot,
  omitted: Omissions,
): ReportDocument['coverage'] {
  const coverage: ReportDocument['coverage'] = scanChecks.map((check) => {
    // This rule checks only image metadata USER; it is not a full image configuration audit.
    const label = check === 'config' ? 'Пользователь образа (USER)' : scanCheckLabels[check];
    const item = entries.find((entry) => entry.check === check)?.result;

    if (!item) {
      return {
        label,
        result: !requested.length || requested.includes(check) ? 'Исход не подтверждён' : 'Не запрашивалось',
        tone: 'neutral',
      };
    }

    if (item.outcome === 'checked') {
      const count = check === 'sbom' ? item.componentCount : item.findingCount;

      return checkedCoverage(label, count, check === 'sbom' ? 'Пакетов' : undefined, omitted[check]);
    }

    const reason = item.reason ?? item.errorCode;
    const reasonLabel = reason && reason !== 'SCAN_FAILED' ? scanReasonLabel(reason) : null;
    const message = item.failureDetail
      ? presentImageFailure(item.failureDetail).title
      : reasonLabel !== reason
        ? reasonLabel
        : null;

    return {
      label,
      result: message ? `${coverageLabels[item.outcome]} · ${message}` : coverageLabels[item.outcome],
      tone: 'warning',
    };
  });
  const vuln = entries.find(({ check }) => check === 'vuln')?.result;

  if (vuln?.outcome === 'checked' || vuln?.os || vuln?.node) {
    for (const part of ['os', 'node'] as const) {
      const outcome = vuln[part];
      coverage.push({
        label: vulnerabilityCoverageLabels[part],
        result: !outcome
          ? 'Охват неизвестен'
          : outcome.outcome === 'checked'
            ? 'Выполнено'
            : scanReasonLabel(outcome.reason),
        tone: outcome?.outcome === 'checked' ? 'ok' : 'warning',
      });
    }
  }

  return coverage;
}

function reportSnapshot(status: ScanStatus) {
  const target = pinnedTarget(status);
  const snapshot = scanCheckSnapshot(status);
  for (const entry of snapshot.entries) {
    const item = entry.result;

    // A conflicting failure must never appear in the PDF as a confirmed zero.
    if (item?.outcome === 'checked' && (item.reason !== undefined || item.errorCode != null)) {
      entry.result = undefined;
    }
  }

  const vuln = snapshot.entries.find(({ check }) => check === 'vuln')?.result;
  const secret = snapshot.entries.find(({ check }) => check === 'secret')?.result;

  return {
    target,
    snapshot,
    vuln,
    vulnRows: exportRows(vuln, target),
    secretRows: exportRows(secret, target),
    hasCompletedCheck: snapshot.entries.some(({ result }) => result?.outcome === 'checked'),
  };
}

function exportRows(result: CheckResult, target: ReturnType<typeof pinnedTarget>) {
  if (result?.outcome !== 'checked') {
    return { count: null };
  }

  const count = result.findingCount ?? null;

  if (count === null) {
    return { count, omission: 'Строки не включены: количество находок не подтверждено.' };
  }

  if (count > MAX_SAVED_REPORT_ROWS) {
    return { count, omission: `Строки не включены в PDF: лимит выгрузки — ${MAX_SAVED_REPORT_ROWS}.` };
  }

  if (result.check === 'vuln' && count > 0 && (!target || !result.scannerVersion || !result.checkedAt)) {
    return { count, omission: 'Строки не включены: не хватает сведений для привязки к сохранённому отчёту.' };
  }

  return { count };
}

function imagePlan(
  report: ReturnType<typeof reportSnapshot>,
  state: ScanStatus['state'],
  hasConfigurationFindings: boolean,
  omitted: Omissions,
) {
  const { snapshot, vuln, vulnRows, secretRows, hasCompletedCheck } = report;
  const plan: string[] = [];

  if (secretRows.count) {
    plan.push(
      'Сначала проверьте возможные секреты. Отзовите действующие ключи, смените пароли и удалите их из сборки.',
    );
  }

  if (vulnRows.count) {
    plan.push(
      omitted.vuln
        ? 'Сверьте находки в исходном отчёте. Версия пакета сама по себе не определяет тег образа.'
        : 'Сверьте версии пакетов и бюллетени ниже. Версия пакета сама по себе не определяет тег образа.',
    );
  }

  if (hasConfigurationFindings) {
    plan.push(
      'Укажите непривилегированного пользователя в USER и проверьте права процесса и файлов после пересборки.',
    );
  }

  const os = vuln?.os;

  if ((os?.outcome === 'unsupported' && os.reason === 'OS_EOL') || vuln?.reason === 'OS_EOL') {
    plan.push('Перейдите на поддерживаемую версию базового образа: эта версия ОС вышла из поддержки.');
  }

  if (vulnRows.count) {
    plan.push(verifyImageFix);
  } else if (plan.length) {
    plan.push(
      'После изменений пересоберите образ и повторите те же проверки для нового digest на той же платформе.',
    );
  } else if (!hasCompletedCheck) {
    if (state === 'failed') {
      plan.push(
        'Ни одна проверка не завершена. Проверьте адрес и доступность образа, затем повторите сканирование.',
      );
    } else {
      plan.push(
        'Результаты выполненных проверок не подтверждены. Сверьте причины ниже и при необходимости повторите проверку.',
      );
    }
  } else {
    const sbom = snapshot.entries.find(({ check }) => check === 'sbom')?.result;

    if (sbom?.outcome === 'checked' && sbom.componentCount != null) {
      plan.push(`Состав образа получен. Пакетов: ${sbom.componentCount}.`);
    }

    if (
      snapshot.entries.some(
        ({ check, result }) => check !== 'sbom' && result?.outcome === 'checked' && result.findingCount === 0,
      )
    ) {
      plan.push('Нулевой результат относится только к выполненной области проверки.');
    } else if (!plan.length) {
      plan.push('Сверьте охват и результаты выполненных проверок ниже.');
    }
  }

  return plan;
}

function resolveSection<T>(read: PromiseSettledResult<T>, omission?: string) {
  if (read.status === 'fulfilled') {
    return { data: read.value, omission };
  }

  // An access denial cancels the file; transient failures only omit the affected section.
  if (vulnerabilityReportAccessLost(read.reason)) {
    throw read.reason;
  }

  return { data: null, omission: 'Строки не включены: не удалось прочитать сохранённые данные.' };
}

function identityRejected(status: ScanStatus) {
  const config = status.config?.config;

  return (
    (config?.outcome === 'failed' && config.reason === 'OCI_IDENTITY_REJECTED') ||
    Object.values(status.perCheck ?? {}).some(
      (item) =>
        item?.reason === 'OCI_IDENTITY_REJECTED' ||
        (item?.failureDetail?.stage === 'inspection' &&
          ['INTEGRITY_FAILED', 'PLATFORM_UNSUPPORTED'].includes(item.failureDetail.reason)),
    )
  );
}

export async function prepareImageReport(
  status: ScanStatus,
  transport: ScanTransport,
  demo: boolean,
  signal: AbortSignal,
): Promise<ReportDocument> {
  if (!isSavedScan(status)) {
    throw new Error('Scan is not saved');
  }

  const report = reportSnapshot(status);
  const { target, snapshot, vuln, vulnRows, secretRows, hasCompletedCheck } = report;
  const [vulnRead, secretRead] = await Promise.allSettled([
    (vulnRows.count ?? 0) > 0 && !vulnRows.omission
      ? loadSavedVulnerabilityReport(transport, status, signal)
      : null,
    (secretRows.count ?? 0) > 0 && !secretRows.omission
      ? loadSavedSecretFindings(transport, status, signal)
      : null,
  ]);
  signal.throwIfAborted();

  const { data: vulnReport, omission: vulnOmission } = resolveSection(vulnRead, vulnRows.omission);
  const { data: secrets, omission: secretOmission } = resolveSection(secretRead, secretRows.omission);
  const omitted = { vuln: vulnOmission, secret: secretOmission };
  const configuration = status.config?.config.outcome === 'checked' ? status.config.findings : [];
  const plan = imagePlan(report, status.state, configuration.length > 0, omitted);
  const digest = status.digest;
  const rejected = identityRejected(status);
  const confirmed = target && hasCompletedCheck && !rejected;
  const baseImage = target?.repository ?? status.imageReference ?? 'Образ не указан';

  return {
    filename: `oci-report-${status.scanId.replace(/[^a-z0-9-]/gi, '-')}.pdf`,
    omittedSections: [
      ...(omitted.vuln ? ['Уязвимости пакетов'] : []),
      ...(omitted.secret ? ['Возможные секреты'] : []),
    ],
    title: 'Отчёт о проверке образа',
    label: demo ? 'ДЕМО · ОБРАЗ' : 'СОХРАНЁННАЯ ПРОВЕРКА · ОБРАЗ',
    target: baseImage,
    facts: [
      { label: 'Итог', value: scanExecutionLabel(status) },
      { label: confirmed ? 'Проверенный digest' : 'Заданный digest', value: digest ?? 'Не сохранён' },
      ...(!confirmed && digest ? [{ label: 'Идентичность образа', value: 'Не подтверждена' }] : []),
      { label: 'Платформа', value: status.platform ?? 'Не сохранена' },
      { label: 'ID проверки', value: status.scanId },
      ...(vuln?.checkedAt ? [{ label: 'Проверка уязвимостей', value: vuln.checkedAt }] : []),
      ...(vuln?.db
        ? [
            {
              label: 'База уязвимостей',
              value: `${vuln.db.updatedAt.slice(0, 10)} · ${vuln.db.manifestDigest}`,
            },
          ]
        : []),
    ],
    coverage: imageCoverage(snapshot, omitted),
    plan,
    findings: [
      { title: 'Возможные секреты', rows: secrets?.map(imageSecretAdvice) ?? [] },
      { title: 'Уязвимости пакетов', rows: vulnReport?.rows.map(imageVulnerabilityAdvice) ?? [] },
      { title: 'Конфигурация образа', rows: configuration.map(imageConfigurationAdvice) },
    ],
    notes: [
      'Фильтры экрана не влияют на PDF. Для SBOM указано только подтверждённое количество пакетов.',
      'Результаты относятся к этому образу. Права работающего контейнера не проверялись.',
    ],
  };
}
