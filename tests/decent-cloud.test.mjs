import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  OAUTH, refreshDecentSession, loadDecentCloudPrefs, saveDecentCloudPrefs,
  OAuthError,
  createPkcePair,
  waitForOAuthCallback,
  buildAuthorizeUrl,
  exchangeOAuthCode,
  decentOAuthLogin,
  decentCheckAccount,
  decentLogout,
  buildShotRecordPayload,
  uploadShotToDecent,
} from '../skin/js/decent-cloud.js';

const rand = (n) => new Uint8Array(webcrypto.getRandomValues(new Uint8Array(n)));

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('createPkcePair follows RFC 7636: S256 challenge = base64url(sha256(verifier)) without padding', async () => {
  const { verifier, challenge } = await createPkcePair(rand);
  assert.match(verifier, /^[A-Za-z0-9\-._~]{43,128}$/);
  assert.doesNotMatch(challenge, /[=+/]/);
  const digest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const expected = Buffer.from(digest).toString('base64url');
  assert.equal(challenge, expected);
});

test('buildAuthorizeUrl carries client_id, redirect_uri, state and the S256 challenge', () => {
  const url = new URL(buildAuthorizeUrl({ state: 'st4te', challenge: 'ch4llenge' }));
  assert.equal(url.origin + url.pathname, 'https://decentespresso.com/support/oauth2/authorize');
  assert.equal(url.searchParams.get('client_id'), 'cremaflow');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://ajkwok322.github.io/CremaFlow/callback.html');
  assert.equal(url.searchParams.get('state'), 'st4te');
  assert.equal(url.searchParams.get('code_challenge'), 'ch4llenge');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
});

test('exchangeOAuthCode posts the PKCE exchange and returns the access token', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse({ ok: true, access_token: 'tok_oauth', token_type: 'bearer' });
  };
  const token = await exchangeOAuthCode('one-time', 'verifier-xyz', OAUTH, mockFetch);
  assert.equal(token, 'tok_oauth');
  assert.equal(calls[0].url, 'https://decentespresso.com/support/oauth2/token');
  assert.equal(calls[0].opts.method, 'POST');
  assert.match(calls[0].opts.headers['Content-Type'], /application\/x-www-form-urlencoded/);
  const body = new URLSearchParams(calls[0].opts.body);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'one-time');
  assert.equal(body.get('code_verifier'), 'verifier-xyz');
  assert.equal(body.get('redirect_uri'), OAUTH.redirectUri);
  assert.equal(body.get('client_id'), 'cremaflow');
});

test('exchangeOAuthCode surfaces invalid_grant', async () => {
  await assert.rejects(
    () => exchangeOAuthCode('used', 'v', OAUTH, async () => jsonResponse({ error: 'invalid_grant' }, 400)),
    (err) => err instanceof OAuthError && err.code === 'invalid_grant',
  );
});

