import type { RefObject } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import type { BulletinSheet } from '../../scanBulletinChecklistModel';
import { PackageLabel } from '../PackageLabel/PackageLabel';
import { StorageAction } from '../StorageAction/StorageAction';

type Props = {
  id: string;
  heading: RefObject<HTMLHeadingElement | null>;
  preview: BulletinSheet | null;
  replacing: boolean;
  demo: boolean;
  onImport: (preview: BulletinSheet) => void;
  onPostpone: () => void;
};

export function BulletinDraftPanel({ id, heading, preview, replacing, demo, onImport, onPostpone }: Props) {
  return (
    <section className="scan-bulletin__panel" aria-labelledby={`${id}-draft`}>
      <h3 id={`${id}-draft`}>Черновик из проверки состава релиза</h3>
      {preview ? (
        <>
          <PackageLabel query={preview.query} />
          <ol className="scan-bulletin__preview" aria-label="Исходные образы черновика">
            {preview.rows.map(({ original }, index) => (
              <li key={index}>
                <code>{original.image}</code> ({original.platform})
              </li>
            ))}
          </ol>
          <div className="scan-bulletin__actions">
            <StorageAction
              key={JSON.stringify(preview)}
              label={replacing ? 'Заменить лист черновиком' : 'Сохранить черновик как лист'}
              question="Сохранить черновик как лист?"
              description={
                replacing
                  ? 'Прежний лист и его назначения будут заменены.'
                  : demo
                    ? 'Лист исчезнет при перезагрузке или уходе со страницы.'
                    : 'Лист сохранится в этом браузере.'
              }
              confirm="Подтвердить сохранение"
              onConfirm={() => onImport(preview)}
              fallback={heading}
              variant="primary"
            />
            <Button
              type="button"
              variant="ghost"
              onClick={(event) => {
                if (document.activeElement === event.currentTarget) {
                  heading.current?.focus();
                }

                onPostpone();
              }}
            >
              Отложить черновик
            </Button>
          </div>
        </>
      ) : (
        <p role="alert">
          В черновике нет допустимого точного запроса или списка закреплённых образов. Уточните данные в
          проверке состава релиза.
        </p>
      )}
    </section>
  );
}
