import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Archive, LoaderCircle, X } from 'lucide-react';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { ArchiveResult } from './ArchiveResult/ArchiveResult';
import {
  ArchiveInspectionError,
  inspectGitHubSourceArchive,
  isArchiveInspectionAbort,
  type ArchiveInspection,
} from './githubArchiveInspection';
import { compressedSizeIssue } from './inspection/guards';
import './github-archive-check.css';

type ViewState =
  | { kind: 'idle' }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string }
  | { kind: 'parsing'; fileName: string }
  | { kind: 'done'; fileName: string; size: number; inspection: ArchiveInspection };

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

  const clearPickedFile = useCallback(() => {
    setPickedName(null);

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }, []);

  useEffect(() => {
    cancelParsing();
    setView({ kind: 'idle' });
    clearPickedFile();

    return cancelParsing;
  }, [reportKey, cancelParsing, clearPickedFile]);

  function resetFile(kind: 'idle' | 'cancelled') {
    cancelParsing();
    clearPickedFile();
    setView({ kind });
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetFile('idle');
    }

    setOpen(nextOpen);
  }

  async function handleFile(file: File | undefined) {
    cancelParsing();
    const token = tokenRef.current;

    if (!file) {
      resetFile('idle');

      return;
    }

    setPickedName(file.name);

    if (!/\.tar\.gz$/i.test(file.name)) {
      setView({ kind: 'error', message: 'Выберите архив .tar.gz.' });

      return;
    }

    const sizeIssue = compressedSizeIssue(file.size);

    if (sizeIssue) {
      setView({ kind: 'error', message: sizeIssue });

      return;
    }

    const controller = new AbortController();
    const stale = () => controller.signal.aborted || token !== tokenRef.current;
    abortRef.current = controller;
    setView({ kind: 'parsing', fileName: file.name });
    try {
      const buffer = await file.arrayBuffer();

      if (stale()) {
        return;
      }

      const inspection = await inspectGitHubSourceArchive(new Uint8Array(buffer), controller.signal);

      if (stale()) {
        return;
      }

      setView({
        kind: 'done',
        fileName: file.name,
        size: buffer.byteLength,
        inspection,
      });
    } catch (error) {
      if (stale() || isArchiveInspectionAbort(error)) {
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
                <button
                  type="button"
                  className="github-archive-check__secondary"
                  onClick={() => resetFile('cancelled')}
                >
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
