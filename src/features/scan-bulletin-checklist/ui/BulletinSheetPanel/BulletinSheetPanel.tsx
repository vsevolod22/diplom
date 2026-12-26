import { CheckCircle2, RefreshCw } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import type { BulletinSheet, BulletinTarget } from '../../scanBulletinChecklistModel';
import type { BulletinVerification } from '../../model/useBulletinVerification';
import { BulletinRowEditor } from '../ScanBulletinRowEditor/ScanBulletinRowEditor';
import { PackageLabel } from '../PackageLabel/PackageLabel';
import { StorageAction } from '../StorageAction/StorageAction';

type Props = {
  id: string;
  heading: RefObject<HTMLHeadingElement | null>;
  sheet: BulletinSheet;
  revision: number;
  dirty: boolean;
  demo: boolean;
  verification: Omit<BulletinVerification, 'invalidateRow'>;
  onTarget: (index: number, target: BulletinTarget | null) => void;
  onSave: () => void;
};

function VerificationStatus({ pending, completed, rows, verifiedCount, hasSources }: Props['verification']) {
  if (pending) {
    return 'Перепроверяем сохранённые SBOM…';
  }

  if (!completed) {
    return hasSources
      ? null
      : 'Для перепроверки назначьте хотя бы один образ с точным отчётом в загруженной истории.';
  }

  if (verifiedCount !== rows.length) {
    return `Подтверждён состав образов: ${verifiedCount} из ${rows.length}.`;
  }

  return (
    <span className="scan-bulletin__verified">
      <CheckCircle2 size={16} aria-hidden="true" />
      {rows.length === 1 ? 'Состав подтверждён' : 'Состав всех образов подтверждён'}
    </span>
  );
}

export function BulletinSheetPanel({
  id,
  heading,
  sheet,
  revision,
  dirty,
  demo,
  verification,
  onTarget,
  onSave,
}: Props) {
  const { rows, pending, hasSources, recheck, resetVerification } = verification;

  return (
    <section className="scan-bulletin__panel" aria-labelledby={`${id}-current`}>
      <h3 id={`${id}-current`}>Текущий лист</h3>
      <PackageLabel query={sheet.query} />
      <p className="scan-bulletin__hint">
        Назначьте новые образы и перепроверьте их по сохранённым SBOM. Другие страницы истории не загружаются
        автоматически, новые проверки не запускаются.
      </p>
      <ol className="scan-bulletin__rows" aria-label="Исходные образы и новые цели">
        {rows.map(({ row, candidates, source, checked }, index) => (
          <BulletinRowEditor
            key={`${revision}:${index}`}
            row={row}
            index={index}
            candidates={candidates}
            source={source}
            checked={checked}
            query={sheet.query}
            demo={demo}
            pending={pending}
            onTarget={(target) => onTarget(index, target)}
            onEdit={() => {
              if (pending && source) {
                resetVerification();
              }
            }}
          />
        ))}
      </ol>
      <div className="scan-bulletin__actions scan-bulletin__footer">
        <Button
          type="button"
          aria-disabled={pending || !hasSources || undefined}
          aria-describedby={`${id}-verify-status`}
          onClick={() => void recheck()}
        >
          <RefreshCw size={16} aria-hidden="true" /> Перепроверить SBOM
        </Button>
        {dirty ? (
          <StorageAction
            label="Сохранить назначения"
            question="Сохранить новые назначения?"
            description={
              demo
                ? 'Назначения сохранятся до выхода с этой страницы. Результаты перепроверки не сохраняются.'
                : 'Назначения сохранятся в этом браузере. Результаты перепроверки не сохраняются.'
            }
            confirm="Подтвердить сохранение"
            onConfirm={onSave}
            fallback={heading}
          />
        ) : null}
        <p id={`${id}-verify-status`} className="scan-bulletin__hint" role="status">
          <VerificationStatus {...verification} />
        </p>
      </div>
    </section>
  );
}
