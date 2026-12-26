import { rm } from 'node:fs/promises';
import { ArchiveCapacity } from './archive-capacity.js';
import { inspectArchiveMetadata, type ArchiveMetadata } from './archive-metadata.js';
import { createArchiveScratch } from './archive-scratch.js';
import { createArchiveTransfer } from './archive-transfer.js';
import { gatewayGet } from './gateway-transport.js';
import { inflateLayer } from './gzip-layer-decoder.js';
import { writeImageArchive, type ExpandedLayer } from './image-archive-writer.js';
import { imageFailureDetail } from './image-failure.js';
import {
  archiveLimits,
  ArchiveRejected,
  type ArchiveResourceProfile,
  type TarBudget,
} from './layer-tar-validator.js';
import {
  PUBLIC_IMAGE_PROFILE,
  PUBLIC_IMAGE_RESOURCE_POLICY,
  PUBLIC_IMAGE_CHECKS_VERSION,
  publicLayerEncoding,
  validPublicTarget,
  type PublicImageTarget,
} from './public-image-policy.js';
import { decodePublicLayer } from './public-layer-decoder.js';

export { recoverArchiveScratch } from './archive-scratch.js';
export { inflateLayer };

const publicCapacity = new ArchiveCapacity();

export const NGINX_ARCHIVE_TARGET = Object.freeze({
  registry: 'registry-1.docker.io',
  repository: 'library/nginx',
  digest: 'sha256:b17b00f7ef0038aeb11362157f49006a130628ee711cefcced871405d046f114',
  configDigest: 'sha256:42ce3d3585d47518cb0c1ef4bd3d8a65c1edfcbbfd423eda86990a83f378b111',
  platform: 'linux/amd64',
});
// Separately discovered exact candidate, never a tag/env-defined admission policy.
export const NGINX_SUPPORTED_CANDIDATE = Object.freeze({
  registry: 'registry-1.docker.io',
  repository: 'library/nginx',
  digest: 'sha256:0dcc88822d45581e65ae329f8be769762bf628d3b2bb7d2a077d4aa5c98b30e3',
  configDigest: 'sha256:dc73b49f5124cf2ee538dfbdfbd121f0b4ccdcb20fea30f3a81bd477c02e2bb5',
  platform: 'linux/amd64',
});
export const NGINX_ARCHIVE_CANDIDATES = Object.freeze([NGINX_ARCHIVE_TARGET, NGINX_SUPPORTED_CANDIDATE]);
export type ArchiveTarget = (typeof NGINX_ARCHIVE_CANDIDATES)[number];
export const archiveProfileVersion = (target: ArchiveTarget) =>
  target.digest === NGINX_ARCHIVE_TARGET.digest ? 'nginx-alpine-amd64-v1' : 'nginx-alpine-amd64-v2-candidate';
export type ArchiveReceipt = {
  registry: string;
  repository: string;
  digest: `sha256:${string}`;
  configDigest: `sha256:${string}`;
  platform: string;
  layerDigests: string[];
  diffIds: string[];
  archiveSha256: string;
  profileVersion: string;
  resourcePolicyVersion: string;
  checksVersion: string;
};

function snapshotArchiveTarget(input: PublicImageTarget, profile: ArchiveResourceProfile) {
  if (
    !input ||
    (profile === PUBLIC_IMAGE_PROFILE
      ? !validPublicTarget(input)
      : !NGINX_ARCHIVE_CANDIDATES.some((candidate) =>
          Object.entries(candidate).every(([key, value]) => input[key as keyof PublicImageTarget] === value),
        ))
  ) {
    throw new ArchiveRejected();
  }

  return Object.freeze({
    registry: input.registry,
    repository: input.repository,
    digest: input.digest,
    configDigest: input.configDigest,
    platform: input.platform,
  });
}

function archiveReceipt(
  target: PublicImageTarget,
  profile: ArchiveResourceProfile,
  { candidate, diffIds }: ArchiveMetadata,
  digest: () => string,
) {
  const layerDigests = candidate.layers.map((layer) => layer.digest);
  Object.freeze(layerDigests);
  Object.freeze(diffIds);
  const receipt: ArchiveReceipt = {
    ...target,
    digest: candidate.digest,
    configDigest: candidate.configDigest,
    layerDigests,
    diffIds,
    archiveSha256: digest(),
    profileVersion:
      profile === PUBLIC_IMAGE_PROFILE
        ? PUBLIC_IMAGE_PROFILE
        : archiveProfileVersion(target as ArchiveTarget),
    resourcePolicyVersion:
      profile === PUBLIC_IMAGE_PROFILE ? PUBLIC_IMAGE_RESOURCE_POLICY : 'nginx-archive-resources-v1',
    checksVersion: profile === PUBLIC_IMAGE_PROFILE ? PUBLIC_IMAGE_CHECKS_VERSION : 'trivy-0.69.3-archive-v1',
  };

  return Object.freeze(receipt);
}

