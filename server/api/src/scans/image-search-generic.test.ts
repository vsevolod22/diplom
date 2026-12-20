import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import type { AuthStore } from '../auth/auth.store.js';
import { dockerHubSearch, hubSearchUrl, isHubSearchRepository } from '../oci/gateway-transport.js';
import type { BrowserRequest } from '../llm/browser-identity.js';
import { BrowserScansController } from './browser-scans.controller.js';
import {
  ImageSearchSessions,
  normalizeImageSuggestions,
  parseImageSearch,
  searchImages,
  searchPolicy,
} from './image-search.js';
import { PublicImageScansService } from './public-image-scans.service.js';
import type { ScansService } from './scans.service.js';
import type { HubSearchResponse } from '../oci/gateway-transport.js';
import type { ImageSearchPage } from './image-search.js';

const status = (expected: number) => (error: unknown) =>
  error instanceof HttpException && error.getStatus() === expected;
const hostileRepositories: unknown[] = [
  undefined,
  null,
  [],
  {},
  '',
  'nginx',
  'Library/nginx',
  'library/NGINX',
  ' library/nginx',
  'library/nginx ',
  '../nginx',
  'library/../nginx',
  'library//nginx',
  'library/nginx/extra',
  '/library/nginx',
  'library/nginx/',
  'https://hub.docker.com/library/nginx',
  'hub.docker.com/library/nginx',
  'user:pass@hub.docker.com/nginx',
  'user@host/nginx',
  '127.0.0.1:8080/nginx',
  'library/nginx?x=y',
  'library/nginx#x',
  'library%2fnginx',
  'library/%2e%2e',
  'library\\nginx',
  'library/nginx\n',
  `${'a'.repeat(129)}/b`,
  `a/${'b'.repeat(129)}`,
  `${'a'.repeat(128)}/${'b'.repeat(127)}`,
];

test('generic parser validates exact lower-case bounded repository and required case-sensitive filter before egress', async () => {
  for (const repository of hostileRepositories.filter((value) => value !== undefined)) {
    let calls = 0;
    assert.equal(isHubSearchRepository(repository), false);
    await assert.rejects(
      new ImageSearchSessions(async () => {
        calls++;

        return { results: [], count: 0, next: null };
      }).search('alice', '', 'gen', undefined, repository),
      status(400),
    );
    assert.equal(calls, 0);
  }
  for (const query of [
    undefined,
    null,
    [],
    {},
    ' ',
    'a/b',
    'a:b',
    'a@b',
    'a?b',
    'a#b',
    'a%2fb',
    'a\nb',
    'a'.repeat(65),
  ]) {
    await assert.rejects(
      searchImages(
        query,
        async () => {
          assert.fail('invalid filter reached egress');
        },
        'library/nginx',
      ),
      status(400),
    );
  }
  for (const repository of ['library/nginx', 'my-team/app.v2', `${'a'.repeat(128)}/${'b'.repeat(126)}`]) {
    assert.equal(isHubSearchRepository(repository), true);
    for (const query of ['', 'R', 'RC_1.2-AMD64', 'a'.repeat(64)]) {
      const result = await searchImages(
        query,
        async (kind, term, page, repo) => {
          assert.deepEqual([kind, term, page, repo], ['tags', query, 1, repository]);

          return { results: [] };
        },
        repository,
      );
      assert.deepEqual(result, []);
    }
  }
});

test('legacy routing keeps repository normalization but preserves Alpine and numeric tag case', async () => {
  assert.deepEqual(parseImageSearch(' NGINX '), { query: 'nginx', alpineTag: null });
  for (const [raw, tag] of [
    ['ALPINE:3.20RC', '3.20RC'],
    ['Library/Alpine EdgeRC', 'EdgeRC'],
    ['3.20RC', '3.20RC'],
  ]) {
    assert.equal(parseImageSearch(raw).alpineTag, tag);
    await searchImages(raw, async (kind, query, page, repository) => {
      assert.deepEqual([kind, query, page, repository], ['tags', tag, 1, undefined]);

      return { results: [] };
    });
  }
  await assert.rejects(
    searchImages('', async () => {
      assert.fail('empty legacy query reached egress');
    }),
    status(400),
  );
});

