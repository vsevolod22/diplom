import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import {
  bulletinCandidates,
  bulletinStorageKey,
  decodeBulletinSheet,
  indexBulletinHistory,
  makeBulletinSheet,
  resolveBulletinSource,
  type BulletinDraft,
  type BulletinSheet,
  type BulletinTarget,
} from '../../scanBulletinChecklistModel';
import { lookupSavedPackages } from '@/features/saved-package-lookup';
import { type PackageQuery } from '@/features/saved-package-lookup/query';
import { BulletinRowEditor, type CheckedRow } from '../ScanBulletinRowEditor/ScanBulletinRowEditor';
import './scan-bulletin-checklist.css';

type Props = {
  owner: string;
  demo: boolean;
  scans: readonly ScanSummary[];
  transport: ScanTransport;
  scope: readonly unknown[];
  draft: BulletinDraft | null;
};

type LocalSheet = { sheet: BulletinSheet | null; problem?: string };
type Verification = 'pending' | 'failed' | ReadonlyMap<number, CheckedRow> | null;

function readSheet(key: string | null): LocalSheet {
  if (!key || typeof window === 'undefined') return { sheet: null };
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { sheet: null };
    const sheet = decodeBulletinSheet(raw);
    return sheet
      ? { sheet }
      : {
          sheet: null,
          problem: 'Формат сохранённого листа не распознан. Удалите запись или сохраните новый лист.',
        };
  } catch {
    return {
      sheet: null,
      problem: 'Не удалось прочитать сохранённый лист. Проверьте настройки хранилища браузера.',
    };
  }
}

function PackageLabel({ query }: { query: PackageQuery }) {
  return (
    <p>
      Искомый пакет: <strong>{query.ecosystem}</strong> / <code>{query.name}</code> /{' '}
      <code>{query.version}</code>
    </p>
  );
}

