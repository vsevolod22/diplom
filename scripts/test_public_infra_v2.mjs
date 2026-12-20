import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROJECT, STATE } from './public-image-stand.mjs';
import { preflightCveCapacity, preflightCurrentCveCapacity } from './public-cve-bridge-capacity.mjs';
import { createPublicCveBridge } from './public-cve-bridge.mjs';

function fixture(t, count, backups = 0) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'infra-capacity-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = join(root, STATE);
  fs.mkdirSync(state, { mode: 0o700 });
  for (const [parent, prefix, size] of [
    ['llm-deployments', 'deploy-', count],
    ['cve-backups', 'refresh-', backups],
  ]) {
    fs.mkdirSync(join(state, parent), { mode: 0o700 });
    for (let i = 0; i < size; i++) {
      const path = join(state, parent, prefix + i.toString(16).padStart(32, '0'));
      fs.mkdirSync(path, { mode: 0o700 });
      fs.writeFileSync(
        join(path, 'complete.json'),
        JSON.stringify({ version: 1, project: PROJECT, preserved: true }),
        { mode: 0o600 },
      );
    }
  }
  let verified = 0;

  return {
    root,
    state,
    lock: {
      verify() {
        verified++;
      },
    },
    verified: () => verified,
  };
}

const space = (bytes) => () => ({ bavail: bytes, bsize: 1 });
for (const [current, n, accepted] of [
  [false, 15, true],
  [false, 16, false],
  [false, 17, false],
  [true, 15, true],
  [true, 16, true],
  [true, 31, true],
  [true, 32, false],
  [true, 33, false],
]) {
  test(`CVE ${current ? 'current32' : 'historical16'} active ${n} accepted=${accepted}`, (t) => {
    const f = fixture(t, n),
      options = { statfs: space(4 * 1024 ** 3), ...(current ? { activeLimit: 32 } : { llm: true }) };
    const invoke = () =>
      (current ? preflightCurrentCveCapacity : preflightCveCapacity)(f.root, f.lock, options);

    if (accepted) {
      invoke().verify();
    } else {
      assert.throws(invoke);
    }

    assert.ok(f.verified() > 0);
    assert.equal(fs.readdirSync(join(f.state, 'llm-deployments')).length, n);
    assert.equal(fs.readdirSync(join(f.state, 'cve-backups')).length, 0);
  });
}
test('CVE current bridge selects 32 only for v6 and revalidates retained catalog on later fence', (t) => {
  const f = fixture(t, 16),
    bridge = createPublicCveBridge({ statfs: space(4 * 1024 ** 3) });
  let captures = 0,
    verifies = 0;
  const runtime = {
    selection: { version: 6 },
    llm: {
      capturePublicLlmRetentions(root) {
        assert.equal(root, f.root);
        captures++;

        return {
          verify() {
            verifies++;
          },
        };
      },
    },
  };
  const reservation = bridge.preflightPreservation({ ...f, runtime });
  assert.equal(captures, 1);
  reservation.verify();
  assert.equal(verifies, 1);
  assert.throws(() =>
    bridge.preflightPreservation({ ...f, runtime: { ...runtime, selection: { version: 5 } } }),
  );
  assert.equal(captures, 1, 'historical limit rejects before retention capture');
  const path = join(f.state, 'llm-deployments', 'deploy-' + '0'.repeat(32), 'complete.json');
  fs.writeFileSync(path, '{"version":1,"project":"foreign","preserved":true}');
  assert.throws(() => reservation.verify());
});
test('CVE current explicit policy, backup and exact disk thresholds stay fail-closed', (t) => {
  const f = fixture(t, 0, 3);
  for (const activeLimit of [undefined, 16, 31, 33, '32']) {
    assert.throws(() =>
      preflightCurrentCveCapacity(f.root, f.lock, { statfs: space(4 * 1024 ** 3), activeLimit }),
    );
  }
  let available = 4 * 1024 ** 3;
  const reservation = preflightCurrentCveCapacity(f.root, f.lock, {
    activeLimit: 32,
    statfs: () => ({ bavail: available, bsize: 1 }),
  });
  reservation.verify();
  available--;
  assert.throws(() => reservation.verify());
  assert.throws(() =>
    preflightCurrentCveCapacity(f.root, f.lock, { activeLimit: 32, statfs: space(available) }),
  );
  const full = fixture(t, 0, 4);
  assert.throws(() =>
    preflightCurrentCveCapacity(full.root, full.lock, { activeLimit: 32, statfs: space(8 * 1024 ** 3) }),
  );
});
test('CVE capacity reservation rejects directory replacement and added generation without pruning', (t) => {
  for (const mutation of ['replace', 'add']) {
    const f = fixture(t, 1),
      p = join(f.state, 'llm-deployments');
    const reservation = preflightCurrentCveCapacity(f.root, f.lock, {
      activeLimit: 32,
      statfs: space(4 * 1024 ** 3),
    });

    if (mutation === 'replace') {
      fs.renameSync(p, p + '-retained');
      fs.mkdirSync(p, { mode: 0o700 });
    } else {
      fs.mkdirSync(join(p, 'deploy-' + 'f'.repeat(32)), { mode: 0o700 });
    }

    assert.throws(() => reservation.verify());
    assert.ok(fs.existsSync(p));
  }
});