// Internal fixed candidate only. This is not upload/local-image admission and does
// not make the candidate qualified. Caller owns cleanup, including scanner phases.
export async function prepareNginxArchive(
  signal?: AbortSignal,
  target: ArchiveTarget = NGINX_ARCHIVE_TARGET,
) {
  return prepareBoundedImageArchive(signal, target, 'legacy');
}

// Shared implementation; callers cannot supply ceilings. The profile selects only
// a frozen internal policy, and its target is validated before any I/O. Request/root
// injection is an internal fixture seam; production wrappers never expose it.
export async function prepareBoundedImageArchive(
  signal: AbortSignal | undefined,
  input: PublicImageTarget,
  profile: ArchiveResourceProfile,
  request: typeof gatewayGet = gatewayGet,
  root = '/tmp/trivy/jobs',
) {
  const L = archiveLimits(profile);
  const target = snapshotArchiveTarget(input, profile);
  signal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(L.deadlineMs)]);
  signal.throwIfAborted();
  const scratch = await createArchiveScratch(root, profile);
  const { directory, budget } = scratch;
  let release: (() => void) | undefined;
  const cleanup = async () => {
    try {
      await rm(directory, { recursive: true, force: true });
    } finally {
      release?.();
    }
  };
  const transfer = createArchiveTransfer(target, budget, L.compressedLayer, request, signal);
  try {
    const metadata = await inspectArchiveMetadata(target, profile, transfer.fetch, budget);
    const { candidate, diffIds } = metadata;

    if (profile === PUBLIC_IMAGE_PROFILE) {
      const compressedBytes = candidate.layers.reduce((total, layer) => total + layer.size, 0);
      release = await publicCapacity.acquire(compressedBytes, signal);
      signal.throwIfAborted();
    }

    const tarBudget: TarBudget = { bytes: 0, entries: 0, paxRecords: 0 };
    const layers: ExpandedLayer[] = [];
    for (const [index, layer] of candidate.layers.entries()) {
      await scratch.reserve(layer.size + L.expandedLayer);
      const compressed = `${directory}/${index}.gz`,
        expanded = `${directory}/${index}.tar`;
      await transfer.downloadLayer(layer, compressed);
      const encoding = profile === PUBLIC_IMAGE_PROFILE ? publicLayerEncoding(layer.mediaType) : 'gzip';

      if (!encoding) {
        throw new ArchiveRejected(undefined, { reason: 'FORMAT_UNSUPPORTED', stage: 'decode' });
      }

      const validated =
        encoding === 'gzip'
          ? await inflateLayer(compressed, expanded, tarBudget, signal, profile)
          : await decodePublicLayer(compressed, expanded, tarBudget, encoding, signal);
      budget.remaining();

      if (validated.diffId !== diffIds[index]) {
        throw new ArchiveRejected(undefined, { reason: 'INTEGRITY_FAILED', stage: 'decode' });
      }

      await rm(compressed);
      budget.release(layer.size + L.expandedLayer - validated.bytes);
      layers.push({ path: expanded, size: validated.bytes, name: `${index}/layer.tar` });
    }

    const archive = await writeImageArchive(scratch, metadata, layers, L.archiveBytes, signal);
    budget.remaining();
    signal.throwIfAborted();

    return {
      archivePath: archive.archivePath,
      directory,
      receipt: archiveReceipt(target, profile, metadata, archive.digest),
      cleanup,
      metrics: {
        wireBytes: budget.wireBytes,
        requests: budget.requests,
        compressedBytes: budget.compressedBytes,
        expandedBytes: tarBudget.bytes,
        entries: tarBudget.entries,
        archiveBytes: archive.bytes,
        reservationPeak: budget.reservationPeak,
      },
    };
  } catch (error) {
    await cleanup();
    throw error instanceof ArchiveRejected
      ? error
      : new ArchiveRejected(undefined, imageFailureDetail(error));
  }
}
