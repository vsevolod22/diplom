import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { REPORT_ECOSYSTEMS } from '@/shared/api/scans/publicImageProfile';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/scan-primitives';
import { MAX_RELEASE_INPUT_LENGTH, MAX_RELEASE_LINES, parseReleaseImages } from '@/features/release-verification/images';
import {
  checkImpactTargets,
  impactTargetKey,
  indexImpactHistory,
  type ImpactGroup,
  type ImpactGroups,
  type ImpactRow,
  type ImpactTarget,
  type PackageImage,
} from './scanPackageImpactModel';
import { PACKAGE_LOOKUP_LIMIT } from '@/features/saved-package-lookup';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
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
type Request = {
  area: Area;
  query: PackageQuery;
  targets: ImpactTarget[];
  historySize: number;
  complete: boolean;
};
type Feedback =
  | { kind: 'invalid'; field: 'area' | 'package' | 'images'; message: string }
  | ({ request: Request } & (
      | { kind: 'loading' }
      | { kind: 'failed'; message: string }
      | { kind: 'ready'; groups: ImpactGroups }
    ));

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
  if (!props.transport.capabilities.list) return null;
  // Scope identifies both the owner and the session generation. Remount before rendering any new owner's data.
  return <PackageImpactSession key={JSON.stringify([props.demo, props.scope])} {...props} />;
}

