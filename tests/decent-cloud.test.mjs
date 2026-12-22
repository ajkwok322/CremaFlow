import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import {
  LEGACY_CLOUD_STORAGE_KEY,
  SHOT_UPLOADER_PLUGIN_ID,
  clearLegacyDecentCredentials,
  createInitialDecentState,
  findRecentUpload,
  getDecaidProxyToken,
  isShotUploaded,
  readDecaidAccountStatus,
  readDecentAccountViaProxy,
  readLatestDecaidShotId,
  readShotUploaderStatus,
  sanitizePublicShotUrl,
  shotUploadActionState,
  shotUploaderUiUrl,
  uploadLatestShotViaPlugin,
} from '../skin/js/decent-cloud.js';

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function collectFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else if (/\.(js|html|css|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('skin contains no direct OAuth flow, token storage, or direct decentespresso.com API calls', () => {
  const skinDir = new URL('../skin/', import.meta.url).pathname;
  for (const file of collectFiles(skinDir)) {
    const src = readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /support\/oauth2\//, file);
    assert.doesNotMatch(src, /dcamp\/api/, file);
    assert.doesNotMatch(src, /support\/api\/shot_upload/, file);
    assert.doesNotMatch(src, /https:\/\/decentespresso\.com\/support\/api/, file);
    assert.doesNotMatch(src, /callback\.html/, file);
    assert.doesNotMatch(src, /decentOAuthLogin|refreshDecentSession|exchangeOAuthCode/, file);
    assert.doesNotMatch(src, /localStorage\.setItem\([^)]*(?:decentCloud|access_token|refresh_token)/i, file);
  }
});

test('clearLegacyDecentCredentials removes previously saved access and refresh tokens on upgrade', () => {
  const data = new Map([
    [LEGACY_CLOUD_STORAGE_KEY, JSON.stringify({ token: 'old-access', refreshToken: 'old-refresh', autoUpload: true })],
    ['yingbei_cremaflow_prefs_v1', '{}'],
  ]);
  const storage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    removeItem: (k) => { data.delete(k); },
  };
  assert.equal(clearLegacyDecentCredentials(storage), true);
  assert.equal(data.has(LEGACY_CLOUD_STORAGE_KEY), false);
  assert.equal(data.has('yingbei_cremaflow_prefs_v1'), true);
  assert.equal(clearLegacyDecentCredentials(storage), false);
  assert.equal(clearLegacyDecentCredentials({ getItem() { throw new Error('blocked'); } }), false);
});

test('getDecaidProxyToken reads injected global or meta tag without persisting', () => {
  assert.equal(getDecaidProxyToken({ __REA_PROXY_TOKEN__: '  tok-global  ' }, {}), 'tok-global');
  assert.equal(
    getDecaidProxyToken({}, { querySelector: (sel) => sel === 'meta[name="reaprime-proxy-token"]' ? { content: 'tok-meta' } : null }),
    'tok-meta',
  );
  assert.equal(getDecaidProxyToken({}, {}), '');
});

test('readDecaidAccountStatus handles linked, unlinked, and unavailable states', async () => {
  assert.deepEqual(
    await readDecaidAccountStatus('http://127.0.0.1:8080', {
      fetchImpl: async (url, opts) => {
        assert.equal(url, 'http://127.0.0.1:8080/api/v1/account/decent');
        assert.equal(opts.method, 'GET');
        return jsonResponse({ loggedIn: true });
      },
    }),
    { available: true, linked: true, status: 200 },
  );
  assert.equal(
    (await readDecaidAccountStatus('http://127.0.0.1:8080', { fetchImpl: async () => jsonResponse({ loggedIn: false }) })).linked,
    false,
  );
  assert.equal(
    (await readDecaidAccountStatus('http://127.0.0.1:8080', { fetchImpl: async () => { throw new Error('offline'); } })).available,
    false,
  );
});

test('readDecentAccountViaProxy performs read-only GET with injected bearer token and handles 401/403/missing token', async () => {
  const calls = [];
  const ok = await readDecentAccountViaProxy('http://127.0.0.1:8080', {
    token: 'skin-readonly-tok',
    fetchImpl: async (url, opts) => {
      calls.push({ url, opts });
      return jsonResponse({ ok: true, email: 'aj@example.com', name: 'AJ' });
    },
  });
  assert.deepEqual(ok, { ok: true, state: 'granted', email: 'aj@example.com', name: 'AJ' });
  assert.equal(calls[0].url, 'http://127.0.0.1:8080/api/v1/account/proxy/support/api/account');
  assert.equal(calls[0].opts.method, 'GET');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer skin-readonly-tok');

  assert.equal((await readDecentAccountViaProxy('http://127.0.0.1:8080', { token: '' })).state, 'no_token');
  assert.equal(
    (await readDecentAccountViaProxy('http://127.0.0.1:8080', {
      token: 't',
      fetchImpl: async () => jsonResponse({ error: 'Account access was not granted' }, 403),
    })).state,
    'denied',
  );
  assert.equal(
    (await readDecentAccountViaProxy('http://127.0.0.1:8080', {
      token: 't',
      fetchImpl: async () => jsonResponse({ error: 'Decent account not linked' }, 401),
    })).state,
    'unlinked',
  );
  assert.equal(
    (await readDecentAccountViaProxy('http://127.0.0.1:8080', {
      token: 't',
      fetchImpl: async () => jsonResponse({ error: 'invalid_token' }, 200),
    })).state,
    'unlinked',
  );
});

test('readShotUploaderStatus parses status, sanitizes URLs, and handles missing plugin', async () => {
  const missing = await readShotUploaderStatus('http://127.0.0.1:8080', {
    fetchImpl: async () => jsonResponse({ error: 'not found' }, 404),
  });
  assert.equal(missing.available, true);
  assert.equal(missing.installed, false);

  const ready = await readShotUploaderStatus('http://127.0.0.1:8080', {
    fetchImpl: async (url) => {
      assert.equal(url, `http://127.0.0.1:8080/api/v1/plugins/${SHOT_UPLOADER_PLUGIN_ID}/status`);
      return jsonResponse({
        autoUpload: true,
        lastUploaded: 's-1',
        lastUrl: 'https://decentespresso.com/support/espressomachine?view=chart&sn=6262&id=abc',
        pausedSerials: ['9999'],
        authenticationPaused: false,
        recentUploads: [
          {
            id: 'srv-1',
            localId: 's-1',
            sn: '6262',
            url: 'https://decentespresso.com/shot/6262/srv-1',
            title: 'Classic',
            ts: 1700000000000,
          },
          {
            id: 'srv-2',
            localId: 's-2',
            url: 'javascript:alert(1)',
          },
        ],
      });
    },
  });
  assert.equal(ready.installed, true);
  assert.equal(ready.autoUpload, true);
  assert.deepEqual(ready.pausedSerials, ['9999']);
  assert.equal(ready.lastUrl, 'https://decentespresso.com/support/espressomachine?view=chart&sn=6262&id=abc');
  assert.equal(ready.recentUploads[0].url, 'https://decentespresso.com/shot/6262/srv-1');
  assert.equal(ready.recentUploads[1].url, '');
  assert.equal(findRecentUpload(ready, 's-1')?.id, 'srv-1');
  assert.equal(isShotUploaded({ id: 's-1' }, ready), true);
  assert.equal(isShotUploaded({ id: 's-other', uploadedToDecent: true }, ready), true);
  assert.equal(shotUploaderUiUrl('http://127.0.0.1:8080'), `http://127.0.0.1:8080/api/v1/plugins/${SHOT_UPLOADER_PLUGIN_ID}/ui`);
});

test('sanitizePublicShotUrl only allows official Decent shot URLs', () => {
  assert.equal(sanitizePublicShotUrl('https://decentespresso.com/shot/6262/abc_1'), 'https://decentespresso.com/shot/6262/abc_1');
  assert.equal(
    sanitizePublicShotUrl('https://decentespresso.com/support/espressomachine?view=chart&sn=6262&id=abc'),
    'https://decentespresso.com/support/espressomachine?view=chart&sn=6262&id=abc',
  );
  assert.equal(sanitizePublicShotUrl('https://evil.example/shot/1/2'), '');
  assert.equal(sanitizePublicShotUrl('https://decentespresso.com/shot/../secret'), '');
  assert.equal(sanitizePublicShotUrl('javascript:alert(1)'), '');
});

test('shotUploadActionState enforces plugin limitations without fallback', () => {
  const uploader = {
    checked: true,
    available: true,
    installed: true,
    authenticationPaused: false,
    recentUploads: [{ localId: 'uploaded-1', id: 'srv-1' }],
  };
  assert.deepEqual(
    shotUploadActionState({ mode: 'demo', shot: { id: 's-1' }, latestShotId: 's-1', uploader }),
    { allowed: false, reason: 'demo' },
  );
  assert.deepEqual(
    shotUploadActionState({ mode: 'live', shot: { id: 's-old' }, latestShotId: 's-latest', uploader }),
    { allowed: false, reason: 'not_latest_shot' },
  );
  assert.deepEqual(
    shotUploadActionState({ mode: 'live', shot: { id: 'uploaded-1' }, latestShotId: 'uploaded-1', uploader }),
    { allowed: false, reason: 'already_uploaded_no_replace' },
  );
  assert.deepEqual(
    shotUploadActionState({ mode: 'live', shot: { id: 's-flag', uploadedToDecent: true }, latestShotId: 's-flag', uploader }),
    { allowed: false, reason: 'already_uploaded_no_replace' },
  );
  assert.deepEqual(
    shotUploadActionState({ mode: 'live', shot: { id: 's-latest' }, latestShotId: 's-latest', uploader: { ...uploader, authenticationPaused: true } }),
    { allowed: false, reason: 'auth_paused' },
  );
  assert.deepEqual(
    shotUploadActionState({ mode: 'live', shot: { id: 's-latest' }, latestShotId: 's-latest', uploader: { ...uploader, installed: false } }),
    { allowed: false, reason: 'uploader_missing' },
  );
  assert.deepEqual(
    shotUploadActionState({ mode: 'live', shot: { id: 's-latest' }, latestShotId: 's-latest', uploader }),
    { allowed: true, reason: 'ok' },
  );
});

test('uploadLatestShotViaPlugin posts strictly to Shot Uploader plugin endpoint', async () => {
  const ok = await uploadLatestShotViaPlugin('http://127.0.0.1:8080', {
    fetchImpl: async (url, opts) => {
      assert.equal(url, `http://127.0.0.1:8080/api/v1/plugins/${SHOT_UPLOADER_PLUGIN_ID}/upload`);
      assert.equal(opts.method, 'POST');
      assert.equal(opts.headers, undefined);
      return jsonResponse({
        ok: true,
        id: 's-latest',
        url: 'https://decentespresso.com/support/espressomachine?view=chart&sn=6262&id=s-latest',
      });
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.id, 's-latest');

  const skipped = await uploadLatestShotViaPlugin('http://127.0.0.1:8080', {
    fetchImpl: async () => jsonResponse({ ok: false, skipped: true, error: 'shot too short' }),
  });
  assert.deepEqual(skipped, { ok: false, skipped: true, error: 'shot too short' });

  const latestId = await readLatestDecaidShotId('http://127.0.0.1:8080', {
    fetchImpl: async (url) => {
      assert.equal(url, 'http://127.0.0.1:8080/api/v1/shots/latest');
      return jsonResponse({ id: 's-latest' });
    },
  });
  assert.equal(latestId, 's-latest');
});

test('app.js startup clears legacy tokens, omits proxy/legacy credentials from workspace export, and never calls proxy on load', () => {
  const app = readFileSync(new URL('../skin/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /clearLegacyDecentCredentials\(\);/);
  const omitCode = app.slice(app.indexOf('function omitWorkspaceCredentials'), app.indexOf('let decentRefreshSeq'));
  const ctx = { getDecaidProxyToken: () => 'live-proxy-tok' };
  vm.runInNewContext(omitCode, ctx);
  const scrubbed = JSON.parse(
    JSON.stringify(
      {
        keep: 'ok',
        decentCloud: { token: 'old' },
        access_token: 'a',
        refresh_token: 'r',
        token: 't',
        injected: 'live-proxy-tok',
      },
      ctx.omitWorkspaceCredentials,
    ),
  );
  assert.deepEqual(scrubbed, { keep: 'ok' });

  // refreshDecentStatus must not call readDecentAccountViaProxy (consent-only on click)
  const refreshFn = app.slice(app.indexOf('async function refreshDecentStatus'), app.indexOf('async function verifyDecentAccountWithConsent'));
  assert.doesNotMatch(refreshFn, /readDecentAccountViaProxy/);
  assert.equal(createInitialDecentState().proxyConsentState, 'idle');
});
