import { canonicalGitHubCommitUrl } from '@/shared/api/scans/githubScanTransport';

const localDate = new Intl.DateTimeFormat('ru-RU', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZoneName: 'shortOffset',
});

export function formatScanTime(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? value : localDate.format(date);
}

export function scanCommitTarget(target: string) {
  const canonical = canonicalGitHubCommitUrl(target);

  if (!canonical) {
    return null;
  }

  const [owner, repository, , sha] = canonical.slice('https://github.com/'.length).split('/');

  return { repository: `${owner}/${repository}`, sha };
}

export function scanImageTarget(target: string) {
  const digest = /@(sha256:[a-f0-9]{64})$/.exec(target)?.[1];

  return { image: digest ? target.slice(0, -digest.length - 1) : target, digest };
}

// Only an explicit tag stored for this pinned image is rendered; never infer one from the digest.
export function scanImageTagReference(target: string, imageTag: string | undefined) {
  if (!imageTag) {
    return undefined;
  }

  const { image, digest } = scanImageTarget(target);

  return digest ? `${image}:${imageTag}` : undefined;
}

export function shortScanId(id: string) {
  return id.length <= 14 ? id : `${id.slice(0, 8)}…${id.slice(-4)}`;
}