test('decentOAuthLogin opens the authorize popup, accepts the matching callback and returns session credentials', async () => {
  const seen = {};
  let popup;
  globalThis.window = {
    addEventListener: (type, fn) => (seen.handler = fn),
    removeEventListener: () => (seen.removed = true),
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const origin = 'https://decentespresso.com';
  const mockFetch = async (url, opts) => {
    if (url === OAUTH.tokenUrl) return jsonResponse({ ok: true, access_token: 'tok_abc123', refresh_token: 'refresh_1' });
    if (url.endsWith('/account')) {
      assert.equal(opts.headers.Authorization, 'Bearer tok_abc123');
      return jsonResponse({ account_id: 'acc_1', email: 'barista@example.com', name: 'AJ' });
    }
    if (url.includes('token_revoke')) return jsonResponse({ ok: true });
    throw new Error(`Unexpected URL: ${url}`);
  };
  const pending = decentOAuthLogin({
    openPopup: (url) => {
      seen.initial = url;
      popup = {
        closed: false, postMessage() {}, close() { this.closed = true; },
        location: { replace(url) {
          seen.url = url;
          const data = { 'cremaflow-oauth': 'callback', code: 'code-123', state: new URL(url).searchParams.get('state') };
          seen.handler({ origin: 'https://evil.example', source: popup, data: { ...data, error: 'denied' } });
          seen.handler({ origin: OAUTH.callbackOrigin, source: {}, data: { ...data, error: 'denied' } });
          seen.handler({ origin: OAUTH.callbackOrigin, source: popup, data });
        } },
      };
      return popup;
    },
    fetchImpl: mockFetch,
    rand,
  });
  assert.equal(seen.initial, 'about:blank');
  const result = await pending;
  assert.equal(result.token, 'tok_abc123');
  assert.equal(result.refreshToken, 'refresh_1');
  assert.equal(result.email, 'barista@example.com');
  assert.equal(result.name, 'AJ');
  const auth = new URL(seen.url);
  assert.equal(auth.searchParams.get('client_id'), 'cremaflow');
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(popup.closed, true);
  assert.equal(seen.removed, true);
  assert.equal('password' in result, false);
  delete globalThis.window;
});

function fakeWindow() {
  const w = { handler: null, timers: [] };
  globalThis.window = {
    addEventListener: (t, fn) => (w.handler = fn),
    removeEventListener: () => (w.removed = true),
    setInterval: (fn) => (w.timers.push(fn), w.timers.length),
    clearInterval: () => {},
    setTimeout: (fn, ms) => (w.timers.push(fn), w.timers.length),
    clearTimeout: () => {},
  };
  return w;
}

test('waitForOAuthCallback rejects a closed popup, a mismatched state and a blocked popup', async () => {
  fakeWindow();
  const popup = { closed: false, postMessage() {}, close() { this.closed = true; } };
  const p = waitForOAuthCallback(() => popup, 'expected', { timeoutMs: 5000 });
  popup.closed = true;
  await assert.rejects(p, (err) => err.code === 'CANCELLED');

  const w = fakeWindow();
  const q = waitForOAuthCallback(() => popup, 'expected', { timeoutMs: 5000 });
  w.handler({ origin: 'https://evil.example', data: { code: 'c', state: 'expected' } });
  w.handler({ origin: OAUTH.callbackOrigin, source: popup, data: { 'cremaflow-oauth': 'callback', error: 'denied', state: 'other' } });
  await assert.rejects(q, (err) => err.code === 'STATE_MISMATCH');
  assert.equal(w.removed, true);

  fakeWindow();
  await assert.rejects(
    () => decentOAuthLogin({ openPopup: () => null, rand, fetchImpl: async () => { throw new Error('must not fetch'); } }),
    (err) => err.code === 'POPUP_BLOCKED',
  );
  delete globalThis.window;
});

test('decentCheckAccount and decentLogout send Authorization Bearer header', async () => {
  const seen = [];
  const mockFetch = async (url, opts) => {
    seen.push({ url, method: opts.method, auth: opts.headers.Authorization });
    return jsonResponse({ account_id: '42', email: 'u@decent.test', name: 'Tester' });
  };

  const acct = await decentCheckAccount('tok_xyz', mockFetch);
  assert.equal(acct.accountId, '42');
  assert.equal(acct.email, 'u@decent.test');

  await decentLogout('tok_xyz', mockFetch);
  assert.equal(seen[1].url, 'https://decentespresso.com/support/api/logout');
  assert.equal(seen[1].method, 'POST');
  assert.equal(seen[1].auth, 'Bearer tok_xyz');
  assert.equal(seen[2].url, 'https://decentespresso.com/support/dcamp/api?action=token_revoke');
  assert.equal(seen[2].auth, 'Bearer tok_xyz');
});

test('buildShotRecordPayload prefers native Decaid ShotRecord and preserves notes/serial', () => {
  const nativeRaw = {
    id: 'shot-native-1',
    timestamp: '2026-12-17T10:00:00Z',
    machine: { name: 'DE1PRO' },
    annotations: { espressoNotes: 'old' },
    measurements: [{ elapsed: 1.0 }],
  };
  const payload = buildShotRecordPayload(
    { id: 'shot-native-1', note: 'sweet plum finish' },
    { serialNumber: 'SN-9988', rawDecaidShot: nativeRaw },
  );
  assert.equal(payload.id, 'shot-native-1');
  assert.equal(payload.annotations.espressoNotes, 'sweet plum finish');
  assert.equal(payload.machine.serialNumber, 'SN-9988');
  assert.notEqual(payload, nativeRaw);
});

test('buildShotRecordPayload synthesizes compliant ShotRecord when rawDecaidShot is absent', () => {
  const shot = {
    id: 'demo-shot-9',
    createdAt: Date.UTC(2026, 11, 17, 8, 30, 0),
    profileTitle: { zh: '经典意式', en: 'Classic Lever' },
    dose: 18.5,
    yield: 37.2,
    targetYield: 37,
    temp: 93,
    beanZh: '埃塞古吉花魁',
    note: 'floral & juicy',
    samples: [
      { t: 0.5, pressure: 2.1, flow: 4.0, temp: 92.8, weight: 0.0, cupFlow: 0.0 },
      { t: 10.0, pressure: 8.8, flow: 1.9, temp: 93.1, weight: 14.5, cupFlow: 1.8 },
    ],
  };
  const payload = buildShotRecordPayload(shot, { machineName: 'DE1XL', serialNumber: 'DE1-1234' });
  assert.equal(payload.id, 'demo-shot-9');
  assert.equal(payload.machine.name, 'DE1XL');
  assert.equal(payload.machine.serialNumber, 'DE1-1234');
  assert.equal(payload.annotations.actualDoseWeight, 18.5);
  assert.equal(payload.annotations.actualYield, 37.2);
  assert.equal(payload.annotations.espressoNotes, 'floral & juicy');
  assert.equal(payload.measurements.length, 2);
  assert.equal(payload.measurements[1].scale.weight, 14.5);
});

test('uploadShotToDecent posts JSON with Bearer token and supports replace=1', async () => {
  const urls = [];
  const mockFetch = async (url, opts) => {
    urls.push({ url, auth: opts.headers.Authorization, contentType: opts.headers['Content-Type'] });
    return jsonResponse({ ok: true, stored: true, duplicate: false });
  };

  const first = await uploadShotToDecent('tok_1', { id: 's1' }, { replace: false, fetchImpl: mockFetch });
  assert.equal(first.ok, true);
  assert.equal(first.stored, true);
  assert.equal(urls[0].url, 'https://decentespresso.com/support/api/shot_upload');
  assert.equal(urls[0].auth, 'Bearer tok_1');
  assert.equal(urls[0].contentType, 'application/json');

  await uploadShotToDecent('tok_1', { id: 's1' }, { replace: true, fetchImpl: mockFetch });
  assert.equal(urls[1].url, 'https://decentespresso.com/support/api/shot_upload?replace=1');
});

test('invalid expiry fails closed and expired credentials are removed on load', async (t) => {
  for (const expires_in of [0, -1, 'NaN', null, true, 1e18]) {
    await assert.rejects(exchangeOAuthCode('c', 'v', OAUTH, async () =>
      jsonResponse({ access_token: 'secret', expires_in })), { code: 'INVALID_EXPIRY' });
  }
  let raw;
  globalThis.localStorage = { setItem(k, value) { raw = value; }, getItem() { return raw; } };
  t.after(() => delete globalThis.localStorage);
  saveDecentCloudPrefs({ token: 'secret', expiresAt: 1, autoUpload: true });
  assert.equal(loadDecentCloudPrefs().token, '');
  assert.equal(loadDecentCloudPrefs().autoUpload, false);
  assert.ok(!raw.includes('secret'));
});

test('callback clears URL and only answers matching opener hello once', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const html = readFileSync(new URL('../callback.html', import.meta.url), 'utf8');
  const sent = [];
  let handler, path;
  const opener = { postMessage(data, target) { sent.push([data.code, target]); } };
  runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    window: { opener, addEventListener(t, fn) { handler = fn; }, removeEventListener() { handler = null; } },
    history: { replaceState(a,b,c) { path = c; } },
    location: { search: '?code=c&state=s', pathname: '/callback.html' },
    document: { getElementById: () => ({}) }, URLSearchParams, setTimeout() {}, clearTimeout() {},
  });
  assert.equal(path, '/callback.html');
  const origin = 'https://example.org';
  const data = { 'cremaflow-oauth': 'hello', target: origin, state: 's' };
  handler({ source: {}, origin, data });
  handler({ source: opener, origin, data: { ...data, state: 'wrong' } });
  handler({ source: opener, origin: 'null', data: { ...data, target: 'null' } });
  assert.equal(sent.length, 0);
  handler({ source: opener, origin, data });
  assert.deepEqual(sent, [['c', origin]]);
  assert.equal(handler, null);
});

