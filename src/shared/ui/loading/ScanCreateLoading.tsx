import { Skeleton } from './Skeleton';
import './scan-create-loading.css';
import './create-layout.css';

const checkRows = ['secret', 'sbom', 'vuln', 'config'] as const;

/**
 * Route fallback for `/scans/new`. The page grid and section shells come from
 * create-layout.css, so this file only mirrors the inner geometry of the real
 * form: heading, discovery field, disclosures, check cards and confirmation
 * rows. All values are placeholders, not data.
 */
export function ScanCreateLoading({ demo = false }: { demo?: boolean }) {
  return (
    <section className="create-loading" aria-labelledby="create-loading-title" aria-busy="true">
      <p className="create-loading__status" role="status" aria-live="polite" aria-atomic="true">
        Загружаем форму новой проверки…
      </p>
      <header className="create-loading__heading">
        <h1 id="create-loading-title">Новая проверка</h1>
      </header>
      <div className="create-loading__form" aria-hidden="true">
        <section className="create-loading__section create-loading__image">
          <h2 className="create-loading__section-title">
            <span className="create-loading__step">1</span> Образ
          </h2>
          <div className="create-loading__field">
            <Skeleton className="create-loading__label" />
            <Skeleton className="create-loading__input" />
            {demo ? null : <Skeleton className="create-loading__help" />}
          </div>
          <div className="create-loading__disclosure">
            <Skeleton className="create-loading__disclosure-bar" />
          </div>
          <div className="create-loading__disclosure">
            <Skeleton className="create-loading__disclosure-bar" />
          </div>
        </section>
        <section className="create-loading__section create-loading__checks">
          <h2 className="create-loading__section-title">
            <span className="create-loading__step">2</span> Проверки
          </h2>
          <div className="create-loading__templates">
            <Skeleton />
            <Skeleton />
            <Skeleton />
            <Skeleton />
          </div>
          <div className="create-loading__cards">
            {checkRows.map((row) => (
              <div className="create-loading__card" key={row}>
                <Skeleton className="create-loading__card-icon" />
                <div className="create-loading__card-copy">
                  <Skeleton className="create-loading__line create-loading__line--name" />
                  <Skeleton className="create-loading__line create-loading__line--meta" />
                </div>
                <Skeleton className="create-loading__check" />
              </div>
            ))}
          </div>
          <Skeleton className="create-loading__button create-loading__button--next" />
        </section>
        <section className="create-loading__section create-loading__confirmation">
          <div className="create-loading__confirmation-header">
            <h2 className="create-loading__section-title">
              <span className="create-loading__step">3</span> Подтверждение
            </h2>
            <Skeleton className="create-loading__badge" />
          </div>
          <div className="create-loading__summary">
            <div className="create-loading__summary-field create-loading__summary-field--empty">
              <Skeleton className="create-loading__summary-label" />
              <Skeleton className="create-loading__summary-value create-loading__summary-value--image" />
            </div>
            <div className="create-loading__summary-field">
              <Skeleton className="create-loading__summary-label" />
              <Skeleton className="create-loading__summary-value" />
            </div>
          </div>
          <Skeleton className="create-loading__consent" />
          <Skeleton className="create-loading__button create-loading__button--launch" />
          <div className="create-loading__footer">
            <Skeleton className="create-loading__trigger" />
            <Skeleton className="create-loading__footer-link" />
          </div>
        </section>
      </div>
      <Skeleton className="create-loading__back" />
    </section>
  );
}
