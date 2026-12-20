import { scanSession } from '@/shared/api/auth/scanSession';
import {
  archiveId,
  archiveJobSchema,
  archiveListSchema,
} from '../../../../server/api/src/archive/public-contract.js';

export type { ArchiveRow, ArchiveJob } from '../../../../server/api/src/archive/public-contract.js';
export type { ArchiveCheck, ArchiveReport, CheckId } from '../../../../server/api/src/archive/contract.js';

const endpoint = '/api/v1/browser/archive-scans';
type Scope = readonly [string, number, string];

export class ArchiveReadError extends Error {
  constructor(readonly status: number) {
    super('Archive request failed');
  }
}

async function request(scope: Scope, path: string, signal?: AbortSignal, cancel = false) {
  const checkSession = () => {
    const current = scanSession();

    if (current.subject !== scope[2] || current.generation !== scope[1]) {
      throw new ArchiveReadError(401);
    }
  };
  checkSession();
  const response = await fetch(endpoint + path, {
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal,
    method: cancel ? 'POST' : 'GET',
    headers: {
      'X-Archive-Subject': scope[2],
      ...(cancel ? { 'Content-Type': 'application/json' } : {}),
    },
    body: cancel ? '{}' : undefined,
  });

  if (!response.ok) {
    throw new ArchiveReadError(response.status);
  }

  const data: unknown = await response.json();
  checkSession();

  return data;
}

export async function listArchives(scope: Scope, signal: AbortSignal) {
  return archiveListSchema.parse(await request(scope, '', signal)).scans;
}

export async function readArchiveJob(scope: Scope, id: string, signal: AbortSignal) {
  if (!archiveId.safeParse(id).success) {
    throw new ArchiveReadError(404);
  }

  const data = archiveJobSchema.parse(await request(scope, `/${id}`, signal));

  if (data.scanId !== id) {
    throw new ArchiveReadError(404);
  }

  return data;
}

export async function cancelArchive(scope: Scope, id: string) {
  await request(scope, `/${archiveId.parse(id)}/cancel`, undefined, true);
}
