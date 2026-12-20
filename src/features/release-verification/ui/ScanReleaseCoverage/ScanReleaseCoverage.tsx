import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useHistoryVisitState } from '@/features/scan-history';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanSummary } from '@/shared/api/scans/scanTransport';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { Button } from '@/shared/ui/actions/Button';
import {
  coveragePlanKey,
  planReleaseCoverage,
  readReleaseCoverage,
  releaseCoverageResults,
  REPORTS_PER_TARGET,
  type CoverageTransport,
} from '../../releaseCoverage';
import {
  coverageCheckLabels,
  coverageChecks,
  parseCoverageManifest,
  type ReleaseService,
} from '../../releaseCoverageManifest';
import { MAX_RELEASE_INPUT_LENGTH, MAX_RELEASE_LINES } from '../../images';
import './scan-release-coverage.css';

type CoverageDraft = { expanded: boolean; input: string; result: SavedRun | null };
type PendingRun = { rows: ReleaseService[]; key: string };
type SavedRun = PendingRun & { statuses: [string, ScanStatus][] };
type CoverageProps = {
  scans: readonly ScanSummary[];
  complete: boolean;
  transport: CoverageTransport;
  scope: readonly unknown[];
};
const initialDraft: CoverageDraft = { expanded: false, input: '', result: null };
const labels = {
  covered: 'Выполнено',
  'not-requested': 'Не запрашивалось',
  unknown: 'Неизвестно',
};

function coverageSummary(rows: ReturnType<typeof releaseCoverageResults>) {
  const outcomes = rows.flatMap((row) => row.checks);
  const counts = { covered: 0, 'not-requested': 0, unknown: 0 };
  for (const { kind } of outcomes) {
    counts[kind]++;
  }

  if (!counts.unknown) {
    return `Выполнено проверок: ${counts.covered} из ${outcomes.length}.`;
  }

  return (Object.keys(counts) as (keyof typeof counts)[])
    .filter((kind) => counts[kind])
    .map((kind) => `${labels[kind]}: ${counts[kind]}`)
    .join(' · ');
}

function withSharedNote(row: ReturnType<typeof releaseCoverageResults>[number]) {
  const sharedNote =
    row.checks.length > 1 && row.checks.every(({ note }) => note === row.checks[0].note)
      ? row.checks[0].note
      : undefined;

  return { ...row, sharedNote };
}

