import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const shareDialogPath = path.resolve(repoRoot, 'src/features/share/ShareMeetingDialog.tsx');
const reducerModulePath = path.resolve(
  repoRoot,
  'src/features/share/model/modules/share-meeting-dialog-form-reducer.ts',
);
const submitExecutorModulePath = path.resolve(
  repoRoot,
  'src/features/share/model/modules/share-meeting-dialog-submit-executor.ts',
);

describe('TASK-160 share stack internal decomposition contracts', () => {
  it('ShareMeetingDialog delegates form state updates to dedicated reducer module', () => {
    const source = fs.readFileSync(shareDialogPath, 'utf8');

    expect(source).toContain("from './model/modules/share-meeting-dialog-form-reducer';");
    expect(source).toContain('useReducer(');
    expect(source).toContain('shareMeetingDialogFormReducer');
    expect(source).toContain('createShareMeetingDialogResetAction');
    expect(source).not.toContain('const [action, setAction] = useState');
    expect(source).not.toContain('const [fileType, setFileType] = useState');
    expect(source).not.toContain('const [format, setFormat] = useState');
    expect(source).not.toContain('const [email, setEmail] = useState');
  });

  it('ShareMeetingDialog delegates submit routing to a reusable submit executor module', () => {
    const source = fs.readFileSync(shareDialogPath, 'utf8');

    expect(source).toContain("from './model/modules/share-meeting-dialog-submit-executor';");
    expect(source).toContain('createShareMeetingDialogSubmitExecution');
    expect(source).not.toContain('const submitRequestPromise =');
    expect(source).not.toContain("const onSuccess = submitPlan.action === 'email' ? onSendEmail : onDownload;");
  });

  it('new modules expose reusable reducer and submit execution helpers', () => {
    const reducerSource = fs.readFileSync(reducerModulePath, 'utf8');
    const submitExecutorSource = fs.readFileSync(submitExecutorModulePath, 'utf8');

    expect(reducerSource).toContain('export const shareMeetingDialogFormReducer');
    expect(reducerSource).toContain('export const createShareMeetingDialogResetAction');
    expect(submitExecutorSource).toContain('export const createShareMeetingDialogSubmitExecution');
    expect(submitExecutorSource).toContain('interface ShareMeetingDialogSubmitExecutionDependencies');
  });
});