// Parse nested contexts instead of counting repeated strings: any add_header in a
// child suppresses nginx 1.27 inheritance for ALL headers in that child.
function parseNginx(text) {
  const tokens = text
    .match(/#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|[^\s{};]+/g)
    .filter((t) => !t.startsWith('#'));
  const root = { head: [], directives: [], children: [] },
    stack = [root];
  let statement = [];
  for (const token of tokens) {
    if (token === '{') {
      const child = { head: statement, directives: [], children: [] };
      stack.at(-1).children.push(child);
      stack.push(child);
      statement = [];
    } else if (token === '}') {
      assert.equal(statement.length, 0);
      assert.ok(stack.length > 1);
      stack.pop();
    } else if (token === ';') {
      stack.at(-1).directives.push(statement);
      statement = [];
    } else {
      statement.push(token);
    }
  }
  assert.equal(stack.length, 1);
  assert.equal(statement.length, 0);

  return root;
}

const headers = new Map([
  ['X-Content-Type-Options', '"nosniff"'],
  ['Referrer-Policy', '"no-referrer"'],
  ['Permissions-Policy', '"camera=(), microphone=(), geolocation=()"'],
  ['Content-Security-Policy', '"frame-ancestors \'none\'"'],
]);
function validateHeaders(text) {
  let locations = 0,
    shadowed = 0;
  const visit = (block, inherited = []) => {
    const own = block.directives.filter((d) => d[0] === 'add_header');
    const effective = own.length ? own : inherited;

    if (block.head[0] === 'location' || own.length) {
      if (block.head[0] === 'location') {
        locations++;
      }

      if (own.some((d) => d[1] === 'Cache-Control')) {
        shadowed++;
      }

      for (const [name, value] of headers) {
        const found = effective.filter((d) => d[1] === name);
        assert.equal(found.length, 1, `${block.head.join(' ')}: ${name}`);
        assert.deepEqual(found[0], ['add_header', name, value, 'always']);
      }
    }

    block.children.forEach((child) => visit(child, effective));
  };
  visit(parseNginx(text));

  return { locations, shadowed };
}

test('A3 nginx exact auth routes enforce method/body/encoding/query/log and response-header boundaries', () => {
  const source = fs.readFileSync(
    new URL('../server/deploy/public-stand.nginx.conf', import.meta.url),
    'utf8',
  );
  const tree = parseNginx(source),
    blocks = [];
  const walk = (block) => {
    blocks.push(block);
    block.children.forEach(walk);
  };
  walk(tree);
  const expected = new Map([
    ['register', ['!= POST', '3k']],
    ['login', ['!= POST', '3k']],
    ['logout', ['!= POST', '1k']],
    ['ai-usage', ['!= GET', '1k']],
    ['me', ['!= GET', '1k']],
    ['report-preferences', ['!~ ^(GET|PUT)$', '1k']],
    ['chat-consent', ['!~ ^(GET|PUT)$', '1k']],
    ['change-password', ['!= POST', '2k']],
    ['revoke-all', ['!= POST', '2k']],
    ['password-reset/request', ['!= POST', '2k']],
    ['password-reset/confirm', ['!= POST', '2k']],
    ['password-reset/status', ['!= GET', '1k']],
  ]);
  const exact = blocks.filter(
    (b) => b.head[0] === 'location' && b.head[1] === '=' && b.head[2]?.startsWith('/api/v1/auth/'),
  );
  assert.equal(exact.length, expected.size);
  for (const [route, [methodRule, cap]] of expected) {
    const matches = exact.filter((b) => b.head[2] === '/api/v1/auth/' + route);
    assert.equal(matches.length, 1);
    const block = matches[0];
    for (const [condition, status] of [
      [`($request_method ${methodRule})`, '405'],
      ['($http_transfer_encoding != "")', '400'],
      ['($http_content_encoding != "")', '400'],
      ['($http_expect != "")', '400'],
      ['($args != "")', '400'],
    ]) {
      const guard = block.children.find(
        (c) => c.head[0] === 'if' && c.head.slice(1).join(' ').replace(/\s+\)/g, ')') === condition,
      );
      assert.ok(guard, `${route}: missing ${condition}`);
      assert.deepEqual(guard.directives, [['return', status]]);
    }
    for (const directive of [
      ['client_max_body_size', cap],
      ['client_body_buffer_size', cap],
      ['client_body_timeout', '5s'],
      ['access_log', 'off'],
      ['proxy_request_buffering', 'on'],
      ['proxy_connect_timeout', '2s'],
      ['proxy_read_timeout', '15s'],
      ['proxy_send_timeout', '5s'],
      ['send_timeout', '5s'],
      ['proxy_pass', 'http://$api_upstream'],
      ['add_header', 'Cache-Control', '"no-store"', 'always'],
    ]) {
      assert.ok(
        block.directives.some((d) => JSON.stringify(d) === JSON.stringify(directive)),
        `${route}: ${directive.join(' ')}`,
      );
    }
  }
  const fallback = blocks.filter(
    (b) => JSON.stringify(b.head) === JSON.stringify(['location', '^~', '/api/v1/auth/']),
  );
  assert.equal(fallback.length, 1);
  assert.deepEqual(fallback[0].directives, [['return', '404']]);
  validateHeaders(source);
});

