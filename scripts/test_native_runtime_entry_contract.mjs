// Source-only fixtures: copy public scripts, never import/execute the adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { captureNativeRuntimeSource } from './native-runtime-authority.mjs';
import { CANDIDATE_ENTRY_SOURCE_CONTRACTS as contracts } from './deploy-reference-custody.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const hash = (value) => createHash('sha256').update(value).digest('hex');
const legacy = contracts[0].paths.slice(0, -1),
  current = contracts[1].paths;
const producerPattern = /\bconst\s+entryProofs\s*=\s*(\[[^\]\r\n]+\])\s*\.map\s*\(/g;
function fixture(t, count = 8, version = count === 6 ? 2 : 4) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'native-entry-contract-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, 'scripts'), { mode: 0o700 });
  for (const name of ['deploy-adapter.mjs', ...current]) {
    fs.copyFileSync(join(ROOT, 'scripts', name), join(root, 'scripts', name));
  }
  const paths = count === 6 ? legacy : contracts.find((c) => c.paths.length === count).paths;
  const adapter = join(root, 'scripts/deploy-adapter.mjs');
  const original = fs.readFileSync(adapter, 'utf8');
  let sites = 0;
  const text = original.replace(producerPattern, () => {
    sites++;

    return 'const entryProofs=' + JSON.stringify(paths) + '.map(';
  });
  assert.equal(sites, 2);
  fs.writeFileSync(adapter, text);
  const records = {
    complete: { version },
    intent: { entrySources: paths.map((name) => hash(fs.readFileSync(join(root, 'scripts', name)))) },
  };
  let captures = 0,
    verifications = 0;
  const capture = () =>
    captureNativeRuntimeSource(root, records, () => {
      captures++;

      return {
        manifest: { files: [{ path: 'src/synthetic.ts', digest: hash('fixture source') }] },
        verify() {
          verifications++;
        },
      };
    });

  return {
    root,
    paths,
    adapter,
    records,
    capture,
    captures: () => captures,
    verifications: () => verifications,
  };
}

