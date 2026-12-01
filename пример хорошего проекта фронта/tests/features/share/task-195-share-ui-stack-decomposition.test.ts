import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-195 share ui stack decomposition', () => {
  it('keeps ShareMeetingDialog under soft-limit and reuses shared form bindings', () => {
    const dialog = readSource('src/features/share/ShareMeetingDialog.tsx');
    const dialogLoc = dialog.split('\n').length;

    expect(dialogLoc).toBeLessThanOrEqual(200);
    expect(dialog).toContain('const formBindings: ShareMeetingDialogFormBindings = {');
    expect(dialog).toContain('onActionChange: (value) => dispatchFormState({ type: \'setAction\', value })');
    expect(dialog).toContain('<ShareMeetingDialogForm');

    const spreadCount = dialog.split('{...formBindings}').length - 1;
    expect(spreadCount).toBe(2);
  });

  it('extracts share UI props contracts into model/types and removes inline Props in TSX', () => {
    const types = readSource('src/features/share/model/types.ts');
    const actionSelector = readSource('src/features/share/modules/ActionSelector.tsx');
    const emailField = readSource('src/features/share/modules/EmailField.tsx');
    const fileTypeToggle = readSource('src/features/share/modules/FileTypeToggle.tsx');
    const formatToggle = readSource('src/features/share/modules/FormatToggle.tsx');
    const form = readSource('src/features/share/modules/ShareMeetingDialogForm.tsx');
    const submitButton = readSource('src/features/share/modules/ShareMeetingDialogSubmitButton.tsx');

    expect(types).toContain('export interface ShareMeetingDialogFormBindings');
    expect(types).toContain('export interface ShareMeetingDialogFormProps');
    expect(types).toContain('export interface ActionSelectorProps');
    expect(types).toContain('export interface EmailFieldProps');
    expect(types).toContain('export interface FileTypeToggleProps');
    expect(types).toContain('export interface FormatToggleProps');
    expect(types).toContain('export interface ShareMeetingDialogSubmitButtonProps');

    expect(form).toContain("from '../model/types';");
    expect(actionSelector).toContain("from '../model/types';");
    expect(emailField).toContain("from '../model/types';");
    expect(fileTypeToggle).toContain("from '../model/types';");
    expect(formatToggle).toContain("from '../model/types';");
    expect(submitButton).toContain("from '../model/types';");

    expect(form).not.toContain('interface ShareMeetingDialogFormProps');
    expect(actionSelector).not.toContain('interface ActionSelectorProps');
    expect(emailField).not.toContain('interface EmailFieldProps');
    expect(fileTypeToggle).not.toContain('interface FileTypeToggleProps');
    expect(formatToggle).not.toContain('interface FormatToggleProps');
    expect(submitButton).not.toContain('interface ShareMeetingDialogSubmitButtonProps');
  });
});
