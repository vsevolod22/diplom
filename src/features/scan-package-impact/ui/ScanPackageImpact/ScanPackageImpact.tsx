import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';

import { useHistoryVisitKey, useHistoryVisitState } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Button } from '@/shared/ui/actions/Button';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import {
  MAX_RELEASE_INPUT_LENGTH,
  MAX_RELEASE_LINES,
  parseReleaseImages,
} from '@/features/release-verification/images';
import {
  checkImpactTargets,
  impactTargetKey,
  indexImpactHistory,
  type ImpactGroup,
  type ImpactGroups,
  type ImpactRow,
  type ImpactTarget,
  type PackageImage,
} from '../../scanPackageImpactModel';
import { PACKAGE_LOOKUP_LIMIT } from '@/features/saved-package-lookup';
import { EcosystemSelect } from '@/features/saved-package-lookup/ecosystem-select';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { formatScanTime } from '@/features/scans/scanDisplay';
import './scan-package-impact.css';

type Props = {
  scans: readonly ScanSummary[];
  complete: boolean;
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
  onSaveBulletin?: (draft: { query: PackageQuery; images: PackageImage[] }) => void;
};

type Area = 'release' | 'history';
type ImpactDraft = {
  expanded: boolean;
  area: Area | null;
  images: string;
  ecosystem: string;
  name: string;
  version: string;
};
type Request = {
  area: Area;
  query: PackageQuery;
  targets: ImpactTarget[];
  historySize: number;
  complete: boolean;
};
type ReadyFeedback = { kind: 'ready'; request: Request; groups: ImpactGroups };
type Feedback =
  | { kind: 'invalid'; field: 'area' | 'package' | 'images'; message: string }
  | { kind: 'loading'; request: Request }
  | { kind: 'failed'; request: Request };

const groupTitles: Record<ImpactGroup, string> = {
  found: 'Версия найдена',
  absent: 'Не найдена в проверенном SBOM',
  unavailable: 'Нет достоверного SBOM',
};
const groupOrder = ['found', 'absent', 'unavailable'] as const;
const lineErrors = {
  format: 'укажите образ и платформу через пробел',
  image: 'нужна полная ссылка Docker Hub с SHA-256 и без тега',
  platform: 'нужна платформа в формате ос/архитектура или ос/архитектура/вариант',
};

export function ScanPackageImpact(props: Props) {
  const key = useHistoryVisitKey();

  if (!props.transport.capabilities.list) {
    return null;
  }

  // Scope identifies both the owner and the session generation. Remount before rendering any new owner's data.
  return <PackageImpactSession key={JSON.stringify([props.demo, props.scope, key])} {...props} />;
}

