import { scanSession, scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

// Keep unsent questions only in the current tab's memory, across report navigation.
const drafts = new Map<string, string>();
subscribeScanSession(() => drafts.clear());

export function chatDraftKey(status: ScanStatus, scope?: string) {
  if (!scope || !scanSession().subject) {
    return null;
  }

  return JSON.stringify([scanSessionKey(), status.scanId, status.digest, status.platform, scope]);
}

export function readChatDraft(key: string | null) {
  return key ? (drafts.get(key) ?? '') : '';
}

export function saveChatDraft(key: string | null, question: string) {
  if (!key) {
    return;
  }

  drafts.delete(key);

  if (!question.trim()) {
    return;
  }

  drafts.set(key, question);

  if (drafts.size > 20) {
    drafts.delete(drafts.keys().next().value!);
  }
}
