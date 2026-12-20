import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { readSubmittedImageTag, rememberSubmittedImageTag } from './submittedImageTag';

const client = new QueryClient();
const repo = 'registry-1.docker.io/library/alpine';
const digest = `sha256:${'a'.repeat(64)}`;
const pinned = `${repo}@${digest}`;
const tag = `${repo}:3.21`;
const scanId = '00000000-0000-4000-8000-000000000001';

afterEach(() => {
  transitionScanSession(null, client);
  sessionStorage.clear();
});

it('matches only the accepted report ID, canonical repository and authenticated owner', () => {
  transitionScanSession('first', client);
  const session = { ...scanSession(), subject: 'first' };
  rememberSubmittedImageTag(session, scanId, tag);
  expect(readSubmittedImageTag('first', scanId, pinned)).toBe(tag);
  expect(readSubmittedImageTag('first', 'another-report', pinned)).toBeUndefined();
  expect(
    readSubmittedImageTag('first', scanId, `registry-1.docker.io/library/nginx@${digest}`),
  ).toBeUndefined();
  expect(readSubmittedImageTag('second', scanId, pinned)).toBeUndefined();
  expect(readSubmittedImageTag('first', scanId, `${repo}:3.20`)).toBeUndefined();
  rememberSubmittedImageTag(session, scanId, `${repo}:latest`);
  expect(readSubmittedImageTag('first', scanId, pinned)).toBe(tag);
  transitionScanSession('second', client);
  expect(readSubmittedImageTag('first', scanId, pinned)).toBeUndefined();
  transitionScanSession('first', client);
  expect(readSubmittedImageTag('first', scanId, pinned)).toBe(tag);
});

it('ignores a digest-only request and a receipt from an obsolete session', () => {
  transitionScanSession('first', client);
  const session = { ...scanSession(), subject: 'first' };
  rememberSubmittedImageTag(session, scanId, pinned);
  expect(readSubmittedImageTag('first', scanId, pinned)).toBeUndefined();
  transitionScanSession('second', client);
  transitionScanSession('first', client);
  rememberSubmittedImageTag(session, scanId, tag);
  expect(readSubmittedImageTag('first', scanId, pinned)).toBeUndefined();
});
