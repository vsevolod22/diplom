import type { ReactNode } from 'react';

import { coverageLabel } from '@/features/scans/report/outcomeLabel';
import { stateLabels } from '@/features/scans/scanStateLabels';
import type { Check } from '@/features/saved-report';
import { pinnedTarget } from '@/features/saved-report/target';
import { ComparisonLink } from '../ComparisonLink/ComparisonLink';
import type { ScanSnapshot } from '../../analysis';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children ?? 'Не сохранено'}</dd>
    </div>
  );
}

const checkNames = { vuln: 'CVE', sbom: 'SBOM' } as const;
const checkTypes = ['vuln', 'sbom'] as const;
export function ScanPassport({
  side,
  snapshot,
  listPath,
  selector,
}: {
  side: 'A' | 'B';
  snapshot: ScanSnapshot;
  listPath: string;
  selector?: string;
}) {
  const { status } = snapshot;
  const target = pinnedTarget(status);
  const vuln = status.perCheck?.vuln;
  const db = vuln?.db;
  const os = snapshot.sbom?.metadata.os;
  const code = (value?: string | null) => (value ? <code>{value}</code> : null);

  return (
    <section className="scan-compare__passport" aria-label={`Паспорт ${side}`}>
      <header>
        <span className="scan-compare__marker" aria-hidden="true">
          {side}
        </span>
        <div>
          <h3>{side === 'A' ? 'Исходная проверка' : 'Повторная проверка'}</h3>
          <p>{stateLabels[status.state]}</p>
        </div>
      </header>
      <dl className="scan-compare__passport-facts">
        <Field label="Репозиторий">{code(target?.repository)}</Field>
        <Field label="Digest">{code(status.digest)}</Field>
        {selector && selector !== status.imageReference ? (
          <Field label="Подпись в истории">{code(selector)}</Field>
        ) : null}
        <Field label="Платформа">{code(status.platform)}</Field>
        {os ? <Field label="ОС (SBOM)">{`${os.name} ${os.version}`}</Field> : null}
        {checkTypes.map((check: Check) => {
          const item = status.perCheck?.[check];
          const conflict =
            item?.outcome === 'checked' && (item.reason !== undefined || item.errorCode != null);

          return (
            <Field key={check} label={checkNames[check]}>
              {status.checks && !status.checks.includes(check)
                ? 'Не запрашивалось'
                : conflict
                  ? 'Противоречивые данные проверки'
                  : coverageLabel(item)}
            </Field>
          );
        })}
      </dl>
      <details className="scan-compare__passport-details">
        <summary>Параметры проверки</summary>
        <dl>
          <Field label="ID проверки">{code(status.scanId)}</Field>
          <Field label="Профиль">{code(status.profile)}</Field>
          {checkTypes.map((check) => {
            const item = status.perCheck?.[check];

            if (!item) {
              return null;
            }

            return (
              <Field key={check} label={`${checkNames[check]}: время / методика`}>
                <span className="scan-compare__stack">
                  {item.checkedAt ? (
                    <time dateTime={item.checkedAt}>
                      {item.checkedAt
                        .replace('T', ' ')
                        .replace(/\.\d+Z$/, ' UTC')
                        .replace(/Z$/, ' UTC')}
                    </time>
                  ) : (
                    'Время не сохранено'
                  )}
                  <span>Сканер: {code(item.scannerVersion) ?? 'не сохранён'}</span>
                  <span>Набор проверок и нормализации: {code(item.checksVersion) ?? 'не сохранён'}</span>
                </span>
              </Field>
            );
          })}
          <Field label="Охват CVE">{`ОС: ${coverageLabel(vuln?.os)}; Node.js: ${coverageLabel(vuln?.node)}`}</Field>
          <Field label="Релиз базы CVE">{code(db?.manifestDigest)}</Field>
          {db ? <Field label="SHA-256 базы">{code(db.dbSha256)}</Field> : null}
          {vuln?.resultContractVersion ? (
            <Field label="Контракт и политика CVE">
              <span className="scan-compare__stack">
                <span>Версия {vuln.resultContractVersion}</span>
                {code(vuln.dbPolicy?.policy)}
              </span>
            </Field>
          ) : null}
        </dl>
      </details>
      <ComparisonLink returnId={`passport:${side}`} to={`${listPath}/${encodeURIComponent(status.scanId)}`}>
        Открыть отчёт {side}
      </ComparisonLink>
    </section>
  );
}
