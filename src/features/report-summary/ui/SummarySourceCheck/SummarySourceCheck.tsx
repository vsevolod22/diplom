import { useId, type RefCallback } from 'react';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import type { useSummarySourceCheck } from '../../model/useSummarySourceCheck';

const conflictLabels = {
  title: 'заголовок',
  description: 'описание',
  severity: 'опасность',
  fixedVersion: 'версия исправления',
  cvss: 'CVSS',
};

function FindingEvidence({ row }: { row: VulnFinding }) {
  const advisory = row.advisory;
  const assessments = advisory?.assessments ?? [];
  const knownVersions = new Set(
    assessments.flatMap(({ fixedVersion }) => (fixedVersion ? [fixedVersion] : [])),
  );
  const conflicts = new Set(advisory?.conflicts);
  if (knownVersions.size > 1) conflicts.add('fixedVersion');
  const comparableSources = new Set(
    assessments.map(({ source }) => source).filter((source) => source !== 'unknown'),
  );
  const complete =
    advisory?.conflictState !== 'unknown' &&
    comparableSources.size >= 2 &&
    assessments.every(({ source, fixedVersion }) => source !== 'unknown' && fixedVersion !== null);
  return (
    <div className="grid min-w-0 gap-2 [overflow-wrap:anywhere]">
      <p>
        <strong>{row.packageName}</strong> ({row.ecosystem}) · установлено <code>{row.installedVersion}</code>
        . Версия исправления по отчёту:{' '}
        {row.fixedVersion?.trim() ? <code>{row.fixedVersion}</code> : 'не указана'}.
      </p>
      {assessments.length ? (
        <ul aria-label="Оценки источников">
          {assessments.map((assessment, index) => (
            <li key={`${assessment.source}-${assessment.provenanceRef}-${index}`}>
              <strong>{assessment.source === 'unknown' ? 'Источник не указан' : assessment.source}</strong>
              {': исправление — '}
              {assessment.fixedVersion ? <code>{assessment.fixedVersion}</code> : 'версия не указана'}
              {'; опасность — '}
              {!assessment.severity || assessment.severity === 'UNKNOWN' ? 'неизвестна' : assessment.severity}
              {assessment.cvss && `; CVSS — ${assessment.cvss.reportedScore ?? 'балл не указан'}`}.
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {advisory?.state === 'omitted'
            ? 'Оценки источников не включены в отчёт.'
            : 'В отчёте нет оценок отдельных источников.'}
        </p>
      )}
      {conflicts.size ? (
        <p>Источники расходятся: {[...conflicts].map((field) => conflictLabels[field]).join(', ')}.</p>
      ) : null}
      {!complete ? (
        <p>Согласованность всех источников не подтверждена.</p>
      ) : !conflicts.size ? (
        <p>В сохранённых оценках расхождения не отмечены.</p>
      ) : null}
      <p>
        Это версии пакета, а не теги образа. Если версия не указана, это не означает, что исправления нет.
        Цитата связывает находку с абзацем, но не подтверждает каждое утверждение ИИ.
      </p>
    </div>
  );
}

export function SummarySourceCheck({
  source,
  paragraph,
  verification,
  buttonRef,
}: {
  source: SummarySource;
  paragraph: number;
  verification: ReturnType<typeof useSummarySourceCheck>;
  buttonRef: RefCallback<HTMLButtonElement>;
}) {
  const id = useId();
  const { active, available, check, close } = verification;
  const result =
    active?.paragraph === paragraph && active.findingId === source.findingId ? active.result : null;
  return (
    <div className="mt-2 grid min-w-0 justify-items-start gap-2 [overflow-wrap:anywhere]">
      {available ? (
        <Button
          ref={buttonRef}
          type="button"
          variant="secondary"
          aria-expanded={result !== null}
          aria-controls={id}
          onClick={(event) => {
            if (event.currentTarget.closest('[hidden], [inert], details:not([open])')) return;
            if (result) close();
            else void check(paragraph, source);
          }}
        >
          {result ? 'Скрыть сверку' : 'Сверить с источниками'}
          <span className="sr-only">
            : {source.label}, абзац {paragraph}
          </span>
        </Button>
      ) : (
        <p>Сверка недоступна: нужен подтверждённый снимок отчёта этой проверки.</p>
      )}
      <div id={id} className="min-w-0">
        <div role="status">
          {result?.kind === 'loading' ? <p>Проверяем находку в сохранённом отчёте…</p> : null}
          {result?.kind === 'unavailable' ? (
            <p>
              Не удалось подтвердить источник этой версии. Закройте сверку и откройте снова, чтобы повторить.
            </p>
          ) : null}
          {result?.kind === 'ready' ? (
            <p>
              Найдена запись сканера для этой цитаты: <strong>{result.row.cveId}</strong>.
            </p>
          ) : null}
        </div>
        {result?.kind === 'ready' ? <FindingEvidence row={result.row} /> : null}
      </div>
    </div>
  );
}