test('a repository name starting with a digit searches repositories, not Alpine tags', async () => {
  const sessions = new ImageSearchSessions(async (kind, query) => {
    assert.deepEqual([kind, query], ['repositories', '3proxy']);

    return { count: 1, next: null, results: [{ repo_name: 'acme/3proxy' }] };
  });
  const page = await sessions.search('alice', '3Proxy', 'gen');
  assert.equal(page.items[0]?.reference, 'registry-1.docker.io/acme/3proxy:latest');
});

test('generic normalization preserves tag case, deduplicates exact references and confirms only actual tags', () => {
  const items = normalizeImageSuggestions(
    {
      results: [
        { name: 'RC' },
        { name: 'rc' },
        { name: 'RC' },
        { name: '_build' },
        { name: 'a'.repeat(128) },
        { name: 'a'.repeat(129) },
        { name: '../bad' },
        { name: 'x/y' },
        { name: '-bad' },
        { name: '' },
        { name: 1 },
        { repo_name: 'other/app' },
      ],
    },
    true,
    'example/app',
  );
  assert.deepEqual(
    items.map((item) => item.reference),
    ['RC', 'rc', '_build', 'a'.repeat(128)].map((tag) => `registry-1.docker.io/example/app:${tag}`),
  );
  assert.ok(items.every((item) => item.tagConfirmed && item.kind === 'tag' && !item.scannable));
  const repos = normalizeImageSuggestions({ results: [{ repo_name: 'example/app' }] }, false);
  assert.equal(repos[0].tagConfirmed, false);
  assert.equal(repos[0].reference, 'registry-1.docker.io/example/app:latest');
  assert.throws(() => normalizeImageSuggestions({ results: [] }, true, '../app'));
});

test('repository normalization preserves canonical names through the existing segment and total bounds', () => {
  const names = [
    'nginx',
    'a'.repeat(128),
    `a/${'b'.repeat(118)}`,
    `a/${'b'.repeat(119)}`,
    `${'a'.repeat(61)}/${'b'.repeat(61)}`,
    `${'a'.repeat(128)}/${'b'.repeat(125)}`,
    `${'a'.repeat(128)}/${'b'.repeat(126)}`,
  ];
  const repositories = names.map((name) => (name.includes('/') ? name : `library/${name}`));
  assert.equal(repositories.at(-1)!.length, 255);
  assert.ok(repositories.every(isHubSearchRepository));
  const items = normalizeImageSuggestions(
    { results: [...names, names[4]].map((repo_name) => ({ repo_name })) },
    false,
  );
  assert.deepEqual(
    items.map((item) => item.reference),
    repositories.map((repository) => `registry-1.docker.io/${repository}:latest`),
  );
  assert.deepEqual(
    items.map((item) => item.label),
    names,
  );
  assert.ok(
    items.every(
      (item) =>
        item.kind === 'repository' &&
        !item.tagConfirmed &&
        !item.scannable &&
        item.eligibility === 'unsupported',
    ),
  );
});

test('repository normalization rejects over-bound and noncanonical upstream names without trimming or URL interpretation', () => {
  const invalid: unknown[] = [
    undefined,
    null,
    1,
    {},
    '',
    'NGINX',
    'Library/app',
    'owner/App',
    ' nginx',
    'nginx ',
    '../app',
    'owner/../app',
    'owner//app',
    'owner/app/extra',
    '/owner/app',
    'owner/app/',
    'https://hub.docker.com/owner/app',
    'user:pass@host/app',
    'localhost:5000/app',
    '127.0.0.1:8080/app',
    'owner/app:Tag',
    'owner/app@sha256:' + 'a'.repeat(64),
    'owner/app?x=y',
    'owner/app#fragment',
    'owner%2fapp',
    'owner\\app',
    'owner/app\n',
    'owner/\u0000app',
    'owner/\u0001app',
    'a'.repeat(129),
    `${'a'.repeat(129)}/b`,
    `a/${'b'.repeat(129)}`,
    `${'a'.repeat(128)}/${'b'.repeat(127)}`,
  ];
  for (const repo_name of invalid) {
    assert.deepEqual(
      normalizeImageSuggestions({ results: [{ repo_name }] }, false),
      [],
      `accepted ${JSON.stringify(repo_name)}`,
    );
  }
});

