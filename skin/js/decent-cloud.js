// Decaid-managed Decent account & Shot Uploader integration.
// CremaFlow never handles Decent credentials, runs OAuth flows, or stores access/refresh tokens.
// - Account status: GET /api/v1/account/decent
// - Authenticated reads: GET /api/v1/account/proxy/support/api/... with Decaid's injected
//   read-only account:proxy token (memory-only, only on explicit user action / consent).
// - Shot uploads: Decaid's shot-upload.reaplugin (status + latest-shot upload only).
//   Unsupported workflows (arbitrary shot ID upload, manual replacement, skin-side AutoUpload
//   toggle) remain disabled rather than requesting broader permissions or falling back.

export const LEGACY_CLOUD_STORAGE_KEY = 'cremaflow.decentCloud.v1';
export const SHOT_UPLOADER_PLUGIN_ID = 'shot-upload.reaplugin';
const PROXY_TOKEN_META = 'meta[name="reaprime-proxy-token"]';
const SHOT_URL_RE =
  /^https:\/\/decentespresso\.com\/(?:shot\/[A-Za-z0-9][A-Za-z0-9-]{0,63}\/(?!\.{1,2}$)(?!.*\.\.)[A-Za-z0-9_.:-]{1,128}|support\/espressomachine\?[^\s"'<>]+)$/;

export function clearLegacyDecentCredentials(storage = globalThis.localStorage) {
  if (!storage) return false;
  let cleared = false;
  try {
    const hadLegacy = storage.getItem?.(LEGACY_CLOUD_STORAGE_KEY) != null;
    storage.removeItem(LEGACY_CLOUD_STORAGE_KEY);
    cleared = Boolean(hadLegacy);
  } catch {
    return false;
  }
  return cleared;
}

export function getDecaidProxyToken(win = globalThis.window, doc = globalThis.document) {
  const fromGlobal = typeof win?.__REA_PROXY_TOKEN__ === 'string' ? win.__REA_PROXY_TOKEN__.trim() : '';
  if (fromGlobal) return fromGlobal;
  try {
    const meta = doc?.querySelector?.(PROXY_TOKEN_META);
    const fromMeta = typeof meta?.content === 'string' ? meta.content.trim() : '';
    return fromMeta;
  } catch {
    return '';
  }
}

export function sanitizePublicShotUrl(url) {
  return typeof url === 'string' && SHOT_URL_RE.test(url) ? url : '';
}

export function createInitialDecentState() {
  return {
    checked: false,
    linked: false,
    available: false,
    proxyConsentState: 'idle', // 'idle' | 'granted' | 'denied' | 'unlinked' | 'unavailable' | 'no_token'
    email: '',
    name: '',
    uploader: {
      checked: false,
      installed: false,
      available: false,
      autoUpload: false,
      lastUploaded: null,
      lastUrl: '',
      recentUploads: [],
      pausedSerials: [],
      authenticationPaused: false,
    },
    busy: false,
    error: '',
  };
}

export function findRecentUpload(uploaderState, shotId) {
  if (!shotId || !Array.isArray(uploaderState?.recentUploads)) return null;
  const id = String(shotId);
  return (
    uploaderState.recentUploads.find(
      (entry) => entry && (String(entry.localId || '') === id || String(entry.id || '') === id),
    ) || null
  );
}

export function isShotUploaded(shot, uploaderState) {
  if (!shot?.id) return false;
  if (shot.uploadedToDecent) return true;
  return Boolean(findRecentUpload(uploaderState, shot.id));
}

export function shotUploadActionState({
  mode,
  shot,
  latestShotId,
  uploader,
  busy = false,
} = {}) {
  if (mode !== 'live') {
    return { allowed: false, reason: 'demo' };
  }
  if (!shot?.id) {
    return { allowed: false, reason: 'missing_shot' };
  }
  if (isShotUploaded(shot, uploader)) {
    return { allowed: false, reason: 'already_uploaded_no_replace' };
  }
  if (!uploader?.checked || !uploader.available) {
    return { allowed: false, reason: 'uploader_unavailable' };
  }
  if (!uploader.installed) {
    return { allowed: false, reason: 'uploader_missing' };
  }
  if (uploader.authenticationPaused) {
    return { allowed: false, reason: 'auth_paused' };
  }
  if (busy) {
    return { allowed: false, reason: 'busy' };
  }
  if (!latestShotId || String(shot.id) !== String(latestShotId)) {
    return { allowed: false, reason: 'not_latest_shot' };
  }
  return { allowed: true, reason: 'ok' };
}

export function shotUploaderUiUrl(baseUrl) {
  if (!baseUrl) return '';
  return `${String(baseUrl).replace(/\/$/, '')}/api/v1/plugins/${SHOT_UPLOADER_PLUGIN_ID}/ui`;
}

export async function readDecaidAccountStatus(baseUrl, { fetchImpl = fetch } = {}) {
  if (!baseUrl) return { available: false, linked: false };
  try {
    const res = await fetchImpl(`${baseUrl}/api/v1/account/decent`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return { available: false, linked: false, status: res.status };
    const data = await res.json().catch(() => ({}));
    return {
      available: true,
      linked: Boolean(data?.loggedIn),
      status: res.status,
    };
  } catch {
    return { available: false, linked: false };
  }
}

// Read-only call through Decaid's account proxy (GET only, never writes).
// Call only from an explicit user action so Decaid's native consent prompt is expected.
export async function readDecentAccountViaProxy(
  baseUrl,
  { fetchImpl = fetch, token = getDecaidProxyToken() } = {},
) {
  if (!baseUrl) return { ok: false, state: 'unavailable' };
  if (!token) return { ok: false, state: 'no_token' };
  try {
    const res = await fetchImpl(`${baseUrl}/api/v1/account/proxy/support/api/account`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) return { ok: false, state: 'unlinked', status: 401 };
    if (res.status === 403) return { ok: false, state: 'denied', status: 403 };
    if (data?.error === 'invalid_token') return { ok: false, state: 'unlinked', status: 401 };
    if (!res.ok || data?.ok === false) {
      return { ok: false, state: 'unavailable', status: res.status };
    }
    return {
      ok: true,
      state: 'granted',
      email: typeof data.email === 'string' ? data.email : '',
      name: typeof data.name === 'string' ? data.name : '',
    };
  } catch {
    return { ok: false, state: 'unavailable' };
  }
}

export async function readShotUploaderStatus(baseUrl, { fetchImpl = fetch } = {}) {
  const empty = {
    checked: true,
    installed: false,
    available: false,
    autoUpload: false,
    lastUploaded: null,
    lastUrl: '',
    recentUploads: [],
    pausedSerials: [],
    authenticationPaused: false,
  };
  if (!baseUrl) return empty;
  try {
    const res = await fetchImpl(`${baseUrl}/api/v1/plugins/${SHOT_UPLOADER_PLUGIN_ID}/status`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (res.status === 404) {
      return { ...empty, available: true, installed: false };
    }
    if (!res.ok) return empty;
    const data = await res.json().catch(() => ({}));
    return {
      checked: true,
      installed: true,
      available: true,
      autoUpload: Boolean(data?.autoUpload),
      lastUploaded: data?.lastUploaded ? String(data.lastUploaded) : null,
      lastUrl: sanitizePublicShotUrl(data?.lastUrl),
      recentUploads: Array.isArray(data?.recentUploads)
        ? data.recentUploads
            .filter((entry) => entry && typeof entry === 'object')
            .map((entry) => ({
              id: entry.id ? String(entry.id) : '',
              localId: entry.localId ? String(entry.localId) : '',
              sn: entry.sn ? String(entry.sn) : '',
              url: sanitizePublicShotUrl(entry.url),
              title: typeof entry.title === 'string' ? entry.title : '',
              ts: Number.isFinite(Number(entry.ts)) ? Number(entry.ts) : null,
            }))
        : [],
      pausedSerials: Array.isArray(data?.pausedSerials)
        ? data.pausedSerials.map((sn) => String(sn)).filter(Boolean)
        : [],
      authenticationPaused: Boolean(data?.authenticationPaused),
    };
  } catch {
    return empty;
  }
}

// Triggers Decaid Shot Uploader's manual latest-shot endpoint.
// Never falls back to direct authentication or /api/v1/account/proxy write routes.
export async function uploadLatestShotViaPlugin(baseUrl, { fetchImpl = fetch } = {}) {
  if (!baseUrl) return { ok: false, skipped: false, error: 'Decaid API unavailable' };
  try {
    const res = await fetchImpl(`${baseUrl}/api/v1/plugins/${SHOT_UPLOADER_PLUGIN_ID}/upload`, {
      method: 'POST',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) {
      return { ok: false, skipped: false, missingPlugin: true, error: 'Shot Uploader plugin not installed' };
    }
    if (!res.ok) {
      return {
        ok: false,
        skipped: false,
        status: res.status,
        error: typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`,
      };
    }
    if (data?.ok) {
      return {
        ok: true,
        skipped: false,
        id: data.id ? String(data.id) : '',
        url: sanitizePublicShotUrl(data.url),
      };
    }
    return {
      ok: false,
      skipped: Boolean(data?.skipped),
      error: typeof data?.error === 'string' ? data.error : 'Upload skipped',
    };
  } catch {
    return { ok: false, skipped: false, error: 'Network error' };
  }
}

export async function readLatestDecaidShotId(baseUrl, { fetchImpl = fetch } = {}) {
  if (!baseUrl) return '';
  try {
    const res = await fetchImpl(`${baseUrl}/api/v1/shots/latest`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return '';
    const data = await res.json().catch(() => ({}));
    return data?.id ? String(data.id) : '';
  } catch {
    return '';
  }
}
