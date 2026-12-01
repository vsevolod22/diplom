import { z } from 'zod/v4';
import { meetingCreateDTOSchema, meetingUpdateDTOSchema } from '@/shared/api/kubb';

const MEETING_STATUSES = ['active', 'archive'] as const;

/** Локальное расширение слабого backend-контракта статуса встречи. */
export const meetingStatusSchema = z.enum(MEETING_STATUSES);

/**
 * Transport boundary create-встречи.
 * Базируется на Kubb contract и точечно усиливает только поле `status`.
 */
export const meetingCreateBoundarySchema = meetingCreateDTOSchema.extend({
  status: meetingStatusSchema,
});

/**
 * Transport boundary update-встречи.
 * Базируется на Kubb contract и точечно усиливает только поле `status`.
 */
export const meetingUpdateBoundarySchema = meetingUpdateDTOSchema.extend({
  status: meetingStatusSchema,
});
