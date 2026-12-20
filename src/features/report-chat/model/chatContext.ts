import { sameChatBinding, type ChatContext, type ChatReadiness } from '@/shared/api/scans/llmChatContract';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';

export function needsContextReadiness(publicReport: boolean, context: ChatContext) {
  return publicReport || context.requiresSavedConsent === true || isPaidDisclosure(context.disclosure);
}

export function readinessMatchesContext(ready: ChatReadiness, context: ChatContext) {
  if (!sameChatBinding(ready, context)) {
    return false;
  }

  if (ready.setupAction === 'operator-server-environment-configuration') {
    if (!context.enabled) {
      return true;
    } // Disabled contexts deliberately disclose no provider policy.

    return (
      isPaidDisclosure(context.disclosure) &&
      ready.provider.name === context.disclosure.provider &&
      ready.provider.model === context.disclosure.model
    );
  }

  if (!context.enabled) {
    return ready.provider.status === 'unverified-profile';
  }

  return (
    context.disclosure?.provider === 'OpenRouter' &&
    'model' in ready.provider &&
    ready.provider.model === context.disclosure.model &&
    ready.provider.endpoint === context.disclosure.providers[0]
  );
}

export const policyFence = (v: ChatContext) =>
  JSON.stringify({
    scanId: v.scanId,
    digest: v.digest,
    platform: v.platform,
    reportVersion: v.reportVersion,
    policyVersion: v.policyVersion,
    requiresSavedConsent: v.requiresSavedConsent,
    disclosure: v.disclosure,
    enabled: v.enabled,
    findingCount: v.findingCount,
    findingCounts: v.findingCounts,
    identifierCounts: v.identifierCounts,
    coverage: v.coverage,
  });

export function invalidatesChatSnapshot(previous: ChatContext, next: ChatContext) {
  return (
    policyFence(next) !== policyFence(previous) ||
    next.epoch !== previous.epoch ||
    next.revision < previous.revision
  );
}
