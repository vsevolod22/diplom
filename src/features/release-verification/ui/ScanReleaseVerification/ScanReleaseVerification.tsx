import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { useHistoryVisitState } from '@/features/scan-history';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Button } from '@/shared/ui/actions/Button';
import { MAX_RELEASE_INPUT_LENGTH, MAX_RELEASE_LINES, parseReleaseImages } from '../../images';
import { matchReleaseImages } from '../../releaseImageVerification';
import { ScanReleaseCoverage } from '../ScanReleaseCoverage/ScanReleaseCoverage';
import type { CoverageTransport } from '../../releaseCoverage';
import './scan-release-verification.css';

const inputErrors = {
  empty: 'Вставьте хотя бы одну строку с образом и платформой.',
  'too-long': `Сократите ввод до ${MAX_RELEASE_INPUT_LENGTH} символов.`,
  'too-many-lines': `Оставьте не больше ${MAX_RELEASE_LINES} непустых строк.`,
};
const lineErrors = {
  format: 'Укажите ссылку и платформу через пробел, по одной паре на строку.',
  image:
    'Укажите каноническую ссылку Docker Hub с полным SHA-256 из 64 строчных шестнадцатеричных символов, без тега.',
  platform: 'Укажите платформу в формате ос/архитектура или ос/архитектура/вариант.',
};

function CopyRecheckList({ text }: { text: string }) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied'>('idle');
  const request = useRef<symbol | null>(null);

  useLayoutEffect(() => {
    setStatus('idle');

    return () => {
      request.current = null;
    };
  }, [text]);

  async function copy() {
    if (request.current !== null) {
      return;
    }

    const attempt = Symbol();
    request.current = attempt;
    setStatus('pending');
    try {
      await navigator.clipboard.writeText(text);

      if (request.current === attempt) {
        setStatus('copied');
      }
    } catch {
      if (request.current === attempt) {
        setStatus('idle');
        toast.error('Не удалось скопировать. Скопируйте список вручную.', { id: 'scan-release-copy-list' });
      }
    } finally {
      if (request.current === attempt) {
        request.current = null;
      }
    }
  }

  return (
    <>
      <Button type="button" variant="secondary" onClick={copy} aria-disabled={status === 'pending'}>
        Скопировать список
      </Button>
      <InlineStatus className="scan-release-verification__status">
        {status === 'pending' ? 'Копирование…' : null}
        {status === 'copied' ? 'Список скопирован.' : null}
      </InlineStatus>
    </>
  );
}

type HistoryProps = { scans: readonly ScanSummary[]; complete: boolean; scope: readonly unknown[] };
type ReleaseImageLookupState = {
  expanded: boolean;
  input: string;
  submission: ReturnType<typeof parseReleaseImages> | null;
};
const initialImageLookup: ReleaseImageLookupState = { expanded: false, input: '', submission: null };

export function ScanReleaseVerification({
  transport,
  ...history
}: HistoryProps & { transport: CoverageTransport }) {
  const { key } = useLocation();
  const visit = JSON.stringify([history.scope, key]);

  return (
    <>
      <ReleaseImageLookup key={`images:${visit}`} {...history} />
      <ScanReleaseCoverage key={`coverage:${visit}`} {...history} transport={transport} />
    </>
  );
}

