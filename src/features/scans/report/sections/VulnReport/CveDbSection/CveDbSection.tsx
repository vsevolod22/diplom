import { savedDbAge } from '@/shared/api/scans/cveDbMetadata';
import type { ScanVuln } from '@/shared/api/scans/scanTransport';

function isV2CvePage(page: ScanVuln): page is Extract<ScanVuln, { resultContractVersion: 2 }> {
  return 'resultContractVersion' in page && page.resultContractVersion === 2;
}

type CveDbPage = Exclude<ScanVuln, { outcome: 'failed' }>;

export function CveDbSection({ page }: { page: CveDbPage }) {
  return (
    <section className="report-details-dialog__section" aria-label="База уязвимостей">
      <h4>База уязвимостей</h4>
      <CveDbFacts page={page} />
    </section>
  );
}

function CveDbFacts({ page }: { page: CveDbPage }) {
  const v2 = isV2CvePage(page) ? page : null;

  return (
    <div className="scan-report-db">
      {v2 ? (
        <>
          <p>Возраст базы на момент проверки: {savedDbAge(v2.db, v2.dbPolicy.evaluatedAt)}.</p>
          {v2.dbPolicy.warnings.includes('DB_DATA_OLDER_THAN_24H') ? (
            <p>Данные базы старше 24 часов на момент проверки.</p>
          ) : null}
          {v2.dbPolicy.warnings.includes('DB_PUBLICATION_OVERDUE') ? (
            <p>Ожидаемое обновление базы не вышло к моменту проверки.</p>
          ) : null}
          <p>
            <strong>Политика CVE DB: UpdatedAt + 14 дней включительно</strong> ·{' '}
            {v2.dbPolicy.status === 'stale-but-usable' ? 'допустима с предупреждениями' : 'допустима'} на
            сохранённый момент проверки, не сейчас.
          </p>
          <p>
            Оценено {new Date(v2.dbPolicy.evaluatedAt).toISOString()}. Текущая готовность базы не
            подтверждена.
          </p>
        </>
      ) : (
        <p>Актуальность базы на момент проверки не подтверждена.</p>
      )}
      {page.db ? (
        <>
          <p>
            DB {page.db.manifestDigest} · {page.db.signer} (локальная аттестация, не подпись издателя; браузер
            не проверяет подпись).
          </p>
          <p>UpdatedAt · обновлена {page.db.updatedAt}</p>
          <p>DownloadedAt · загружена {page.db.downloadedAt}</p>
          <p>NextUpdate · ожидаемая публикация {page.db.nextUpdate}, не срок допустимости.</p>
        </>
      ) : (
        <p>Идентичность DB не предоставлена.</p>
      )}
      {v2 ? (
        <>
          <p>usableUntil · предел политики {v2.usableUntil} (включительно).</p>
          <p>
            worker checkedAt · {v2.checkedAt} · сохранённый clock {v2.workerCheckedAt}
          </p>
          <p>result contract 2 · envelope 1 · {v2.dbPolicy.policy}</p>
        </>
      ) : null}
    </div>
  );
}
