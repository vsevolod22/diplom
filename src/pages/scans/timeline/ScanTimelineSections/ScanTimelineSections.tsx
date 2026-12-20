import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { TimelineEntry } from '@/features/scan-history/timeline';
import { formatScanTime, scanImageTagReference } from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';

type CompareHref = (a: string, b: string) => string;
type TimelineSelection = { repository: string; platform: string };

function TimelineCompareLink({
  compareHref,
  a,
  b,
  label,
}: {
  compareHref: CompareHref;
  a: string;
  b: string;
  label: string;
}) {
  return (
    <WorkbenchLink to={compareHref(a, b)} aria-label={`${label}: от ${a} к ${b}`}>
      {label}
    </WorkbenchLink>
  );
}

export function TimelineFilters({
  filterId,
  repository,
  platform,
  repositoryNames,
  platformNames,
  onSelect,
}: TimelineSelection & {
  filterId: string;
  repositoryNames: readonly string[];
  platformNames: readonly string[];
  onSelect: (selection: TimelineSelection) => void;
}) {
  const repositoryId = `${filterId}-repository`;
  const platformId = `${filterId}-platform`;

  return (
    <div className="scan-timeline__filters">
      <div>
        <label htmlFor={repositoryId}>Репозиторий</label>
        <ScanSelect
          id={repositoryId}
          value={repository}
          options={Array.from(repositoryNames, (name) => ({ value: name, label: name }))}
          onValueChange={(repository) => onSelect({ repository, platform })}
        />
      </div>
      <div>
        <label htmlFor={platformId}>Платформа</label>
        <ScanSelect
          id={platformId}
          value={platform}
          options={Array.from(platformNames, (name) => ({ value: name, label: name }))}
          onValueChange={(platform) => onSelect({ repository, platform })}
        />
      </div>
    </div>
  );
}

export function TimelineBuilds({
  entries,
  builds,
  repository,
  demo,
  compareHref,
}: {
  entries: readonly TimelineEntry[];
  builds: number;
  repository: string;
  demo: boolean;
  compareHref: CompareHref;
}) {
  return (
    <section className="scan-timeline__track" aria-labelledby="scan-timeline-builds">
      <header>
        <h2 id="scan-timeline-builds">Сохранённые проверки</h2>
        <InlineStatus className="scan-timeline__status">
          Сборки: {builds} · Проверки: {entries.length}
        </InlineStatus>
      </header>
      <ol className="scan-timeline__entries" role="list" aria-labelledby="scan-timeline-builds">
        {entries.map(({ scanId, state, digest, imageTag, date, olderBuild, olderRepeat }) => (
          <li key={scanId}>
            <div className="scan-timeline__entry-heading">
              <h3>
                {olderBuild && olderRepeat
                  ? 'Возврат к прежней сборке'
                  : olderRepeat
                    ? 'Повторная проверка сборки'
                    : olderBuild
                      ? 'Смена сборки'
                      : 'Проверка сборки'}
              </h3>
              <p>{stateLabels[state]}</p>
            </div>
            <TimelineImageTarget
              scanId={scanId}
              repository={repository}
              digest={digest}
              imageTag={imageTag}
              demo={demo}
            />
            <p className="scan-timeline__meta">
              {date ? (
                <>
                  {date.kind === 'created' ? 'Создана: ' : 'Время проверки: '}
                  <time dateTime={date.iso}>{formatScanTime(date.iso)}</time>
                </>
              ) : (
                'Дата недоступна'
              )}
            </p>
            <p className="scan-timeline__meta">
              ID <code>{scanId}</code>
            </p>
            {olderBuild || olderRepeat ? (
              <div className="scan-timeline__links">
                {olderBuild ? (
                  <TimelineCompareLink
                    compareHref={compareHref}
                    a={olderBuild.scanId}
                    b={scanId}
                    label="Сравнить с предыдущей сборкой"
                  />
                ) : null}
                {olderRepeat ? (
                  <TimelineCompareLink
                    compareHref={compareHref}
                    a={olderRepeat.scanId}
                    b={scanId}
                    label="Сравнить проверки этой сборки"
                  />
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function TimelineImageTarget({
  scanId,
  repository,
  digest,
  imageTag,
  demo,
}: {
  scanId: string;
  repository: string;
  digest: string;
  imageTag?: string;
  demo: boolean;
}) {
  const reference = `${repository}@${digest}`;
  const submitted = useSubmittedImageTag(scanId, reference, demo);
  const tagged = scanImageTagReference(reference, imageTag) ?? submitted;

  return (
    <>
      {tagged ? (
        <p className="scan-timeline__meta">
          Исходная цель: <code>{tagged}</code>
        </p>
      ) : null}
      <code className="scan-timeline__digest">{digest}</code>
    </>
  );
}
