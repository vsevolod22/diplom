import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Archive, LoaderCircle, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import {
  ARCHIVE_LIMITS,
  ARCHIVE_REASON_LABELS,
  ArchiveInspectionError,
  STAGE_REASON_LABELS,
  inspectGitHubSourceArchive,
  isArchiveInspectionAbort,
  type ArchiveInspection,
  type ArchiveOmissionReason,
  type StageInspection,
  type StageSkipReason,
} from './githubArchiveInspection';
import './github-archive-check.css';

const archiveReasonOrder: ArchiveOmissionReason[] = [
  'nonRegular',
  'excludedDirectory',
  'unsupportedText',
  'perFileLimit',
  'totalTextLimit',
];
const stageReasonOrder: StageSkipReason[] = [
  'invalidName',
  'tooLarge',
  'totalBytesLimit',
  'fileLimit',
  'unsupportedFormat',
];

type ViewState =
  | { kind: 'idle' }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string }
  | { kind: 'parsing'; fileName: string }
  | { kind: 'done'; fileName: string; size: number; inspection: ArchiveInspection };

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} Б`;
  }

  if (bytes < 1024 ** 2) {
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} КБ`;
  }

  return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
}

function groupByReason<T extends { path: string; reason: string }>(items: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.reason);

    if (group) {
      group.push(item);
    } else {
      groups.set(item.reason, [item]);
    }
  }

  return groups;
}

function PathList({ label, paths }: { label: string; paths: readonly string[] }) {
  if (paths.length === 0) {
    return null;
  }

  return (
    <ul className="github-archive-check__paths" aria-label={label}>
      {paths.map((path) => (
        <li key={path}>
          <code>{path}</code>
        </li>
      ))}
    </ul>
  );
}

function StageDetails({
  title,
  stage,
  available,
  check,
}: {
  title: string;
  stage: StageInspection;
  available: number;
  check: 'secrets' | 'configuration';
}) {
  const skippedGroups = groupByReason(stage.skipped);
  const archiveGroups = groupByReason(stage.archiveOmitted);
  const notInspected = available - stage.inspectedFiles;
  const outOfScopeLabel = 'Вне области проверки (тип или имя файла)';

  return (
    <details className="github-archive-check__stage">
      <summary>
        <span>{title}</span>
        <span className="github-archive-check__stage-count">
          проверено {stage.inspectedFiles} из {available}; не проверено из доступных: {notInspected}
        </span>
      </summary>
      <div className="github-archive-check__stage-body">
        <p className="github-archive-check__meta">
          В области проверки: {stage.coverage.inScope} · вне области: {stage.coverage.outOfScope}
        </p>
        {stageReasonOrder.map((reason) => {
          const items = skippedGroups.get(reason) ?? [];

          if (items.length === 0) {
            return null;
          }

          return (
            <div key={reason} className="github-archive-check__reason">
              <strong>
                {STAGE_REASON_LABELS[reason]}: {items.length}
              </strong>
              <PathList
                label={`${title}: ${STAGE_REASON_LABELS[reason]}`}
                paths={items.map(({ path }) => path)}
              />
            </div>
          );
        })}
        {archiveReasonOrder.map((reason) => {
          const items = archiveGroups.get(reason) ?? [];

          if (items.length === 0) {
            return null;
          }

          return (
            <div key={`archive-${reason}`} className="github-archive-check__reason">
              <strong>
                Пропущено при отборе архива · {ARCHIVE_REASON_LABELS[reason]}: {items.length}
              </strong>
              <PathList
                label={`${title}: ${ARCHIVE_REASON_LABELS[reason]}`}
                paths={items.map(({ path }) => path)}
              />
            </div>
          );
        })}
        {stage.coverage.outOfScope > 0 && check === 'secrets' ? (
          <div className="github-archive-check__reason">
            <strong>
              {outOfScopeLabel}: {stage.coverage.outOfScope}
            </strong>
            <PathList label={`${title}: ${outOfScopeLabel}`} paths={stage.outOfScopePaths} />
          </div>
        ) : null}
        {stage.inspectedFiles === stage.coverage.inScope &&
        stage.skipped.length === 0 &&
        stage.archiveOmitted.length === 0 ? (
          <p className="github-archive-check__meta">Пропусков на этапе нет.</p>
        ) : null}
        {check === 'configuration' && stage.coverage.inScope === 0 && stage.archiveOmitted.length === 0 ? (
          <p className="github-archive-check__meta">
            Dockerfile и файлов Compose нет в доступных файлах снимка.
          </p>
        ) : null}
      </div>
    </details>
  );
}