function summarizeImages(results: ReturnType<typeof matchReleaseImages>) {
  const counts = { exact: 0, 'other-platform': 0, missing: 0, invalid: 0 };
  const recheckPairs = new Set<string>();
  let firstError = '';
  for (const result of results) {
    counts[result.kind]++;

    if (result.kind === 'invalid' && !firstError) {
      firstError = `Строка ${result.line}: ${lineErrors[result.reason]}`;
    }

    if (result.kind === 'missing' || result.kind === 'other-platform') {
      recheckPairs.add(`${result.image} ${result.platform}`);
    }
  }
  const recheckText = [...recheckPairs].join('\n');
  const summary = [
    counts.exact && `Строк с точным совпадением: ${counts.exact}`,
    counts['other-platform'] && `Другая платформа: ${counts['other-platform']}`,
    counts.missing && `Без совпадения: ${counts.missing}`,
    counts.invalid && `Ошибки ввода: ${counts.invalid}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return { summary, firstError, recheckText, recheckCount: recheckPairs.size };
}

function ReleaseImageLookup({ scans, complete, scope }: HistoryProps) {
  const id = useId();
  const [lookup, setLookup] = useHistoryVisitState(scope, 'release-image-lookup', initialImageLookup);
  const { expanded, input, submission } = lookup;
  const results = useMemo(
    () => (submission?.kind === 'lines' ? matchReleaseImages(submission.lines, scans) : null),
    [submission, scans],
  );
  const { summary, firstError, recheckText, recheckCount } = summarizeImages(results ?? []);
  const error = submission && submission.kind !== 'lines' ? inputErrors[submission.kind] : firstError;

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLookup((current) => ({ ...current, submission: parseReleaseImages(current.input) }));
  }

  return (
    <details
      className="scan-release-verification"
      open={expanded}
      onToggle={(event) => {
        const { open } = event.currentTarget;

        if (open === expanded) {
          return;
        }

        setLookup((current) => ({ ...current, expanded: open }));
      }}
    >
      <summary
        role="button"
        aria-expanded={expanded}
        aria-label="Сверить образы релиза"
        aria-describedby={`${id}-purpose`}
      >
        Сверить образы релиза
        <small id={`${id}-purpose`}>Найти отчёты по списку образов с точным digest и платформой.</small>
      </summary>
      <form aria-label="Сверка образов релиза" autoComplete="off" noValidate onSubmit={verify}>
        <label htmlFor={`${id}-images`}>Образы и платформы</label>
        <details className="scan-release-verification__format">
          <summary>Формат и правила сверки</summary>
          <p id={`${id}-hint`} className="scan-release-verification__hint">
            По одной паре на строку: <code>registry-1.docker.io/namespace/image@sha256:… linux/amd64</code>
            Вместо многоточия — 64 символа SHA-256. До {MAX_RELEASE_LINES} строк и {MAX_RELEASE_INPUT_LENGTH}{' '}
            символов. Поиск по digest и платформе в загруженной истории.
          </p>
        </details>
        <textarea
          id={`${id}-images`}
          placeholder="registry-1.docker.io/library/nginx@sha256:… linux/amd64"
          rows={4}
          autoCapitalize="none"
          spellCheck={false}
          required
          value={input}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setLookup((current) => ({ ...current, input: value, submission: null }));
          }}
        />
        {error ? (
          <p role="alert" id={`${id}-error`} className="scan-release-verification__error">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary">
          Сверить
        </Button>
        <p
          id={`${id}-status`}
          className="scan-release-verification__status"
          aria-live="polite"
          aria-atomic="true"
        >
          {summary}
        </p>
        {results ? (
          <>
            <ol aria-label="Результаты сверки образов" className="scan-release-verification__results">
              {results.map((result) => (
                <li key={result.line} data-outcome={result.kind}>
                  <p>
                    Строка {result.line}: <code>{result.text}</code>
                  </p>
                  {result.kind === 'exact' ? (
                    <>
                      <p>
                        <strong>Точный отчёт найден.</strong> Статус проверки: {stateLabels[result.state]}.
                      </p>
                      <WorkbenchLink
                        to={`/scans/${encodeURIComponent(result.scanId)}`}
                        aria-label={`Открыть отчёт — строка ${result.line}`}
                      >
                        Открыть отчёт
                      </WorkbenchLink>
                    </>
                  ) : result.kind === 'invalid' ? (
                    <p>{lineErrors[result.reason]}</p>
                  ) : result.kind === 'other-platform' ? (
                    <p>
                      <strong>Отчёт для другой платформы:</strong> <code>{result.platforms.join(', ')}</code>.
                    </p>
                  ) : (
                    <p>
                      {complete ? 'В полной истории отчёта нет.' : 'На загруженных страницах отчёта нет.'}
                    </p>
                  )}
                </li>
              ))}
            </ol>
            {recheckCount > 0 ? (
              <details className="scan-release-verification__recheck">
                <summary>Ссылки для повторной проверки ({recheckCount})</summary>
                <label htmlFor={`${id}-recheck`}>Образы и платформы для повторной проверки</label>
                <textarea
                  id={`${id}-recheck`}
                  rows={Math.min(recheckCount, 4)}
                  readOnly
                  spellCheck={false}
                  value={recheckText}
                />
                <CopyRecheckList text={recheckText} />
              </details>
            ) : null}
          </>
        ) : null}
      </form>
    </details>
  );
}
