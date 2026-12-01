import { z } from 'zod/v4';

import { buildWsUrl } from '@/shared/api/ws/build-ws-url';
import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';

const MEETING_AUTORECORD_COMMANDS_WS_PATH = '/ws/commands/';
const MEETING_AUTORECORD_TRIGGER_EVENT_KEY = 'meeting.autorecord_trigger';

const meetingAutorecordTriggerPayloadSchema = z.object({
  meetingId: z.string().min(1),
  scheduledStartAt: z.string().min(1),
  isDelayed: z.boolean(),
  provider: z.string().min(1),
  externalEventId: z.string().nullable().optional(),
});

const meetingAutorecordCommandMessageSchema = z.object({
  type: z.literal('command'),
  eventKey: z.literal(MEETING_AUTORECORD_TRIGGER_EVENT_KEY),
  correlationId: z.string().min(1),
  payload: meetingAutorecordTriggerPayloadSchema,
});

const meetingAutorecordHelloMessageSchema = z.object({
  type: z.literal('hello'),
  channel: z.literal('commands'),
});

export type MeetingAutorecordTriggerPayload = z.infer<typeof meetingAutorecordTriggerPayloadSchema>;

export type MeetingAutorecordCommandMessage = z.infer<typeof meetingAutorecordCommandMessageSchema>;

export const buildMeetingAutorecordCommandsWsUrl = (accessToken: string): string =>
  buildWsUrl({
    baseUrl: resolveWsBaseUrl(),
    path: MEETING_AUTORECORD_COMMANDS_WS_PATH,
    accessToken,
  });

export const parseMeetingAutorecordCommandMessage = (
  value: unknown,
): MeetingAutorecordCommandMessage | null => {
  if (meetingAutorecordHelloMessageSchema.safeParse(value).success) {
    return null;
  }

  const result = meetingAutorecordCommandMessageSchema.safeParse(value);

  return result.success ? result.data : null;
};