function ArchiveResult({
  report,
  fileName,
  size,
  inspection,
}: {
  report: GitHubSourceReport;
  fileName: string;
  size: number;
  inspection: ArchiveInspection;
}) {
  const shaMatches = inspection.sha256.toLowerCase() === report.archiveSha256.toLowerCase();

  return (
    <div className="github-archive-check__result">
      <p className="github-archive-check__file">
        <Archive size={15} aria-hidden="true" />
        <span>{fileName}</span>
        <span className="github-archive-check__meta">{formatBytes(size)}</span>
      </p>
      <div className="github-archive-check__sha" data-match={shaMatches ? 'true' : 'false'} role="status">
        <div className="github-archive-check__sha-head">
          {shaMatches ? (
            <ShieldCheck size={18} aria-hidden="true" />
          ) : (
            <ShieldAlert size={18} aria-hidden="true" />
          )}
          <strong>{shaMatches ? 'SHA-256 совпадает с отчётом' : 'SHA-256 не совпадает с отчётом'}</strong>
        </div>
        {!shaMatches ? <p>Это другой архив. Выберите архив проверенного коммита.</p> : null}
        <dl className="github-archive-check__hashes">
          <div>
            <dt>SHA-256 файла</dt>
            <dd>
              <code>{inspection.sha256}</code>
            </dd>
          </div>
          {!shaMatches ? (
            <div>
              <dt>SHA-256 в отчёте</dt>
              <dd>
                <code>{report.archiveSha256}</code>
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
      {shaMatches ? <ArchiveCoverage report={report} inspection={inspection} /> : null}
    </div>
  );
}

function ArchiveCoverage({
  report,
  inspection,
}: {
  report: GitHubSourceReport;
  inspection: ArchiveInspection;
}) {
  const { archive } = inspection;
  const counts = [
    { label: 'Файлов в архиве', actual: archive.trackedFiles, expected: report.trackedFiles },
    { label: 'Доступно для анализа', actual: archive.inspectedFiles, expected: report.inspectedFiles },
    { label: 'Пропущено', actual: archive.omittedFiles, expected: report.omittedFiles },
  ];
  const archiveOmissionGroups = groupByReason(archive.omitted);

  return (
    <>
      <dl className="github-archive-check__counts">
        {counts.map(({ label, actual, expected }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{actual}</dd>
            {actual !== expected ? <small>В отчёте: {expected}</small> : null}
          </div>
        ))}
      </dl>
      <section className="github-archive-check__section" aria-label="Пропущено при отборе архива">
        <h3>Пропущено при отборе архива: {archive.omittedFiles}</h3>
        {archive.omitted.length === 0 ? (
          <p className="github-archive-check__meta">Пропущенных файлов нет.</p>
        ) : (
          archiveReasonOrder.map((reason) => {
            const items = archiveOmissionGroups.get(reason) ?? [];

            if (items.length === 0) {
              return null;
            }

            const reportCount = report.omissions?.[reason];

            return (
              <div key={reason} className="github-archive-check__reason">
                <strong>
                  {ARCHIVE_REASON_LABELS[reason]}: {items.length}
                  {reportCount !== undefined && reportCount !== items.length ? (
                    <span className="github-archive-check__meta"> · в отчёте: {reportCount}</span>
                  ) : null}
                </strong>
                <PathList
                  label={`Пропущено: ${ARCHIVE_REASON_LABELS[reason]}`}
                  paths={items.map(({ path }) => path)}
                />
              </div>
            );
          })
        )}
      </section>
      <div className="github-archive-check__stages">
        <StageDetails
          title="Возможные секреты"
          stage={inspection.secrets}
          available={archive.inspectedFiles}
          check="secrets"
        />
        <StageDetails
          title="Конфигурация (Dockerfile и Compose)"
          stage={inspection.configuration}
          available={archive.inspectedFiles}
          check="configuration"
        />
      </div>
    </>
  );
}

/**
 * Local .tar.gz check for a GitHub source report. The component accepts only
 * `report`; another file owns the placement trigger.
 */
export function GitHubArchiveCheck({ report }: { report: GitHubSourceReport }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ViewState>({ kind: 'idle' });
  const [pickedName, setPickedName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const tokenRef = useRef(0);
  const fileInputId = useId();
  const reportKey = `${report.commitUrl}|${report.archiveSha256}`;

  const cancelParsing = useCallback(() => {
    tokenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const resetFile = useCallback(() => {
    cancelParsing();
    setPickedName(null);

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }, [cancelParsing]);

  useEffect(() => {
    cancelParsing();
    setView({ kind: 'idle' });
    setPickedName(null);

    if (inputRef.current) {
      inputRef.current.value = '';
    }

    return () => {
      cancelParsing();
    };
  }, [reportKey, cancelParsing]);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetFile();
      setView({ kind: 'idle' });
    }

    setOpen(nextOpen);
  }

  async function handleFile(file: File | undefined) {
    cancelParsing();
    const token = tokenRef.current;

    if (!file) {
      resetFile();
      setView({ kind: 'idle' });

      return;
    }

    setPickedName(file.name);

    if (!/\.tar\.gz$/i.test(file.name)) {
      setView({ kind: 'error', message: 'Выберите архив .tar.gz.' });

      return;
    }

    if (file.size < 20 || file.size > ARCHIVE_LIMITS.compressedBytes) {
      setView({ kind: 'error', message: 'Архив вне лимита: допустимы файлы до 32 МБ.' });

      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setView({ kind: 'parsing', fileName: file.name });
    try {
      const buffer = await file.arrayBuffer();

      if (controller.signal.aborted || token !== tokenRef.current) {
        return;
      }

      const inspection = await inspectGitHubSourceArchive(new Uint8Array(buffer), controller.signal);

      if (controller.signal.aborted || token !== tokenRef.current) {
        return;
      }

      setView({
        kind: 'done',
        fileName: file.name,
        size: buffer.byteLength,
        inspection,
      });
    } catch (error) {
      if (controller.signal.aborted || token !== tokenRef.current || isArchiveInspectionAbort(error)) {
        return;
      }

      setView({
        kind: 'error',
        message:
          error instanceof ArchiveInspectionError
            ? error.message
            : 'Не удалось разобрать архив. Проверьте, что это .tar.gz коммита.',
      });
    } finally {
      if (token === tokenRef.current && abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    void handleFile(file);
  }

  function cancelCurrent() {
    resetFile();
    setView({ kind: 'cancelled' });
  }

  const scriptUrl = `${import.meta.env.BASE_URL}github-source-coverage.mjs`;
  const parsing = view.kind === 'parsing';

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button type="button" className="github-archive-check__trigger">
          <Archive size={15} aria-hidden="true" />
          Сверить архив
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="github-archive-check__overlay" />
        <Dialog.Content className="github-archive-check__dialog">
          <header className="github-archive-check__header">
            <Dialog.Title className="github-archive-check__title">Проверка архива коммита</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="github-archive-check__close" aria-label="Закрыть">
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>
          <div className="github-archive-check__body">
            <Dialog.Description className="github-archive-check__description">
              Выберите .tar.gz коммита. Браузер покажет только пути, числа и причины пропусков. Сам файл не
              отправляется на сервер.
            </Dialog.Description>
            {view.kind !== 'done' ? (
              <div className="github-archive-check__report-sha">
                <span>SHA-256 в отчёте</span>
                <code>{report.archiveSha256}</code>
              </div>
            ) : null}
            <div className="github-archive-check__controls">
              <input
                ref={inputRef}
                id={fileInputId}
                className="github-archive-check__file-input"
                type="file"
                accept=".tar.gz,application/gzip,application/x-gzip"
                aria-label="Архив .tar.gz"
                onChange={onFileChange}
              />
              <label htmlFor={fileInputId} className="github-archive-check__choose">
                {parsing ? 'Выбрать другой .tar.gz' : 'Выбрать .tar.gz'}
              </label>
              {parsing ? (
                <button type="button" className="github-archive-check__secondary" onClick={cancelCurrent}>
                  Отменить
                </button>
              ) : null}
              {pickedName && !parsing && view.kind !== 'done' ? (
                <span className="github-archive-check__picked">{pickedName}</span>
              ) : null}
            </div>
            {view.kind === 'parsing' ? (
              <p className="github-archive-check__status" role="status">
                <LoaderCircle size={16} className="github-archive-check__spinner" aria-hidden="true" />
                Разбираем {view.fileName} в браузере…
              </p>
            ) : null}
            {view.kind === 'cancelled' ? (
              <p className="github-archive-check__status" role="status">
                Разбор отменён.
              </p>
            ) : null}
            {view.kind === 'error' ? (
              <p className="github-archive-check__error" role="alert">
                {view.message}
              </p>
            ) : null}
            {view.kind === 'done' ? (
              <ArchiveResult
                report={report}
                fileName={view.fileName}
                size={view.size}
                inspection={view.inspection}
              />
            ) : null}
            <div className="github-archive-check__fallback">
              <p>
                Запасной вариант, если браузер не может разобрать архив:{' '}
                <a href={scriptUrl} download="github-source-coverage.mjs">
                  скачать скрипт github-source-coverage.mjs
                </a>{' '}
                (Node.js 18+).
              </p>
              <pre>
                <code>node github-source-coverage.mjs snapshot.tar.gz</code>
              </pre>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
