#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');

const script = path.resolve(__dirname, '../scripts/lecture-cloud-readonly.mjs');

async function loadMod() {
  return import(pathToFileURL(script).href);
}

function run(env, args) {
  return spawnSync(process.execPath, [script, ...(args || [])], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
}

(async () => {
  const mod = await loadMod();

  const payload = mod.assemblePayload(
    [
      { idx: 1, data: '"vehicles":[]}' },
      { idx: 0, data: '{"clients":[{"id":"c1"}],' },
      { idx: 1000000, data: '{"clients":[]}' },
    ],
    2
  );
  assert.deepStrictEqual(payload.clients, [{ id: 'c1' }]);
  assert.deepStrictEqual(payload.vehicles, []);

  assert.throws(() => mod.assemblePayload([{ idx: 0, data: '{"clients":[]}' }], 2), /incomplet/);
  mod.assertGetPath('/rest/v1/v2_store?select=revision');
  assert.throws(() => mod.assertGetPath('/rest/v1/coffre_parts'), /refusé/);

  const missing = run(
    {
      COMMERCEBOX_V2_READER_EMAIL: '',
      COMMERCEBOX_V2_READER_PASSWORD: '',
    },
    ['--summary']
  );
  assert.notStrictEqual(missing.status, 0);
  assert.match(missing.stderr, /Secrets lecteur absents/);
  assert.doesNotMatch(missing.stderr + missing.stdout, /Bearer |access_token|not-a-real-secret/i);

  const noSecretEcho = run(
    {
      COMMERCEBOX_V2_READER_EMAIL: 'reader-test@example.invalid',
      COMMERCEBOX_V2_READER_PASSWORD: 'not-a-real-secret',
      SUPABASE_V2_URL: 'http://127.0.0.1:9',
      SUPABASE_V2_ANON_KEY: 'publishable-test-not-real',
    },
    ['--summary']
  );
  assert.notStrictEqual(noSecretEcho.status, 0);
  assert.doesNotMatch(noSecretEcho.stderr + noSecretEcho.stdout, /not-a-real-secret/);

  console.log('lecture-cloud-readonly-guard: ok');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