test('repository discovery retains a long candidate and threads its exact canonical name into fixed-host tags', async () => {
  const repository = `${'a'.repeat(128)}/${'b'.repeat(126)}`;
  let calls = 0;
  const sessions = new ImageSearchSessions(async (kind, query, page, selectedRepository) => {
    calls++;

    if (kind === 'repositories') {
      assert.deepEqual([query, page, selectedRepository], ['widget', 1, undefined]);

      return {
        results: [{ repo_name: repository }, { repo_name: `${'a'.repeat(129)}/b` }],
        count: 2,
        next: null,
      };
    }

    assert.deepEqual([query, page, selectedRepository], ['ReleaseCandidate', 1, repository]);
    const url = hubSearchUrl(kind, query, page!, selectedRepository);
    assert.equal(url.origin, 'https://hub.docker.com');
    assert.equal(url.pathname, `/v2/repositories/${repository}/tags/`);
    assert.equal(url.searchParams.get('name'), 'ReleaseCandidate');

    return { results: [{ name: 'ReleaseCandidate' }], count: 1, next: null };
  });
  const found = await sessions.search('alice', 'widget', 'repos');
  assert.equal(calls, 1);
  assert.equal(found.loaded, 1);
  assert.deepEqual(
    found.items.map((item) => item.reference),
    [`registry-1.docker.io/${repository}:latest`],
  );
  assert.equal(found.items[0].tagConfirmed, false);
  const tags = await sessions.search('alice', 'ReleaseCandidate', 'tags', undefined, repository);
  assert.equal(calls, 2);
  assert.deepEqual(
    tags.items.map((item) => item.reference),
    [`registry-1.docker.io/${repository}:ReleaseCandidate`],
  );
  assert.equal(tags.items[0].tagConfirmed, true);
  assert.equal(tags.items[0].scannable, false);
  assert.deepEqual(tags.policy, searchPolicy);
});

test('generic cursors scope repository, query case, subject and generation; cached replays spend request budget only', async () => {
  let calls = 0;
  const sessions = new ImageSearchSessions(async (kind, query, page = 1, repository) => {
    calls++;
    assert.deepEqual([kind, query, repository], ['tags', 'RC', 'example/app']);

    return {
      results: [{ name: `RC${page}` }],
      count: 24,
      next: page === 1 ? hubSearchUrl(kind, query, 2, repository).href : null,
    };
  });
  const first = await sessions.search('alice', 'RC', 'gen', undefined, 'example/app');
  for (const [subject, query, generation, repository] of [
    ['bob', 'RC', 'gen', 'example/app'],
    ['alice', 'rc', 'gen', 'example/app'],
    ['alice', 'RC', 'other', 'example/app'],
    ['alice', 'RC', 'gen', 'example/other'],
    ['alice', 'RC', 'gen', undefined],
  ]) {
    await assert.rejects(
      sessions.search(subject!, query, generation, first.nextCursor, repository),
      status(410),
    );
  }
  assert.equal(calls, 1);
  const second = await sessions.search('alice', 'RC', 'gen', first.nextCursor, 'example/app');
  assert.deepEqual(second.policy, searchPolicy);
  assert.equal(second.loaded, 2);
  assert.equal(second.pages, 2);
  assert.equal(second.state, 'terminal');
  // Alice spent 1 initial + 4 rejected scopes + 1 continuation = 6 requests.
  for (let i = 0; i < 24; i++) {
    assert.deepEqual(await sessions.search('alice', 'RC', 'gen', first.nextCursor, 'example/app'), second);
  }
  await assert.rejects(sessions.search('alice', 'RC', 'gen', first.nextCursor, 'example/app'), status(429));
  assert.equal(calls, 2);
});

test('generic empty-filter paging retains five-page/60-candidate envelope and cached final page', async () => {
  let calls = 0;
  const sessions = new ImageSearchSessions(async (kind, query, page = 1, repository) => {
    calls++;
    assert.equal(query, '');
    assert.equal(repository, 'library/node');

    return {
      results: Array.from({ length: 12 }, (_, i) => ({ name: `RC${page}-${i}` })),
      count: 100,
      next: hubSearchUrl(kind, query, page + 1, repository).href,
    };
  });
  let result = await sessions.search('alice', '', 'gen', undefined, 'library/node');
  let lastCursor = result.nextCursor;
  for (let page = 2; page <= 5; page++) {
    lastCursor = result.nextCursor;
    result = await sessions.search('alice', '', 'gen', lastCursor, 'library/node');
  }
  assert.equal(result.loaded, 60);
  assert.equal(result.pages, 5);
  assert.equal(result.state, 'quota-exhausted');
  assert.equal(result.nextCursor, null);
  assert.deepEqual(result.policy, searchPolicy);
  assert.deepEqual(await sessions.search('alice', '', 'gen', lastCursor, 'library/node'), result);
  assert.equal(calls, 5);
});

