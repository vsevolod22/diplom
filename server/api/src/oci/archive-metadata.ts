import { createHash } from 'node:crypto';
import { ArchiveRejected, type ArchiveResourceProfile } from './layer-tar-validator.js';
import { inspectNginxCandidate } from './nginx-candidate.js';
import { inspectPublicImage } from './public-image-inspection.js';
import { PUBLIC_IMAGE_PROFILE, publicDigest, type PublicImageTarget } from './public-image-policy.js';
import type { ManifestFetch } from './registry-resolver.js';

function readLayerDiffIds(config: Buffer, layerCount: number): string[] {
  const details = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(config));
  const diffIds: unknown = details.rootfs?.diff_ids;

  if (
    details.rootfs?.type !== 'layers' ||
    !Array.isArray(diffIds) ||
    diffIds.length !== layerCount ||
    !diffIds.every(publicDigest)
  ) {
    throw new ArchiveRejected();
  }

  return diffIds;
}

export function startArchiveInspection(
  target: PublicImageTarget,
  profile: ArchiveResourceProfile,
  fetch: ManifestFetch,
) {
  let config: Buffer | undefined;
  const inspect = profile === PUBLIC_IMAGE_PROFILE ? inspectPublicImage : inspectNginxCandidate;
  const candidate = inspect(
    {
      registry: target.registry,
      repository: target.repository,
      selector: target.digest,
      canonical: `${target.registry}/${target.repository}@${target.digest}`,
    },
    async (host, path) => {
      const result = await fetch(host, path);

      if (path.startsWith(`/v2/${target.repository}/blobs/`)) {
        config = result.body;
      }

      return result;
    },
  );

  return {
    candidate,
    get config() {
      return config;
    },
  };
}

export function validateArchiveMetadata(
  target: PublicImageTarget,
  candidate: Awaited<ReturnType<typeof inspectPublicImage | typeof inspectNginxCandidate>>,
  config: Buffer | undefined,
) {
  if (
    candidate.registry !== target.registry ||
    candidate.repository !== target.repository ||
    candidate.platform !== target.platform ||
    candidate.digest !== target.digest ||
    (target.configDigest !== undefined && candidate.configDigest !== target.configDigest) ||
    !config ||
    `sha256:${createHash('sha256').update(config).digest('hex')}` !== candidate.configDigest
  ) {
    throw new ArchiveRejected();
  }

  const diffIds = readLayerDiffIds(config, candidate.layers.length);

  return { candidate, config, diffIds };
}

export type ArchiveMetadata = ReturnType<typeof validateArchiveMetadata>;
