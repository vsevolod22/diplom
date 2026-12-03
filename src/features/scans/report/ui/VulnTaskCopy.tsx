import { useId, useState } from 'react';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/scan-primitives';
import { formatVulnTaskText } from '../model/formatVulnTaskText';
import '../styles/vuln-task-copy.css';

function TaskPreview({ text }: { text: string }) {
  const textId = useId();
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied' | 'failed'>('idle');

  async function copyText() {
    if (status === 'pending') return;
    setStatus('pending');
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <div className="vuln-task-copy__preview">
      <label htmlFor={textId}>Текст для задачи</label>
      <textarea id={textId} rows={6} readOnly value={text} />
      <Button type="button" variant="secondary" onClick={copyText} aria-disabled={status === 'pending'}>
        Скопировать текст
      </Button>
      <span role="status">
        {status === 'pending'
          ? 'Копирование…'
          : status === 'copied'
            ? 'Текст скопирован.'
            : status === 'failed'
              ? 'Не удалось скопировать. Выделите текст выше и скопируйте вручную.'
              : null}
      </span>
    </div>
  );
}

export function VulnTaskCopy({ finding }: { finding: VulnFinding }) {
  const previewId = useId();
  const [text, setText] = useState<string | null>(null);

  return (
    <div className="vuln-task-copy">
      <button
        type="button"
        className="scan-a1__link"
        aria-label={`Скопировать для задачи: ${finding.cveId}, ${finding.packageName}`}
        aria-expanded={text !== null}
        aria-controls={previewId}
        onClick={() => setText(text === null ? formatVulnTaskText(finding) : null)}
      >
        Скопировать для задачи
      </button>
      <div id={previewId} hidden={text === null}>
        {text === null ? null : <TaskPreview text={text} />}
      </div>
    </div>
  );
}
