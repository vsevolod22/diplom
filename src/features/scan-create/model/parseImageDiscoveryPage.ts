import { z } from 'zod';
import { searchPageSchema } from '../scanCreateSchema';
import { repositoryFromReference, tagFromReference } from './imageSelection';

const imageDiscoveryErrorSchema = z.object({ errorCode: z.string().max(64) });

export function parseImageDiscoveryPage(data: unknown, repository: string | null) {
  const page = searchPageSchema.parse(data);
  if (page.items.some(item => !repositoryFromReference(item.reference) || (repository !== null && (
    item.kind !== 'tag' || !item.tagConfirmed || tagFromReference(item.reference) === null || repositoryFromReference(item.reference) !== repository
  )))) {
    throw new Error('Discovery repository mismatch');
  }
  return page;
}

export function imageDiscoveryErrorCode(data: unknown): string | undefined {
  try {
    return imageDiscoveryErrorSchema.parse(data).errorCode;
  } catch {
    return undefined;
  }
}
