import { presentImageFailure, type ImageFailureDetail } from '@/shared/api/scans/imageFailure';
import { reportCheckReason } from '../../report/coverageLabels';

type Props = { detail?: ImageFailureDetail; reason?: string | null };

export function ScanCheckFailure({ detail, reason }: Props) {
  const presentation = detail ? presentImageFailure(detail) : null;
  const knownReason = reportCheckReason(reason);

  return (
    <div>
      {detail && presentation ? (
        <>
          <p>
            <strong>{presentation.title}.</strong> {presentation.description}
          </p>
          <p>
            Этап: {presentation.stageLabel} · код: <code>{detail.reason}</code>.
          </p>
          <p>
            <strong>Что сделать.</strong> {presentation.nextStep}
          </p>
        </>
      ) : (
        <>
          <p>
            {knownReason ? (
              <>
                {knownReason.label} (<code>{knownReason.code}</code>).
                {knownReason.code === 'SCAN_FAILED' ? ' Подробная причина не предоставлена.' : null}
              </>
            ) : (
              'Не удалось выполнить проверку. Подробная причина не предоставлена.'
            )}
          </p>
          <p>
            <strong>Что сделать.</strong> Проверьте доступные результаты остальных проверок. Если нужны данные
            этого раздела, запустите новую проверку позже. При повторном сбое передайте оператору адрес
            отчёта.
          </p>
        </>
      )}
    </div>
  );
}