export function ScanReleaseCoverage({ scans, complete, transport, scope }: CoverageProps) {
  const [draft, setDraft] = useHistoryVisitState(scope, 'release-coverage', initialDraft);
  const id = useId();
  const { expanded, input, result } = draft;
  const form = useRef<HTMLFormElement>(null);
  const [unreadable, setUnreadable] = useState(false);
  const request = useRef<AbortController | null>(null);
  const previousTransport = useRef(transport);
  const [pending, setPending] = useState<PendingRun | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [denied, setDenied] = useState(false);
  const rows = pending?.rows ?? result?.rows;
  const plan = useMemo(() => (rows ? planReleaseCoverage(rows, scans) : []), [rows, scans]);
  const key = useMemo(() => coveragePlanKey(plan), [plan]);
  const activeKey = pending?.key ?? result?.key;
  const stale = activeKey !== undefined && activeKey !== key;
  const statuses = useMemo(() => (result ? new Map(result.statuses) : null), [result]);
  const results = !stale && result && statuses ? releaseCoverageResults(plan, statuses, complete) : null;
  const busy = pending !== null && !stale;
  const canRetry = unreadable && expanded && Boolean(results);
  useErrorToast(
    canRetry ? 'Не удалось подтвердить часть отчётов.' : null,
    canRetry ? () => form.current?.requestSubmit() : undefined,
  );

  // The host is mounted within the owner-keyed list. Never carry reads or drafts across transports either.
  useLayoutEffect(() => {
    if (previousTransport.current !== transport) {
      previousTransport.current = transport;
      request.current?.abort();
      request.current = null;
      setPending(null);
      setError('');
      setNotice('');
      setDenied(false);
      setDraft((current) => ({ ...current, input: '', result: null }));
    }

    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [setDraft, transport]);

  useLayoutEffect(() => {
    if (!stale) {
      return;
    }

    request.current?.abort();
    request.current = null;
    setPending(null);
    setDraft((current) => ({ ...current, result: null }));
    setNotice('Список отчётов изменился. Повторите сверку.');
  }, [setDraft, stale]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (denied || request.current) {
      return;
    }

    setUnreadable(false);
    setDraft((current) => ({ ...current, result: null }));
    setNotice('');
    const parsed = parseCoverageManifest(input);

    if ('error' in parsed) {
      setPending(null);
      setError(parsed.error);

      return;
    }

    setError('');
    const selected = planReleaseCoverage(parsed.rows, scans);
    const attempt = { rows: parsed.rows, key: coveragePlanKey(selected) };
    const controller = new AbortController();
    request.current = controller;
    setPending(attempt);
    try {
      const statuses = await readReleaseCoverage(selected, transport, controller.signal);

      if (!controller.signal.aborted) {
        setPending(null);
        const saved = { ...attempt, statuses: [...statuses.entries()] };
        setDraft((current) => ({ ...current, result: saved }));
        setUnreadable(
          selected.some(({ candidates }) => candidates.exact.some(({ scanId }) => !statuses.has(scanId))),
        );
      }
    } catch (failure) {
      if (controller.signal.aborted) {
        return;
      }

      controller.abort();
      setPending(null);

      if (failure instanceof ScanAccessError) {
        setDenied(true);
        setDraft((current) => ({ ...current, input: '', result: null }));
        toast.error('Нет доступа к отчётам.', { id: 'scan-release-coverage' });
      } else {
        toast.error('Не удалось сверить охват.', { id: 'scan-release-coverage' });
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  const summary = results && coverageSummary(results);

  return (
    <details
      className="scan-release-verification scan-release-coverage"
      open={expanded}
      onToggle={(event) => {
        const { open } = event.currentTarget;

        if (open === expanded) {
          return;
        }

        setDraft((current) => ({ ...current, expanded: open }));

        if (!open) {
          setUnreadable(false);
        }

        if (open || !request.current) {
          return;
        }

        request.current.abort();
        request.current = null;
        setPending(null);
      }}
    >
      <summary
        role="button"
        aria-expanded={expanded}
        aria-label="Сверить охват релиза"
        aria-describedby={`${id}-purpose`}
      >
        Сверить охват релиза
        <small id={`${id}-purpose`}>
          Проверить, какие обязательные проверки выполнены для каждого сервиса.
        </small>
      </summary>
      <form ref={form} aria-label="Сверка охвата релиза" noValidate autoComplete="off" onSubmit={verify}>
        <label htmlFor={`${id}-manifest`}>Сервисы и требуемые проверки</label>
        <details className="scan-release-verification__format">
          <summary>Формат и коды проверок</summary>
          <p className="scan-release-verification__hint" id={`${id}-hint`}>
            По одному сервису на строку:{' '}
            <code>api registry-1.docker.io/team/api@sha256:… linux/amd64 secret,vuln-os</code>
            Вместо многоточия — 64 символа digest. До {MAX_RELEASE_LINES} строк и {MAX_RELEASE_INPUT_LENGTH}{' '}
            символов.
          </p>
          <ul className="scan-release-coverage__keys" aria-label="Обозначения проверок">
            {coverageChecks.map((check) => (
              <li key={check}>
                <code>{check}</code> — {coverageCheckLabels[check]}
              </li>
            ))}
          </ul>
          <p className="scan-release-verification__hint">
            До {REPORTS_PER_TARGET} последних отчётов на образ и платформу из загруженной истории.
          </p>
        </details>
        <textarea
          id={`${id}-manifest`}
          placeholder="web registry-1.docker.io/team/web@sha256:… linux/amd64 sbom,vuln-os"
          rows={4}
          spellCheck={false}
          autoCapitalize="none"
          required
          disabled={denied}
          value={input}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
          onChange={(event) => {
            const value = event.currentTarget.value;
            request.current?.abort();
            request.current = null;
            setPending(null);
            setError('');
            setNotice('');
            setDraft((current) => ({ ...current, input: value, result: null }));
          }}
        />
        {error ? (
          <p role="alert" id={`${id}-error`} className="scan-release-verification__error">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" aria-disabled={busy || denied || undefined}>
          {denied ? 'Отчёты недоступны' : 'Сверить охват'}
        </Button>
        <InlineStatus id={`${id}-status`} className="scan-release-verification__status">
          {notice || (busy ? 'Читаем статусы отчётов…' : summary)}
        </InlineStatus>
      </form>
      {results ? (
        <section aria-label="Охват сервисов релиза" className="scan-release-coverage__results">
          {!complete ? <p>История неполная.</p> : null}
          {results.map(withSharedNote).map((row) => (
            <section key={row.line} aria-label={`Сервис ${row.service}, строка ${row.line}`}>
              <h3>{row.service}</h3>
              <p>
                <code>{row.image}</code> · <code>{row.platform}</code>
              </p>
              {row.sharedNote ? <p>{row.sharedNote}</p> : null}
              <dl>
                {row.checks.map(({ check, kind, note, source }) => (
                  <div key={check} data-outcome={kind}>
                    <dt>{coverageCheckLabels[check]}</dt>
                    <dd>
                      <strong>{labels[kind]}</strong>
                      {note && !row.sharedNote ? ` — ${note}` : null}
                      {source ? (
                        <WorkbenchLink
                          to={`/scans/${encodeURIComponent(source.scanId)}`}
                          aria-label={`Отчёт: ${stateLabels[source.state]} — ${row.service}, ${coverageCheckLabels[check]}, ${source.platform}, ${source.scanId}`}
                        >
                          Отчёт: {stateLabels[source.state]}
                        </WorkbenchLink>
                      ) : null}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </section>
      ) : null}
    </details>
  );
}
