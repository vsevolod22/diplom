import { useId } from 'react';

import { useHistoryVisitKey } from '@/features/scan-history';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Button } from '@/shared/ui/actions/Button';
import { PACKAGE_LOOKUP_LIMIT } from '@/features/saved-package-lookup';
import type { PackageQuery } from '@/features/saved-package-lookup/query';
import { impactSummary } from '../../impactDisplay';
import type { PackageImage } from '../../scanPackageImpactModel';
import { usePackageImpact, type ImpactSession } from '../../usePackageImpact';
import { ImpactAreaFields } from '../ImpactAreaFields/ImpactAreaFields';
import { ImpactPackageFields } from '../ImpactPackageFields/ImpactPackageFields';
import { ImpactReleaseFields } from '../ImpactReleaseFields/ImpactReleaseFields';
import { ImpactResults } from '../ImpactResults/ImpactResults';
import './scan-package-impact.css';

type Props = ImpactSession & {
  demo: boolean;
  onSaveBulletin?: (draft: { query: PackageQuery; images: PackageImage[] }) => void;
};

export function ScanPackageImpact(props: Props) {
  const key = useHistoryVisitKey();

  if (!props.transport.capabilities.list) {
    return null;
  }

  // Scope identifies both the owner and the session generation. Remount before rendering any new owner's data.
  return <PackageImpactSession key={JSON.stringify([props.demo, props.scope, key])} {...props} />;
}

function PackageImpactSession({ demo, onSaveBulletin, ...session }: Props) {
  const id = useId();
  const {
    draft,
    editDraft,
    imageField,
    clear,
    submit,
    error,
    loading,
    result,
    stale,
    releaseDraft,
    history,
  } = usePackageImpact(session);
  const { expanded, area } = draft;
  const { complete } = session;
  const historySize = history.size;

  return (
    <details
      className="scan-package-impact"
      open={expanded}
      onToggle={(event) => {
        if (event.currentTarget.open !== expanded) {
          editDraft({ expanded: event.currentTarget.open });
        }
      }}
    >
      <summary
        role="button"
        aria-expanded={expanded}
        aria-label="Проверить пакет в образах"
        aria-describedby={`${id}-purpose`}
      >
        Проверить пакет в образах
        <small id={`${id}-purpose`}>Найти точную версию в сохранённом составе образов (SBOM).</small>
      </summary>
      <form
        aria-label="Проверить пакет в образах"
        autoComplete="off"
        noValidate
        onChange={clear}
        onSubmit={submit}
      >
        <ImpactAreaFields
          id={id}
          demo={demo}
          area={area}
          onChange={(area) => editDraft({ area })}
          error={error?.field === 'area' ? error.message : undefined}
        />
        {area === 'release' ? (
          <ImpactReleaseFields
            id={id}
            demo={demo}
            images={draft.images}
            imageField={imageField}
            targetCount={releaseDraft?.targets.length}
            history={history}
            error={error?.field === 'images' ? error.message : undefined}
            onChange={(images) => editDraft({ images })}
            clear={clear}
          />
        ) : null}
        {area === 'history' ? (
          <p className="scan-package-impact__hint scan-package-impact__selection">
            Образы и платформы: {Math.min(historySize, PACKAGE_LOOKUP_LIMIT)} из {historySize}.
          </p>
        ) : null}
        <ImpactPackageFields
          id={id}
          demo={demo}
          draft={draft}
          editDraft={editDraft}
          error={error?.field === 'package' ? error.message : undefined}
        />
        {area && !complete ? (
          <p className="scan-package-impact__hint">История загружена не полностью.</p>
        ) : null}
        <div className="scan-package-impact__actions">
          <Button type="submit" variant="secondary" aria-disabled={loading || undefined}>
            Проверить пакет
          </Button>
          {releaseDraft && onSaveBulletin ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                onSaveBulletin({
                  query: { ...releaseDraft.query },
                  images: releaseDraft.targets.map(({ image, platform }) => ({ image, platform })),
                })
              }
            >
              Сохранить в лист проверки
            </Button>
          ) : null}
        </div>
        <InlineStatus className="scan-package-impact__status">
          {loading ? 'Читаем сохранённые SBOM…' : null}
          {result ? impactSummary(result.groups, result.request.targets.length, stale) : null}
        </InlineStatus>
      </form>
      {result && result.request.targets.length > 0 ? (
        <ImpactResults groups={result.groups} query={result.request.query} demo={demo} />
      ) : null}
    </details>
  );
}
