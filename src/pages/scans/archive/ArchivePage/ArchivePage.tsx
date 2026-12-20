import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, ChevronRight, FileArchive } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import {
  ArchiveReadError,
  cancelArchive,
  listArchives,
  readArchiveJob,
  type ArchiveRow,
} from '@/shared/api/scans/archiveTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanShell } from '@/widgets/scan-shell';
import { ArchiveResults } from '../ArchiveResults/ArchiveResults';
import '../../scan-workbench-v2.css';
import '../archive.css';

const states = {
  running: 'Идёт проверка',
  completed: 'Завершена',
  partial: 'Частичный результат',
  failed: 'Ошибка',
  cancelled: 'Отменена',
};
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

function Unavailable({ error, retry }: { error: Error; retry: () => void }) {
  const client = useQueryClient();
  const status = error instanceof ArchiveReadError ? error.status : 0;
  const missing = status === 404;

  return (
    <div className="archive-view__notice">
      <p role="alert">{missing ? 'Отчёт не найден.' : 'Не удалось загрузить результаты проверки.'}</p>
      {missing ? null : (
        <GuardedButton
          onClick={() => {
            if (status === 401 || status === 403) {
              void requestBrowserSessionCheck(client);
            } else {
              retry();
            }
          }}
        >
          Повторить
        </GuardedButton>
      )}
    </div>
  );
}

function ArchiveList({ scope }: LiveContext) {
  const query = useQuery({
    queryKey: [...scope, 'archives'],
    queryFn: ({ signal }) => listArchives(scope, signal),
    refetchInterval: (q) => (q.state.data?.some((row) => row.state === 'running') ? 3000 : false),
    retry: false,
    gcTime: 0,
  });

  return (
    <>
      <header className="workbench-v2__heading">
        <h1>Архивы образов</h1>
        <Link className="workbench-v2__primary" to="/scans/new">
          Новая проверка <ArrowUpRight size={17} aria-hidden />
        </Link>
      </header>
      {query.isError ? (
        <Unavailable error={query.error} retry={query.refetch} />
      ) : query.isPending ? (
        <p role="status">Загружаем отчёты…</p>
      ) : !query.data.length ? (
        <p className="archive-view__notice">Проверок архивов пока нет.</p>
      ) : (
        <ul className="archive-list">
          {query.data.map((row) => (
            <li key={row.scanId}>
              <Link to={`/scans/archive/${row.scanId}`}>
                <FileArchive aria-hidden size={21} />
                <span>
                  <strong>{row.imageReference}</strong>
                  <time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time>
                </span>
                <span>{states[row.state]}</span>
                <ChevronRight size={18} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ArchiveDetail({ scope, id }: { scope: LiveContext['scope']; id: string }) {
  const job = useQuery({
    queryKey: [...scope, 'archives', id],
    queryFn: ({ signal }) => readArchiveJob(scope, id, signal),
    refetchInterval: (q) =>
      q.state.status === 'success' && q.state.data?.state === 'running' ? 1600 : false,
    retry: false,
    gcTime: 0,
  });
  const cancel = useMutation({
    mutationFn: () => cancelArchive(scope, id),
    onSettled: () => job.refetch(),
  });
  useErrorToast(cancel.isError && job.data?.state === 'running' ? 'Не удалось отменить проверку.' : null);

  if (job.isError) {
    return <Unavailable error={job.error} retry={job.refetch} />;
  }

  if (job.isPending) {
    return <p role="status">Загружаем отчёт…</p>;
  }

  const row: ArchiveRow = job.data;
  const { report, errorCode } = job.data;

  return (
    <>
      <header className="workbench-v2__heading">
        <div>
          <h1>{row.imageReference}</h1>
          <p role="status">
            {states[row.state]} · {date.format(new Date(row.createdAt))}
          </p>
        </div>
        {row.state === 'running' ? (
          <GuardedButton aria-disabled={cancel.isPending} onClick={() => cancel.mutate()}>
            {cancel.isPending ? 'Отменяем…' : 'Отменить проверку'}
          </GuardedButton>
        ) : null}
      </header>
      {report ? (
        <ArchiveResults report={report} />
      ) : row.state === 'running' ? (
        <progress className="archive-progress" aria-label="Анализ образа" />
      ) : (
        <div className="archive-view__notice">
          {errorCode ? (
            <p role="alert">
              {errorCode === 'INVALID_ARCHIVE'
                ? 'Не удалось прочитать образ. Сохраните один образ командой docker image save.'
                : errorCode === 'ARCHIVE_TIMEOUT'
                  ? 'Истекло время проверки.'
                  : 'Не удалось проверить архив.'}
            </p>
          ) : null}
          <WorkbenchLink to="/scans/new">Новая проверка</WorkbenchLink>
        </div>
      )}
    </>
  );
}

export default function ArchivePage() {
  const live = useLiveScanSession();
  const { scanId } = useParams();

  if (!live) {
    return null;
  }

  return (
    <ScanShell demo={false} compact>
      <section className="workbench-v2 archive-view">
        <WorkbenchLink to={scanId ? '/scans/archive' : '/scans'}>
          <ArrowLeft size={16} aria-hidden />
          {scanId ? 'Архивы образов' : 'Мои проверки'}
        </WorkbenchLink>
        {scanId ? <ArchiveDetail key={scanId} scope={live.scope} id={scanId} /> : <ArchiveList {...live} />}
      </section>
    </ScanShell>
  );
}
