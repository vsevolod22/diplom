import type { SbomRow } from '@/features/saved-report';
import type { compareInventories } from '../../analysis';
import { DeltaGroup, version } from '../DeltaGroup/DeltaGroup';

const sbomTitle = (row: SbomRow) => (
  <strong>
    {row.ecosystem} / {row.name}
  </strong>
);

export function SbomDelta({ result }: { result: ReturnType<typeof compareInventories> }) {
  return (
    <section aria-labelledby="compare-sbom" className="scan-compare__delta">
      <h2 id="compare-sbom">Состав пакетов (SBOM)</h2>
      {result.delta ? (
        <>
          <div>
            <DeltaGroup
              label="Добавлено"
              rows={result.delta.added}
              render={({ row }) => (
                <>
                  {sbomTitle(row)}
                  <p>{version(row.version)}</p>
                </>
              )}
            />
            <DeltaGroup
              label="Удалено"
              rows={result.delta.removed}
              render={({ row }) => (
                <>
                  {sbomTitle(row)}
                  <p>{version(row.version)}</p>
                </>
              )}
            />
            <DeltaGroup
              label="Сменилась версия"
              rows={result.delta.changed}
              render={({ before, after }) => (
                <>
                  {sbomTitle(after)}
                  <p>{version(before.version, after.version)}</p>
                </>
              )}
            />
            {result.delta.ambiguous.length ? (
              <DeltaGroup
                label="Не сопоставлено: несколько записей"
                rows={result.delta.ambiguous}
                render={({ before, after }) => (
                  <>
                    {sbomTitle(before[0] ?? after[0])}
                    <p>
                      A: {before.map((row) => row.version).join(', ') || 'нет записей'}
                      <br />
                      B: {after.map((row) => row.version).join(', ') || 'нет записей'}
                    </p>
                  </>
                )}
              />
            ) : null}
          </div>
          <p>Без изменений: {result.delta.unchanged.length}.</p>
        </>
      ) : (
        <p>
          <strong>Несопоставимо.</strong> {result.reason}
        </p>
      )}
    </section>
  );
}
