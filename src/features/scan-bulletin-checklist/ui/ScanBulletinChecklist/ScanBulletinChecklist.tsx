import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { CheckCircle2, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import {
  bulletinCandidates,
  bulletinStorageKey,
  decodeBulletinSheet,
  indexBulletinHistory,
  makeBulletinSheet,
  mergeBulletinEdits,
  resolveBulletinSource,
  sameSheet,
  sameTarget,
  type BulletinDraft,
  type BulletinEdits,
  type BulletinSheet,
  type BulletinTarget,
} from '../../scanBulletinChecklistModel';
import { lookupSavedPackages, type PackageSource } from '@/features/saved-package-lookup';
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
  edits?: BulletinEdits | null;
  onEditsChange?: (edits: BulletinEdits | null) => void;
  onImported?: () => void;
};

type LocalSheet = { sheet: BulletinSheet | null; problem?: string; malformed?: string };
type Verification = 'pending' | ReadonlyMap<number, CheckedRow> | null;
type Conflict = { latest: LocalSheet; rows: number[] };
const reportKey = (source: PackageSource) => JSON.stringify([source.scanId, source.image, source.platform]);

function readSheet(key: string | null): LocalSheet {
  if (!key || typeof window === 'undefined') {
    return { sheet: null };
  }

  try {
    const raw = window.localStorage.getItem(key);

    if (raw === null) {
      return { sheet: null };
    }

    const sheet = decodeBulletinSheet(raw);

    return sheet
      ? { sheet }
      : {
          sheet: null,
          malformed: raw,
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

function assignmentLabel(target?: BulletinTarget | null) {
  if (!target) {
    return 'нет назначения';
  }

  return `${target.image.split('@')[1]}${target.scanId ? ` · проверка ${target.scanId}` : ' · вручную'}`;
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
        <Button
          variant={variant}
          type="button"
          className={variant === 'ghost' ? 'scan-bulletin__remove' : undefined}
          aria-label={variant === 'ghost' ? label : undefined}
          title={variant === 'ghost' ? label : undefined}
        >
          {variant === 'ghost' ? (
            <Trash2 size={17} aria-hidden="true" />
          ) : (
            <>
              <Save size={16} aria-hidden="true" />
              {label}
            </>
          )}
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
  scope,
  demo,
  scans,
  transport,
  draft,
  edits,
  onEditsChange,
  onImported,
}: Omit<Props, 'owner'> & { storageKey: string | null }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [local, setLocal] = useState<LocalSheet>(() =>
    edits ? { sheet: edits.base } : readSheet(storageKey),
  );
  const [sheet, setSheet] = useState(edits?.sheet ?? local.sheet);
  const [revision, setRevision] = useState(0);
  const [handledDraft, setHandledDraft] = useState<BulletinDraft | null>(null);
  const [postponed, setPostponed] = useState<BulletinDraft | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const activeSave = useRef<symbol | null>(null);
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
  const dirty = !sameSheet(sheet, local.sheet);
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

  // A queued lock can outlive the dialog, the current edits or the whole session.
  useLayoutEffect(
    () => () => {
      activeSave.current = null;
    },
    [sheet, incoming, transport],
  );

  useLayoutEffect(() => {
    onEditsChange?.(dirty && sheet && local.sheet ? { base: local.sheet, sheet } : null);
  }, [dirty, sheet, local.sheet, onEditsChange]);

  const previousDraft = useRef(draft);
  useLayoutEffect(() => {
    if (incoming && previousDraft.current !== incoming) {
      toast.dismiss('bulletin-storage');
      heading.current?.focus();
    }

    previousDraft.current = incoming;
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
    if (!sheet) {
      return;
    }

    const previous = sheet.rows[index].target;

    if (sameTarget(previous, target)) {
      return;
    }

    toast.dismiss('bulletin-storage');

    if (request.current) {
      resetVerification();
    } else {
      setVerification((current) => {
        if (!(current instanceof Map)) {
          return null;
        }

        const remaining = new Map(current);
        remaining.delete(index);

        return remaining.size ? remaining : null;
      });
    }

    setSheet((current) => {
      if (!current) {
        return null;
      }

      return {
        ...current,
        rows: current.rows.map((row, position) => (position === index ? { ...row, target } : row)),
      };
    });
  }

  function loadLatest(latest: LocalSheet) {
    resetVerification();
    setLocal(latest);
    setSheet(latest.sheet);
    setRevision((current) => current + 1);
    setConflict(null);
  }

  async function save(next: BulletinSheet | null, imported = false, approved?: LocalSheet) {
    const operation = Symbol();
    activeSave.current = operation;
    function commit() {
      if (activeSave.current !== operation) {
        return;
      }

      const session = scanSession();

      if (scope[0] === 'live-scans' && (scope[1] !== session.generation || scope[2] !== session.subject)) {
        return;
      }

      const latest = storageKey ? readSheet(storageKey) : local;

      if (latest.problem && latest.malformed === undefined) {
        toast.error('Не удалось прочитать лист. Повторите попытку.');

        return;
      }

      let updated = next;

      if (!sameSheet(local.sheet, latest.sheet) || latest.malformed !== local.malformed) {
        const merge =
          !imported && next && local.sheet && latest.sheet
            ? mergeBulletinEdits({ base: local.sheet, sheet: next }, latest.sheet)
            : null;

        if (!merge || (merge.conflicts.length && !sameSheet(approved?.sheet ?? null, latest.sheet))) {
          setConflict({ latest, rows: merge?.conflicts ?? [] });

          return;
        }

        updated = merge.merged;
      }

      if (storageKey) {
        if (updated) {
          window.localStorage.setItem(storageKey, JSON.stringify(updated));
        } else {
          window.localStorage.removeItem(storageKey);
        }
      }

      if (imported) {
        setHandledDraft(incoming);
        onImported?.();
      }

      if (imported || !updated || !sameSheet(updated, next)) {
        loadLatest({ sheet: updated });
      } else {
        setLocal({ sheet: updated });
        setSheet(updated);
        setConflict(null);
      }

      toast.success(
        !updated ? 'Лист удалён.' : demo ? 'Лист сохранён до выхода с этой страницы.' : 'Лист сохранён.',
        { id: 'bulletin-storage' },
      );
    }

    try {
      // Serialize the read/compare/write across tabs when Web Locks are available.
      if (storageKey && navigator.locks) {
        await navigator.locks.request(storageKey, commit);
      } else {
        commit();
      }
    } catch {
      if (activeSave.current === operation) {
        toast.error(next ? 'Не удалось сохранить лист.' : 'Не удалось удалить лист.');
      }
    } finally {
      if (activeSave.current === operation) {
        activeSave.current = null;
      }
    }
  }

  async function recheck() {
    if (!sheet || !sources.length || request.current) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setVerification('pending');
    try {
      const unique = new Map(sources.map(({ source }) => [reportKey(source), source]));
      const results = await lookupSavedPackages(
        transport,
        [...unique.values()],
        sheet.query,
        controller.signal,
      );

      if (request.current !== controller) {
        return;
      }

      const byReport = new Map([...unique.keys()].map((key, index) => [key, results[index]]));
      const checked = new Map<number, CheckedRow>();
      sources.forEach(({ source, index }) => {
        const result = byReport.get(reportKey(source));

        if (result) {
          checked.set(index, { source, result });
        }
      });
      setVerification(checked);
    } catch {
      if (request.current === controller) {
        setVerification(null);
        toast.error('Не удалось завершить перепроверку. Проверьте доступ к отчётам.');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  if (!sheet && !incoming && !local.problem) {
    return null;
  }

  return (
    <section className="scan-bulletin" aria-labelledby={`${id}-heading`}>
      <header className="scan-bulletin__heading">
        <h2 id={`${id}-heading`} ref={heading} tabIndex={-1}>
          Лист перепроверки пакета
        </h2>
        {sheet || local.problem ? (
          <StorageAction
            label="Удалить лист"
            question="Удалить лист?"
            description="Запрос и все назначения будут удалены. Сохранённые отчёты не изменятся."
            confirm="Подтвердить удаление"
            onConfirm={() => void save(null)}
            fallback={heading}
            variant="ghost"
          />
        ) : null}
      </header>
      {conflict ? (
        <AlertDialog.Root
          open
          onOpenChange={(open) => {
            if (!open) {
              setConflict(null);
            }
          }}
        >
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="scan-info-overlay" />
            <AlertDialog.Content className="scan-info-dialog scan-bulletin-dialog">
              <AlertDialog.Title className="scan-info-dialog__title">
                Лист изменён в другой вкладке
              </AlertDialog.Title>
              <AlertDialog.Description>
                {conflict.latest.sheet
                  ? `Сейчас сохранён ${conflict.latest.sheet.query.name} ${conflict.latest.sheet.query.version}.`
                  : (conflict.latest.problem ?? 'Лист уже удалён.')}
                {conflict.rows.length ? ` Конфликт назначений в строках: ${conflict.rows.join(', ')}.` : null}
                {dirty ? ' При загрузке сохранённой версии ваши правки будут потеряны.' : null}
              </AlertDialog.Description>
              {conflict.rows.map((number) => (
                <div key={number}>
                  <strong>Строка {number}</strong>
                  <p>
                    Сохранено: <code>{assignmentLabel(conflict.latest.sheet?.rows[number - 1].target)}</code>
                  </p>
                  <p>
                    Ваш выбор: <code>{assignmentLabel(sheet?.rows[number - 1].target)}</code>
                  </p>
                </div>
              ))}
              <div className="scan-bulletin__actions">
                <AlertDialog.Cancel asChild>
                  <Button type="button" variant="secondary">
                    Отмена
                  </Button>
                </AlertDialog.Cancel>
                <Button
                  type="button"
                  onClick={() => {
                    const latest = readSheet(storageKey);

                    if (latest.problem && latest.malformed === undefined) {
                      toast.error('Не удалось прочитать лист.');
                    } else {
                      loadLatest(latest);
                    }
                  }}
                >
                  Загрузить сохранённую версию
                </Button>
                {conflict.rows.length ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void save(sheet, false, conflict.latest)}
                  >
                    Сохранить мои назначения
                  </Button>
                ) : null}
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ) : null}
      {incoming && postponed === incoming ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setPostponed(null);
            heading.current?.focus();
          }}
        >
          Открыть черновик: {incoming.query.name} {incoming.query.version}
        </Button>
      ) : incoming ? (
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
                  description={
                    sheet
                      ? 'Прежний лист и его назначения будут заменены.'
                      : demo
                        ? 'Лист исчезнет при перезагрузке или уходе со страницы.'
                        : 'Лист сохранится в этом браузере.'
                  }
                  confirm="Подтвердить сохранение"
                  onConfirm={() => save(preview, true)}
                  fallback={heading}
                  variant="primary"
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={(event) => {
                    if (document.activeElement === event.currentTarget) {
                      heading.current?.focus();
                    }

                    setPostponed(incoming);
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
                onEdit={() => {
                  if (pending && source) {
                    resetVerification();
                  }
                }}
              />
            ))}
          </ol>
          <div className="scan-bulletin__actions scan-bulletin__footer">
            <Button
              type="button"
              aria-disabled={pending || sources.length === 0 || undefined}
              aria-describedby={`${id}-verify-status`}
              onClick={() => void recheck()}
            >
              <RefreshCw size={16} aria-hidden="true" /> Перепроверить SBOM
            </Button>
            {dirty ? (
              <StorageAction
                label="Сохранить назначения"
                question="Сохранить новые назначения?"
                description={
                  demo
                    ? 'Назначения сохранятся до выхода с этой страницы. Результаты перепроверки не сохраняются.'
                    : 'Назначения сохранятся в этом браузере. Результаты перепроверки не сохраняются.'
                }
                confirm="Подтвердить сохранение"
                onConfirm={() => save(sheet)}
                fallback={heading}
              />
            ) : null}
            <p id={`${id}-verify-status`} className="scan-bulletin__hint" role="status">
              {pending ? (
                'Перепроверяем сохранённые SBOM…'
              ) : verification ? (
                verifiedCount === rows.length ? (
                  <span className="scan-bulletin__verified">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    {rows.length === 1 ? 'Состав подтверждён' : 'Состав всех образов подтверждён'}
                  </span>
                ) : (
                  `Подтверждён состав образов: ${verifiedCount} из ${rows.length}.`
                )
              ) : !sources.length ? (
                'Для перепроверки назначьте хотя бы один образ с точным отчётом в загруженной истории.'
              ) : null}
            </p>
          </div>
        </section>
      ) : null}
      {local.problem ? (
        <p className="scan-bulletin__error" role="alert">
          {local.problem}
        </p>
      ) : null}
      {dirty ? (
        <p className="scan-bulletin__hint" role="status">
          Есть несохранённые назначения.
        </p>
      ) : null}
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

  if (!owner.trim()) {
    return null;
  }

  return (
    <BulletinSession
      key={key}
      {...props}
      scope={scope}
      demo={demo}
      storageKey={demo ? null : bulletinStorageKey(owner)}
      draft={delivery.key === key && delivery.accepted ? draft : null}
    />
  );
}
