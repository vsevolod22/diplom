// Actual normal adapter algorithm; existing disposable engine/HTTP fixture only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { adapterFixture } from './moduleapi-slot-transition-fixture.mjs';
import { planLifetimeUpgrade } from './public-llm-lifetime-upgrade.mjs';
import { runDeployment } from './deploy-core.mjs';
import { readPublicLlmBinding } from './public-llm-stand.mjs';
import { validateModuleApiVolume } from './public-llm-source-build.mjs';

const FIELD = 'LLM_QUOTA_LIFETIME_USER_COST_MICROS';
test(
  'ordinary v7 adapter publishes exact 5→10 descriptor transition with four stores/JWT retained',
  { timeout: 150000 },
  async (t) => {
    const f = await adapterFixture(t, { publishedVersion: 7, protectedOperations: false });
    // The historical fixture labels every initially external volume as OpenAI.
    // Supply genuine v7 metadata in this NEW case, never relax the real validator.
    const volume = f.volumes.find((v) => v.Name === 'moduleapi-secrets');
    volume.Labels = {
      'org.diplom.moduleapi-secret': 'v1',
      'org.diplom.moduleapi-secret.claim': 'e'.repeat(32),
    };
    validateModuleApiVolume(volume, f.publishedSelection);
    const jwt = fs.readFileSync(join(f.stand, 'scan-jwt'));
    const names = ['openai-deployment.json', 'moduleapi-deployment.json'];
    const before = Object.fromEntries(
      names.map((name) => [name, JSON.parse(fs.readFileSync(join(f.settings, name)))]),
    );
    const next = planLifetimeUpgrade(before);
    // Operator safety/atomic writes are tested separately, not bypassed in production.
    for (const name of names) {
      fs.writeFileSync(join(f.settings, name), JSON.stringify(next[name]), { mode: 0o600 });
    }
    const result = await runDeployment(f.adapter, {
      mode: 'app',
      services: ['web', 'api', 'openai-egress'],
      apply: true,
    });
    assert.equal(result.ok, true, JSON.stringify({ result, diagnostics: f.diagnostics, events: f.events }));
    const published = readPublicLlmBinding(f.root);
    assert.equal(published.version, 7);
    assert.equal(published.environment[FIELD], '10000000');
    assert.deepEqual(published, next['moduleapi-deployment.json']);
    assert.deepEqual(fs.readFileSync(join(f.stand, 'scan-jwt')), jwt);
    f.verifyStores();
    assert.equal(f.locked(), false);
    assert.equal(f.quotaRows.length, 3, 'settled/reserved/UNKNOWN fixtures remain populated');
    for (const name of names) {
      assert.deepEqual(JSON.parse(fs.readFileSync(join(f.settings, name))), next[name]);
    }
  },
);
