import assert from 'node:assert/strict';
import type { AuthStore } from '../../auth/auth.store.js';
import type { BrowserRequest } from '../browser-identity.js';
import type { HistoryService } from '../history.service.js';

export function fixtureChatPolicy(service: HistoryService, request: BrowserRequest, scanId: string) {
  const result = service.context(request, scanId);
  result.write(() => {});
  const { policyVersion, requiresSavedConsent } = result.value as {
    policyVersion: string;
    requiresSavedConsent?: true;
  };
  assert.equal(requiresSavedConsent, true);
  assert.match(policyVersion, /^[a-f0-9]{64}$/);

  return policyVersion;
}

export function setFixtureChatGrant(auth: AuthStore, token: string, policyVersion: string | null) {
  const session = auth.sessionForToken(token);
  assert.ok(session);
  const current = auth.getChatConsent(session);
  const saved = auth.putChatConsent(session, { ...current, policyVersion });
  assert.ok(saved.revision);
  assert.match(saved.revision, /^[a-f0-9]{32}$/);

  return saved.revision;
}

export function fixtureChatGrant(auth: AuthStore, token: string, policyVersion: string) {
  return {
    accepted: true as const,
    policyVersion,
    grantRevision: setFixtureChatGrant(auth, token, policyVersion),
  };
}
