// Decent Espresso Official Cloud API integration (https://decentespresso.com/support/api/)
// Sign-in uses the OAuth2 Authorization Code flow with PKCE: the password is only ever
// typed on decentespresso.com's own page. Access and rotating refresh tokens are stored locally.

const CLOUD_BASE = 'https://decentespresso.com/support/api';
export const CLOUD_STORAGE_KEY = 'cremaflow.decentCloud.v1';

// OAuth2 client configuration for Decent Espresso. The skin is served from a different
// address on every tablet, so a small fixed callback page is used as redirect_uri.
export const OAUTH = {
  clientId: 'cremaflow',
  redirectUri: 'https://ajkwok322.github.io/CremaFlow/callback.html',
  callbackOrigin: 'https://ajkwok322.github.io',
  authorizeUrl: 'https://decentespresso.com/support/oauth2/authorize',
  tokenUrl: 'https://decentespresso.com/support/oauth2/token',
  timeoutMs: 10 * 60 * 1000,
};

export class OAuthError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'OAuthError';
    this.code = code;
  }
}

export function isDecentTokenExpired({ expiresAt }) {
  return expiresAt != null && (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now());
}

export function loadDecentCloudPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLOUD_STORAGE_KEY) || '{}');
    const refreshToken = typeof raw.refreshToken === 'string' ? raw.refreshToken.trim() : '';
    const expired = !refreshToken && isDecentTokenExpired(raw);
    if (expired) {
      raw.token = raw.email = raw.name = '';
      raw.autoUpload = false;
      raw.expiresAt = null;
      saveDecentCloudPrefs(raw);
    }
    return {
      expired,
      refreshToken,
      expiresAt: raw.expiresAt ?? null,
      token: typeof raw.token === 'string' ? raw.token.trim() : '',
      email: typeof raw.email === 'string' ? raw.email : '',
      name: typeof raw.name === 'string' ? raw.name : '',
      autoUpload: Boolean(raw.autoUpload),
      uploadedIds: raw.uploadedIds && typeof raw.uploadedIds === 'object' ? raw.uploadedIds : {},
    };
  } catch {
    return { token: '', refreshToken: '', email: '', name: '', autoUpload: false, uploadedIds: {} };
  }
}

export function saveDecentCloudPrefs(prefs) {
  try {
    localStorage.setItem(
      CLOUD_STORAGE_KEY,
      JSON.stringify({
        refreshToken: prefs.token ? prefs.refreshToken || '' : '',
        expiresAt: prefs.expiresAt ?? null,
        token: prefs.token || '',
        email: prefs.email || '',
        name: prefs.name || '',
        autoUpload: Boolean(prefs.autoUpload),
        uploadedIds: prefs.uploadedIds || {},
      }),
    );
    return true;
  } catch {
    return false;
  }
}

function base64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Bytes(text) {
  const data = new TextEncoder().encode(text);
  if (!globalThis.crypto?.subtle) throw new OAuthError('CRYPTO_UNAVAILABLE');
  const digest = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(digest);
}

export function randomBytes(length = 32) {
  const bytes = new Uint8Array(length);
  if (!globalThis.crypto?.getRandomValues) throw new OAuthError('CRYPTO_UNAVAILABLE');
  crypto.getRandomValues(bytes);
  return bytes;
}

// RFC 7636: code_verifier is 43-128 unreserved characters, code_challenge is
// base64url(SHA-256(verifier)) without padding.
export async function createPkcePair(rand = randomBytes) {
  const verifier = base64url(rand(32)).replace(/[^A-Za-z0-9\-._~]/g, 'a').padEnd(43, 'a').slice(0, 64);
  const challenge = base64url(await sha256Bytes(verifier));
  return { verifier, challenge };
}

