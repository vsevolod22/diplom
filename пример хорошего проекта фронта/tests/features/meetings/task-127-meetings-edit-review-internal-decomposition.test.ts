import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const editReviewTabsPath = path.resolve(repoRoot, 'src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx');
const tabsStateModulePath = path.resolve(repoRoot, 'src/features/meetings/review/model/edit-review-tabs-state.ts');
const editReviewControllerPath = path.resolve(repoRoot, 'src/features/meetings/review/model/hooks/use-edit-review-controller.ts');
const controllerStateModulePath = path.resolve(repoRoot, 'src/features/meetings/review/edit-review-controller-state.ts');

describe('TASK-127 meetings edit-review internal decomposition', () => {
  it('EditReviewTabs delegates tab/view-model logic to reusable model helper', () => {
    const tabsSource = fs.readFileSync(editReviewTabsPath, 'utf8');

    expect(tabsSource).toContain("from './model/edit-review-tabs-state';");
    expect(tabsSource).toContain('computeEditReviewTabsState');
    expect(tabsSource).toContain('resolveEditReviewQuoteHighlightState');
    expect(tabsSource).toContain('resolveQuoteNavigationRequest');

    expect(tabsSource).not.toContain("const summaryAllowed = allowSummaryEditing ?? allowEditing;");
    expect(tabsSource).not.toContain("const normalized = (nextValue as TabValue) ?? 'summary';");
    expect(tabsSource).not.toContain("const highlightedTab = highlightedQuote?.source?.tab ?? null;");
  });

  it('useEditReviewController delegates baseline and normalization logic to hook model module', () => {
    const controllerSource = fs.readFileSync(editReviewControllerPath, 'utf8');

    expect(controllerSource).toContain("from './edit-review-controller-state';");
    expect(controllerSource).toContain('normalizeEditReviewFormValues');
    expect(controllerSource).toContain('resolveSummaryBaseline');
    expect(controllerSource).toContain('buildTranscriptBaselineState');

    expect(controllerSource).not.toContain('const normalizedValues: EditReviewFormValues = {');
    expect(controllerSource).not.toContain('const initialRows = flattenBaselineTranscript(baseline);');
    expect(controllerSource).not.toContain('const chunks: MeetingTranscriptChunk[] | null = baseline?.transcribe ?? null;');
  });

  it('new edit-review model modules expose reusable helper functions', () => {
    const tabsStateSource = fs.readFileSync(tabsStateModulePath, 'utf8');
    const controllerStateSource = fs.readFileSync(controllerStateModulePath, 'utf8');

    expect(tabsStateSource).toContain('export const normalizeEditReviewTabValue =');
    expect(tabsStateSource).toContain('export const computeEditReviewTabsState =');
    expect(tabsStateSource).toContain('export const resolveEditReviewQuoteHighlightState =');
    expect(tabsStateSource).toContain('export const resolveQuoteNavigationRequest =');

    expect(controllerStateSource).toContain('export const normalizeEditReviewFormValues =');
    expect(controllerStateSource).toContain('export const resolveSummaryBaseline =');
    expect(controllerStateSource).toContain('export const buildTranscriptBaselineState =');
  });
});
