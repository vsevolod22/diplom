import { useCallback, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/actions/Button';
import { downloadJsonFile } from '@/shared/utils/downloadJsonFile';

export function DownloadReleaseEvidence({
  evidence,
  canCopy,
  headingRef,
}: {
  evidence: string | null;
  canCopy?: () => boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [unavailableEvidence, setUnavailableEvidence] = useState<string | null>(null);

  if (unavailableEvidence !== null && unavailableEvidence !== evidence) {
    setUnavailableEvidence(null);
  }

  const buttonRef = useCallback(
    (button: HTMLButtonElement | null) => {
      if (!button) {
        return;
      }

      return () => {
        // Check before removing the button, while it can still own focus.
        if (button === document.activeElement) {
          headingRef.current?.focus({ preventScroll: true });
        }
      };
    },
    [headingRef],
  );

  if (evidence === null || evidence === unavailableEvidence) {
    return null;
  }

  function download(evidence: string) {
    try {
      if (!canCopy?.()) {
        setUnavailableEvidence(evidence);
        toast.error('Данные изменились. Откройте актуальный результат.', { id: 'scan-release-download' });

        return;
      }

      downloadJsonFile('evidence-v1.json', evidence);
    } catch {
      toast.error('Не удалось скачать JSON-паспорт.', { id: 'scan-release-download' });
    }
  }

  return (
    <div className="min-w-0">
      <Button type="button" variant="secondary" ref={buttonRef} onClick={() => download(evidence)}>
        Скачать JSON-паспорт
      </Button>
    </div>
  );
}
