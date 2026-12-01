import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const readSource = (relativePath: string) => fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');
const lineCount = (source: string) => source.trimEnd().split('\n').length;

describe('TASK-204 meetings edit-review pass #2 internal decomposition', () => {
  it('keeps target files within pragmatic LOC budgets after inlining props types', () => {
    const editReviewTabs = readSource('src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx');
    const todoTab = readSource('src/features/meetings/todo/modules/TodoTab/TodoTab.tsx');
    const transcriptTab = readSource('src/features/meetings/review/modules/EditReviewTabs/TranscriptTab.tsx');
    const todoItem = readSource('src/features/meetings/todo/ui/TodoItem/TodoItem.tsx');

    expect(lineCount(editReviewTabs)).toBeLessThanOrEqual(300);
    expect(lineCount(todoTab)).toBeLessThanOrEqual(260);
    expect(lineCount(transcriptTab)).toBeLessThanOrEqual(230);
    expect(lineCount(todoItem)).toBeLessThanOrEqual(200);
  });

  it('extracts heavy tab/item branches into dedicated modules without changing tab contracts', () => {
    const editReviewTabs = readSource('src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx');
    const todoTab = readSource('src/features/meetings/todo/modules/TodoTab/TodoTab.tsx');
    const todoItem = readSource('src/features/meetings/todo/ui/TodoItem/TodoItem.tsx');
    const tabsPanels = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/EditReviewTabsPanels.tsx',
    );
    const readonlyTodoList = readSource(
      'src/features/meetings/todo/ui/TodoReadonlyList/TodoReadonlyList.tsx',
    );
    const assigneesField = readSource(
      'src/features/meetings/todo/ui/TodoItemAssigneesField/TodoItemAssigneesField.tsx',
    );

    expect(editReviewTabs).toContain("from './EditReviewTabsHeader';");
    expect(editReviewTabs).toContain("from './EditReviewTabsPanels';");
    expect(editReviewTabs).toContain("from './EditReviewSelectionPopover';");
    expect(editReviewTabs).toContain("from '../../model/modules/use-edit-review-selection';");
    expect(tabsPanels).toContain("import { TodoTab } from '@/features/meetings/todo';");

    expect(tabsPanels).toContain('<SummaryTab');
    expect(tabsPanels).toContain('<TranscriptTab');
    expect(tabsPanels).toContain('<TodoTab');

    expect(todoTab).toContain("from '../../ui/TodoReadonlyList/TodoReadonlyList';");
    expect(todoTab).toContain("from '../../ui/TodoItem/TodoItem';");
    expect(readonlyTodoList).toContain('export const TodoReadonlyList =');

    expect(todoItem).toContain("from '../TodoItemAssigneesField/TodoItemAssigneesField';");
    expect(assigneesField).toContain('export const TodoItemAssigneesField =');
  });

  it('держит edit-review props и view-state contracts рядом с компонентами', () => {
    const editReviewDialog = readSource('src/features/meetings/review/modules/EditReviewDialog/EditReviewDialog.tsx');
    const editReviewTabs = readSource('src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx');
    const editReviewSelectionPopover = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/EditReviewSelectionPopover.tsx',
    );
    const editReviewTabsHeader = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/EditReviewTabsHeader.tsx',
    );
    const editReviewTabsPanels = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/EditReviewTabsPanels.tsx',
    );
    const processingState = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/ProcessingState.tsx',
    );
    const todoItemAssigneesField = readSource(
      'src/features/meetings/todo/ui/TodoItemAssigneesField/TodoItemAssigneesField.tsx',
    );
    const todoReadonlyList = readSource(
      'src/features/meetings/todo/ui/TodoReadonlyList/TodoReadonlyList.tsx',
    );
    const transcriptRows = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/TranscriptRows.tsx',
    );
    const todoTab = readSource('src/features/meetings/todo/modules/TodoTab/TodoTab.tsx');
    const transcriptTab = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/TranscriptTab.tsx',
    );
    expect(editReviewDialog).toContain('export interface EditReviewDialogProps');

    expect(editReviewSelectionPopover).toContain("from './EditReviewTabs';");
    expect(editReviewTabsHeader).toContain("from './EditReviewTabs';");
    expect(editReviewTabsPanels).toContain("from './EditReviewTabs';");
    expect(processingState).toContain('export interface ProcessingStateProps');

    expect(todoItemAssigneesField).toContain("from '../../modules/TodoTab/TodoTab';");
    expect(todoReadonlyList).toContain("from '../../modules/TodoTab/TodoTab';");

    expect(transcriptRows).toContain("from './TranscriptTab';");
    expect(editReviewTabs).toContain('export interface EditReviewSelectionPopoverProps');
    expect(editReviewTabs).toContain('export interface EditReviewTabsHeaderProps');
    expect(editReviewTabs).toContain('export interface EditReviewTabsPanelsProps');
    expect(todoTab).toContain('export interface TodoItemAssigneesFieldProps');
    expect(todoTab).toContain('export interface TodoReadonlyListProps');
    expect(transcriptTab).toContain('export type TranscriptRowChangeHandler =');
    expect(transcriptTab).toContain('export interface TranscriptRowProps');
  });
});