export function buildAuthorizeUrl({ state, challenge }, { clientId, redirectUri, authorizeUrl } = OAUTH) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${authorizeUrl}?${params}`;
}

export async function exchangeOAuthCode(...args) {
  return (await exchangeSession(...args)).token;
}

async function exchangeSession(code, codeVerifier, { clientId, redirectUri, tokenUrl } = OAUTH, fetchImpl = fetch) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    client_id: clientId,
  });
  return requestSession(tokenUrl, body, fetchImpl);
}

export async function refreshDecentSession(refreshToken, fetchImpl = fetch) {
  if (typeof refreshToken !== 'string' || !refreshToken.trim()) {
    throw Object.assign(new OAuthError('invalid_grant'), { permanent: true });
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken.trim(),
    client_id: OAUTH.clientId,
  });
  const session = await requestSession(OAUTH.tokenUrl, body, fetchImpl);
  if (!session.refreshToken || session.refreshToken === refreshToken.trim()) {
    throw Object.assign(new OAuthError('MISSING_ROTATED_TOKEN'), { permanent: true });
  }
  return session;
}

async function requestSession(tokenUrl, body, fetchImpl) {
  const started = Date.now();
  const res = await fetchImpl(tokenUrl, {
    redirect: 'error',
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error || !data?.access_token) {
    // Never surface arbitrary provider text that could echo a submitted credential.
    const permanentCodes = ['invalid_grant', 'invalid_token', 'invalid_refresh_token', 'access_denied'];
    const known = [...permanentCodes, 'invalid_client', 'invalid_request', 'temporarily_unavailable', 'server_error'];
    const code = known.includes(data?.error) ? data.error : res.ok ? 'INVALID_TOKEN' : `HTTP_${res.status}`;
    const permanent = res.status < 500 && res.status !== 429 && permanentCodes.includes(code);
    throw Object.assign(new OAuthError(code), { permanent, status: res.status });
  }
  if (typeof data.access_token !== 'string' || !data.access_token.trim()) throw new OAuthError('INVALID_TOKEN');
  let expiresAt = started + 3600_000;
  if ('expires_in' in data) {
    const ttl = data.expires_in;
    if (!['number', 'string'].includes(typeof ttl) || !/^\d+$/.test(String(ttl))) throw new OAuthError('INVALID_EXPIRY');
    expiresAt = started + Number(ttl) * 1000;
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) throw new OAuthError('INVALID_EXPIRY');
  }
  const refreshToken = typeof data.refresh_token === 'string' ? data.refresh_token.trim() : '';
  return { token: data.access_token.trim(), refreshToken, expiresAt };
}

// Waits for the callback page (redirect_uri) to hand the one-time code back through
// window.opener.postMessage. Only messages from the callback origin are accepted,
// and the state must match the one we generated. `popup` may be a getter so the
// listener can be attached before the popup exists.
export function waitForOAuthCallback(popup, expectedState, { timeoutMs = OAUTH.timeoutMs, callbackOrigin = OAUTH.callbackOrigin, targetOrigin = globalThis.location?.origin ?? '' } = {}) {
  const getWindow = () => (typeof popup === 'function' ? popup() : popup);
  let cancelFn = null;
  const promise = new Promise((resolve, reject) => {
    cancelFn = (code) => fail(code);
    let timer = null;
    let poll = null;
    let hello = null;
    let done = false;
    const cleanup = () => {
      done = true;
      clearTimeout(timer);
      clearInterval(poll);
      clearInterval(hello);
      window.removeEventListener('message', onMessage);
    };
    const fail = (code) => {
      cleanup();
      reject(new OAuthError(code));
    };
    const onMessage = (event) => {
      if (done || !event.source || event.source !== getWindow() || event.data?.['cremaflow-oauth'] !== 'callback') return;
      if (event.origin !== callbackOrigin || !event.data || typeof event.data !== 'object') return;
      const { code, state, error } = event.data;
      if (!expectedState || state !== expectedState) return fail('STATE_MISMATCH');
      if (error) return fail('ACCESS_DENIED');
      if (typeof code !== 'string' || !code) return fail('INVALID_CODE');
      cleanup();
      resolve({ code: String(code) });
    };
    window.addEventListener('message', onMessage);
    // Tell the callback page which origin to address its message to. The popup first
    // lives on decentespresso.com and only later lands on the callback page, so keep
    // announcing until the code arrives.
    const announce = () => {
      const w = getWindow();
      if (!w || w.closed) return;
      try {
        w.postMessage({ 'cremaflow-oauth': 'hello', target: targetOrigin, state: expectedState }, callbackOrigin);
      } catch {}
    };
    hello = setInterval(announce, 300);
    announce();
    poll = setInterval(() => {
      const w = getWindow();
      if (!w || w.closed) fail('CANCELLED');
    }, 500);
    timer = setTimeout(() => fail('TIMEOUT'), timeoutMs);
  });
  promise.cancel = () => cancelFn?.('CANCELLED');
  return promise;
}

export async function decentOAuthLogin({
  openPopup = defaultOpenPopup,
  listen = waitForOAuthCallback,
  fetchImpl = fetch,
  pair = null,
  rand = randomBytes,
  oauth = OAUTH,
} = {}) {
  // Reserve a fresh window while the click still carries user activation.
  const popup = openPopup('about:blank');
  if (!popup) throw new OAuthError('POPUP_BLOCKED');
  let waiting;
  try {
    const pkce = pair || (await createPkcePair(rand));
    const state = base64url(rand(16));
    const url = buildAuthorizeUrl({ state, challenge: pkce.challenge }, oauth);
    if (popup.closed) throw new OAuthError('CANCELLED');
    waiting = listen(() => popup, state, oauth);
    waiting.catch(() => {});
    popup.location.replace(url);
    const { code } = await waiting;
    const session = await exchangeSession(code, pkce.verifier, oauth, fetchImpl);
    const acct = await decentCheckAccount(session.token, fetchImpl).catch((error) => {
      if (error.status === 401) throw error;
      return null;
    });
    if (isDecentTokenExpired(session)) throw new OAuthError('INVALID_EXPIRY');
    return { ...session, expired: false, email: acct?.email || '', name: acct?.name || '' };
  } finally {
    waiting?.cancel?.();
    try {
      popup.close();
    } catch {}
  }
}

function defaultOpenPopup(url) {
  return window.open(
    url,
    '_blank',
    'width=520,height=720,menubar=no,toolbar=no,location=yes,status=no',
  );
}

export async function decentCheckAccount(token, fetchImpl = fetch) {
  const res = await fetchImpl(`${CLOUD_BASE}/account`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (data?.error === 'invalid_token') throw Object.assign(new OAuthError('INVALID_TOKEN'), { status: 401 });
  if (!res.ok || data?.ok === false) {
    throw Object.assign(new Error(data?.error || `HTTP ${res.status}`), { status: res.status });
  }
  return {
    accountId: data.account_id || data.accountId || '',
    email: data.email || '',
    name: data.name || '',
  };
}

export async function decentLogout(token, fetchImpl = fetch) {
  if (!token) return;
  const headers = { Authorization: `Bearer ${token}` };
  try {
    await fetchImpl(`${CLOUD_BASE}/logout`, { method: 'POST', headers });
  } catch {}
  try {
    await fetchImpl(`https://decentespresso.com/support/dcamp/api?action=token_revoke`, {
      body: new URLSearchParams({ token }),
      redirect: 'error',
      method: 'POST',
      headers,
    });
  } catch {}
}

