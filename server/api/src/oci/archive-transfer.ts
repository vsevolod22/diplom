import { createHash, type Hash } from 'node:crypto';
import type { FileHandle } from 'node:fs/promises';
import type { ArchiveAttemptBudget } from './archive-budget.js';
import { openArchiveOutput } from './archive-scratch.js';
import { dockerHubManifestFetch, type gatewayGet } from './gateway-transport.js';
import { imageFailureDetail } from './image-failure.js';
import { ArchiveRejected } from './layer-tar-validator.js';
import type { PublicImageTarget } from './public-image-policy.js';

type LayerDescriptor = { digest: string; size: number };
type ActiveLayer = LayerDescriptor & { handle: FileHandle; hash: Hash; bytes: number };

function matchesLayer(url: URL, layer: ActiveLayer) {
  return (
    url.hostname === 'production.cloudfront.docker.com' ||
    url.pathname.endsWith(encodeURIComponent(layer.digest)) ||
    url.pathname.endsWith(layer.digest)
  );
}

// Only successful layer bodies go to disk. Redirects, auth and metadata keep a
// separate per-response buffer limit, even during a layer download.
function responseBody(
  budget: ArchiveAttemptBudget,
  signal: AbortSignal,
  layer: ActiveLayer | undefined,
  maximum: number,
) {
  const chunks: Buffer[] = [];
  let bufferedBytes = 0;
  const sink = async (chunk: Buffer, status: number) => {
    if (signal.aborted) {
      throw new ArchiveRejected();
    }

    budget.wire(chunk.length);

    if (layer && status === 200) {
      layer.bytes += chunk.length;
      budget.layer(chunk.length);

      if (layer.bytes > layer.size) {
        throw new ArchiveRejected();
      }

      layer.hash.update(chunk);
      await layer.handle.writeFile(chunk);
    } else {
      bufferedBytes += chunk.length;

      if (bufferedBytes > maximum) {
        throw new ArchiveRejected();
      }

      chunks.push(Buffer.from(chunk));
    }
  };

  return { chunks, sink };
}

export function createArchiveTransfer(
  target: PublicImageTarget,
  budget: ArchiveAttemptBudget,
  compressedLayer: number,
  request: typeof gatewayGet,
  signal: AbortSignal,
) {
  let stickyFailure = false;
  let active: ActiveLayer | undefined;
  const fetch = dockerHubManifestFetch(
    { host: 'egress', port: 8080 },
    target.repository,
    async (gateway, url, headers, maximum) => {
      if (stickyFailure || signal.aborted) {
        throw new ArchiveRejected();
      }

      const remaining = budget.request();
      const layer = active && matchesLayer(url, active) ? active : undefined;
      try {
        const bufferLimit = maximum ?? 4_000_000;
        const { chunks, sink } = responseBody(budget, signal, layer, bufferLimit);
        const response = await request(
          gateway,
          url,
          headers,
          layer ? Math.min(compressedLayer, layer.size) : bufferLimit,
          remaining,
          sink,
          signal,
        );

        if (
          [301, 302, 303, 307, 308].includes(response.status) &&
          url.hostname === target.registry &&
          !url.pathname.startsWith(`/v2/${target.repository}/blobs/`)
        ) {
          throw new ArchiveRejected();
        }

        return { ...response, body: Buffer.concat(chunks) };
      } catch (error) {
        stickyFailure = true;
        throw new ArchiveRejected(undefined, imageFailureDetail(error));
      }
    },
  );

  async function downloadLayer(layer: LayerDescriptor, path: string) {
    const handle = await openArchiveOutput(path);
    active = { digest: layer.digest, handle, hash: createHash('sha256'), bytes: 0, size: layer.size };
    try {
      await fetch(target.registry, `/v2/${target.repository}/blobs/${layer.digest}`);

      if (active.bytes !== layer.size || `sha256:${active.hash.digest('hex')}` !== layer.digest) {
        throw new ArchiveRejected(undefined, { reason: 'INTEGRITY_FAILED', stage: 'download' });
      }
    } finally {
      await handle.close();
    }
    active = undefined;
  }

  return { fetch, downloadLayer };
}
