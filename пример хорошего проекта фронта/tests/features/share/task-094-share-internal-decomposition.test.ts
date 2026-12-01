import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const shareDialogPath = path.resolve(repoRoot, 'src/features/share/ShareMeetingDialog.tsx');
const stateModulePath = path.resolve(
  repoRoot,
  'src/features/share/model/modules/share-meeting-dialog-state.ts',
);
const submitModulePath = path.resolve(
  repoRoot,
  'src/features/share/model/modules/share-meeting-dialog-submit.ts',
);
const formModulePath = path.resolve(repoRoot, 'src/features/share/modules/ShareMeetingDialogForm.tsx');
const submitButtonPath = path.resolve(
  repoRoot,
  'src/features/share/modules/ShareMeetingDialogSubmitButton.tsx',
);

describe('TASK-094 share internal decomposition contracts', () => {
  it('ShareMeetingDialog delegates state and submit planning to model/modules', () => {
    const source = fs.readFileSync(shareDialogPath, 'utf8');

    expect(source).toContain("from './model/modules/share-meeting-dialog-state';");
    expect(source).toContain("from './model/modules/share-meeting-dialog-submit';");
    expect(source).toContain('createShareMeetingDialogFormState');
    expect(source).toContain('createShareMeetingDialogSubmitPlan');
    expect(source).not.toContain("const renderForm = (isCompact: boolean) =>");
    expect(source).not.toContain("const renderFooter = (isFullWidth: boolean) =>");
    expect(source).not.toContain("const payload: ShareMeetingDialogPayload =");
  });

  it('ShareMeetingDialog uses extracted ui submodules for form and submit button', () => {
    const source = fs.readFileSync(shareDialogPath, 'utf8');

    expect(source).toContain("from './modules/ShareMeetingDialogForm';");
    expect(source).toContain("from './modules/ShareMeetingDialogSubmitButton';");
    expect(source).toContain('<ShareMeetingDialogForm');
    expect(source).toContain('<ShareMeetingDialogSubmitButton');
  });

  it('new share modules expose reusable helper contracts', () => {
    const stateSource = fs.readFileSync(stateModulePath, 'utf8');
    const submitSource = fs.readFileSync(submitModulePath, 'utf8');
    const formSource = fs.readFileSync(formModulePath, 'utf8');
    const submitButtonSource = fs.readFileSync(submitButtonPath, 'utf8');

    expect(stateSource).toContain('export const createShareMeetingDialogFormState');
    expect(stateSource).toContain('export const isShareMeetingDialogSubmitDisabled');
    expect(submitSource).toContain('export const createShareMeetingDialogSubmitPlan');
    expect(formSource).toContain('export const ShareMeetingDialogForm');
    expect(submitButtonSource).toContain('export const ShareMeetingDialogSubmitButton');
  });
});
