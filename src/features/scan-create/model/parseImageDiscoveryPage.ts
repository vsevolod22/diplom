import { z } from 'zod';
import { searchPageSchema, type ImageSuggestion } from '../scanCreateSchema';
import { repositoryFromReference, tagFromReference } from './imageSelection';

const imageDiscoveryErrorSchema = z.object({ errorCode: z.string().max(64) });

export function parseImageDiscoveryPage(data: unknown, repository: string | null) {
  const page = searchPageSchema.parse(data);

  for (const item of page.items) {
    const candidate = repositoryFromReference(item.reference);
    const matchesFilter =
      repository === null ||
      (item.kind === 'tag' &&
        item.tagConfirmed &&
        tagFromReference(item.reference) !== null &&
        candidate === repository);

    if (!candidate || !matchesFilter) {
      throw new Error('Discovery repository mismatch');
    }
  }

  return page;
}

export function mergeImageDiscoveryPage(
  page: ReturnType<typeof parseImageDiscoveryPage>,
  previous: { items: ImageSuggestion[]; pages: number } | null,
) {
  // Later metadata replaces an existing item without changing its position.
  const items = [...(previous?.items ?? []), ...page.items];
  const merged = [...new Map(items.map((item) => [item.reference, item])).values()];

  if (
    page.pages !== (previous?.pages ?? 0) + 1 ||
    page.loaded !== merged.length ||
    (page.state === 'more-available' && page.pages >= 5)
  ) {
    throw new Error('Invalid page sequence');
  }

  return merged;
}

export function imageDiscoveryErrorCode(data: unknown): string | undefined {
  try {
    return imageDiscoveryErrorSchema.parse(data).errorCode;
  } catch {
    return undefined;
  }
}
