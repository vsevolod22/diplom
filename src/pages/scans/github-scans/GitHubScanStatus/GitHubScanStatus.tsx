import { Ban, CircleAlert, CircleCheck, CircleDot, CircleX, Clock3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatScanTime } from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import type { GitHubScan } from '@/shared/api/scans/githubScanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { GitHubLunaLink } from '../../GitHubLunaAnalysis/GitHubLunaAnalysis';
import { ScanCancellationControls } from '../../detail/ScanCancellationControls/ScanCancellationControls';
import { ScanUpdatedStatus } from '../../detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { isGitHubReportState } from '../../github-compare/githubComparison';
import { scanSteps } from '../scanProgress';
import { GITHUB_COMPARE, GITHUB_SCANS } from '../scanQueries';
import type { useGitHubScanDetail } from '../useGitHubScanDetail';

type StatusPanel = ReturnType<typeof useGitHubScanDetail>['panel'];
type ScanFactsProps = { scan: GitHubScan; progress: StatusPanel['view']['progress'] };

const stateIcons = {
  queued: Clock3,
  running: CircleDot,
  completed: CircleCheck,
  partial: CircleAlert,
  failed: CircleX,
  cancelled: Ban,
} satisfies Record<GitHubScan['state'], typeof CircleCheck>;

function ScanTime({ value }: { value: string }) {
  return <time dateTime={value}>{formatScanTime(value)}</time>;
}

function GitHubScanFacts({ scan, progress }: ScanFactsProps) {
  const Icon = stateIcons[scan.state];

  return (
    <>
      <p className="github-scan-status__badge" data-state={scan.state}>
        <Icon size={16} aria-hidden="true" className="github-scan-status__badge-icon" />
        {stateLabels[scan.state]}
      </p>
      <dl className="github-scan-status__facts">
        <div>
          <dt>Создана</dt>
          <dd>
            <ScanTime value={scan.createdAt} />
          </dd>
        </div>
        {scan.stageUpdatedAt ? (
          <div>
            <dt>Последнее событие этапа</dt>
            <dd>
              <ScanTime value={scan.stageUpdatedAt} />
            </dd>
          </div>
        ) : null}
        {progress.elapsed ? (
          <div>
            <dt>{progress.stage === 'queued' ? 'Ожидание в очереди' : 'На этапе'}</dt>
            <dd>
              <time dateTime={progress.elapsed.dateTime}>{progress.elapsed.label}</time>
            </dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}

function GitHubScanSteps({ currentIndex, paused }: { currentIndex: number; paused: boolean }) {
  const currentLabel = paused ? 'Последний подтверждённый этап' : 'Текущий этап';

  return (
    <ol className="scan-progress-timeline" aria-label="Этапы проверки" role="list">
      {scanSteps.map((step, index) => {
        const current = index === currentIndex;
        const passed = index < currentIndex;

        return (
          <li
            key={step.stage}
            className="scan-progress-timeline__step"
            data-step-state={passed ? 'done' : undefined}
            aria-current={current ? 'step' : undefined}
          >
            <div className="scan-progress-timeline__copy">
              <span className="scan-progress-timeline__label">{step.label}</span>
              <span className="scan-progress-timeline__status">
                {current ? currentLabel : passed ? 'Пройдено' : 'Далее'}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function GitHubScanStatus({ panel }: { panel: StatusPanel }) {
  const { scanId, snapshot, view, statusHeading, actionRef } = panel;
  const { scan, pending, cancelling, staleProgress, updatesPaused, statusRequestPending, canRefreshStatus } =
    snapshot;
  const { progress, waiting, announcement, reportNotice, statusReadAt, resultUpdatedAt, updateNotice } = view;

  return (
    <section
      className="github-scans__panel github-scan-status"
      aria-labelledby="github-status"
      data-state={scan?.state}
    >
      <InlineStatus className="sr-only">
        {announcement ? `Статус проверки: ${announcement}` : null}
      </InlineStatus>
      <div className="github-scan-status__bar" onClickCapture={panel.guardStatusClick}>
        <div className="github-scan-status__lead">
          <h2 id="github-status" ref={statusHeading} tabIndex={-1}>
            Статус проверки
          </h2>
          {scan ? <GitHubScanFacts scan={scan} progress={progress} /> : null}
        </div>
        {!pending && scan ? (
          <div className="github-scan-status__actions">
            {scan.report ? (
              <Link
                to={`${GITHUB_COMPARE}?baseline=${scan.scanId}`}
                state={{ baselineScanId: scanId }}
                onClick={panel.rememberComparison}
              >
                Сравнить с другим коммитом
              </Link>
            ) : null}
            {view.hasFindings ? <GitHubLunaLink /> : null}
            <Link
              to={`${GITHUB_SCANS}?repeat=${scanId}`}
              onClick={panel.rememberRepeat}
              aria-describedby="github-repeat-hint"
            >
              {scan.state === 'failed' ? 'Повторить проверку' : 'Проверить заново'}
            </Link>
          </div>
        ) : null}
        {pending || cancelling ? (
          <div className="github-scan-status__actions github-scan-status__actions--cancel">
            <ScanCancellationControls
              source="github"
              triggerRef={actionRef}
              fallbackRef={statusHeading}
              canCancel={pending}
              staleSnapshot={staleProgress}
              pending={cancelling}
              onCancel={() => void panel.cancel()}
            />
          </div>
        ) : null}
      </div>
      {waiting ? <p className="github-scan-status__waiting">{waiting}</p> : null}
      {pending ? (
        <p>
          Можно уйти со страницы. Чтобы вернуться к результату, откройте эту проверку в{' '}
          <Link to="/scans?source=github">истории проверок</Link>.
        </p>
      ) : null}
      {statusReadAt || canRefreshStatus ? (
        <div className="flex flex-wrap items-center gap-3">
          {statusReadAt ? <ScanUpdatedStatus updatedAt={statusReadAt} /> : null}
          {canRefreshStatus ? (
            <GuardedButton
              ref={actionRef}
              aria-disabled={statusRequestPending || cancelling || undefined}
              onClick={panel.refreshStatus}
            >
              {statusRequestPending ? 'Получаем статус…' : 'Обновить'}
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
      {resultUpdatedAt ? (
        <p>
          Дата проверки: <ScanTime value={resultUpdatedAt} />.
        </p>
      ) : null}
      {reportNotice ? (
        <p>
          {reportNotice} <Link to="#github-report-coverage">К результатам проверки</Link>
        </p>
      ) : null}
      {snapshot.denied ? <Alert tone="neutral">{snapshot.readError}</Alert> : null}
      {pending && progress.index >= 0 ? (
        <GitHubScanSteps currentIndex={progress.index} paused={updatesPaused} />
      ) : null}
      {view.failureMessage ? <Alert tone="danger">{view.failureMessage}</Alert> : null}
      {view.archiveFailed ? (
        <p>Проверка была создана, но завершилась на этапе получения архива GitHub.</p>
      ) : null}
      {!pending && scan ? (
        <p id="github-repeat-hint" className="github-scan-status__hint">
          Повтор откроет форму GitHub с тем же SHA. Для запуска снова нужно подтвердить разрешение.
        </p>
      ) : null}
      {scan && isGitHubReportState(scan.state) && !scan.report ? <p>Отчёт недоступен.</p> : null}
      {updateNotice ? <p className="github-scan-status__hint">{updateNotice}</p> : null}
    </section>
  );
}
