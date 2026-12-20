import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';

export const MAX_RELEASE_LINES = 10;
export const MAX_RELEASE_INPUT_LENGTH = 4096;

const platformPattern = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/;

export type ReleaseLine = { line: number; text: string } & (
  | { kind: 'valid'; image: string; platform: string }
  | { kind: 'invalid'; reason: 'format' | 'image' | 'platform' }
);

type ReleaseInput =
  | { kind: 'empty' | 'too-long' | 'too-many-lines' }
  | { kind: 'lines'; lines: ReleaseLine[] };

export function validReleasePlatform(value: string) {
  return value.length <= 80 && platformPattern.test(value);
}

export function parseReleaseImages(input: string): ReleaseInput {
  if (input.length > MAX_RELEASE_INPUT_LENGTH) {
    return { kind: 'too-long' };
  }

  const lines: ReleaseLine[] = [];
  for (const [index, raw] of input.split(/\r\n|\n|\r/).entries()) {
    const text = raw.trim();

    if (!text) {
      continue;
    }

    if (lines.length === MAX_RELEASE_LINES) {
      return { kind: 'too-many-lines' };
    }

    const fields = text.split(/[ \t]+/);
    const [image, platform] = fields;
    const row = { line: index + 1, text };

    if (fields.length !== 2) {
      lines.push({ ...row, kind: 'invalid', reason: 'format' });
    } else if (!pinnedPublicImage.safeParse(image).success) {
      lines.push({ ...row, kind: 'invalid', reason: 'image' });
    } else if (!validReleasePlatform(platform)) {
      lines.push({ ...row, kind: 'invalid', reason: 'platform' });
    } else {
      lines.push({ ...row, kind: 'valid', image, platform });
    }
  }

  return lines.length ? { kind: 'lines', lines } : { kind: 'empty' };
}
