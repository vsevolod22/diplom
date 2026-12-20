import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_RESULT_BYTES,
  MAX_UPLOAD_BYTES,
  type ArchivePackage,
  type ToolInput,
  type ToolOutput,
} from './contract.js';
import { IntakeError, receiveFiles } from './intake.js';
import { readArchive } from './reader.js';
import { inspectImage, type ArchivePolicy } from './rules.js';
import { runTools } from './tools.js';
import { analysisSchema } from './public-contract.js';

function inventory(native: ArchivePackage[], external: ArchivePackage[]) {
  const seen = new Set<string>();
  const entries: ArchivePackage[] = [];
  for (const pkg of [...external, ...native]) {
    const key = JSON.stringify([pkg.type, pkg.name, pkg.version]);

    if (!seen.has(key)) {
      seen.add(key);
      entries.push(pkg);
    }
  }

  return entries;
}

// A single-tenant job slot. Only the API has access to the Unix socket. The
// worker has no network interface, account database, token or Docker daemon.
export function createArchiveWorker(
  options: {
    scratch?: string;
    policy?: ArchivePolicy;
    tools?: (input: ToolInput) => Promise<ToolOutput>;
  } = {},
) {
  let busy = false;

  return createServer({ requestTimeout: 150_000 }, async (req, res) => {
    if (
      req.method !== 'POST' ||
      req.url !== '/' ||
      !(Number(req.headers['content-length']) <= MAX_UPLOAD_BYTES)
    ) {
      res.writeHead(400).end();

      return;
    }

    if (busy) {
      res.writeHead(429).end();

      return;
    }

    busy = true;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(600_000)]);
    res.on('close', () => controller.abort());
    let directory: string | undefined;
    let failure = 'ARCHIVE_UNAVAILABLE';
    let payload: string | undefined;
    try {
      directory = await mkdtemp(join(options.scratch ?? tmpdir(), 'oci-upload-'));
      const { imageReference, archiveBytes, ...files } = await receiveFiles(req, directory, signal);
      res.writeHead(202, { 'X-Image-Label': imageReference, 'Content-Type': 'application/json' });
      res.flushHeaders();
      failure = 'INVALID_ARCHIVE';
      const image = await readArchive(files.archivePath, signal);
      failure = 'ARCHIVE_UNAVAILABLE';
      signal.throwIfAborted();
      const tools = await (options.tools ?? runTools)({ ...files, directory, signal, image });
      signal.throwIfAborted();
      const packages = inventory(image.packages, tools.packages);
      const checks = [...inspectImage({ ...image, packages }, options.policy), ...tools.checks];
      const analysis = analysisSchema.parse({
        imageId: image.imageId,
        platform: image.platform,
        archiveBytes,
        layers: image.layers,
        checks,
        packages: packages.slice(0, 5000),
      });
      const result = JSON.stringify(analysis);

      if (Buffer.byteLength(result) <= MAX_RESULT_BYTES) {
        payload = result;
      }
    } catch (error) {
      if (!res.headersSent) {
        res.statusCode = error instanceof IntakeError ? error.status : 400;
      }
    } finally {
      try {
        if (directory) {
          await rm(directory, { recursive: true, force: true, maxRetries: 2 });
        }
      } catch {
        // A failed cleanup makes the worker unfit for the next tenant. A
        // container restart removes the private tmpfs before another upload.
        res.destroy();
        process.exit(1);
      }
      busy = false;
      res.end(payload ?? JSON.stringify({ errorCode: signal.aborted ? 'ARCHIVE_TIMEOUT' : failure }));
    }
  });
}
