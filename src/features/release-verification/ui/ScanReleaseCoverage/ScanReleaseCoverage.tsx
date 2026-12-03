import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanSummary } from '@/shared/api/scans/scanTransport';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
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

type Run = { rows: ReleaseService[]; key: string; statuses: Map<string, ScanStatus> | null };
const labels = {
  covered: 'Точное покрытие',
  'not-requested': 'Не запрашивалось',
  unknown: 'Неизвестно',
};

export function ScanReleaseCoverage({
  scans,
  complete,
  transport,
}: {
  scans: readonly ScanSummary[];
  complete: boolean;
  transport: CoverageTransport;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [denied, setDenied] = useState(false);
  const rows = run?.rows;
  const plan = useMemo(() => (rows ? planReleaseCoverage(rows, scans) : []), [rows, scans]);
  const key = useMemo(() => coveragePlanKey(plan), [plan]);
  const stale = run !== null && run.key !== key;
  const results = !stale && run?.statuses ? releaseCoverageResults(plan, run.statuses, complete) : null;
  const busy = run !== null && run.statuses === null && !stale;

  // The host is mounted within the owner-keyed list. Never carry reads or drafts across transports either.
  useLayoutEffect(() => {
    if (field.current) field.current.value = '';
    setRun(null);
    setError('');
    setNotice('');
    setDenied(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [transport]);

  useLayoutEffect(() => {
    if (!stale) return;
    request.current?.abort();
    request.current = null;
    setRun(null);
    setNotice('Список подходящих отчётов изменился. Сверьте покрытие ещё раз.');
  }, [stale]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (denied || request.current) return;
    setNotice('');
    const parsed = parseCoverageManifest(field.current?.value ?? '');
    if ('error' in parsed) {
      setRun(null);
      setError(parsed.error);
      return;
    }
    setError('');
    const selected = planReleaseCoverage(parsed.rows, scans);
    const attempt = { rows: parsed.rows, key: coveragePlanKey(selected) };
    const controller = new AbortController();
    request.current = controller;
    setRun({ ...attempt, statuses: null });
    try {
      const statuses = await readReleaseCoverage(selected, transport, controller.signal);
      if (!controller.signal.aborted) setRun({ ...attempt, statuses });
    } catch (failure) {
      if (controller.signal.aborted) return;
      controller.abort();
      setRun(null);
      if (failure instanceof ScanAccessError) {
        setDenied(true);
        if (field.current) field.current.value = '';
        setNotice('Нет доступа к отчётам. Проверьте сессию и обновите страницу.');
      } else setNotice('Не удалось сверить покрытие. Повторите сверку.');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }
  const outcomes = results?.flatMap((row) => row.checks);
  return (
    <details
      className="scan-release-verification scan-release-coverage"
      onToggle={(event) => {
        if (event.currentTarget.open || !request.current) return;
        request.current.abort();
        request.current = null;
        setRun(null);
      }}
    >
      <summary>Что мы забыли проверить в этом релизе?</summary>
      <form aria-label="Сверка покрытия релиза" noValidate autoComplete="off" onSubmit={verify}>
        <p>
          Укажите, какие проверки нужны каждому сервису. Сверка читает сохранённые отчёты и не запускает
          сканирование.
        </p>
        <label htmlFor={`${id}-manifest`}>Сервисы и требуемые проверки</label>
        <p className="scan-release-verification__hint" id={`${id}-hint`}>
          По одному сервису на строку:{' '}
          <code>api registry-1.docker.io/team/api@sha256:… linux/amd64 secret,vuln-os</code>. Вместо
          многоточия укажите 64 символа digest. До {MAX_RELEASE_LINES} строк и {MAX_RELEASE_INPUT_LENGTH}{' '}
          символов.
        </p>
        <ul className="scan-release-coverage__keys" aria-label="Обозначения проверок">
          {coverageChecks.map((check) => (
            <li key={check}>
              <code>{check}</code> — {coverageCheckLabels[check]}
            </li>
          ))}
        </ul>
        <textarea
          id={`${id}-manifest`}
          ref={field}
          rows={4}
          maxLength={MAX_RELEASE_INPUT_LENGTH + 1}
          spellCheck={false}
          autoCapitalize="none"
          required
          disabled={denied}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-status` : ''}`}
          onChange={() => {
            request.current?.abort();
            request.current = null;
            setRun(null);
            setError('');
            setNotice('');
          }}
        />
        <p className="scan-release-verification__hint">
          Читаем до {REPORTS_PER_TARGET} последних сохранённых отчётов на образ и платформу только из уже
          загруженной истории. «Точное покрытие» означает, что проверка выполнена хотя бы в одном отчёте, а не
          что образ безопасен.
        </p>
        <Button type="submit" variant="secondary" aria-disabled={busy || denied || undefined}>
          Сверить покрытие
        </Button>
        <InlineStatus id={`${id}-status`} className="scan-release-verification__status">
          {error ||
            notice ||
            (busy
              ? 'Читаем статусы отчётов…'
              : outcomes
                ? `Подтверждено требований: ${outcomes.filter((r) => r.kind === 'covered').length} из ${outcomes.length}.`
                : '')}
        </InlineStatus>
      </form>
      {results ? (
        <section aria-label="Покрытие сервисов релиза" className="scan-release-coverage__results">
          {!complete && (
            <p>
              История неполная. Выводы относятся только к загруженным страницам. Для сверки остальных
              загрузите их в списке проверок.
            </p>
          )}
          {results.map((row) => (
            <section key={row.line} aria-label={`Сервис ${row.service}, строка ${row.line}`}>
              <h3>{row.service}</h3>
              <p>
                <code>{row.image}</code> · <code>{row.platform}</code>
              </p>
              <dl>
                {row.checks.map(({ check, kind, note, source }) => (
                  <div key={check}>
                    <dt>{coverageCheckLabels[check]}</dt>
                    <dd>
                      <strong>{labels[kind]}</strong>
                      {note ? ` — ${note}` : null}
                      {source ? (
                        <WorkbenchLink
                          to={`/scans/${encodeURIComponent(source.scanId)}`}
                          aria-label={`Отчёт ${source.scanId}: ${row.service}, ${coverageCheckLabels[check]}, ${source.platform}`}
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
