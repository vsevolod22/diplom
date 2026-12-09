import { useCallback, useState, type RefObject } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { downloadJsonFile } from '@/shared/utils/downloadJsonFile';

type Feedback = 'unavailable' | 'failed' | null;


export function DownloadReleaseEvidence({
  evidence,
  canCopy,
  headingRef,
}: {
  evidence: string | null;
  canCopy?: () => boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [result, setResult] = useState<{ evidence: string | null; feedback: Feedback }>({
    evidence,
    feedback: null,
  });
  if (result.evidence !== evidence) setResult({ evidence, feedback: null });

  const buttonRef = useCallback(
    (button: HTMLButtonElement | null) => {
      if (!button) return;
      return () => {
        // Check before removing the button, while it can still own focus.
        if (button === document.activeElement) headingRef.current?.focus({ preventScroll: true });
      };
    },
    [headingRef],
  );

  if (evidence === null) return null;

  function download(evidence: string) {
    try {
      if (!canCopy?.()) {
        setResult({ evidence, feedback: 'unavailable' });
        return;
      }
      downloadJsonFile('evidence-v1.json', evidence);
      setResult({ evidence, feedback: null });
    } catch {
      setResult({ evidence, feedback: 'failed' });
    }
  }

  return (
    <div className="min-w-0">
      {result.feedback !== 'unavailable' ? (
        <Button type="button" variant="secondary" ref={buttonRef} onClick={() => download(evidence)}>
          Скачать JSON-паспорт
        </Button>
      ) : null}
      <InlineStatus>
        {result.feedback === 'unavailable' && 'Данные изменились. Откройте актуальный результат.'}
        {result.feedback === 'failed' && 'Не удалось скачать JSON-паспорт. Попробуйте ещё раз.'}
      </InlineStatus>
    </div>
  );
}
