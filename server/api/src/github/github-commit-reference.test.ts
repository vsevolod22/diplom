import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGitHubCommitUrl } from './github-commit-reference.js';

const commitSha = '0123456789abcdef0123456789abcdef01234567';
const url = `https://github.com/octo-org/widget_tools.v2/commit/${commitSha}`;
const reference = { owner: 'octo-org', repository: 'widget_tools.v2', commitSha, url };

test('parses a canonical GitHub commit URL', () => {
  assert.deepEqual(parseGitHubCommitUrl(url), reference);
});

test('normalizes equivalent ASCII name and SHA case', () => {
  const mixedCaseUrl = `https://github.com/Octo-Org/Widget_Tools.V2/commit/${commitSha.toUpperCase()}`;
  assert.deepEqual(parseGitHubCommitUrl(mixedCaseUrl), reference);
});

test('accepts valid names at their length boundaries and dot-prefixed repositories', () => {
  for (const [owner, repository] of [
    ['a', 'b'],
    ['a'.repeat(39), 'b'.repeat(100)],
    ['octo-org', '.github'],
  ]) {
    const url = `https://github.com/${owner}/${repository}/commit/${commitSha}`;
    assert.deepEqual(parseGitHubCommitUrl(url), { owner, repository, commitSha, url });
  }
});

test('rejects non-string input without coercion', () => {
  for (const input of [undefined, null, 123, [url], { toString: () => url }]) {
    assert.equal(parseGitHubCommitUrl(input), null);
  }
});

test('requires the literal HTTPS GitHub origin without a port or credentials', () => {
  for (const origin of [
    'http://github.com',
    'HTTPS://github.com',
    'https://GitHub.com',
    '//github.com',
    'https://www.github.com',
    'https://github.com.example.test',
    'https://github.com.',
    'https://%67ithub.com',
    'https://github.com:443',
    'https://@github.com',
    'https://user:password@github.com',
    'https://github.com@example.test',
  ]) {
    const input = `${origin}/octo-org/widget_tools.v2/commit/${commitSha}`;
    assert.equal(parseGitHubCommitUrl(input), null, origin);
  }
});

test('rejects URL encodings, aliases, redirect links, and suffixes', () => {
  for (const input of [
    ` ${url}`,
    `${url}\n`,
    `${url}/`,
    `${url}/files`,
    `${url}.patch`,
    `${url}?`,
    `${url}?tab=files`,
    `${url}#`,
    `${url}#diff`,
    `https://github.com/redirect?target=${encodeURIComponent(url)}`,
    url.replace('github.com', 'git\thub.com'),
    url.replace('github.com/', 'github.com\\'),
    url.replace('/octo-org/', '/other/../octo-org/'),
    url.replace('/octo-org/', '/%6fcto-org/'),
    url.replace('/octo-org/', '/octo-org%2f'),
    url.replace('/commit/', '/%63ommit/'),
    url.replace('/commit/', '/Commit/'),
    url.replace('/commit/', '/tree/'),
  ]) {
    assert.equal(parseGitHubCommitUrl(input), null, JSON.stringify(input));
  }
});

test('rejects invalid owner or repository names', () => {
  for (const owner of ['', '-org', 'org-', 'octo--org', 'octo_org', 'octö', 'a'.repeat(40)]) {
    assert.equal(parseGitHubCommitUrl(`https://github.com/${owner}/repo/commit/${commitSha}`), null, owner);
  }
  for (const repository of ['', '.', '..', 'repo.GiT', 'repo+name', 'repö', 'b'.repeat(101)]) {
    assert.equal(
      parseGitHubCommitUrl(`https://github.com/octo-org/${repository}/commit/${commitSha}`),
      null,
      repository,
    );
  }
});

test('requires exactly 40 hexadecimal digits for the commit SHA', () => {
  for (const ref of [
    'main',
    commitSha.slice(0, 7),
    commitSha.slice(1),
    `${commitSha}0`,
    `g${commitSha.slice(1)}`,
  ]) {
    assert.equal(parseGitHubCommitUrl(`https://github.com/octo-org/repo/commit/${ref}`), null, ref);
  }
});
