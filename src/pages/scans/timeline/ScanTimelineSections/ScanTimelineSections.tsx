import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { TimelineEntry } from '@/features/scan-history/timeline';
import { formatScanTime, scanImageTagReference } from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';

type CompareHref = (a: string, b: string) => string;
type TimelineSelection = { repository: string; platform: string };

function buildHeading({ olderBuild, olderRepeat }: TimelineEntry) {
  if (olderRepeat) {
    return olderBuild ? 'Возврат к прежней сборке' : 'Повторная проверка сборки';
  }

  return olderBuild ? 'Смена сборки' : 'Проверка сборки';
}

function TimelineCompareLinks({ entry, compareHref }: { entry: TimelineEntry; compareHref: CompareHref }) {
  const { scanId, olderBuild, olderRepeat } = entry;

  if (!olderBuild && !olderRepeat) {
    return null;
  }

  function compareLink(olderId: string, label: string) {
    return (
      <WorkbenchLink to={compareHref(olderId, scanId)} aria-label={`${label}: от ${olderId} к ${scanId}`}>
        {label}
      </WorkbenchLink>
    );
  }

  return (
    <div className="scan-timeline__links">
      {olderBuild ? compareLink(olderBuild.scanId, 'Сравнить с предыдущей сборкой') : null}
      {olderRepeat ? compareLink(olderRepeat.scanId, 'Сравнить проверки этой сборки') : null}
    </div>
  );
}

function filterOptions(names: readonly string[]) {
  return Array.from(names, (name) => ({ value: name, label: name }));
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
          options={filterOptions(repositoryNames)}
          onValueChange={(repository) => onSelect({ repository, platform })}
        />
      </div>
      <div>
        <label htmlFor={platformId}>Платформа</label>
        <ScanSelect
          id={platformId}
          value={platform}
          options={filterOptions(platformNames)}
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
        {entries.map((entry) => (
          <li key={entry.scanId}>
            <div className="scan-timeline__entry-heading">
              <h3>{buildHeading(entry)}</h3>
              <p>{stateLabels[entry.state]}</p>
            </div>
            <TimelineImageTarget entry={entry} repository={repository} demo={demo} />
            {renderTimelineDate(entry.date)}
            <p className="scan-timeline__meta">
              ID <code>{entry.scanId}</code>
            </p>
            <TimelineCompareLinks entry={entry} compareHref={compareHref} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function renderTimelineDate(date: TimelineEntry['date']) {
  return (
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
  );
}

function TimelineImageTarget({
  entry: { scanId, digest, imageTag },
  repository,
  demo,
}: {
  entry: TimelineEntry;
  repository: string;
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
