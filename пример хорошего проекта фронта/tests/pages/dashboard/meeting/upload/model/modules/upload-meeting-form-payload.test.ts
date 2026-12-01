import { combineDateAndTimeToISO } from '@/shared/utils/date/combineDateAndTimeToISO';
import type { CreateMeetingFormValues } from '@/features/meetings';
import {
  buildUploadMeetingBasePayload,
  buildUploadMeetingMutationPayload,
  collectUploadMeetingMemberIds,
} from '@/pages/dashboard/meeting/upload/model/modules/upload-meeting-form-payload';

const buildFormValues = (
  overrides: Partial<CreateMeetingFormValues> = {},
): CreateMeetingFormValues => ({
  title: 'Weekly sync',
  projectId: '15f7f66f-980f-47c9-9338-c7a345c0dd66',
  projectTitle: 'Project A',
  startDate: new Date('2026-03-02T00:00:00.000Z'),
  startTime: '09:45',
  tags: ['alpha', 'beta'],
  status: 'active',
  ...overrides,
});

describe('upload-meeting-form-payload', () => {
  it('builds base payload from form values', () => {
    const formValues = buildFormValues({
      projectTitle: undefined,
      tags: [],
    });

    expect(buildUploadMeetingBasePayload(formValues)).toEqual({
      title: 'Weekly sync',
      url: null,
      start_datetime: combineDateAndTimeToISO(formValues.startDate, formValues.startTime),
      project_id: '15f7f66f-980f-47c9-9338-c7a345c0dd66',
      project_title: null,
      status: 'active',
      tags: null,
    });
  });

  it('collects only valid unique member ids', () => {
    const participants = [
      { id: '6ecf8674-1450-4d2b-9bee-4614d5d5f409' },
      { id: '6ecf8674-1450-4d2b-9bee-4614d5d5f409' },
      { id: 'invalid-id' },
      { id: ' 8f6f4dfc-0362-4a1b-b38a-141f766afec9 ' },
    ];

    expect(collectUploadMeetingMemberIds(participants)).toEqual([
      '6ecf8674-1450-4d2b-9bee-4614d5d5f409',
      ' 8f6f4dfc-0362-4a1b-b38a-141f766afec9 ',
    ]);
  });

  it('builds mutation payload with nullable members field', () => {
    const formValues = buildFormValues();

    expect(
      buildUploadMeetingMutationPayload(formValues, [{ id: 'invalid-id' }]),
    ).toMatchObject({
      title: 'Weekly sync',
      project_id: '15f7f66f-980f-47c9-9338-c7a345c0dd66',
      members: null,
    });

    expect(
      buildUploadMeetingMutationPayload(formValues, [
        { id: 'ac5c7a44-d502-4cef-ac19-e8f625dbd564' },
      ]),
    ).toMatchObject({
      members: ['ac5c7a44-d502-4cef-ac19-e8f625dbd564'],
    });
  });
});
