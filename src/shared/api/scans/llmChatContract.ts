import type { z } from 'zod';
import type { ProviderErrorCode, ProviderFailure } from './llmPublicContract';
import { serializedBytes, utf8Bytes } from './vulnAdvisory';
import {
  CHAT_DELIVERY,
  CHAT_SOURCE_BUDGET,
  MAX_REPLY_TEXT_BYTES,
  chatFrameSchema,
  chatReceiptMatchesProvider,
  chatReplySchema,
  chatResultSchema,
  chatUuid,
  duplicateSchema,
  sameChatBinding,
  type ChatBinding,
  type ChatContext,
  type ChatResult,
  type ChatSource,
} from './llmChatSchemas';

export {
  CHAT_DELIVERY,
  CHAT_SOURCE_BUDGET,
  PUBLIC_CHAT_SENT_DATA,
  chatBindingSchema,
  chatConsentInputSchema,
  chatContextFence,
  chatContextSchema,
  chatFrameSchema,
  chatGrantRevisionSchema,
  chatHistorySchema,
  chatReadinessSchema,
  chatReceiptMatchesProvider,
  chatReceiptSchema,
  chatReplySchema,
  chatResultSchema,
  chatSourceSchema,
  duplicateSchema,
  sameChatBinding,
  validChatQuestion,
  validChatText,
  verifiedChatSources,
  type ChatBinding,
  type ChatContext,
  type ChatHistory,
  type ChatReadiness,
  type ChatReply,
  type ChatResult,
  type ChatSource,
} from './llmChatSchemas';

type ChatFrame = z.infer<typeof chatFrameSchema>;
type FrameOf<T extends ChatFrame['type']> = Extract<ChatFrame, { type: T }>;
type DeliveryFailure = {
  errorCode: 'LLM_UNAVAILABLE' | ProviderErrorCode;
  providerFailure?: ProviderFailure;
};
type ReplyParts = {
  usage: FrameOf<'usage'>['usage'] | undefined;
  sources: ChatSource[];
  sourcesBytes: number;
  deltaCount: number;
  textBytes: number;
  text: string;
};

function invalid(): never {
  throw new Error('Invalid chat delivery');
}

function appendCitation(parts: ReplyParts, frame: FrameOf<'citation'>, context: ChatContext) {
  if (
    !parts.usage ||
    parts.deltaCount ||
    frame.index !== parts.sources.length ||
    !sameChatBinding(frame.source, context) ||
    parts.sources.some((s) => s.finding.findingId === frame.source.finding.findingId)
  ) {
    invalid();
  }

  parts.sourcesBytes += serializedBytes(frame.source);

  if (parts.sourcesBytes > CHAT_SOURCE_BUDGET.sourcesBytes) {
    invalid();
  }

  parts.sources.push(frame.source);
}

function appendDelta(parts: ReplyParts, frame: FrameOf<'delta'>) {
  if (!parts.usage || !parts.sources.length || frame.index !== parts.deltaCount++) {
    invalid();
  }

  parts.textBytes += utf8Bytes(frame.text);

  if (parts.textBytes > MAX_REPLY_TEXT_BYTES) {
    invalid();
  }

  parts.text += frame.text;
}

function deliveryFailure(parts: ReplyParts, frame: FrameOf<'error'>, context: ChatContext): DeliveryFailure {
  if ((frame.receipt === 'accepted') !== !!parts.usage || frame.revision !== context.revision + 2) {
    invalid();
  }

  // Classified provider failures carry no answer fragments. Legacy delivery errors can follow partial writes.
  if (frame.errorCode !== 'LLM_UNAVAILABLE' && (parts.sources.length || parts.deltaCount)) {
    invalid();
  }

  return {
    errorCode: frame.errorCode,
    ...(frame.providerFailure ? { providerFailure: frame.providerFailure } : {}),
  };
}

function contextBinding(value: ChatBinding): ChatBinding {
  return {
    scanId: value.scanId,
    digest: value.digest,
    platform: value.platform,
    reportVersion: value.reportVersion,
  };
}

function deliveryResult(parts: ReplyParts, frame: FrameOf<'done'>, context: ChatContext): ChatResult {
  if (frame.outcome === 'duplicate') {
    if (frame.seq !== 0 || frame.revision < context.revision) {
      invalid();
    }

    return duplicateSchema.parse({
      duplicate: true,
      id: frame.turnId,
      state: frame.state,
      epoch: frame.epoch,
      revision: frame.revision,
    });
  }

  if (
    !parts.usage ||
    !parts.deltaCount ||
    frame.textBytes !== parts.textBytes ||
    frame.deltaCount !== parts.deltaCount ||
    frame.citationCount !== parts.sources.length
  ) {
    invalid();
  }

  const reply = chatReplySchema.parse({
    ...contextBinding(context),
    kind: 'hypothesis',
    text: parts.text,
    sources: parts.sources,
  });
  const value = {
    ...contextBinding(context),
    epoch: frame.epoch,
    revision: frame.revision,
    turnId: frame.turnId,
    deliveryMode: frame.deliveryMode,
    reply,
    usage: parts.usage,
  };

  if (serializedBytes(value) > 102400) {
    invalid();
  }

  return chatResultSchema.parse(value);
}

// Frames never reach a renderer. Publication requires clean EOF, whole-reply validation and durable reread.
export function createChatFrameParser(context: ChatContext, mutationId: string) {
  chatUuid.parse(mutationId);
  let tuple: { turnId: string; revision: number } | undefined;
  let seq = 0;
  let terminal: ChatResult | DeliveryFailure | undefined;
  const parts: ReplyParts = {
    usage: undefined,
    sources: [],
    sourcesBytes: 0,
    deltaCount: 0,
    textBytes: 0,
    text: '',
  };

  function parseNextFrame(raw: unknown) {
    if (terminal || seq >= CHAT_DELIVERY.frames) {
      invalid();
    }

    const frame = chatFrameSchema.parse(raw);

    if (
      frame.seq !== seq++ ||
      !sameChatBinding(frame, context) ||
      frame.epoch !== context.epoch ||
      frame.mutationId !== mutationId
    ) {
      invalid();
    }

    if (tuple && (frame.turnId !== tuple.turnId || frame.revision !== tuple.revision)) {
      invalid();
    }

    tuple ??= { turnId: frame.turnId, revision: frame.revision };

    return frame;
  }

  return {
    accept(raw: unknown) {
      const frame = parseNextFrame(raw);

      switch (frame.type) {
        case 'usage':
          if (
            frame.seq !== 0 ||
            frame.revision !== context.revision + 2 ||
            !chatReceiptMatchesProvider(frame.usage, context)
          ) {
            invalid();
          }

          parts.usage = frame.usage;

          return;
        case 'citation':
          return appendCitation(parts, frame, context);
        case 'delta':
          return appendDelta(parts, frame);
        case 'error':
          terminal = deliveryFailure(parts, frame, context);

          return;
        case 'done':
          terminal = deliveryResult(parts, frame, context);

          return;
      }
    },
    finish() {
      if (!terminal) {
        return invalid();
      }

      return terminal;
    },
    failedReceipt() {
      if (!terminal || !('errorCode' in terminal) || !tuple || !parts.usage) {
        return undefined;
      }

      return { turnId: tuple.turnId, costMicros: parts.usage.costMicros };
    },
  };
}
