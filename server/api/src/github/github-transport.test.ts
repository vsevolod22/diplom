import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { parseGitHubCommitUrl } from './github-commit-reference.js';
import { fetchGitHubCommitArchive, GitHubScanError } from './github-transport.js';

const sha = 'a'.repeat(40);
const target = parseGitHubCommitUrl(`https://github.com/example/repo/commit/${sha}`)!;
const signal = new AbortController().signal;
const bytes = gzipSync(Buffer.from('synthetic archive bytes'));

test('commit acquisition uses one credential-free request to the fixed anonymous download host', async () => {
  let requests = 0;
  const archive = await fetchGitHubCommitArchive(
    target,
    signal,
    async (gateway, url, headers, cap, timeout, sink) => {
      requests++;
      assert.deepEqual(gateway, { host: 'egress', port: 8080 });
      assert.equal(url.href, `https://codeload.github.com/example/repo/tar.gz/${sha}`);
      assert.deepEqual(Object.keys(headers).sort(), ['accept', 'user-agent']);
      assert.equal(cap, 32 * 1024 ** 2);
      assert.ok(timeout && timeout <= 40_000);
      assert.equal(sink, undefined);

      return { status: 200, headers: {}, body: bytes };
    },
  );
  assert.equal(requests, 1);
  assert.equal(archive, bytes);
});

test('refuses target drift and cancelled starts before calling the egress client', async () => {
  let requests = 0;
  const unexpected = () => {
    requests++;

    return Promise.reject(new Error('Unexpected request'));
  };
  await assert.rejects(
    fetchGitHubCommitArchive({ ...target, owner: 'other' }, signal, unexpected),
    (error: unknown) => error instanceof GitHubScanError && error.code === 'GITHUB_NOT_FOUND',
  );
  await assert.rejects(
    fetchGitHubCommitArchive(target, AbortSignal.abort(), unexpected),
    (error: unknown) => error instanceof GitHubScanError && error.code === 'GITHUB_UNAVAILABLE',
  );
  assert.equal(requests, 0);
});

test('does not follow a redirect or publish upstream diagnostics', async () => {
  let requests = 0;
  await assert.rejects(
    fetchGitHubCommitArchive(target, signal, async () => {
      requests++;

      return {
        status: 302,
        headers: { location: 'https://other.invalid/private' },
        body: Buffer.from('not output'),
      };
    }),
    (error: unknown) => error instanceof GitHubScanError && error.message === 'GITHUB_UNAVAILABLE',
  );
  assert.equal(requests, 1);
});
