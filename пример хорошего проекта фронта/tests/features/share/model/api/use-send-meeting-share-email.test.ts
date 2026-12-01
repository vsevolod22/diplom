import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { ShareEmailDTO } from '@/shared/api/kubb/types';

type MutationConfig = {
  mutationFn: (params: {
    meetingId: string;
    body: ShareEmailDTO;
  }) => Promise<void>;
};

const useMutationMock = jest.fn();
const sendMeetingShareEmailApiMock = jest.fn(
  async (
    _params: {
      meeting_id: string;
      data: ShareEmailDTO;
    },
    _config?: unknown,
  ) => undefined,
);

jest.mock('@tanstack/react-query', () => ({
  useMutation: (config: unknown) => useMutationMock(config),
}));

jest.mock('@/shared/api/kubb', () => ({
  meetingShareSendMeetingEmailApiV1MeetingMeetingIdShareEmail: (
    params: {
      meeting_id: string;
      data: ShareEmailDTO;
    },
    config?: unknown,
  ) => sendMeetingShareEmailApiMock(params, config),
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthClientConfig: { client: jest.fn() },
}));

import { useSendMeetingShareEmail } from '../../../../../src/features/share/model/api/use-send-meeting-share-email';

describe('useSendMeetingShareEmail', () => {
  beforeEach(() => {
    useMutationMock.mockReset();
    sendMeetingShareEmailApiMock.mockReset();
    useMutationMock.mockImplementation((config: MutationConfig) => ({
      mutateAsync: (params: {
        meetingId: string;
        body: ShareEmailDTO;
      }) => config.mutationFn(params),
      isPending: false,
    }));
  });

  test('throws when meeting id is missing', async () => {
    const { sendMeetingShareEmail } = useSendMeetingShareEmail();

    await expect(
      sendMeetingShareEmail({
        meetingId: undefined,
        fileType: 'summary',
        format: 'pdf',
        email: 'user@example.com',
      }),
    ).rejects.toThrow('meetingId is required');

    expect(sendMeetingShareEmailApiMock).not.toHaveBeenCalled();
  });

  test('throws when email is blank after trim', async () => {
    const { sendMeetingShareEmail } = useSendMeetingShareEmail();

    await expect(
      sendMeetingShareEmail({
        meetingId: 'meeting-1',
        fileType: 'summary',
        format: 'pdf',
        email: '   ',
      }),
    ).rejects.toThrow('Email is required');

    expect(sendMeetingShareEmailApiMock).not.toHaveBeenCalled();
  });

  test('builds normalized body and delegates request through share boundary', async () => {
    const { sendMeetingShareEmail } = useSendMeetingShareEmail();

    await sendMeetingShareEmail({
      meetingId: 'meeting-2',
      fileType: 'todo',
      format: 'docx',
      email: '  person@example.com ',
      userIds: ['42'],
    });

    expect(sendMeetingShareEmailApiMock).toHaveBeenCalledWith({
      meeting_id: 'meeting-2',
      data: {
        file_name: 'to-do',
        file_format: 'docx',
        emails: ['person@example.com'],
        user_ids: ['42'],
      },
    }, expect.anything());
  });
});
