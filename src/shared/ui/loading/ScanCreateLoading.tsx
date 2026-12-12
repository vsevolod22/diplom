import { Skeleton } from './Skeleton';
import './scan-create-loading.css';

const checkRows = ['secret', 'sbom', 'vuln', 'config'] as const;

/**
 * Route fallback for `/scans/new`. It mirrors the real create form geometry
 * (heading, numbered sections, cards and actions) so the page does not jump
 * when the lazy page chunk arrives. All values are placeholders, not data.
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
          <Skeleton className="create-loading__disclosure" />
          <Skeleton className="create-loading__disclosure" />
        </section>
        <section className="create-loading__section create-loading__checks">
          <h2 className="create-loading__section-title">
            <span className="create-loading__step">2</span> Проверки
          </h2>
          <div className="create-loading__cards">
            {checkRows.map((row) => (
              <div className="create-loading__card" key={row}>
                <Skeleton className="create-loading__check" />
                <div className="create-loading__card-copy">
                  <Skeleton className="create-loading__line create-loading__line--name" />
                  <Skeleton className="create-loading__line create-loading__line--meta" />
                </div>
              </div>
            ))}
          </div>
          <Skeleton className="create-loading__button create-loading__button--next" />
        </section>
        <section className="create-loading__section create-loading__confirmation">
          <h2 className="create-loading__section-title">
            <span className="create-loading__step">3</span> Подтверждение
          </h2>
          <dl className="create-loading__selection">
            <div>
              <Skeleton className="create-loading__line create-loading__line--term" />
              <Skeleton className="create-loading__line create-loading__line--value" />
            </div>
            <div>
              <Skeleton className="create-loading__line create-loading__line--term" />
              <Skeleton className="create-loading__line create-loading__line--value" />
            </div>
          </dl>
          <Skeleton className="create-loading__consent" />
          <Skeleton className="create-loading__button create-loading__button--launch" />
          <Skeleton className="create-loading__button create-loading__button--secondary" />
          <Skeleton className="create-loading__link" />
        </section>
      </div>
      <Skeleton className="create-loading__back" />
    </section>
  );
}