function PackageImpactSession({ scans, complete, transport, demo, onSaveBulletin }: Props) {
  const id = useId();
  const [area, setArea] = useState<Area | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const pending = useRef<AbortController | null>(null);
  const history = useMemo(() => indexImpactHistory(area ? scans : []), [area, scans]);

  useLayoutEffect(() => {
    setFeedback(null);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [transport]);

  function clear() {
    pending.current?.abort();
    pending.current = null;
    setFeedback(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (!area) {
      setFeedback({ kind: 'invalid', field: 'area', message: 'Выберите область поиска.' });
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
      const invalidImages = (message: string) => setFeedback({ kind: 'invalid', field: 'images', message });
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
    setFeedback({ kind: 'loading', request });
    try {
      const groups = await checkImpactTargets(transport, targets, query, controller.signal);
      if (!controller.signal.aborted) setFeedback({ kind: 'ready', request, groups });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message =
        error instanceof ScanAccessError
          ? error.status === 401
            ? 'Сессия больше не действует. Войдите заново, чтобы проверить пакет.'
            : 'Нет доступа к сохранённым отчётам. Результаты не показаны.'
          : 'Не удалось проверить сохранённые отчёты. Попробуйте ещё раз.';
      setFeedback({ kind: 'failed', request, message });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  const request = feedback && 'request' in feedback ? feedback.request : null;
  const error = feedback?.kind === 'invalid' ? feedback : null;
  const loading = feedback?.kind === 'loading';
  const errorId = `${id}-error`;
  const historySize = request?.historySize ?? history.size;
  const releaseDraft = request?.area === 'release' ? request : null;

  return (
    <details className="scan-package-impact">
      <summary>Проверить пакет в образах</summary>
      <form
        aria-label="Проверить пакет в образах"
        autoComplete="off"
        noValidate
        onChange={clear}
        onSubmit={submit}
      >
        <p className="scan-package-impact__hint">
          Поиск по сохранённым SBOM из вашей загруженной истории. Новые проверки не запускаются, обращения к
          реестру нет.
        </p>
        <fieldset aria-describedby={error?.field === 'area' ? errorId : undefined}>
          <legend>Область поиска</legend>
          <div className="scan-package-impact__options">
            <label>
              <input
                type="radio"
                name="area"
                value="release"
                required
                checked={area === 'release'}
                onChange={() => setArea('release')}
              />
              Состав релиза
            </label>
            <label>
              <input
                type="radio"
                name="area"
                value="history"
                required
                checked={area === 'history'}
                onChange={() => setArea('history')}
              />
              Загруженная история
            </label>
          </div>
          {error?.field === 'area' ? (
            <p id={errorId} role="alert">
              {error.message}
            </p>
          ) : null}
        </fieldset>
        {area === 'release' ? (
          <div className="scan-package-impact__release">
            <label className="scan-package-impact__field" htmlFor={`${id}-images`}>
              Образы и платформы
            </label>
            <p id={`${id}-format`} className="scan-package-impact__hint">
              Только перечисленные цели, по одной паре на строку:{' '}
              <code>registry-1.docker.io/namespace/image@sha256:… linux/amd64</code>. Вместо многоточия — 64
              строчных символа SHA-256. До {MAX_RELEASE_LINES} непустых строк и {MAX_RELEASE_INPUT_LENGTH}{' '}
              символов.
            </p>
            <textarea
              id={`${id}-images`}
              name="images"
              rows={4}
              required
              // Keep one overflow character so a clipped paste cannot be accepted as a valid batch.
              maxLength={MAX_RELEASE_INPUT_LENGTH + 1}
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={error?.field === 'images' || undefined}
              aria-describedby={error?.field === 'images' ? `${id}-format ${errorId}` : `${id}-format`}
            />
            {error?.field === 'images' ? (
              <p id={errorId} role="alert">
                {error.message}
              </p>
            ) : null}
          </div>
        ) : null}
        {area === 'history' ? (
          <p className="scan-package-impact__hint">
            Выборка: {Math.min(historySize, PACKAGE_LOOKUP_LIMIT)} из {historySize} уникальных закреплённых
            пар «образ + платформа»; лимит — {PACKAGE_LOOKUP_LIMIT}.
            {historySize > PACKAGE_LOOKUP_LIMIT ? ' Часть пар не входит в выборку из-за лимита.' : null}{' '}
            Записи без точного digest и платформы не учитываются.
          </p>
        ) : null}
        {area ? (
          <p className="scan-package-impact__hint">
            {(request?.complete ?? complete)
              ? null
              : 'История загружена не полностью. Другие страницы не запрашиваются. '}
            Для каждой цели используется последняя терминальная запись из загруженных страниц, без подстановки
            более ранних отчётов.
            {request
              ? ' Область зафиксирована на момент запуска; чтобы учесть изменения в истории, повторите поиск.'
              : null}
          </p>
        ) : null}
        <fieldset aria-describedby={error?.field === 'package' ? errorId : undefined}>
          <legend>Пакет</legend>
          <div className="scan-package-impact__fields">
            <label className="scan-package-impact__field">
              Экосистема
              <select name="ecosystem" defaultValue="" required>
                <option value="" disabled>
                  Выберите
                </option>
                {REPORT_ECOSYSTEMS.map((ecosystem) => (
                  <option key={ecosystem}>{ecosystem}</option>
                ))}
              </select>
            </label>
            <label className="scan-package-impact__field">
              Имя пакета
              <input name="name" required spellCheck={false} autoCapitalize="none" />
            </label>
            <label className="scan-package-impact__field">
              Точная версия
              <input name="version" required spellCheck={false} autoCapitalize="none" />
            </label>
          </div>
          {error?.field === 'package' ? (
            <p id={errorId} role="alert">
              {error.message}
            </p>
          ) : null}
        </fieldset>
        <div className="scan-package-impact__actions">
          <Button type="submit" variant="secondary" aria-disabled={loading || undefined}>
            Проверить пакет
          </Button>
          {releaseDraft && onSaveBulletin ? (
            <Button
              type="button"
              variant="ghost"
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
        <p role="status" aria-atomic="true" className="scan-package-impact__status">
          {loading ? 'Читаем сохранённые SBOM…' : null}
          {feedback?.kind === 'ready'
            ? feedback.request.targets.length
              ? `Версия найдена: ${feedback.groups.found.length}. Не найдена в проверенном SBOM: ${feedback.groups.absent.length}. Нет достоверного SBOM: ${feedback.groups.unavailable.length}.`
              : 'В загруженной истории нет закреплённых пар для проверки. Поиск по SBOM не выполнялся.'
            : null}
        </p>
        {feedback?.kind === 'failed' ? <p role="alert">{feedback.message}</p> : null}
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
      <p className="scan-package-impact__hint">
        Вывод относится только к проверенным SBOM. Пробел в данных не означает, что пакета нет.
      </p>
      {groupOrder.map((group) => (
        <section
          key={group}
          className={`scan-package-impact__group scan-package-impact__group--${group}`}
          aria-labelledby={`${id}-${group}`}
        >
          <h3 id={`${id}-${group}`}>
            {groupTitles[group]} ({groups[group].length})
          </h3>
          {groups[group].length ? (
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
          ) : (
            <p className="scan-package-impact__hint">Нет целей в этой группе.</p>
          )}
        </section>
      ))}
    </section>
  );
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
        <code>{target.image}</code> <code>{target.platform}</code>
      </p>
      {checkedAt && Number.isFinite(Date.parse(checkedAt)) ? (
        <p>
          Дата SBOM: <time dateTime={checkedAt}>{checkedAt}</time>.
        </p>
      ) : null}
      {group === 'unavailable' ? <p>{unavailableReason(row)}</p> : null}
      {versions.length > 0 && report ? (
        <>
          <p>Найденные версии:</p>
          <ul className="scan-package-impact__versions" aria-label="Найденные версии">
            {versions.map((entry) => (
              <li key={entry.version}>
                <Link
                  className="workbench-v2__text-link"
                  aria-describedby={id}
                  aria-label={`Открыть версию ${entry.version} в SBOM`}
                  to={`${report}${scanReportEvidenceHash({ kind: 'sbom', row: entry })}`}
                >
                  {entry.version === version ? <strong>{entry.version}</strong> : entry.version}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : lookup?.kind === 'verified' ? (
        <p>В этом SBOM нет версий указанного пакета.</p>
      ) : null}
      {report && group !== 'found' ? (
        <Link className="workbench-v2__text-link" aria-describedby={id} to={report}>
          Открыть весь отчёт
        </Link>
      ) : null}
    </li>
  );
}

function unavailableReason({ target, lookup, canLink }: ImpactRow) {
  if (!lookup) {
    return target.hasHistory
      ? 'Для этой цели в загруженной истории есть только незавершённые проверки.'
      : 'В загруженной истории нет записи с этим образом, digest и платформой.';
  }
  if (lookup.kind === 'verified') return null;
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