export function buildShotRecordPayload(shot, { profile = null, machineName = 'DE1', serialNumber = '', rawDecaidShot = null } = {}) {
  // Prefer the exact native Decaid ShotRecord when available
  if (rawDecaidShot && typeof rawDecaidShot === 'object' && rawDecaidShot.id) {
    const cloned = JSON.parse(JSON.stringify(rawDecaidShot));
    if (shot?.note && cloned.annotations) cloned.annotations.espressoNotes = shot.note;
    if (serialNumber && (!cloned.machine || !cloned.machine.serialNumber)) {
      cloned.machine = { ...(cloned.machine || {}), serialNumber };
    }
    return cloned;
  }

  const samples = Array.isArray(shot?.samples) ? shot.samples : [];
  const startIso = shot?.createdAt ? new Date(shot.createdAt).toISOString() : new Date().toISOString();
  return {
    id: String(shot?.id || `cremaflow-${Date.now()}`),
    timestamp: startIso,
    machine: {
      name: machineName || 'DE1',
      serialNumber: serialNumber || 'DEMO-DE1',
    },
    workflow: {
      profile: profile?.raw || {
        title: shot?.profileTitle?.en || shot?.profileTitle?.zh || 'CremaFlow Profile',
        target_weight: Number(shot?.targetYield || shot?.yield || 36),
        steps: (profile?.steps || []).map((s) => ({
          name: s.name?.en || s.name?.zh || 'Step',
          pump: s.pump || 'pressure',
          pressure: Number(s.pressure) || 0,
          flow: Number(s.flow) || 0,
          seconds: Number(s.duration) || 10,
          temperature: Number(profile?.temp || shot?.temp || 92),
        })),
      },
      context: {
        targetDoseWeight: Number(shot?.dose || 18),
        targetYield: Number(shot?.targetYield || shot?.yield || 36),
      },
    },
    annotations: {
      actualDoseWeight: Number(shot?.dose || 18),
      actualYield: Number(shot?.yield || 0),
      espressoNotes: shot?.note || '',
      coffeeName: shot?.beanZh || shot?.beanEn || '',
      rating: shot?.rating || '',
    },
    measurements: samples.map((pt) => ({
      elapsed: Number(pt.t) || 0,
      machine: {
        pressure: Number(pt.pressure) || 0,
        flow: Number(pt.flow) || 0,
        mixTemperature: Number(pt.temp) || 0,
        groupTemperature: Number(pt.temp) || 0,
      },
      scale: {
        weight: Number(pt.weight) || 0,
        weightFlow: Number(pt.cupFlow) || 0,
      },
    })),
  };
}

export async function uploadShotToDecent(token, payload, { replace = false, fetchImpl = fetch } = {}) {
  if (!token) throw new Error('Missing Decent API token');
  const url = `${CLOUD_BASE}/shot_upload${replace ? '?replace=1' : ''}`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (data?.error === 'invalid_token') throw Object.assign(new OAuthError('INVALID_TOKEN'), { status: 401 });
  if (!res.ok || data?.ok === false) {
    throw Object.assign(new Error(data?.error || data?.message || `HTTP ${res.status}`), { status: res.status });
  }
  return {
    ok: true,
    stored: Boolean(data.stored),
    duplicate: Boolean(data.duplicate),
    url: data.url || data.share_url || 'https://decentespresso.com/support/',
    raw: data,
  };
}
