import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import {
  ReportAccordion,
  ReportAccordionItem,
  ReportAccordionTrigger,
  ReportAccordionContent,
} from '@/features/scans/ui/ReportAccordion/ReportAccordion';

import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import '@/app/styles/index.css';
import '@/pages/scans/scan-detail-a1.css';

export function ProgressProbe() {
  const [scan, setScan] = useState<ScanStatus>({
    scanId: 'synthetic-progress',
    state: 'running',
    percent: 20,
    checks: ['secret', 'sbom'],
    perCheck: { secret: null, sbom: null },
  });

  return (
    <main className="scan-a1" style={{ padding: 20, maxWidth: 900, marginInline: 'auto' }}>
      <h1>Synthetic component probe — not composed route evidence</h1>
      <button onClick={() => setScan((current) => ({ ...current, percent: 65 }))}>
        Server snapshot 65
      </button>{' '}
      <button onClick={() => setScan((current) => ({ ...current, percent: null }))}>
        Server snapshot unknown
      </button>{' '}
      <button onClick={() => setScan((current) => ({ ...current, state: 'failed', percent: null }))}>
        Server snapshot failed
      </button>
      <ScanProgressPanel scan={scan} />
      <ReportAccordion type="single" collapsible>
        <ReportAccordionItem value="facts">
          <ReportAccordionTrigger>Факты проверки — component probe</ReportAccordionTrigger>
          <ReportAccordionContent>
            <p>
              Подтверждённый синтетический результат. Это реальный ReportAccordion без производственного
              caller.
            </p>
            <p>Клавиатура и плавное раскрытие проверяются в Chromium.</p>
            <a href="#probe-source">Источник component probe</a>
          </ReportAccordionContent>
        </ReportAccordionItem>
      </ReportAccordion>
      <p id="probe-source">Синтетический источник</p>
    </main>
  );
}

// Standalone component-only renderer; the session driver lives in its own module.
if (location.pathname.endsWith('/scan-polish-20261117.renderer.html')) {
  const root = document.getElementById('root');

  if (!root) {
    throw new Error('Missing synthetic renderer root');
  }

  createRoot(root).render(<ProgressProbe />);
}
