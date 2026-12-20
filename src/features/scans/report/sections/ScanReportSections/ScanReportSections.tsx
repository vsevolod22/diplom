import { useCallback, useContext, useId, useMemo, useSyncExternalStore } from 'react';
import { hashKey, QueryClientContext } from '@tanstack/react-query';
import { DependencyGraphDisclosure } from '@/features/dependency-graph/DependencyGraphDisclosure/DependencyGraphDisclosure';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { ScanSelectVisibility } from '@/shared/ui/fields/ScanSelect';
import { ReportDetailsHidden } from '../../ui/ReportDetailsDialog/reportDetailsHidden';
import '@/features/scans/scan-journey-motion.css';
import type { ScanDependencyPathSource } from '../../ui/ScanDependencyPath/ScanDependencyPath';
import type { ReportSectionsProps } from '../../model/reportSectionModel';
import { SbomReport } from '../SbomReport/SbomReport';
import { SecretReport } from '../SecretReport/SecretReport';
import { VulnReport } from '../VulnReport/VulnReport';

function useDependencySource(
  { status, transport, demo, scope }: ReportSectionsProps,
  identity: string,
): ScanDependencyPathSource | null {
  const client = useContext(QueryClientContext);
  const reportInstance = useId();
  const statusKey = useMemo(
    () => (demo ? ['scan', 'fixture', status.scanId] : [...scope, 'scan', status.scanId]),
    [demo, scope, status.scanId],
  );
  const read = transport.dependencies;
  const getCurrent = useCallback(() => {
    if (!read || !client) {
      return false;
    }

    if (!demo && scope[0] === 'live-scans') {
      const session = scanSession();

      if (session.generation !== scope[1] || session.subject !== scope[2]) {
        return false;
      }
    }

    const current = client.getQueryState<ScanStatus>(statusKey);

    return (
      current?.data === status &&
      current.status === 'success' &&
      current.fetchStatus === 'idle' &&
      !current.isInvalidated
    );
  }, [client, demo, read, scope, status, statusKey]);
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!read || !client) {
        return () => {};
      }

      const statusHash = hashKey(statusKey);
      const unsubscribeCache = client.getQueryCache().subscribe(({ query }) => {
        if (query.queryHash === statusHash) {
          notify();
        }
      });
      const unsubscribeSession = demo ? undefined : subscribeScanSession(notify);

      return () => {
        unsubscribeCache();
        unsubscribeSession?.();
      };
    },
    [client, demo, read, statusKey],
  );
  // The parent can retain its last report for reading after a status refresh fails.
  // Observe that exact status query without starting a second status read.
  const current = useSyncExternalStore(subscribe, getCurrent, () => false);

  if (!read || !current) {
    return null;
  }

  return {
    status,
    read: (id, signal) => read.call(transport, id, signal),
    isCurrent: getCurrent,
    queryKey: [...scope, 'report-dependencies', status.scanId, identity, reportInstance],
  };
}

export function ScanReportSections(props: ReportSectionsProps) {
  const { status, demo, scope, filter } = props;
  const { requested: checks, entries } = scanCheckSnapshot(status);
  const identity = JSON.stringify([
    demo,
    scope,
    status.scanId,
    status.state,
    status.digest,
    status.platform,
    status.imageReference,
    status.updatedAt,
    checks,
    status.perCheck,
  ]);
  const dependencySource = useDependencySource(props, identity);
  const secretsFirst =
    status.perCheck?.secret?.outcome === 'checked' && (status.perCheck.secret.findingCount ?? 0) > 0;
  const vulnerabilityOnly = filter === (demo ? 'vulnerability' : 'cve');
  const secretsHidden = vulnerabilityOnly && (!demo || !checks.includes('vuln'));
  const vulnerabilitiesHidden = filter === 'secret';
  const hideVulnerabilityControls = vulnerabilitiesHidden || props.findingsVisible === false;
  const secrets =
    demo || checks.includes('secret') ? (
      <div key="secrets" hidden={secretsHidden}>
        <ScanSelectVisibility hidden={secretsHidden || props.findingsVisible === false}>
          <SecretReport {...props} reportKey={`${identity}:secret`} />
        </ScanSelectVisibility>
      </div>
    ) : null;

  return (
    <div key={identity} className="scan-report-sections scan-journey-sections">
      {secretsFirst ? secrets : null}
      {checks.includes('vuln') ? (
        <div key="vulnerabilities" hidden={vulnerabilitiesHidden}>
          <ScanSelectVisibility hidden={hideVulnerabilityControls}>
            <ReportDetailsHidden.Provider value={hideVulnerabilityControls}>
              <VulnReport
                {...props}
                reportKey={`${identity}:vuln`}
                dependencySource={vulnerabilitiesHidden ? null : dependencySource}
              />
            </ReportDetailsHidden.Provider>
          </ScanSelectVisibility>
        </div>
      ) : null}
      {!secretsFirst ? secrets : null}
      {checks.includes('sbom') ? (
        <SbomReport {...props} reportKey={`${identity}:sbom`} dependencySource={dependencySource} />
      ) : null}
      {entries.some(({ check, result }) => check === 'sbom' && result?.outcome === 'checked') &&
      props.findingsVisible !== false &&
      dependencySource ? (
        <DependencyGraphDisclosure source={dependencySource} />
      ) : null}
      {!demo && checks.length > 0 && vulnerabilityOnly && !checks.includes('vuln') ? (
        <p>Проверка уязвимостей не запрашивалась для этого образа.</p>
      ) : null}
      {checks.length > 0 && filter === 'secret' && !demo && !checks.includes('secret') ? (
        <p>Поиск возможных секретов не запрашивался для этого образа.</p>
      ) : null}
      {!demo && checks.length === 0 ? (
        <p>Сервер не подтвердил виды проверок. Результаты пока недоступны.</p>
      ) : null}
    </div>
  );
}
