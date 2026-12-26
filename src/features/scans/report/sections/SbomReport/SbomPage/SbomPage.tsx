import { useLayoutEffect, type Ref } from 'react';
import { ScanCheckFailure } from '@/features/scans/ui/ScanCheckFailure/ScanCheckFailure';
import type { ScanSbom } from '@/shared/api/scans/scanTransport';
import type { SectionProps } from '../../../model/reportSectionModel';
import { SbomExportButton } from '../../../ui/SbomExportButton/SbomExportButton';
import { ScanDependencyPath } from '../../../ui/ScanDependencyPath/ScanDependencyPath';

type PublishPage = (components: ScanSbom['components'] | null) => void;
type Props = {
  page: ScanSbom;
  report: Pick<SectionProps, 'status' | 'transport' | 'scope' | 'dependencySource'>;
  inventory: Ref<HTMLUListElement>;
  open: boolean;
  supported: boolean;
  onPage: PublishPage;
};

function SbomCurrentPage({
  components,
  onPage,
}: {
  components: ScanSbom['components'];
  onPage: PublishPage;
}) {
  // Publish only the page accepted and rendered by the pager, not the last transport response.
  useLayoutEffect(() => {
    onPage(components);

    return () => onPage(null);
  }, [components, onPage]);

  return null;
}

export function SbomPage({ page, report, inventory, open, supported, onPage }: Props) {
  if (page.outcome === 'unsupported') {
    return (
      <div className="scan-report-unavailable">
        <p>Сканер не распознал пакеты в образе. Это не означает, что пакетов нет.</p>
        <p>Запросите SBOM у поставщика или проверьте сборку с сохранёнными данными пакетного менеджера.</p>
      </div>
    );
  }

  if (page.outcome === 'failed') {
    return <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />;
  }

  const { status, scope, transport, dependencySource } = report;

  return (
    <>
      {supported ? <SbomCurrentPage components={page.components} onPage={onPage} /> : null}
      {page.componentCount === 0 ? <p>Сканер не включил ни одного пакета в этот инвентарь.</p> : null}
      {open && supported && transport.capabilities.list && scope[0] === 'live-scans' ? (
        <SbomExportButton status={status} scope={scope} transport={transport} page={page} />
      ) : null}
      <details className="scan-report-section__metadata">
        <summary>Сведения о составе пакетов</summary>
        <p>
          ОС {page.os.name} {page.os.version} · {page.platform}
        </p>
        <p>Образ: {page.image}</p>
        <p>
          scanner {page.scannerVersion} · проверено {page.checkedAt}
        </p>
      </details>
      <ul ref={inventory} tabIndex={-1} aria-label="Пакеты на странице" className="scan-report-inventory">
        {page.components.map((component) => (
          <li key={JSON.stringify(component)}>
            <strong>{component.name}</strong>
            <span>
              {component.ecosystem} · версия {component.version}
            </span>
            {open && dependencySource ? (
              <ScanDependencyPath source={dependencySource} target={component} />
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
