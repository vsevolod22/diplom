import { GITHUB_SCANS_PATH } from './githubScanTransport';
import { readGitHubGenerationFailure, type GitHubGenerationFailure } from './githubGenerationFailure';
import { CHAT_DELIVERY, createChatFrameParser, type ChatContext } from './llmChatContract';
import { ChatError } from './llmChatErrors';
import { llmJsonErrorSchema, validLlmErrorStatus } from './llmPublicContract';
import { decodeJsonChunks } from './responseBytes';
import { assertPlainWire } from './vulnAdvisory';

export type ChatFraming = { context: ChatContext; mutationId: string };

type ChatFrameParser = ReturnType<typeof createChatFrameParser>;

function acceptChatLines(frames: ChatFrameParser, chunk: Uint8Array, line: Uint8Array, lineSize: number) {
  for (const byte of chunk) {
    if (byte !== 10) {
      if (lineSize >= CHAT_DELIVERY.lineBytes - 1) {
        throw new ChatError('INVALID');
      }

      line[lineSize++] = byte;
      continue;
    }

    if (!lineSize) {
      throw new ChatError('INVALID');
    }

    const value: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(line.subarray(0, lineSize)),
    );
    assertPlainWire(value);
    frames.accept(value);
    lineSize = 0;
  }

  return lineSize;
}

function finishChatFrames(
  frames: ChatFrameParser,
  moduleChat: boolean,
  generationFailure: GitHubGenerationFailure | undefined,
) {
  // accept() validated every complete line. finish() rejects only a missing terminal frame.
  let value: ReturnType<typeof frames.finish>;
  try {
    value = frames.finish();
  } catch {
    throw new ChatError('DELIVERY');
  }

  if (!('errorCode' in value)) {
    return value;
  }

  if (!moduleChat) {
    throw new ChatError(value.errorCode, value.providerFailure);
  }

  const failure: GitHubGenerationFailure = generationFailure ?? {
    stage: 'unknown',
    usage: 'unconfirmed',
  };
  const receipt = frames.failedReceipt();
  throw new ChatError(
    value.errorCode,
    value.providerFailure,
    {
      ...failure,
      stage: receipt && failure.stage === 'before-dispatch' ? 'unknown' : failure.stage,
      usage: receipt ? 'estimated' : failure.usage === 'estimated' ? 'unconfirmed' : failure.usage,
    },
    receipt,
  );
}

export function checkChatResponse(
  response: Response,
  current: () => boolean,
  signal: AbortSignal,
  basePath: string,
  limit: number,
  framing?: ChatFraming,
) {
  if (
    !current() ||
    signal.aborted ||
    response.status === 401 ||
    response.status === 403 ||
    response.status === 404
  ) {
    void response.body?.cancel().catch(() => {});
    throw new ChatError(
      !current() || response.status === 401
        ? 'SESSION'
        : signal.aborted
          ? 'ABORTED'
          : response.status === 403
            ? 'ACCESS'
            : 'REPORT_UNAVAILABLE',
    );
  }

  if (
    [502, 503, 504].includes(response.status) &&
    !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')
  ) {
    void response.body?.cancel().catch(() => {});
    throw new ChatError('DELIVERY');
  }

  const length = response.headers.get('content-length');
  const framed = response.ok ? framing : undefined;
  const moduleChat =
    framing && (basePath === GITHUB_SCANS_PATH || framing.context.disclosure?.provider === 'ModuleAPI');
  const generationFailure = moduleChat ? readGitHubGenerationFailure(response.headers) : undefined;
  const cap = response.ok ? limit : 8192;

  if (
    !current() ||
    signal.aborted ||
    response.redirected ||
    !(framed ? /^application\/x-ndjson(?:;|$)/i : /^application\/json(?:;|$)/i).test(
      response.headers.get('content-type') ?? '',
    ) ||
    (length !== null && (!/^\d+$/.test(length) || Number(length) > cap))
  ) {
    void response.body?.cancel().catch(() => {});
    throw new ChatError('INVALID');
  }

  return { length, cap, framed, moduleChat: !!moduleChat, generationFailure };
}

// Keep partial frames private until both the terminal frame and the clean EOF.
export function createChatDecoder(
  response: Response,
  { length, cap, framed, moduleChat, generationFailure }: ReturnType<typeof checkChatResponse>,
) {
  const chunks: Uint8Array[] = [];
  const frames = framed ? createChatFrameParser(framed.context, framed.mutationId) : null;
  const line = new Uint8Array(CHAT_DELIVERY.lineBytes);
  let lineSize = 0;
  let size = 0;

  function accept(chunk: Uint8Array) {
    size += chunk.byteLength;

    if (size > cap) {
      throw new ChatError('INVALID');
    }

    if (frames) {
      lineSize = acceptChatLines(frames, chunk, line, lineSize);
    } else {
      chunks.push(chunk);
    }
  }

  function finish(current: () => boolean, signal: AbortSignal) {
    if (length !== null && Number(length) !== size) {
      throw new ChatError('INVALID');
    }

    if (frames) {
      if (lineSize) {
        throw new ChatError('DELIVERY');
      }

      if (!size) {
        throw new ChatError('INVALID');
      }

      return finishChatFrames(frames, moduleChat, generationFailure);
    }

    const value = decodeJsonChunks(chunks, size);
    assertPlainWire(value);

    if (!current() || signal.aborted) {
      throw new ChatError('SESSION');
    }

    if (!response.ok) {
      const error = llmJsonErrorSchema.safeParse(value);

      if (!error.success || !validLlmErrorStatus(error.data, response.status)) {
        throw new ChatError('INVALID');
      }

      throw new ChatError(error.data.errorCode, error.data.providerFailure, generationFailure);
    }

    return value;
  }

  return { accept, finish };
}