test('legacy Alpine cursors preserve suffix case while normalizing family prefix', async () => {
  let calls = 0;
  const sessions = new ImageSearchSessions(async (kind, query, page = 1, repository) => {
    calls++;
    assert.equal(query, '3.20RC');
    assert.equal(repository, undefined);

    return { results: [], count: 24, next: page === 1 ? hubSearchUrl(kind, query, 2).href : null };
  });
  const first = await sessions.search('alice', 'ALPINE:3.20RC', 'gen');
  await assert.rejects(sessions.search('alice', 'alpine:3.20rc', 'gen', first.nextCursor), status(410));
  await sessions.search('alice', 'alpine:3.20RC', 'gen', first.nextCursor);
  assert.equal(calls, 2);
});

test('generic continuation cannot switch repository, case, endpoint or add duplicate parameters', async () => {
  const valid = hubSearchUrl('tags', 'RC', 2, 'example/app');
  for (const mutate of [
    (url: URL) => {
      url.pathname = '/v2/repositories/example/other/tags/';
    },
    (url: URL) => {
      url.pathname = '/v2/search/repositories/';
    },
    (url: URL) => {
      url.searchParams.set('name', 'rc');
    },
    (url: URL) => {
      url.searchParams.append('name', 'RC');
    },
    (url: URL) => {
      url.hostname = 'evil.example';
    },
    (url: URL) => {
      url.username = 'user';
    },
  ]) {
    const next = new URL(valid);
    mutate(next);
    let calls = 0;
    await assert.rejects(
      new ImageSearchSessions(async () => {
        calls++;

        return { results: [], count: 24, next: next.href };
      }).search('alice', 'RC', 'gen', undefined, 'example/app'),
      status(503),
    );
    assert.equal(calls, 1);
  }
});

test('generic transport keeps fixed Hub destination, bounded request and fourth-argument injection', async () => {
  for (const query of ['', 'RC_1']) {
    let calls = 0;
    const result = await dockerHubSearch(
      'tags',
      query,
      2,
      async (gateway, url, headers, bytes, deadline) => {
        calls++;
        assert.deepEqual(gateway, { host: 'egress', port: 8080 });
        assert.equal(url.origin, 'https://hub.docker.com');
        assert.equal(url.pathname, '/v2/repositories/example/app/tags/');
        assert.deepEqual(
          [...url.searchParams],
          [
            ['page_size', '12'],
            ['name', query],
            ['page', '2'],
          ],
        );
        assert.deepEqual(headers, { accept: 'application/json' });
        assert.equal(bytes, 128_000);
        assert.equal(deadline, 5000);

        return {
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: Buffer.from('{"results":[],"count":0,"next":null}'),
        };
      },
      'example/app',
    );
    assert.equal(calls, 1);
    assert.deepEqual(result.results, []);
  }
  for (const repository of hostileRepositories.filter(
    (value): value is string => typeof value === 'string',
  )) {
    await assert.rejects(
      dockerHubSearch(
        'tags',
        '',
        1,
        async () => {
          assert.fail('invalid repository reached transport');
        },
        repository,
      ),
    );
  }
  for (const page of [0, 7, 1.5, NaN]) {
    assert.throws(() => hubSearchUrl('tags', '', page, 'example/app'));
  }
  for (const response of [
    { status: 302, headers: { location: 'https://evil.example' }, body: Buffer.alloc(0) },
    { status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from('{}') },
    { status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.alloc(128_001) },
  ]) {
    let calls = 0;
    await assert.rejects(
      dockerHubSearch(
        'tags',
        '',
        1,
        async () => {
          calls++;

          return response;
        },
        'example/app',
      ),
    );
    assert.equal(calls, 1);
  }
});