for (const [version, count, contractVersion] of [
  [2, 6, 0],
  [3, 7, 1],
  [4, 7, 1],
  [3, 8, 2],
  [4, 8, 2],
]) {
  test(
    'completev' +
      version +
      ' exact producer-' +
      count +
      ' captures version' +
      contractVersion +
      ' without changing legacy receipt bytes',
    (t) => {
      const f = fixture(t, count, version),
        before = JSON.stringify(f.records),
        source = f.capture();
      assert.equal(source.entrySourceVersion, contractVersion);
      assert.equal(source.adapter, hash(fs.readFileSync(f.adapter)));
      assert.deepEqual(source.entries, f.records.intent.entrySources);
      source.verify();
      assert.equal(f.verifications(), 1);
      assert.equal(JSON.stringify(f.records), before);
    },
  );
}
for (const count of [6, 7]) {
  test('actual current8 producer cannot be narrowed to receipt-' + count, (t) => {
    const f = fixture(t);
    f.records.intent.entrySources = f.records.intent.entrySources.slice(0, count);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
for (const [version, count] of [
  [2, 7],
  [2, 8],
  [3, 6],
  [4, 6],
]) {
  test('completion/producer contract mismatch refuses completev' + version + ' count' + count, (t) => {
    const f = fixture(t, count, version);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
    assert.equal(f.captures(), 0);
  });
}
for (const fault of [
  'missing-intent',
  'missing-entries',
  'empty',
  'unknown-count',
  'duplicate',
  'hole',
  'undefined',
  'null',
  'uppercase',
  'nonhex',
  'object-row',
  'extra-property',
  'symbol-property',
]) {
  test('entry metadata refuses ' + fault + ' before build capture', (t) => {
    const f = fixture(t),
      rows = f.records.intent.entrySources;

    if (fault === 'missing-intent') {
      delete f.records.intent;
    }

    if (fault === 'missing-entries') {
      delete f.records.intent.entrySources;
    }

    if (fault === 'empty') {
      rows.length = 0;
    }

    if (fault === 'unknown-count') {
      rows.push(hash('unknown ninth entry'));
    }

    if (fault === 'duplicate') {
      rows[7] = rows[0];
    }

    if (fault === 'hole') {
      delete rows[7];
    }

    if (fault === 'undefined') {
      rows[7] = undefined;
    }

    if (fault === 'null') {
      rows[7] = null;
    }

    if (fault === 'uppercase') {
      rows[7] = 'A'.repeat(64);
    }

    if (fault === 'nonhex') {
      rows[7] = 'g'.repeat(64);
    }

    if (fault === 'object-row') {
      rows[7] = { path: 'unknown.mjs', digest: hash('unknown') };
    }

    if (fault === 'extra-property') {
      rows.unknown = true;
    }

    if (fault === 'symbol-property') {
      rows[Symbol('unknown')] = true;
    }

    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
    assert.equal(f.captures(), 0);
  });
}
for (const fault of [
  'unknown-path',
  'duplicate-path',
  'missing-slot',
  'extra-slot',
  'reordered',
  'prepare-recovery-mismatch',
  'missing-initializer',
  'third-initializer',
  'opaque-initializer',
  'nonliteral-array',
]) {
  test('adapter producer grammar refuses ' + fault + ' with no version fallback', (t) => {
    const f = fixture(t);
    let sites = 0;
    let text = fs.readFileSync(f.adapter, 'utf8').replace(producerPattern, () => {
      const paths = [...current];
      sites++;

      if (fault === 'unknown-path') {
        paths[7] = 'unknown.mjs';
      }

      if (fault === 'duplicate-path') {
        paths[7] = paths[0];
      }

      if (fault === 'missing-slot') {
        paths.pop();
      }

      if (fault === 'extra-slot') {
        paths.push('unknown.mjs');
      }

      if (fault === 'reordered') {
        paths.reverse();
      }

      if (fault === 'prepare-recovery-mismatch' && sites === 2) {
        paths.pop();
      }

      if (fault === 'missing-initializer' && sites === 2) {
        return 'const differentEntries=' + JSON.stringify(paths) + '.map(';
      }

      if (fault === 'opaque-initializer' && sites === 2) {
        return 'const entryProofs=unknownEntries.map(';
      }

      if (fault === 'nonliteral-array') {
        return 'const entryProofs=[...unknownEntries].map(';
      }

      return 'const entryProofs=' + JSON.stringify(paths) + '.map(';
    });
    assert.equal(sites, 2);

    if (fault === 'third-initializer') {
      text +=
        '\nfunction syntheticExtra(){const entryProofs=' +
        JSON.stringify(current) +
        '.map(String);return entryProofs;}\n';
    }

    fs.writeFileSync(f.adapter, text);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
test('legacy producer cannot be widened by a current8 receipt', (t) => {
  const f = fixture(t, 7);
  f.records.intent.entrySources.push(hash('invented retirement slot'));
  assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
});
test('producer adapter bytes stay fenced after capture; no relearning a changed contract', (t) => {
  const f = fixture(t),
    source = f.capture();
  fs.appendFileSync(f.adapter, '\n// changed after capture\n');
  assert.throws(() => source.verify());
});

const legacyDeclaration = 'const entryProofs=' + JSON.stringify(contracts[0].paths) + '.map(String)';
function validSource(text) {
  const tree = ts.createSourceFile(
    'synthetic-adapter.mjs',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  assert.equal(
    tree.parseDiagnostics.length,
    0,
    'attack must reach the lexer, not depend on invalid JS syntax',
  );

  return tree;
}

test('P2 actual8 plus comment decoys cannot select legacy7 fences', (t) => {
  const f = fixture(t),
    text =
      fs.readFileSync(f.adapter, 'utf8').replace(/\bconst\s+entryProofs\s*=/g, 'const entryProofs/**/=') +
      '\n// ' +
      legacyDeclaration +
      '\n// ' +
      legacyDeclaration +
      '\n';
  const tree = validSource(text),
    counts = [];
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'entryProofs') {
      assert.ok(ts.isCallExpression(node.initializer));
      counts.push(node.initializer.expression.expression.elements.length);
    }

    ts.forEachChild(node, visit);
  }

  visit(tree);
  assert.deepEqual(counts, [8, 8]);
  f.records.intent.entrySources = f.records.intent.entrySources.slice(0, 7);
  fs.writeFileSync(f.adapter, text);
  assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
});
for (const kind of [
  'line-comments',
  'block-comments',
  'single-quoted-strings',
  'double-quoted-strings',
  'templates',
  'nested-template',
]) {
  test('P2 ' + kind + ' alone are not producer declarations', (t) => {
    const f = fixture(t, 7);
    let text;

    if (kind === 'line-comments') {
      text = '// ' + legacyDeclaration + '\n// ' + legacyDeclaration + '\n';
    }

    if (kind === 'block-comments') {
      text = '/* ' + legacyDeclaration + ' */\n/* ' + legacyDeclaration + ' */';
    }

    if (kind === 'single-quoted-strings') {
      text = "const a='" + legacyDeclaration + "'; const b='" + legacyDeclaration + "';";
    }

    if (kind === 'double-quoted-strings') {
      text =
        'const a=' +
        JSON.stringify(legacyDeclaration.replaceAll('"', "'")) +
        '; const b=' +
        JSON.stringify(legacyDeclaration.replaceAll('"', "'")) +
        ';';
    }

    if (kind === 'templates') {
      text = 'const a=`' + legacyDeclaration + '`; const b=`' + legacyDeclaration + '`;';
    }

    if (kind === 'nested-template') {
      text = 'const a=`outer ${(() => `' + legacyDeclaration + '`)()}`; const b=`' + legacyDeclaration + '`;';
    }

    validSource(text);
    fs.writeFileSync(f.adapter, text);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
for (const kind of ['line-comment', 'block-comment', 'string', 'template', 'regexp', 'template-expression']) {
  test('actual8 with ' + kind + ' target decoy refuses rather than learning another contract', (t) => {
    const f = fixture(t);
    let extra;

    if (kind === 'line-comment') {
      extra = '\n// ' + legacyDeclaration + '\n';
    }

    if (kind === 'block-comment') {
      extra = '\n/* ' + legacyDeclaration + ' */\n';
    }

    if (kind === 'string') {
      extra = "\nconst decoy='" + legacyDeclaration + "';\n";
    }

    if (kind === 'template') {
      extra = '\nconst decoy=`' + legacyDeclaration + '`;\n';
    }

    if (kind === 'regexp') {
      extra = '\nconst decoy=/const entryProofs=/;\n';
    }

    if (kind === 'template-expression') {
      extra = '\nconst decoy=`${(() => { ' + legacyDeclaration + '; return 0; })()}`;\n';
    }

    const text = fs.readFileSync(f.adapter, 'utf8') + extra;
    validSource(text);
    fs.writeFileSync(f.adapter, text);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
for (const replacement of [
  'const en\\u0074ryProofs=',
  'const \\u0065ntryProofs=',
  'const entryProof\\u0073=',
  'const en\\u{74}ryProofs=',
]) {
  test('escaped producer identifier refuses ' + replacement, (t) => {
    const f = fixture(t),
      text =
        fs.readFileSync(f.adapter, 'utf8').replace(/\bconst entryProofs=/g, replacement) +
        '\n// ' +
        legacyDeclaration +
        '\n// ' +
        legacyDeclaration +
        '\n';
    validSource(text);
    f.records.intent.entrySources = f.records.intent.entrySources.slice(0, 7);
    fs.writeFileSync(f.adapter, text);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
test('escaped path literals refuse even if their decoded value is a known entry', (t) => {
  const f = fixture(t),
    text = fs.readFileSync(f.adapter, 'utf8').replaceAll('"deploy.mjs"', '"depl\\u006fy.mjs"');
  validSource(text);
  fs.writeFileSync(f.adapter, text);
  assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
});
test('ordinary inter-token comments and opaque regex/string/nested-template content retain current8', (t) => {
  const f = fixture(t),
    text =
      fs
        .readFileSync(f.adapter, 'utf8')
        .replace(/\bconst entryProofs=/g, 'const/**/entryProofs/* ordinary separator */=') +
      '\nconst harmless=/[\\/\'"{}]/g; const ratio=6/2; const slash="//"; const nested=`outer ${(() => `inner ${1}`)()}`; if(true) /[{}]/.test("{}"); const propertyWords={default:6,extends:8}; const propertyRatios=[propertyWords.default/2,propertyWords.extends/2];\n';
  validSource(text);
  fs.writeFileSync(f.adapter, text);
  const source = f.capture();
  assert.equal(source.entrySourceVersion, 2);
  assert.equal(source.entries.length, 8);
  source.verify();
});
for (const [kind, fragment] of [
  ['return-regexp', 'function marker(){return /entryProofs/;}'],
  ['export-default-regexp', 'export default /entryProofs/;'],
  ['class-extends-regexp', 'class Marker extends /entryProofs/ {}'],
  ['control-regexp', 'if(true) /entryProofs/.test("");'],
  ['for-await-regexp', 'async function marker(){for await (const item of []) /entryProofs/.test(item);}'],
  ['break-ASI', 'function marker(){outer:while(true){break outer\n/entryProofs/.test("");}}'],
  ['continue-ASI', 'function marker(){outer:while(true){continue outer\n/entryProofs/.test("");}}'],
  ['template-regexp', 'const marker=`${ /entryProofs/.source }`;'],
]) {
  test('target regexp decoy cannot become code tokens: ' + kind, (t) => {
    const f = fixture(t),
      text = fs.readFileSync(f.adapter, 'utf8') + '\n' + fragment;
    validSource(text);
    fs.writeFileSync(f.adapter, text);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
for (const binding of [
  'const {entryProofs}=unknown;',
  'const other=0,{entryProofs}=unknown;',
  'for(const {entryProofs} of []){}',
  'let entryProofs=[];',
  'const other=0,entryProofs=[];',
]) {
  test('unsupported extra target binding refuses ' + binding, (t) => {
    const f = fixture(t),
      text = fs.readFileSync(f.adapter, 'utf8') + '\nfunction marker(){' + binding + '}\n';
    validSource(text);
    fs.writeFileSync(f.adapter, text);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
for (const suffix of [
  '/* unterminated',
  'const bad="unterminated',
  'const bad=`unterminated',
  'const bad=/unterminated',
]) {
  test('unterminated opaque token refuses ' + suffix, (t) => {
    const f = fixture(t);
    fs.appendFileSync(f.adapter, '\n' + suffix);
    assert.throws(f.capture, /RUNTIME_BUILD_SOURCE_MISMATCH/);
  });
}
