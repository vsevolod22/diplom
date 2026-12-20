import { z } from 'zod';
import { checkIds, MAX_ARCHIVE_BYTES, type ArchiveReport } from './contract.js';

const count = z.int().nonnegative();
const line = z
  .string()
  .min(1)
  .max(1024)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const archiveId = z.uuidv4();
// A user-provided display label. Only imageId identifies the actual build.
export const archiveReference = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/@-]*$/);
const finding = z.strictObject({
  severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  title: line,
  detail: line.optional(),
});
const check = z.strictObject({
  id: z.enum(checkIds),
  state: z.enum(['passed', 'findings', 'partial', 'unavailable', 'failed']),
  summary: line,
  findings: z.array(finding).max(200),
  total: count.optional(),
});
const identity = z.strictObject({
  scanId: archiveId,
  createdAt: z.iso.datetime(),
  imageReference: archiveReference,
});
export const analysisSchema = z.strictObject({
  imageId: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  platform: z.string().regex(/^[a-z0-9._-]{1,32}\/[a-z0-9._-]{1,32}(?:\/[a-z0-9._-]{1,32})?$/),
  archiveBytes: count.positive().max(MAX_ARCHIVE_BYTES),
  layers: z.array(z.strictObject({ size: count, files: count, wastedBytes: count })).max(256),
  checks: z
    .array(check)
    .length(checkIds.length)
    .refine((rows) => new Set(rows.map((row) => row.id)).size === checkIds.length),
  packages: z.array(z.strictObject({ name: line, version: line, type: line })).max(5000),
});
const report: z.ZodType<ArchiveReport> = identity.extend(analysisSchema.shape);
export const archiveRowSchema = identity.extend({
  state: z.enum(['running', 'completed', 'partial', 'failed', 'cancelled']),
});
export const archiveJobSchema = archiveRowSchema
  .extend({
    report: report.nullable(),
    errorCode: z.enum(['INVALID_ARCHIVE', 'ARCHIVE_UNAVAILABLE', 'ARCHIVE_TIMEOUT']).nullable(),
  })
  .refine((row) =>
    row.report
      ? (row.state === 'completed' || row.state === 'partial') &&
        row.report.scanId === row.scanId &&
        row.report.imageReference === row.imageReference &&
        row.report.createdAt === row.createdAt &&
        !row.errorCode
      : row.state !== 'completed' &&
        row.state !== 'partial' &&
        (row.state === 'failed') === Boolean(row.errorCode),
  );
export const archiveListSchema = z.strictObject({ scans: z.array(archiveRowSchema).max(50) });
export type ArchiveJob = z.infer<typeof archiveJobSchema>;
export type ArchiveRow = z.infer<typeof archiveRowSchema>;
