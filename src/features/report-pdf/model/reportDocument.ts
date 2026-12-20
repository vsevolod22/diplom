import type { AdviceLink, FindingAdvice } from '@/features/scans/report/model/findingAdvice';

export type ReportDocument = {
  filename: string;
  omittedSections?: string[];
  title: string;
  label: string;
  target: string;
  targetLink?: AdviceLink;
  facts: Array<{ label: string; value: string }>;
  coverage: Array<{ label: string; result: string; tone: 'ok' | 'warning' | 'neutral' }>;
  plan: string[];
  findings: Array<{ title: string; rows: FindingAdvice[] }>;
  notes: string[];
};