function StorageAction({
  label,
  question,
  description,
  confirm,
  onConfirm,
  fallback,
  variant = 'secondary',
}: {
  label: string;
  question: string;
  description: string;
  confirm: string;
  onConfirm: () => void;
  fallback: RefObject<HTMLHeadingElement | null>;
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger ref={trigger} asChild>
        <Button variant={variant} type="button">
          {label}
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scan-info-overlay" />
        <AlertDialog.Content
          className="scan-info-dialog scan-bulletin-dialog"
          onCloseAutoFocus={(event) => {
            if (!trigger.current?.isConnected && document.activeElement === document.body) {
              event.preventDefault();
              fallback.current?.focus();
            }
          }}
        >
          <AlertDialog.Title className="scan-info-dialog__title">{question}</AlertDialog.Title>
          <AlertDialog.Description>{description}</AlertDialog.Description>
          <div className="scan-bulletin__actions">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="secondary">
                Отмена
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button type="button" onClick={onConfirm}>
                {confirm}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function BulletinSession({
  storageKey,
  demo,
  scans,
  transport,
  draft,
}: Omit<Props, 'owner' | 'scope'> & { storageKey: string | null }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [local, setLocal] = useState(() => readSheet(storageKey));
  const [sheet, setSheet] = useState(local.sheet);
  const [revision, setRevision] = useState(0);
  const [handledDraft, setHandledDraft] = useState<BulletinDraft | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const [verification, setVerification] = useState<Verification>(null);
  const incoming = draft && handledDraft !== draft ? draft : null;
  const preview = useMemo(() => (incoming ? makeBulletinSheet(incoming) : null), [incoming]);
  const history = useMemo(() => indexBulletinHistory(scans), [scans]);
  const rows = useMemo(
    () =>
      (sheet?.rows ?? []).map((row) => {
        const candidates = bulletinCandidates(history, row.original);
        return { row, candidates, source: resolveBulletinSource(row.target, candidates) };
      }),
    [history, sheet],
  );
  const sources = rows.flatMap(({ source }, index) => (source ? [{ source, index }] : []));
  const dirty = sheet !== local.sheet;
  const pending = verification === 'pending';
  const shownResults = rows.map(({ source }, index) => {
    const checked = verification instanceof Map ? verification.get(index) : undefined;
    return checked &&
      source &&
      checked.source.scanId === source.scanId &&
      checked.source.image === source.image &&
      checked.source.platform === source.platform
      ? checked
      : undefined;
  });
  const verifiedCount = shownResults.filter((row) => row?.result.kind === 'verified').length;

  useLayoutEffect(() => {
    if (incoming) heading.current?.focus();
  }, [incoming]);

  useLayoutEffect(() => {
    setVerification(null);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [transport]);

  function resetVerification() {
    request.current?.abort();
    request.current = null;
    setVerification(null);
  }

  function editTarget(index: number, target: BulletinTarget | null) {
    resetVerification();
    setFeedback(null);
    setSheet((current) => {
      if (!current) return null;
      const previous = current.rows[index].target;
      if (previous?.image === target?.image && previous?.scanId === target?.scanId) return current;
      return {
        ...current,
        rows: current.rows.map((row, position) => (position === index ? { ...row, target } : row)),
      };
    });
  }

  function save(next: BulletinSheet, imported = false) {
    try {
      if (storageKey) window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      setFeedback({
        error: true,
        message: 'Не удалось сохранить лист в браузере. Данные остались на экране; попробуйте ещё раз.',
      });
      return;
    }
    if (imported) {
      resetVerification();
      setHandledDraft(incoming);
      setRevision((current) => current + 1);
    }
    setLocal({ sheet: next });
    setSheet(next);
    setFeedback({
      message: demo ? 'Лист сохранён до выхода с этой страницы.' : 'Лист сохранён в этом браузере.',
    });
  }

  function remove() {
    try {
      if (storageKey) window.localStorage.removeItem(storageKey);
    } catch {
      setFeedback({
        error: true,
        message: 'Не удалось удалить лист из хранилища браузера. Попробуйте ещё раз.',
      });
      return;
    }
    resetVerification();
    setLocal({ sheet: null });
    setSheet(null);
    setFeedback({ message: 'Лист удалён.' });
  }

  async function recheck() {
    if (!sheet || !sources.length || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setVerification('pending');
    try {
      const results = await lookupSavedPackages(
        transport,
        sources.map(({ source }) => source),
        sheet.query,
        controller.signal,
      );
      if (request.current !== controller) return;
      const checked = new Map<number, CheckedRow>();
      sources.forEach(({ source, index }, position) => {
        const result = results[position];
        if (result) checked.set(index, { source, result });
      });
      setVerification(checked);
    } catch {
      if (request.current === controller) setVerification('failed');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <section className="scan-bulletin" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} ref={heading} tabIndex={-1}>
        Лист перепроверки пакета
      </h2>
      <p className="scan-bulletin__hint">
        {demo
          ? 'В демо лист исчезнет при выходе со страницы или перезагрузке.'
          : 'Для вашего аккаунта в этом браузере можно сохранить один лист.'}{' '}
        Лист хранит запрос и цели, а не доказательство наличия пакета в исходном образе или его устранения.
      </p>
      {incoming ? (
        <section className="scan-bulletin__panel" aria-labelledby={`${id}-draft`}>
          <h3 id={`${id}-draft`}>Черновик из проверки состава релиза</h3>
          {preview ? (
            <>
              <PackageLabel query={preview.query} />
              <ol className="scan-bulletin__preview" aria-label="Исходные образы черновика">
                {preview.rows.map(({ original }, index) => (
                  <li key={index}>
                    <code>{original.image}</code> ({original.platform})
                  </li>
                ))}
              </ol>
              <div className="scan-bulletin__actions">
                <StorageAction
                  key={JSON.stringify(preview)}
                  label={sheet ? 'Заменить лист черновиком' : 'Сохранить черновик как лист'}
                  question="Сохранить черновик как лист?"
                  description="Этот черновик станет текущим листом. Если лист уже сохранён, он будет заменён вместе с прежними назначениями."
                  confirm="Подтвердить сохранение"
                  onConfirm={() => save(preview, true)}
                  fallback={heading}
                  variant="primary"
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={(event) => {
                    if (document.activeElement === event.currentTarget) heading.current?.focus();
                    setHandledDraft(incoming);
                  }}
                >
                  Отложить черновик
                </Button>
              </div>
            </>
          ) : (
            <p role="alert">
              В черновике нет допустимого точного запроса или списка закреплённых образов. Уточните данные в
              проверке состава релиза.
            </p>
          )}
        </section>
      ) : null}
      {sheet ? (
        <section className="scan-bulletin__panel" aria-labelledby={`${id}-current`}>
          <h3 id={`${id}-current`}>Текущий лист</h3>
          <PackageLabel query={sheet.query} />
          <p className="scan-bulletin__hint">
            Назначьте новые образы и перепроверьте их по сохранённым SBOM. Другие страницы истории не
            загружаются автоматически, новые проверки не запускаются.
          </p>
          <ol className="scan-bulletin__rows" aria-label="Исходные образы и новые цели">
            {rows.map(({ row, candidates, source }, index) => (
              <BulletinRowEditor
                key={`${revision}:${index}`}
                row={row}
                index={index}
                candidates={candidates}
                source={source}
                checked={shownResults[index]}
                query={sheet.query}
                demo={demo}
                pending={pending}
                onTarget={(target) => editTarget(index, target)}
                onEdit={resetVerification}
              />
            ))}
          </ol>
          <div className="scan-bulletin__actions">
            <Button
              type="button"
              aria-disabled={pending || sources.length === 0 || undefined}
              aria-describedby={`${id}-verify-status`}
              onClick={() => void recheck()}
            >
              Перепроверить SBOM
            </Button>
            {dirty ? (
              <StorageAction
                label="Сохранить назначения"
                question="Сохранить новые назначения?"
                description={
                  demo
                    ? 'Назначения сохранятся до выхода с этой страницы. Результаты перепроверки не сохраняются.'
                    : 'Текущий лист заменит запись в этом браузере. Результаты перепроверки не сохраняются.'
                }
                confirm="Подтвердить сохранение"
                onConfirm={() => save(sheet)}
                fallback={heading}
              />
            ) : null}
          </div>
          <p id={`${id}-verify-status`} className="scan-bulletin__hint" role="status">
            {pending
              ? 'Перепроверяем сохранённые SBOM…'
              : verification === 'failed'
                ? 'Не удалось завершить перепроверку. Проверьте доступ к отчётам и повторите попытку.'
                : verification
                  ? `Подтверждённых SBOM: ${verifiedCount} из ${rows.length}.`
                  : !sources.length
                    ? 'Для перепроверки назначьте хотя бы один образ с точным отчётом в загруженной истории.'
                    : null}
          </p>
        </section>
      ) : !incoming ? (
        <p>Пока нет листа. Передайте точный запрос и исходные образы из проверки состава релиза.</p>
      ) : null}
      {local.problem ? (
        <p className="scan-bulletin__error" role="alert">
          {local.problem}
        </p>
      ) : null}
      {sheet || local.problem ? (
        <div className="scan-bulletin__actions">
          <StorageAction
            label="Удалить лист"
            question="Удалить лист?"
            description="Запрос и все назначения будут удалены. Сохранённые отчёты не изменятся."
            confirm="Подтвердить удаление"
            onConfirm={remove}
            fallback={heading}
            variant="ghost"
          />
        </div>
      ) : null}
      <p
        className={feedback?.error ? 'scan-bulletin__error' : 'scan-bulletin__hint'}
        role={feedback?.error ? 'alert' : 'status'}
      >
        {feedback?.message ?? (dirty ? 'Есть несохранённые назначения.' : null)}
      </p>
    </section>
  );
}

export function ScanBulletinChecklist({ owner, scope, demo, draft, ...props }: Props) {
  const key = JSON.stringify([owner, demo, scope]);
  const [delivery, setDelivery] = useState({ key, draft, accepted: true });
  if (delivery.key !== key || delivery.draft !== draft) {
    // Do not carry an unconsumed draft across a session change while the parent resets its props.
    setDelivery({ key, draft, accepted: delivery.draft !== draft });
  }
  if (!owner.trim()) return null;
  return (
    <BulletinSession
      key={key}
      {...props}
      demo={demo}
      storageKey={demo ? null : bulletinStorageKey(owner)}
      draft={delivery.key === key && delivery.accepted ? draft : null}
    />
  );
}
