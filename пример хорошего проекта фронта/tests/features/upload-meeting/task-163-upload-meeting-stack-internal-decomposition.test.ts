import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const uploadMutationsPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts',
);
const uploadPageModelPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
);
const payloadModulePath = path.resolve(
  repoRoot,
  'src/pages/dashboard/meeting/upload/model/modules/upload-meeting-form-payload.ts',
);

describe('TASK-163 upload meeting stack internal decomposition', () => {
  it('delegates upload payload construction to a shared model/modules helper', () => {
    const mutationsSource = fs.readFileSync(uploadMutationsPath, 'utf8');
    const pageModelSource = fs.readFileSync(uploadPageModelPath, 'utf8');

    expect(mutationsSource).toContain("from '../modules/upload-meeting-form-payload';");
    expect(mutationsSource).toContain('const payload = buildUploadMeetingMutationPayload(data, participants);');
    expect(mutationsSource).not.toContain(
      'const isoDateTime = combineDateAndTimeToISO(data.startDate, data.startTime);',
    );
    expect(mutationsSource).not.toContain('const memberIds = participants');
    expect(mutationsSource).not.toContain('const uniqueMemberIds = Array.from(new Set(memberIds));');

    expect(pageModelSource).toContain("from '../modules/upload-meeting-form-payload';");
    expect(pageModelSource).toContain('await updateMeetingAsync(editingMeetingId, {');
    expect(pageModelSource).toContain('...buildUploadMeetingBasePayload(formData),');
    expect(pageModelSource).not.toContain(
      'const isoDateTime = combineDateAndTimeToISO(formData.startDate, formData.startTime);',
    );
  });

  it('exposes reusable payload primitives for upload flow reuse', () => {
    const payloadModuleSource = fs.readFileSync(payloadModulePath, 'utf8');

    expect(payloadModuleSource).toContain('export const buildUploadMeetingBasePayload =');
    expect(payloadModuleSource).toContain('export const collectUploadMeetingMemberIds =');
    expect(payloadModuleSource).toContain('export const buildUploadMeetingMutationPayload =');
  });
});
