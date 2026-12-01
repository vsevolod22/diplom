import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../');

const createPrefillHookPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/meeting/create/model/hooks/use-meeting-prefill.ts',
);
const uploadPrefillHookPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/meeting/upload/model/hooks/use-meeting-prefill.ts',
);
const sharedPrefillModulePath = path.resolve(
  repoRoot,
  'src/pages/dashboard/meeting/model/modules/meeting-prefill.ts',
);

describe('TASK-136 meetings pages internal decomposition', () => {
  it('create/upload meeting prefill hooks delegate duplicated logic to shared meeting module', () => {
    const createSource = fs.readFileSync(createPrefillHookPath, 'utf8');
    const uploadSource = fs.readFileSync(uploadPrefillHookPath, 'utf8');

    expect(createSource).toContain("from '@/pages/dashboard/meeting/model/modules/meeting-prefill';");
    expect(uploadSource).toContain("from '@/pages/dashboard/meeting/model/modules/meeting-prefill';");

    expect(createSource).toContain('applyMeetingLocationPrefill');
    expect(createSource).toContain('applyMeetingEntityPrefill');
    expect(createSource).toContain('syncDraftMeetingIdRef');

    expect(uploadSource).toContain('applyMeetingLocationPrefill');
    expect(uploadSource).toContain('applyMeetingEntityPrefill');
    expect(uploadSource).toContain('syncDraftMeetingIdRef');

    expect(createSource).not.toContain('const normalizedMinutes = minutes < 30 ? 0 : 30;');
    expect(uploadSource).not.toContain('const normalizedMinutes = minutes < 30 ? 0 : 30;');
    expect(createSource).not.toContain("setValue('title', meeting.title ?? '');");
    expect(uploadSource).not.toContain("setValue('title', meeting.title ?? '');");
  });

  it('shared prefill module exposes reusable primitives for location, meeting and draft sync flows', () => {
    const sharedModuleSource = fs.readFileSync(sharedPrefillModulePath, 'utf8');

    expect(sharedModuleSource).toContain('export const applyMeetingLocationPrefill =');
    expect(sharedModuleSource).toContain('export const applyMeetingEntityPrefill =');
    expect(sharedModuleSource).toContain('export const syncDraftMeetingIdRef =');
    expect(sharedModuleSource).toContain('export const toRoundedHalfHourTime =');
    expect(sharedModuleSource).toContain('export const toClockTime =');
  });
});
