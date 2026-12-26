import type {
  Content,
  ContentText,
  CustomTableLayout,
  Margins,
  Size,
  TableCell,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';
import type { AdviceLink, FindingAdvice } from '@/features/scans/report/model/findingAdvice';
import type { ReportDocument } from './reportDocument';

const ink = '#18243b';
const muted = '#4d6176';
const accent = '#176659';
const line = '#d7e1e9';
const margins = 42;
const tones = { ok: accent, warning: '#854014', neutral: muted };

// Keep server strings as plain text; invisible controls must not rearrange PDF labels.
const plain = (value: string) =>
  value.replace(/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/gu, ' ');
function reportText(value: string): ContentText {
  const text = plain(value);

  return { text, wordBreak: /\S{40}/u.test(text) ? 'break-all' : 'normal' };
}

const tableLayout: CustomTableLayout = {
  hLineWidth: () => 0.6,
  vLineWidth: () => 0,
  hLineColor: () => line,
  paddingLeft: () => 10,
  paddingRight: () => 10,
  paddingTop: () => 5,
  paddingBottom: () => 5,
  fillColor: (row) => (row % 2 ? '#f5f8fa' : null),
};
const coverLayout: CustomTableLayout = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 22,
  paddingRight: () => 22,
  paddingTop: () => 14,
  paddingBottom: () => 14,
};

function reference({ label, url }: AdviceLink, color = accent): ContentText {
  // Links are made from canonical report identifiers. Nothing is fetched to render them.
  return { text: plain(label), link: url, color, decoration: 'underline' };
}

function heading(text: string): Content {
  return { text, style: 'section', headlineLevel: 1 };
}

function labeledText(label: string, value: string, top?: number): ContentText {
  const field: ContentText = { text: [{ text: `${label}: `, bold: true }, reportText(value)] };

  if (top !== undefined) {
    field.margin = [0, top, 0, 0];
  }

  return field;
}

function findingDetails(row: FindingAdvice): Content[] {
  const stack: Content[] = [
    { ...reportText(row.title), style: 'finding' },
    { ...labeledText('Где', row.where), color: muted },
  ];

  if (row.locationLink) {
    stack.push(reference(row.locationLink));
  }

  stack.push(labeledText('Что сделать', row.action, 4));

  if (row.applicability) {
    stack.push(labeledText('Применимость описания', row.applicability, 3));
  }

  stack.push(labeledText('Почему', row.why, 3), {
    ...labeledText('Источник', row.source),
    color: muted,
    margin: [0, 3, 0, 0],
  });

  if (row.links.length) {
    stack.push({
      text: row.links.flatMap((link, index) => (index ? ['  /  ', reference(link)] : [reference(link)])),
      margin: [0, 3, 0, 0],
    });
  }

  return stack;
}

function findingRow(row: FindingAdvice, unbreakable = true): Content {
  return {
    unbreakable,
    margin: [0, 0, 0, 8],
    layout: tableLayout,
    table: {
      widths: ['*'],
      body: [[{ fillColor: '#f5f8fa', stack: findingDetails(row) }]],
    },
  };
}

function findingSections(findings: ReportDocument['findings']) {
  return findings.flatMap(({ title, rows }): Content[] => {
    const [first, ...others] = rows;

    if (!first) {
      return [];
    }

    return [
      { unbreakable: true, stack: [heading(`${title} · ${rows.length}`), findingRow(first, false)] },
      ...others.map((row) => findingRow(row)),
    ];
  });
}

function reportCover(report: ReportDocument): Content {
  const stack: Content[] = [
    { text: report.label, color: '#91dfcb', fontSize: 9, bold: true, characterSpacing: 0.9 },
    { text: report.title, color: '#ffffff', fontSize: 23, bold: true, margin: [0, 7, 0, 5] },
    { ...reportText(report.target), fontSize: 12, color: '#e5f0f9', margin: [0, 0, 0, 2] },
    ...(report.targetLink ? [reference(report.targetLink, '#91dfcb')] : []),
  ];

  return {
    layout: coverLayout,
    table: { widths: ['*'], body: [[{ fillColor: '#112640', stack }]] },
  };
}

function summaryTable(labelWidth: Size, body: TableCell[][], margin?: Margins): Content {
  return {
    layout: tableLayout,
    ...(margin === undefined ? {} : { margin }),
    table: { widths: [labelWidth, '*'], dontBreakRows: true, body },
  };
}

export function documentDefinition(report: ReportDocument): TDocumentDefinitions {
  const findings = findingSections(report.findings);

  return {
    info: { title: report.title, author: 'OCI / VISION' },
    pageSize: 'A4',
    pageMargins: [margins, 47, margins, 46],
    defaultStyle: { font: 'Roboto', fontSize: 10, lineHeight: 1.15, color: ink },
    header: {
      text: 'OCI / VISION  ·  ОТЧЁТ О ПРОВЕРКЕ',
      fontSize: 8,
      bold: true,
      color: muted,
      margin: [margins, 21, margins, 0],
    },
    footer: (page, pages) => ({
      columns: [
        { text: report.label, color: muted },
        { text: `Страница ${page} из ${pages}`, alignment: 'right', color: muted },
      ],
      fontSize: 8,
      margin: [margins, 12, margins, 0],
    }),
    pageBreakBefore: (node, queries) =>
      node.headlineLevel === 1 && queries.getFollowingNodesOnPage().length === 0,
    styles: {
      section: { fontSize: 16, bold: true, color: ink, margin: [0, 13, 0, 6] },
      finding: { fontSize: 12, bold: true, color: ink, margin: [0, 0, 0, 3] },
    },
    content: [
      reportCover(report),
      summaryTable(
        99,
        report.facts.map(({ label, value }) => [
          { text: label, color: muted, bold: true },
          reportText(value),
        ]),
        [0, 8, 0, 0],
      ),
      heading('Что сделать дальше'),
      { ol: report.plan.map((text) => ({ text: plain(text), margin: [0, 0, 0, 3] })) },
      heading('Что проверено'),
      summaryTable(
        '*',
        report.coverage.map(({ label, result, tone }) => [
          label,
          { text: plain(result), bold: true, color: tones[tone] },
        ]),
      ),
      ...findings,
      { unbreakable: true, stack: [heading('Как читать отчёт'), { ul: report.notes, color: muted }] },
    ],
  };
}
