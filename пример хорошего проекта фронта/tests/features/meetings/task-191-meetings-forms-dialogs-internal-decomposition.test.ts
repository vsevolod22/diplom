import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-191 meetings forms/dialogs/page sections decomposition', () => {
  it('keeps edit-review tabs aligned with component-local props contracts', () => {
    const editReviewTabs = readSource('src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx');
    const summaryTab = readSource('src/features/meetings/review/modules/EditReviewTabs/SummaryTab.tsx');
    const transcriptTab = readSource('src/features/meetings/review/modules/EditReviewTabs/TranscriptTab.tsx');
    const todoTab = readSource('src/features/meetings/todo/modules/TodoTab/TodoTab.tsx');

    expect(editReviewTabs).toContain('export interface EditReviewTabsProps');
    expect(editReviewTabs).toContain('export type SelectionQuotePayload =');
    expect(editReviewTabs).toContain('export type TabValue =');

    expect(summaryTab).toContain('export interface SummaryTabProps');
    expect(summaryTab).toContain("from '../../model/modules/quote-highlight';");

    expect(transcriptTab).toContain('export interface TranscriptTabProps');
    expect(transcriptTab).toContain("from './TranscriptRows';");
    expect(transcriptTab).toContain('clearQuoteHighlights(container);');

    expect(todoTab).toContain('export interface TodoTabProps');
    expect(todoTab).toContain("from '../../ui/TodoItem/TodoItem';");
    expect(todoTab).not.toContain('const TodoItem = memo(');
  });

  it('extracts reusable quote highlight logic into dedicated model module', () => {
    const quoteHighlightModel = readSource('src/features/meetings/review/model/modules/quote-highlight.ts');

    expect(quoteHighlightModel).toContain('export const normalizeTextWithWhitespaceMap =');
    expect(quoteHighlightModel).toContain('export const findQuoteTextRange =');
    expect(quoteHighlightModel).toContain('export const applyQuoteTextHighlight =');
    expect(quoteHighlightModel).toContain('export const clearQuoteHighlights =');
  });
});