test('browser generic discovery authenticates before egress and threads explicit empty query without granting launch', async () => {
  const keys = ['SCAN_BROWSER_ALLOWED_USER_IDS', 'SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS'];
  const previous = keys.map((key) => process.env[key]);
  process.env.SCAN_BROWSER_ALLOWED_USER_IDS = 'alice';
  delete process.env.SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS;
  let revoked = false;
  let calls = 0;
  const store = {
    userForToken: (token: string) =>
      !revoked && token === 'a'.repeat(43)
        ? { id: 'alice' }
        : token === 'b'.repeat(43)
          ? { id: 'bob' }
          : null,
  } as unknown as AuthStore;
  const service = {
    imageSuggestion: (item: Parameters<PublicImageScansService['imageSuggestion']>[0]) =>
      PublicImageScansService.prototype.imageSuggestion.call(publicService, item),
  } as unknown as ScansService;
  const publicService = Object.create(PublicImageScansService.prototype) as PublicImageScansService;
  const controller = new BrowserScansController(store, service);
  Object.defineProperty(controller, 'imageSearch', {
    value: new ImageSearchSessions(
      async (kind, query, page, repository) => {
        calls++;
        assert.deepEqual([kind, query, page, repository], ['tags', '', 1, 'example/app']);

        return { results: [{ name: 'RC' }], count: 1, next: null };
      },
      undefined,
      (item) => service.imageSuggestion(item),
    ),
  });
  const req = (token?: string, extra = {}): BrowserRequest => ({
    headers: { ...(token ? { cookie: `demo_session=${token.repeat(43)}` } : {}), ...extra },
    socket: {},
  });
  try {
    for (const [request, expected] of [
      [req(), 401],
      [req('b'), 403],
      [req('a', { authorization: 'Bearer forged' }), 403],
      [req('a', { 'sec-fetch-site': 'cross-site' }), 403],
    ] as const) {
      assert.throws(
        () => controller.searchImages(request, '', 'gen', undefined, 'example/app'),
        status(expected),
      );
    }
    assert.equal(calls, 0);
    const result = await controller.searchImages(req('a'), '', 'gen', undefined, 'example/app');
    assert.equal(calls, 1);
    assert.equal(result.items[0].reference, 'registry-1.docker.io/example/app:RC');
    assert.equal(result.items[0].tagConfirmed, true);
    assert.equal(result.items[0].eligibility, 'public-hub-profile');
    assert.equal(result.items[0].scannable, false);
    assert.ok(result.items[0].allowedCheckSets?.length);
    await assert.rejects(
      controller.searchImages(req('a'), undefined, 'gen', undefined, 'example/app'),
      status(400),
    );
    revoked = true;
    assert.throws(() => controller.searchImages(req('a'), '', 'gen', undefined, 'example/app'), status(401));
    assert.equal(calls, 1);
  } finally {
    keys.forEach((key, i) => {
      if (previous[i] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[i];
      }
    });
  }
});

