import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isDecentTokenExpired, saveDecentCloudPrefs } from '../skin/js/decent-cloud.js';

const app = readFileSync(new URL('../skin/js/app.js', import.meta.url), 'utf8');
const code = app.slice(app.indexOf('function clearDecentSession'), app.indexOf('async function triggerDecentShotUpload'));
const rotated = { token: 'new', refreshToken: 'next', expiresAt: Date.now() + 3600000 };

function harness(refresh, ttl = 60000) {
  let stored = { token: 'old', refreshToken: 'once', expiresAt: Date.now() + ttl };
  const ctx = {
    ui: { decentCloud: { ...stored } }, refreshDecentSession: refresh,
    loadDecentCloudPrefs: () => ({ ...stored }),
    saveDecentCloudPrefs: prefs => { stored = { ...prefs }; return true; },
    stored: () => stored, isDecentTokenExpired,
    setTimeout: (_, ms) => { ctx.delay = ms; }, clearTimeout() {},
    render() {}, showToast() {}, tr: (_, en) => en,
  };
  vm.runInNewContext(code, ctx);
  return ctx;
}

test('account and upload share a rotation and see persisted credentials', async () => {
  let calls = 0;
  const ctx = harness(async key => { assert.equal(key, 'once'); calls++; return rotated; });
  const run = () => ctx.withDecentToken(ctx.ui.decentCloud, token => {
    assert.equal(ctx.stored().refreshToken, 'next');
    assert.equal(token, 'new');
  });
  await Promise.all([run(), run()]);
  assert.equal(calls, 1);
  assert.ok(ctx.delay > 3290000 && ctx.delay <= 3300000);
  assert.equal(JSON.stringify({ a: 'next', b: 'new', refresh_token: 'other' }, ctx.omitWorkspaceCredentials), '{}');
});

test('late rotation cannot restore a logged out session', async () => {
  let finish;
  const ctx = harness(() => new Promise(resolve => { finish = resolve; }));
  const pending = ctx.ensureDecentToken(ctx.ui.decentCloud);
  ctx.clearDecentSession();
  finish(rotated);
  await assert.rejects(pending);
  assert.equal(ctx.stored().token, '');
  assert.equal(ctx.stored().refreshToken, '');
});

test('401 retries just once then requires authorization', async () => {
  const ctx = harness(async () => rotated, 3600000);
  const tokens = [];
  await assert.rejects(ctx.withDecentToken(ctx.ui.decentCloud, token => {
    tokens.push(token);
    throw { status: 401 };
  }));
  assert.deepEqual(tokens, ['old', 'new']);
  assert.equal(ctx.stored().token, '');
});

test('transient failures back off, permanent failures clear credentials', async () => {
  for (const permanent of [true, false]) {
    let calls = 0;
    const ctx = harness(async () => { calls++; throw { permanent }; }, -1);
    const session = ctx.ui.decentCloud;
    await assert.rejects(ctx.ensureDecentToken(session));
    await assert.rejects(ctx.ensureDecentToken(session));
    assert.equal(calls, 1);
    assert.equal(ctx.stored().refreshToken, permanent ? '' : 'once');
    if (!permanent) assert.equal(ctx.delay, 5000);
  }
});

test('failed grant writes stop rotation and reject stale storage even when removal fails', async () => {
  let rotations = 0;
  const ctx = harness(async () => { rotations++; return rotated; });
  ctx.saveDecentCloudPrefs = () => false;
  ctx.CLOUD_STORAGE_KEY = 'cloud';
  let removed = false;
  ctx.localStorage = { removeItem() { removed = true; throw new Error('blocked'); } };
  await assert.rejects(ctx.ensureDecentToken(ctx.ui.decentCloud), /storage failed/);
  assert.equal(removed, true);
  assert.equal(ctx.ui.decentCloud.token, '');
  assert.match(ctx.ui.decentCloudError, /browser storage/);
  assert.equal(ctx.currentDecentSession(ctx.ui.decentCloud), false);
  ctx.resumeDecentSession();
  assert.equal(rotations, 1);
  assert.equal(ctx.delay, undefined);
  ctx.ui.decentCloud = { ...rotated };
  assert.equal(ctx.persistDecentGrant(), false);
  assert.equal(ctx.ui.decentCloud.refreshToken, '');
});

test('saveDecentCloudPrefs reports browser write failures', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const storage = { setItem() {} };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    assert.equal(saveDecentCloudPrefs(rotated), true);
    storage.setItem = () => { throw new Error('quota'); };
    assert.equal(saveDecentCloudPrefs(rotated), false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});