function PackageImpactSession({ scans, complete, transport, scope, demo, onSaveBulletin }: Props) {
  const id = useId();
  const [draft, setDraft] = useHistoryVisitState<ImpactDraft>(scope, 'impact-draft', {
    expanded: true,
    area: null,
    images: '',
    ecosystem: '',
    name: '',
    version: '',
  });
  const { expanded, area } = draft;
  const [lastResult, setLastResult] = useHistoryVisitState<ReadyFeedback | null>(
    scope,
    'impact-result',
    null,
  );
  const [transient, setFeedback] = useState<Feedback | null>(null);
  const feedback = transient ?? lastResult;
  const pending = useRef<AbortController | null>(null);
  const imageField = useRef<HTMLTextAreaElement>(null);
  const previousTransport = useRef(transport);
  const history = useMemo(() => indexImpactHistory(area ? scans : []), [area, scans]);

  useLayoutEffect(() => {
    if (previousTransport.current !== transport) {
      previousTransport.current = transport;
      setFeedback(null);
      setLastResult(null);
    }

    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [setLastResult, transport]);

  function clear() {
    pending.current?.abort();
    pending.current = null;
    setFeedback(null);
    setLastResult(null);
  }

  function editDraft(changes: Partial<ImpactDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending.current) {
      return;
    }

    if (!area) {
      setFeedback({
        kind: 'invalid',
        field: 'area',
        message: 'Выберите область поиска: отметьте один из двух вариантов.',
      });

      return;
    }

    const form = new FormData(event.currentTarget);
    const query = parsePackageQuery(
      String(form.get('ecosystem') ?? ''),
      String(form.get('name') ?? ''),
      String(form.get('version') ?? ''),
    );

    if (!query) {
      setFeedback({
        kind: 'invalid',
        field: 'package',
        message:
          'Выберите экосистему и укажите имя (до 128 символов) и точную версию (до 80) без внутренних пробелов.',
      });

      return;
    }

    let targets: ImpactTarget[];

    if (area === 'release') {
      const parsed = parseReleaseImages(String(form.get('images') ?? ''));
      const invalidImages = (message: string) => {
        const field = imageField.current;
        const group = field?.closest('details');

        if (group) {
          group.open = true;
        }

        setFeedback({ kind: 'invalid', field: 'images', message });
        field?.focus();
      };

      if (parsed.kind !== 'lines') {
        invalidImages(
          {
            empty: 'Вставьте хотя бы одну строку с образом и платформой.',
            'too-long': `Сократите ввод до ${MAX_RELEASE_INPUT_LENGTH} символов.`,
            'too-many-lines': `Оставьте не больше ${MAX_RELEASE_LINES} непустых строк.`,
          }[parsed.kind],
        );

        return;
      }

      targets = [];
      const errors: string[] = [];
      for (const line of parsed.lines) {
        if (line.kind === 'invalid') {
          errors.push(`Строка ${line.line}: ${lineErrors[line.reason]}.`);
          continue;
        }

        const { image, platform } = line;
        const match = history.get(impactTargetKey(line));
        targets.push({ image, platform, line: line.line, scanId: match?.scanId, hasHistory: Boolean(match) });
      }

      if (errors.length) {
        invalidImages(`Исправьте весь список. ${errors.join(' ')}`);

        return;
      }
    } else {
      targets = Array.from(history.values()).slice(0, PACKAGE_LOOKUP_LIMIT);
    }

    const request: Request = { area, query, targets, historySize: history.size, complete };
    const controller = new AbortController();
    pending.current = controller;
    setLastResult(null);
    setFeedback({ kind: 'loading', request });
    try {
      const groups = await checkImpactTargets(transport, targets, query, controller.signal);

      if (!controller.signal.aborted) {
        setLastResult({ kind: 'ready', request, groups });
        setFeedback(null);
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }

      const message =
        error instanceof ScanAccessError
          ? error.status === 401
            ? 'Сессия больше не действует. Войдите заново, чтобы проверить пакет.'
            : 'Нет доступа к сохранённым отчётам. Результаты не показаны.'
          : 'Не удалось проверить сохранённые отчёты. Попробуйте ещё раз.';
      setFeedback({ kind: 'failed', request });
      toast.error(message);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
      }
    }
  }

  const request = feedback && 'request' in feedback ? feedback.request : null;
  const error = feedback?.kind === 'invalid' ? feedback : null;
  const loading = feedback?.kind === 'loading';
  const errorId = `${id}-error`;
  const historySize = history.size;
  const currentKeys = area === 'history' ? Array.from(history.keys()).slice(0, PACKAGE_LOOKUP_LIMIT) : null;
  const stale =
    feedback?.kind === 'ready' &&
    (feedback.request.complete !== complete ||
      feedback.request.historySize !== historySize ||
      feedback.request.targets.some((target, index) => {
        const key = impactTargetKey(target);

        if (currentKeys && currentKeys[index] !== key) {
          return true;
        }

        const current = history.get(key);

        return current?.scanId !== target.scanId || Boolean(current) !== target.hasHistory;
      }));
  const included = new Set(draft.images.split('\n').map((line) => line.trim().replace(/[ \t]+/g, ' ')));
  const releaseDraft = request?.area === 'release' ? request : null;
  const historyLabel = demo ? 'Учебный набор' : 'Загруженная история';
  const knownImages =
    area === 'release' ? [...history.values()].filter(({ scanId }) => scanId !== undefined).slice(0, 5) : [];

  return (
    <details
      className="scan-package-impact"
      open={expanded}
      onToggle={(event) => {
        if (event.currentTarget.open !== expanded) {
          editDraft({ expanded: event.currentTarget.open });
        }
      }}
    >
      <summary
        role="button"
        aria-expanded={expanded}
        aria-label="Проверить пакет в образах"
        aria-describedby={`${id}-purpose`}
      >
        Проверить пакет в образах
        <small id={`${id}-purpose`}>Найти точную версию в сохранённом составе образов (SBOM).</small>
      </summary>
      <form
        aria-label="Проверить пакет в образах"
        autoComplete="off"
        noValidate
        onChange={clear}
        onSubmit={submit}
      >
        <fieldset
          className="scan-package-impact__area"
          aria-invalid={error?.field === 'area' || undefined}
          aria-describedby={`${id}-area-hint${error?.field === 'area' ? ` ${errorId}` : ''}`}
        >
          <legend>
            Область поиска <span className="scan-package-impact__required">(обязательно)</span>
          </legend>
          <p id={`${id}-area-hint`} className="sr-only">
            Выберите один из двух источников: «Состав релиза» или «{historyLabel}».
          </p>
          <div className="scan-package-impact__options">
            <label className="scan-package-impact__option">
              <input
                type="radio"
                name="area"
                value="release"
                required
                aria-labelledby={`${id}-area-release`}
                checked={area === 'release'}
                onChange={() => editDraft({ area: 'release' })}
              />
              <span className="scan-package-impact__option-text">
                <strong id={`${id}-area-release`} className="scan-package-impact__option-title">
                  Состав релиза
                </strong>
                <span className="scan-package-impact__option-note">
                  Проверить перечисленные образы и платформы
                </span>
              </span>
            </label>
            <label className="scan-package-impact__option">
              <input
                type="radio"
                name="area"
                value="history"
                required
                aria-labelledby={`${id}-area-history`}
                aria-describedby={demo ? `${id}-demo-images` : undefined}
                checked={area === 'history'}
                onChange={() => editDraft({ area: 'history' })}
              />
              <span className="scan-package-impact__option-text">
                <strong id={`${id}-area-history`} className="scan-package-impact__option-title">
                  {historyLabel}
                </strong>
                <span
                  className="scan-package-impact__option-note"
                  id={demo ? `${id}-demo-images` : undefined}
                >
                  {demo ? 'Две сборки example/compare-demo' : 'Проверить образы из сохранённых отчётов'}
                </span>
              </span>
            </label>
          </div>
          {error?.field === 'area' ? (
            <p id={errorId} className="scan-package-impact__error" role="alert">
              {error.message}
            </p>
          ) : null}
        </fieldset>
        {area === 'release' ? (
          <details open={!releaseDraft} className="scan-package-impact__targets">
            <summary>
              {releaseDraft
                ? `Образы и платформы: ${releaseDraft.targets.length} · Изменить`
                : 'Образы и платформы'}
            </summary>
            <div className="scan-package-impact__release">
              <label className="sr-only" htmlFor={`${id}-images`}>
                Образы и платформы
              </label>
              <p id={`${id}-format`} className="scan-package-impact__hint">
                По одному образу с digest и платформой на строку. До {MAX_RELEASE_LINES} строк,{' '}
                {MAX_RELEASE_INPUT_LENGTH} символов.
              </p>
              {knownImages.length ? (
                <details className="scan-package-impact__examples">
                  <summary>{demo ? 'Добавить из учебного набора' : 'Добавить из истории'}</summary>
                  <ul>
                    {knownImages.map(({ image, platform }) => (
                      <li key={`${image} ${platform}`}>
                        <button
                          type="button"
                          className="py-2 text-left underline underline-offset-4"
                          title={`${image} ${platform}`}
                          disabled={included.has(`${image} ${platform}`)}
                          onClick={() => {
                            clear();
                            editDraft({
                              images: [draft.images.trimEnd(), `${image} ${platform}`]
                                .filter(Boolean)
                                .join('\n'),
                            });
                          }}
                        >
                          {included.has(`${image} ${platform}`) ? (
                            <Check size={16} aria-hidden="true" />
                          ) : null}
                          <span>
                            {shortImage(image)} · {platform}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <textarea
                ref={imageField}
                id={`${id}-images`}
                name="images"
                value={draft.images}
                onChange={(event) => editDraft({ images: event.currentTarget.value })}
                rows={3}
                placeholder="registry-1.docker.io/namespace/image@sha256:… linux/amd64"
                required
                // Keep one overflow character so a clipped paste cannot be accepted as a valid batch.
                maxLength={MAX_RELEASE_INPUT_LENGTH + 1}
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={error?.field === 'images' || undefined}
                aria-describedby={error?.field === 'images' ? `${id}-format ${errorId}` : `${id}-format`}
              />
              {error?.field === 'images' ? (
                <p id={errorId} className="scan-package-impact__error" role="alert">
                  {error.message}
                </p>
              ) : null}
            </div>
          </details>
        ) : null}
        {area === 'history' ? (
          <p className="scan-package-impact__hint scan-package-impact__selection">
            Образы и платформы: {Math.min(historySize, PACKAGE_LOOKUP_LIMIT)} из {historySize}.
          </p>
        ) : null}
        <fieldset aria-describedby={error?.field === 'package' ? errorId : undefined}>
          <legend>Пакет</legend>
          <div className="scan-package-impact__fields">
            <label className="scan-package-impact__field">
              Экосистема
              <EcosystemSelect
                placeholder="Выберите"
                value={draft.ecosystem}
                onChange={(ecosystem) => editDraft({ ecosystem })}
              />
            </label>
            <label className="scan-package-impact__field">
              Имя пакета
              <input
                name="name"
                value={draft.name}
                onChange={(event) => editDraft({ name: event.currentTarget.value })}
                required
                spellCheck={false}
                autoCapitalize="none"
              />
            </label>
            <label className="scan-package-impact__field">
              Точная версия
              <input
                name="version"
                value={draft.version}
                onChange={(event) => editDraft({ version: event.currentTarget.value })}
                required
                spellCheck={false}
                autoCapitalize="none"
              />
            </label>
          </div>
          {error?.field === 'package' ? (
            <p id={errorId} className="scan-package-impact__error" role="alert">
              {error.message}
            </p>
          ) : null}
          <p className="scan-package-impact__hint">
            {demo ? (
              <>
                Пример: <code>npm</code> · <code>example-web</code> · <code>1.0.0</code>
              </>
            ) : (
              <>
                Пример для Alpine: <code>apk</code> · <code>busybox</code> · <code>1.36.1-r29</code>
              </>
            )}
          </p>
        </fieldset>
        {area && !complete ? (
          <p className="scan-package-impact__hint">История загружена не полностью.</p>
        ) : null}
        <div className="scan-package-impact__actions">
          <Button type="submit" variant="secondary" aria-disabled={loading || undefined}>
            Проверить пакет
          </Button>
          {releaseDraft && onSaveBulletin ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                onSaveBulletin({
                  query: { ...releaseDraft.query },
                  images: releaseDraft.targets.map(({ image, platform }) => ({ image, platform })),
                })
              }
            >
              Сохранить в лист проверки
            </Button>
          ) : null}
        </div>
        <InlineStatus className="scan-package-impact__status">
          {loading ? 'Читаем сохранённые SBOM…' : null}
          {stale
            ? 'История изменилась. Ниже прошлый результат. Нажмите «Проверить пакет» ещё раз.'
            : feedback?.kind === 'ready'
              ? feedback.request.targets.length
                ? `Проверено SBOM: ${feedback.groups.found.length + feedback.groups.absent.length} из ${feedback.request.targets.length}.`
                : 'В загруженной истории нет закреплённых пар для проверки. Поиск по SBOM не выполнялся.'
              : null}
        </InlineStatus>
      </form>
      {feedback?.kind === 'ready' && feedback.request.targets.length > 0 ? (
        <ImpactResults groups={feedback.groups} query={feedback.request.query} demo={demo} />
      ) : null}
    </details>
  );
}

function ImpactResults({
  groups,
  query,
  demo,
}: {
  groups: ImpactGroups;
  query: PackageQuery;
  demo: boolean;
}) {
  const id = useId();

  return (
    <section className="scan-package-impact__results" aria-labelledby={id}>
      <h2 id={id}>Результаты поиска пакета</h2>
      <p>
        Запрос:{' '}
        <code>
          {query.ecosystem} {query.name} {query.version}
        </code>
        .
      </p>
      {groupOrder
        .filter((group) => groups[group].length > 0)
        .map((group) => (
          <section
            key={group}
            className={`scan-package-impact__group scan-package-impact__group--${group}`}
            aria-labelledby={`${id}-${group}`}
          >
            <h3 id={`${id}-${group}`}>
              {groupTitles[group]} ({groups[group].length})
            </h3>
            <ul className="scan-package-impact__rows">
              {groups[group].map((row) => (
                <ImpactResultRow
                  key={row.target.line ?? impactTargetKey(row.target)}
                  row={row}
                  group={group}
                  version={query.version}
                  demo={demo}
                />
              ))}
            </ul>
          </section>
        ))}
    </section>
  );
}

function shortImage(image: string) {
  return image
    .replace(/^registry-1\.docker\.io\//, '')
    .replace(/@sha256:([a-f0-9]{10})[a-f0-9]{54}$/, ' · $1…');
}

function ImpactResultRow({
  row,
  group,
  version,
  demo,
}: {
  row: ImpactRow;
  group: ImpactGroup;
  version: string;
  demo: boolean;
}) {
  const id = useId();
  const { target, lookup, canLink, checkedAt } = row;
  const report =
    canLink && target.scanId ? `${demo ? '/demo' : ''}/scans/${encodeURIComponent(target.scanId)}` : null;
  const versions = lookup?.kind === 'verified' ? lookup.versions : [];

  return (
    <li>
      <p id={id}>
        {target.line !== undefined ? `Строка ${target.line}: ` : null}
        <code title={target.image}>{shortImage(target.image)}</code> <code>{target.platform}</code>
      </p>
      <p>
        Дата SBOM:{' '}
        {checkedAt && Number.isFinite(Date.parse(checkedAt)) ? (
          <time dateTime={checkedAt}>{formatScanTime(checkedAt)}</time>
        ) : (
          'недоступна'
        )}
        .
      </p>
      {group === 'unavailable' ? <p>{unavailableReason(row, demo)}</p> : null}
      {versions.length > 0 && report ? (
        <>
          <p>Найденные версии:</p>
          <ul className="scan-package-impact__versions" aria-label="Найденные версии">
            {versions.map((entry) => (
              <li key={entry.version}>
                <WorkbenchLink
                  aria-describedby={id}
                  aria-label={`Открыть версию ${entry.version} в SBOM`}
                  to={`${report}${scanReportEvidenceHash({ kind: 'sbom', row: entry })}`}
                >
                  {entry.version === version ? <strong>{entry.version}</strong> : entry.version}
                </WorkbenchLink>
              </li>
            ))}
          </ul>
        </>
      ) : lookup?.kind === 'verified' ? (
        <p>В этом SBOM нет версий указанного пакета.</p>
      ) : null}
      {report && group !== 'found' ? (
        <WorkbenchLink aria-describedby={id} to={report}>
          Открыть весь отчёт
        </WorkbenchLink>
      ) : null}
    </li>
  );
}

function unavailableReason({ target, lookup, canLink }: ImpactRow, demo: boolean) {
  if (!lookup) {
    if (demo && !target.hasHistory) {
      return 'В учебном наборе нет этой сборки для указанной платформы.';
    }

    return target.hasHistory
      ? 'Для этой цели в загруженной истории есть только незавершённые проверки.'
      : 'В загруженной истории нет записи с этим образом, digest и платформой.';
  }

  if (lookup.kind === 'verified') {
    return null;
  }

  switch (lookup.reason) {
    case 'not-found':
      return 'Выбранная запись недоступна.';
    case 'not-checked':
      return canLink
        ? 'У последней терминальной записи нет подтверждённой проверки SBOM.'
        : 'Выбранная запись больше не подтверждена как завершённая.';
    case 'unconfirmed':
      return 'Не удалось прочитать или подтвердить SBOM последней терминальной записи.';
  }
}