test('discovery page metadata characterization preserves observable results and side-effect order', async (t) => {
  const observations: unknown[] = [];
  const modes: {
    name: string;
    raw: string;
    kind: 'tags' | 'repositories';
    term: string;
    repository?: string;
  }[] = [
    { name: 'repositories', raw: ' NGINX ', kind: 'repositories', term: 'nginx' },
    { name: 'tags', raw: 'RC', kind: 'tags', term: 'RC', repository: 'example/app' },
    { name: 'empty tag filter', raw: '', kind: 'tags', term: '', repository: 'example/app' },
    { name: 'legacy tag case', raw: 'ALPINE:3.20RC', kind: 'tags', term: '3.20RC' },
  ];
  const snapshot = (page: ImageSearchPage) => {
    if (page.nextCursor !== null) {
      assert.match(page.nextCursor, /^[a-f0-9]{48}$/);
    }

    return { ...page, nextCursor: page.nextCursor === null ? null : '<opaque>' };
  };
  const failure = async (operation: Promise<unknown>, code: number, errorCode: string) => {
    const errors: unknown[] = [];
    await assert.rejects(operation, (error) => {
      assert.ok(error instanceof HttpException);
      const observed = { status: error.getStatus(), body: error.getResponse() };
      assert.deepEqual(observed, { status: code, body: { errorCode } });
      errors.push(observed);

      return true;
    });

    return errors[0];
  };
  const result = (kind: 'tags' | 'repositories', page = 1) =>
    kind === 'tags'
      ? { name: page === 1 ? 'RC' : 'rc' }
      : { repo_name: page === 1 ? 'nginx' : 'example/app' };

  for (const mode of modes) {
    const expected = hubSearchUrl(mode.kind, mode.term, 2, mode.repository);
    const reordered = new URL(expected);
    reordered.search = new URLSearchParams([...expected.searchParams].reverse()).toString();
    const variants = [
      expected.href,
      reordered.href,
      expected.href.replace('https://hub.docker.com/', 'https://hub.docker.com:443/'),
      expected.href.replace('page_size=', '%70age_size='),
    ];
    for (const [variant, next] of variants.entries()) {
      await t.test(`${mode.name}: valid continuation ${variant}`, async () => {
        const calls: unknown[] = [],
          mapped: string[] = [];
        const sessions = new ImageSearchSessions(
          async (kind, term, page = 1, repository) => {
            calls.push([kind, term, page, repository ?? null]);

            return { results: [result(kind, page)], count: 2, next: page === 1 ? next : null };
          },
          undefined,
          (item) => {
            mapped.push(item.reference);

            return item;
          },
        );
        const first = await sessions.search('alice', mode.raw, 'gen', undefined, mode.repository);
        assert.equal(first.state, 'more-available');
        assert.equal(first.loaded, 1);
        assert.equal(first.pages, 1);
        const second = await sessions.search('alice', mode.raw, 'gen', first.nextCursor, mode.repository);
        assert.equal(second.state, 'terminal');
        assert.equal(second.loaded, 2);
        assert.equal(second.pages, 2);
        assert.deepEqual(second.policy, searchPolicy);
        const expectedReferences =
          mode.kind === 'tags'
            ? ['RC', 'rc'].map((tag) => `registry-1.docker.io/${mode.repository ?? 'library/alpine'}:${tag}`)
            : ['registry-1.docker.io/library/nginx:latest', 'registry-1.docker.io/example/app:latest'];
        assert.deepEqual(
          [...first.items, ...second.items].map((item) => item.reference),
          expectedReferences,
        );
        assert.deepEqual(mapped, expectedReferences);
        assert.deepEqual(
          calls,
          [1, 2].map((page) => [mode.kind, mode.term, page, mode.repository ?? null]),
        );
        observations.push({
          case: [mode.name, 'valid', variant],
          pages: [snapshot(first), snapshot(second)],
          calls,
          mapped,
        });
      });
    }
  }

  const malformed: { name: string; count?: unknown; next?: unknown }[] = [
    { name: 'missing count', next: null },
    { name: 'null count', count: null, next: null },
    { name: 'string count', count: '0', next: null },
    { name: 'negative count', count: -1, next: null },
    { name: 'fractional count', count: 0.5, next: null },
    { name: 'NaN count', count: NaN, next: null },
    { name: 'infinite count', count: Infinity, next: null },
    { name: 'missing next', count: 0 },
    { name: 'numeric next', count: 0, next: 2 },
    { name: 'false next', count: 0, next: false },
    { name: 'malformed next', count: 0, next: 'not a URL' },
    { name: 'relative next', count: 0, next: '/v2/search/repositories/?page=2' },
  ];
  const mutations: { name: string; apply: (url: URL, kind: 'tags' | 'repositories') => void }[] = [
    {
      name: 'host',
      apply: (url) => {
        url.hostname = 'hub.docker.com.evil.example';
      },
    },
    {
      name: 'scheme',
      apply: (url) => {
        url.protocol = 'http:';
      },
    },
    {
      name: 'port',
      apply: (url) => {
        url.port = '444';
      },
    },
    {
      name: 'path',
      apply: (url) => {
        url.pathname = '/v2/repositories/example/other/tags/';
      },
    },
    {
      name: 'username',
      apply: (url) => {
        url.username = 'user';
      },
    },
    {
      name: 'password',
      apply: (url) => {
        url.password = 'password';
      },
    },
    {
      name: 'fragment',
      apply: (url) => {
        url.hash = 'private-fragment';
      },
    },
    {
      name: 'query case',
      apply: (url, kind) => {
        url.searchParams.set(kind === 'tags' ? 'name' : 'query', kind === 'tags' ? 'rc' : 'NGINX');
      },
    },
    {
      name: 'page',
      apply: (url) => {
        url.searchParams.set('page', '3');
      },
    },
    {
      name: 'page size',
      apply: (url) => {
        url.searchParams.set('page_size', '13');
      },
    },
    {
      name: 'extra key',
      apply: (url) => {
        url.searchParams.set('extra', 'private');
      },
    },
    {
      name: 'duplicate same value',
      apply: (url) => {
        url.searchParams.append('page', '2');
      },
    },
    {
      name: 'duplicate different value',
      apply: (url) => {
        url.searchParams.append('page', '3');
      },
    },
    {
      name: 'encoded duplicate key',
      apply: (url) => {
        url.search += '&%70age=2';
      },
    },
    {
      name: 'same-length key substitution',
      apply: (url, kind) => {
        url.searchParams.delete(kind === 'tags' ? 'name' : 'query');
        url.searchParams.append('page', '2');
      },
    },
  ];
  for (const mode of modes.slice(0, 2)) {
    const invalidPages = [
      ...malformed.map(({ name, ...metadata }) => ({ name, page: { results: [], ...metadata } })),
      ...mutations.map(({ name, apply }) => {
        const next = hubSearchUrl(mode.kind, mode.term, 2, mode.repository);
        apply(next, mode.kind);

        return { name, page: { results: [result(mode.kind)], count: 1, next: next.href } };
      }),
    ];
    for (const invalid of invalidPages) {
      await t.test(`${mode.name}: rejects ${invalid.name}`, async () => {
        let calls = 0,
          mapped = 0;
        const sessions = new ImageSearchSessions(
          async () => {
            calls++;

            return invalid.page as unknown as HubSearchResponse;
          },
          undefined,
          (item) => {
            mapped++;

            return item;
          },
        );
        const error = await failure(
          sessions.search('alice', mode.raw, 'gen', undefined, mode.repository),
          503,
          'IMAGE_SEARCH_UNAVAILABLE',
        );
        assert.equal(calls, 1);
        assert.equal(mapped, 0);
        observations.push({ case: [mode.name, invalid.name], error, calls, mapped });
      });
    }

    await t.test(
      `${mode.name}: failed second page retires cursor and releases every admission slot`,
      async () => {
        const calls: unknown[] = [],
          mapped: string[] = [],
          releases: (() => void)[] = [];
        let hold = false;
        const sessions = new ImageSearchSessions(
          async (kind, term, page = 1, repository) => {
            calls.push([kind, term, page, repository ?? null]);

            if (hold) {
              await new Promise<void>((resolve) => {
                releases.push(resolve);
              });
            }

            const next = hubSearchUrl(kind, term, page + 1, repository);

            if (calls.length === 2) {
              next.hostname = 'evil.example';
            }

            return { results: [result(kind)], count: 1, next: hold ? null : next.href };
          },
          undefined,
          (item) => {
            mapped.push(item.reference);

            return item;
          },
        );
        const first = await sessions.search('alice', mode.raw, 'gen', undefined, mode.repository);
        const rejected = await failure(
          sessions.search('alice', mode.raw, 'gen', first.nextCursor, mode.repository),
          503,
          'IMAGE_SEARCH_UNAVAILABLE',
        );
        const expired = await failure(
          sessions.search('alice', mode.raw, 'gen', first.nextCursor, mode.repository),
          410,
          'IMAGE_SEARCH_EXPIRED',
        );
        assert.equal(calls.length, 2);
        assert.equal(mapped.length, 1);
        hold = true;
        const pending = Array.from({ length: 8 }, (_, i) =>
          sessions.search(`owner${i}`, mode.raw, 'fresh', undefined, mode.repository),
        );
        const settled = Promise.allSettled(pending);
        let capacity: unknown;
        try {
          assert.equal(releases.length, 8);
          assert.equal(calls.length, 10);
          capacity = await failure(
            sessions.search('overflow', mode.raw, 'fresh', undefined, mode.repository),
            429,
            'IMAGE_SEARCH_BUSY',
          );
          assert.equal(calls.length, 10);
        } finally {
          for (const release of releases) {
            release();
          }
        }
        const completed = await settled;
        assert.ok(completed.every((item) => item.status === 'fulfilled' && item.value.state === 'terminal'));
        hold = false;
        const restarted = await sessions.search('alice', mode.raw, 'restart', undefined, mode.repository);
        assert.equal(restarted.pages, 1);
        assert.equal(calls.length, 11);
        assert.equal(mapped.length, 10);
        observations.push({
          case: [mode.name, 'retirement/release'],
          first: snapshot(first),
          rejected,
          expired,
          capacity,
          releasedPages: completed.map((item) => (item.status === 'fulfilled' ? snapshot(item.value) : null)),
          restarted: snapshot(restarted),
          calls,
          mapped,
        });
      },
    );

    await t.test(
      `${mode.name}: null, empty and duplicate pages preserve terminal/cache/mapping order`,
      async () => {
        const calls: unknown[] = [],
          mapped: string[] = [];
        const sessions = new ImageSearchSessions(
          async (kind, term, page = 1, repository) => {
            calls.push([kind, term, page, repository ?? null]);

            return {
              results: page === 3 ? [] : [result(kind)],
              count: Number.MAX_SAFE_INTEGER + 1,
              next: page === 3 ? null : hubSearchUrl(kind, term, page + 1, repository).href,
            };
          },
          undefined,
          (item) => {
            mapped.push(item.reference);

            return item;
          },
        );
        const first = await sessions.search('alice', mode.raw, 'gen', undefined, mode.repository);
        const second = await sessions.search('alice', mode.raw, 'gen', first.nextCursor, mode.repository);
        assert.deepEqual(second.items, []);
        assert.equal(second.state, 'more-available');
        assert.equal(second.loaded, 1);
        const third = await sessions.search('alice', mode.raw, 'gen', second.nextCursor, mode.repository);
        assert.deepEqual(third.items, []);
        assert.equal(third.state, 'terminal');
        assert.equal(third.loaded, 1);
        assert.deepEqual(
          await sessions.search('alice', mode.raw, 'gen', second.nextCursor, mode.repository),
          third,
        );
        assert.equal(calls.length, 3);
        assert.equal(mapped.length, 2);
        observations.push({
          case: [mode.name, 'null/duplicates/cache'],
          pages: [first, second, third].map(snapshot),
          calls,
          mapped,
        });
      },
    );
  }

  for (const stage of ['byte limit', 'invalid count', 'valid null'] as const) {
    await t.test(`metadata read order: ${stage}`, async () => {
      const reads: string[] = [];
      const response = Object.defineProperties(
        {},
        {
          bytes: {
            get() {
              reads.push('bytes');

              return stage === 'byte limit' ? 128_001 : 100;
            },
          },
          count: {
            get() {
              reads.push('count');

              return stage === 'invalid count' ? -1 : 1;
            },
          },
          next: {
            get() {
              reads.push('next');

              return null;
            },
          },
          results: {
            get() {
              reads.push('results');

              return [{ repo_name: 'nginx' }];
            },
          },
        },
      ) as HubSearchResponse;
      const sessions = new ImageSearchSessions(
        async () => {
          reads.push('fetch');

          return response;
        },
        undefined,
        (item) => {
          reads.push('map');

          return item;
        },
      );
      const outcome =
        stage === 'valid null'
          ? snapshot(await sessions.search('alice', 'nginx', 'gen'))
          : await failure(sessions.search('alice', 'nginx', 'gen'), 503, 'IMAGE_SEARCH_UNAVAILABLE');
      assert.deepEqual(
        reads,
        stage === 'byte limit'
          ? ['fetch', 'bytes']
          : stage === 'invalid count'
            ? ['fetch', 'bytes', 'count', 'count']
            : [
                'fetch',
                'bytes',
                'count',
                'count',
                'next',
                'next',
                'results',
                'results',
                'results',
                'map',
                'next',
              ],
      );
      observations.push({ case: ['read order', stage], outcome, reads });
    });
  }

  await t.test('malformed metadata spends the existing subject request allowance', async () => {
    let calls = 0;
    const sessions = new ImageSearchSessions(async () => {
      calls++;

      return { results: [], count: -1, next: null };
    });
    for (let attempt = 0; attempt < 30; attempt++) {
      await failure(sessions.search('alice', 'nginx', 'gen'), 503, 'IMAGE_SEARCH_UNAVAILABLE');
    }
    const limited = await failure(sessions.search('alice', 'nginx', 'gen'), 429, 'IMAGE_SEARCH_RATE_LIMITED');
    assert.equal(calls, 30);
    observations.push({ case: ['failed metadata rate debit'], limited, calls });
  });
  t.diagnostic(`DISCOVERY_CHARACTERIZATION ${JSON.stringify(observations)}`);
});
