import { ArrowUpRight, FileArchive, GitCompare, History } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router-dom';
import type { scanWorkspacePaths } from '@/features/scans/navigation';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

function ActionLabel({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="scan-list__action-long" aria-hidden="true">
        {full}
      </span>
      <span className="scan-list__action-short" aria-hidden="true">
        {short}
      </span>
    </>
  );
}

type HeaderActions = {
  paths: ReturnType<typeof scanWorkspacePaths>;
  canCreate: boolean;
  hasRows: boolean;
  showArchive: boolean;
};

function ListActions({ paths, canCreate, hasRows, showArchive }: HeaderActions) {
  return (
    <div className="workbench-v2__list-actions scan-list__actions">
      {showArchive ? (
        <WorkbenchLink to="/scans/archive">
          <FileArchive size={17} aria-hidden="true" />
          Архивы образов
        </WorkbenchLink>
      ) : null}
      {hasRows ? (
        <>
          <WorkbenchLink to={paths.compare} aria-label="Сравнить проверки">
            <GitCompare size={17} aria-hidden="true" />
            <ActionLabel full="Сравнить проверки" short="Сравнить" />
          </WorkbenchLink>
          <WorkbenchLink to={paths.timeline} aria-label="Хронология проверок">
            <History size={17} aria-hidden="true" />
            <ActionLabel full="Хронология проверок" short="Хронология" />
          </WorkbenchLink>
        </>
      ) : null}
      {canCreate ? (
        <Link className="workbench-v2__primary" to={paths.create} aria-label="Новая проверка">
          <ActionLabel full="Новая проверка" short="Новая" />
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}

export function ScanListHeader({
  demo,
  embedded,
  heading,
  announcement,
  ...actions
}: HeaderActions & {
  demo: boolean;
  embedded: boolean;
  heading: Ref<HTMLHeadingElement>;
  announcement: ReactNode;
}) {
  const listTitle = demo ? 'Примеры проверок' : 'Мои проверки';
  const Heading = embedded ? 'h2' : 'h1';

  const title = (
    <Heading
      id="scan-list"
      ref={heading}
      tabIndex={-1}
      className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--wb-accent)"
    >
      {embedded ? 'Инструменты образов' : listTitle}
    </Heading>
  );

  return (
    <>
      <header className={embedded ? 'workbench-v2__heading' : 'workbench-v2__heading history-masthead'}>
        {demo ? (
          <div className="flex flex-col items-baseline gap-x-4 sm:flex-row sm:flex-wrap">
            {title}
            {announcement}
          </div>
        ) : (
          title
        )}
        {!embedded ? <ListActions {...actions} /> : null}
      </header>
      {demo ? (
        <div className="scan-list-example">
          <div>
            <strong>Разбор сборки example-web</strong>
            <p>Индекс безопасности, план исправлений и граф зависимостей на учебных данных.</p>
          </div>
          <WorkbenchLink to="/demo/scans/full-demo">
            Открыть пример <ArrowUpRight size={16} aria-hidden="true" />
          </WorkbenchLink>
        </div>
      ) : null}
    </>
  );
}