test('LOCAL nginx grants larger envelopes only to the exact credential and password replacement routes', () => {
  const source = fs.readFileSync(new URL('../server/deploy/stand.nginx.conf', import.meta.url), 'utf8');
  const http = parseNginx(source).children.find((block) => block.head[0] === 'http');
  const server = http?.children.find((block) => block.head[0] === 'server');
  const auth = server?.children.find((block) => block.head.join(' ') === 'location ^~ /api/v1/auth/');
  assert.ok(auth);
  assert.deepEqual(
    auth.directives.find(([name]) => name === 'client_max_body_size'),
    ['client_max_body_size', '1k'],
  );
  const expected = [
    ['register', '3k'],
    ['login', '3k'],
    ['change-password', '2k'],
    ['password-reset/confirm', '2k'],
  ];
  assert.equal(auth.children.length, expected.length);
  for (const [route, cap] of expected) {
    const location = auth.children.find(
      (block) => block.head.join(' ') === `location = /api/v1/auth/${route}`,
    );
    assert.ok(location, route);
    const { directives } = location;
    assert.deepEqual(
      directives.find(([name]) => name === 'client_max_body_size'),
      ['client_max_body_size', cap],
      route,
    );
    assert.deepEqual(
      directives.find(([name]) => name === 'proxy_pass'),
      ['proxy_pass', 'http://$api_upstream'],
      route,
    );
  }
});

test('nginx every location including cache-header shadowing inherits all four always security headers', () => {
  const source = fs.readFileSync(
    new URL('../server/deploy/public-stand.nginx.conf', import.meta.url),
    'utf8',
  );
  const result = validateHeaders(source);
  assert.ok(result.locations >= 20);
  assert.ok(result.shadowed >= 15);
  // Mutation controls ensure inherited server headers cannot mask omissions.
  for (const [name, value] of headers) {
    const directive = `add_header ${name} ${value} always;`;
    const first = source.indexOf(directive),
      second = source.indexOf(directive, first + 1);
    assert.ok(second > first);
    assert.throws(() => validateHeaders(source.slice(0, second) + source.slice(second + directive.length)));
    assert.throws(() => validateHeaders(source.replaceAll(directive, directive.replace(' always;', ';'))));
  }
});