test('invalid_token surfaces as 401 even on HTTP success', async () => {
  const fetchImpl = async () => jsonResponse({ error: 'invalid_token' });
  await assert.rejects(decentCheckAccount('bad', fetchImpl), { status: 401 });
  await assert.rejects(uploadShotToDecent('bad', {}, { fetchImpl }), { status: 401 });
});

test('refresh sends form credentials only and persists rotated tokens across expiry', async (t) => {
  let raw;
  globalThis.localStorage = { setItem(k, value) { raw = value; }, getItem() { return raw; } };
  t.after(() => delete globalThis.localStorage);
  saveDecentCloudPrefs({ token: 'old', refreshToken: 'old+&', expiresAt: 1, autoUpload: true });
  const prefs = loadDecentCloudPrefs();
  assert.equal(prefs.expired, false);
  assert.equal(prefs.autoUpload, true);
  const start = Date.now();
  const session = await refreshDecentSession(prefs.refreshToken, async (url, opts) => {
    assert.equal(url, OAUTH.tokenUrl);
    assert.equal(opts.method, 'POST');
    assert.equal(opts.redirect, 'error');
    assert.deepEqual(Object.fromEntries(new URLSearchParams(opts.body)), {
      grant_type: 'refresh_token', refresh_token: 'old+&', client_id: OAUTH.clientId,
    });
    return jsonResponse({ access_token: 'new', refresh_token: 'rotated' });
  });
  assert.ok(session.expiresAt >= start + 3600000 && session.expiresAt <= Date.now() + 3600000);
  assert.equal(session.token, 'new');
  saveDecentCloudPrefs({ ...prefs, ...session });
  assert.equal(loadDecentCloudPrefs().refreshToken, 'rotated');
  assert.ok(!raw.includes('old'));
});

test('refresh distinguishes revoked or unrotated credentials from transient errors', async () => {
  for (const [body, status, permanent] of [
    [{ error: 'invalid_grant' }, 400, true],
    [{ access_token: 'new' }, 200, true],
    [{ access_token: 'new', refresh_token: 'secret' }, 200, true],
    [{ error: 'invalid_grant' }, 503, false],
    [{ error: 'secret' }, 429, false],
  ]) {
    await assert.rejects(refreshDecentSession('secret', async () => jsonResponse(body, status)),
      (error) => error.permanent === permanent && !error.message.includes('secret'));
  }
  await assert.rejects(refreshDecentSession('secret', async () => { throw new TypeError('offline'); }),
    (error) => !error.permanent);
});
