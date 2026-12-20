import { DecaidBridge, isServiceProfile } from './client.js';
import { t, toTrad, toSimp } from './i18n.js';
import { CHIME_TONES, playChime, playFirstDropTone, unlockAudio, scheduleAudioWarm } from './chime.js';
import {
  renderBrightnessRow,
  renderWaterRefillRow,
  renderDevicesManagerBlock,
  renderScheduleAndCalSections,
  renderUpdatesAndSyncBlock,
  renderSteamHistoryView,
  renderProfileEditorModal,
} from './v110-panels.js';
import { SceneAnimator } from './animator.js';
import {
  TelemetryChart, cfArrived, cfCupRate,
  renderMiniProfileSVG,
  renderPlanProfileSVG,
  renderColoredThumbSVG,
  profilePath,
  computeShotMilestones,
  computeStageDeltas,
} from './chart.js';
import {
  analyzeShotDialIn,
  computeShotComparison,
  computeConsistencyScore,
  computeCoffeeInsights,
  renderInsightsView,
  renderShareCardToDataUrl,
} from './v120-insights.js';
import {
  AMBIENT_WALLPAPERS,
  parseImportedProfileJson,
  renderScreensaverOverlay,
  renderShareCardModal,
} from './v120-ambient.js';
import {
  loadDecentCloudPrefs,
  saveDecentCloudPrefs,
  decentOAuthLogin,
  decentCheckAccount,
  isDecentTokenExpired,
  refreshDecentSession,
  CLOUD_STORAGE_KEY,
  OAuthError,
  decentLogout,
  buildShotRecordPayload,
  uploadShotToDecent,
} from './decent-cloud.js';

const AUTHOR = 'AJ';
const STORAGE_KEY = 'yingbei_cremaflow_prefs_v1';
const APP_VERSION = '1.6.0';
const UPDATE_DISMISS_KEY = 'cremaflow_update_dismissed_v1';
const UPDATE_CHECK_KEY = 'cremaflow_update_checked_v1';
const PINNED_GHOST_KEY = 'cremaflow_pinned_ghost_v1';

function loadPinnedGhost() {
  try {
    const g = JSON.parse(localStorage.getItem(PINNED_GHOST_KEY) || 'null');
    return g && Array.isArray(g.samples) && g.samples.length ? g : null;
  } catch {
    return null;
  }
}

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

const saved = loadPrefs();

const ui = {
  page: 'ready', // 'ready' | 'extract' | 'steam' | 'profiles' | 'history' | 'settings'
  steamTab: 'steam', // 'steam' | 'water'
  settingsTab: 'appearance', // 'appearance' | 'devices' | 'machine' | 'about'
  theme: saved.theme === 'naked' ? 'naked' : 'crema',
  lang: ['zh', 'zh-TW', 'en'].includes(saved.lang) ? saved.lang : 'zh',
  showGhost: saved.showGhost ?? true,
  showGhc: saved.showGhc ?? true,
  showAutoRefill: saved.showAutoRefill ?? true,
  waterUnit: ['mm', 'ml', 'pct'].includes(saved.waterUnit) ? saved.waterUnit : 'mm',
  waterFullMm: Number.isFinite(saved.waterFullMm) && saved.waterFullMm > 0 ? saved.waterFullMm : 0,
  waterFullMl: Number.isFinite(saved.waterFullMl) && saved.waterFullMl >= 200 ? saved.waterFullMl : 1800,
  flushSeconds: [3, 5, 7].includes(saved.flushSeconds) ? saved.flushSeconds : 5,
  chimeEnabled: saved.chimeEnabled ?? true,
  chimeTone: CHIME_TONES.some((x) => x.id === saved.chimeTone) ? saved.chimeTone : 'bell',
  beanAutoDeduct: saved.beanAutoDeduct ?? true,
  beanLowStock: Number.isFinite(saved.beanLowStock) && saved.beanLowStock >= 0 ? saved.beanLowStock : 54,
  beanSyncDefaults: saved.beanSyncDefaults ?? true,
  historyAutoCleanDays: [0, 30, 60, 90, 180].includes(saved.historyAutoCleanDays) ? saved.historyAutoCleanDays : 0,
  favoriteSlots:
    Array.isArray(saved.favoriteSlots) && saved.favoriteSlots.length === 5
      ? saved.favoriteSlots
      : ['flat-6bar', 'blooming', 'classic-9bar', null, null],
  slotsCustomized: Boolean(saved.slotsCustomized),
  assigningSlotIndex: null,
  profileQuery: '',
  selectedShotId: null,
  scrubSample: null,
  historyManaging: false,
  historyOnlyBest: false,
  historySelectedIds: [],
  decaidSettings: null,
  decaidSettingsDraft: null,
  decaidSettingsLoading: false,
  decaidSettingsSaving: false,
  decaidSettingsError: '',
  paramBaseline: null,
  extractFullscreen: false,
  displayBrightness: 80,
  devicesList: [],
  wifiScales: [],
  presenceData: null,
  calibrationData: null,
  hardwareExtras: null,
  updateStatus: null,
  checkingUpdates: false,
  historyMode: 'espresso',
  steamHistory: [],
  profileEditorDraft: null,
  profileEditorOpen: false,
  availableUpdate: null,
  updatingSkin: false,
  updateApplied: false,
  compareShotId: null,
  pinnedGhost: loadPinnedGhost(),
  insightsRange: 30,
  shareCardModal: null,
  screensaverEnabled: saved.screensaverEnabled ?? true,
  screensaverMinutes: [0, 1, 3, 5, 10, 15, 30, 60].includes(saved.screensaverMinutes) ? saved.screensaverMinutes : 10,
  screensaverTheme: ['auto', 'crema', 'porcelain', 'portafilter', 'roastery', 'minimal'].includes(saved.screensaverTheme) ? saved.screensaverTheme : 'auto',
  screensaverIndex: 0,
  screensaverActive: false,
  favMenuOpen: false,
  quickPanelOpen: false,
  quickPanelTab: 'common',
  quickPanelFocus: null,
  scanningScale: false,
  recapShot: null,
  extractScrub: null,
  copilotTaste: null,
  beanRecipePrompt: null,
  curveEditMode: false,
  drinkQueue: [],
  queueMenuOpen: false,
  firstDropPlayed: false,
  showResistance: false,
  recipeLocked: Boolean(saved.recipeLocked),
  profileDetailId: null,
  decentCloud: loadDecentCloudPrefs(),
  decentCloudBusy: false,
  decentCloudError: '',
  toast: null,
  confirmModal: null,
};

let extractChart = null;
let historyChart = null;
let sceneAnimator = null;
const sceneMotion = {};
let lastStop = null;
let pendingAutoUploadSessionId = null;
const autoUploadedShotIds = new Set();

function isActiveRunState(st) {
  return ['espresso', 'steam', 'hotwater', 'flush', 'steamrinse', 'cleaning', 'descaling', 'airpurge'].includes(st);
}
function isGhcUnknown(state) {
  return state.mode === 'live' && state.ghcRequired === null;
}
function dismissOverlaysForRun() {
  let changed = false;
  if (beanDialog && (beanDialog.open || beanDialog.hasAttribute('open'))) {
    if (beanDialog.dataset.view === 'edit' || beanDirty) beanSuspended = true;
    if (typeof beanDialog.close === 'function') beanDialog.close();
    else beanDialog.removeAttribute('open');
    changed = true;
  }
  if (ui.profileEditorOpen) {
    ui.profileEditorOpen = false;
    changed = true;
  }
  if (ui.profileDetailId) {
    ui.profileDetailId = null;
    changed = true;
  }
  if (ui.shareCardModal) {
    ui.shareCardModal = null;
    changed = true;
  }
  if (ui.confirmModal) {
    closeConfirmModal(false);
    changed = true;
  }
  if (ui.quickPanelOpen) {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    changed = true;
  }
  if (ui.favMenuOpen) {
    ui.favMenuOpen = false;
    changed = true;
  }
  if (ui.queueMenuOpen) {
    ui.queueMenuOpen = false;
    changed = true;
  }
  if (ui.screensaverActive) {
    ui.screensaverActive = false;
    changed = true;
  }
  return changed;
}
function syncLiveRecap(state) {
  if (state.mode !== 'live') return;
  const sync = state.liveShotSync;
  if (!sync) return;
  if (ui.recapShot?.sessionId === sync.sessionId && sync.sessionId != null &&
      (ui.recapShot.syncStatus !== sync.status || ui.recapShot.detailLoaded !== sync.detailLoaded)) {
    if (sync.status === 'matched' && sync.shot?.id) {
      const matched = sync.shot;
      const samples = matched.samples?.length > 1 ? matched.samples.slice() : ui.recapShot.samples;
      ui.recapShot = {
        ...matched,
        id: matched.id,
        sessionId: sync.sessionId,
        detailLoaded: sync.detailLoaded,
        syncStatus: 'matched',
        samples,
        dose: matched.dose || ui.recapShot.dose,
        yield: matched.yield || ui.recapShot.yield,
        targetYield: ui.recapShot.targetYield,
        duration: Number.isFinite(matched.duration) ? matched.duration : ui.recapShot.duration,
      };
      ui.selectedShotId = matched.id;
    } else if (sync.status === 'unconfirmed') {
      ui.recapShot = { ...ui.recapShot, id: null, detailLoaded: false, syncStatus: 'unconfirmed' };
    }
  }
  if (sync.status === 'matched' && sync.shot?.id && pendingAutoUploadSessionId === sync.sessionId) {
    pendingAutoUploadSessionId = null;
    if (
      ui.decentCloud.token &&
      ui.decentCloud.autoUpload &&
      !ui.decentCloud.uploadedIds?.[sync.shot.id] &&
      !autoUploadedShotIds.has(sync.shot.id)
    ) {
      autoUploadedShotIds.add(sync.shot.id);
      const targetShot = ui.recapShot?.id === sync.shot.id ? ui.recapShot : sync.shot;
      triggerDecentShotUpload(targetShot, true);
    }
  }
}
function displayFrame(state) {
  return state.stopped ? { ...state, ...state.stopped } : state;
}
function homeButton() {
  return `<button class="pill-btn home-btn" data-action="go" data-page="ready">${tr('返回首页', 'Home')}</button>`;
}
function stoppedDock(state) {
  const action = { espresso: 'start-espresso', steam: 'start-steam', hotwater: 'hotwater-go' }[state.stopped.kind];
  const isGhc = state.mode === 'live' && state.ghcRequired === true;
  const ghcUnknown = isGhcUnknown(state);
  return `<div class="bottom-dock stopped-dock">
    ${homeButton()}
    <span role="status">${tr('已手动停止', 'Stopped manually')}</span>
    <button class="btn-primary${isGhc ? ' is-ghc' : ''}" data-action="${action}">${ghcUnknown ? tr('确认启动方式中', 'Checking mode') : isGhc ? tr('机身启动', 'Machine Start') : `▶ ${tr('重新开始', 'Restart')}`}</button>
  </div>`;
}
function clearDecentSession() {
  clearTimeout(decentRenewTimer);
  ui.decentCloud = { token: '', refreshToken: '', expiresAt: null, email: '', name: '', autoUpload: false, uploadedIds: ui.decentCloud.uploadedIds || {} };
  ui.decentCloudError = '';
  if (!saveDecentCloudPrefs(ui.decentCloud)) {
    try { localStorage.removeItem(CLOUD_STORAGE_KEY); } catch {}
  }
}

// If removal also failed, ignore the stale grant until an explicit sign-in.
let failedDecentSession;
function persistDecentGrant() {
  if (saveDecentCloudPrefs(ui.decentCloud)) return true;
  clearDecentSession();
  failedDecentSession = ui.decentCloud;
  ui.decentCloudError = tr('无法保存 Decent 授权，请检查浏览器存储空间和权限后重新登录', 'Could not save Decent authorization. Check browser storage space and permissions, then sign in again.');
  showToast(ui.decentCloudError);
  return false;
}

function requireDecentLogin() {
  clearDecentSession();
  ui.decentCloudError = tr('Decent 授权已失效，请在设置 → 关于中重新登录', 'Decent authorization expired. Sign in again in Settings → About.');
  showToast(ui.decentCloudError);
}

const decentRenewals = new WeakMap();
const decentLeadMs = 5 * 60_000;
let decentRenewTimer;

function scheduleDecentRenewal(session, delay) {
  if (session !== ui.decentCloud) return;
  clearTimeout(decentRenewTimer);
  if (!session.token || (delay == null && !session.expiresAt)) return;
  const lead = session.refreshToken ? decentLeadMs : 0;
  const wait = delay ?? Math.max(1000, session.expiresAt - Date.now() - lead, (session.expiresAt - Date.now()) / 2);
  decentRenewTimer = setTimeout(resumeDecentSession, Math.min(wait, 2147483647));
}

// A different tab may have rotated credentials or signed out during a request.
function currentDecentSession(session) {
  if (session !== ui.decentCloud || session === failedDecentSession) return false;
  const stored = loadDecentCloudPrefs();
  if (stored.token === session.token && stored.refreshToken === session.refreshToken) return true;
  ui.decentCloud = stored;
  ui.decentCloudError = '';
  if (stored.expired) requireDecentLogin();
  else {
    scheduleDecentRenewal(stored);
    render();
  }
  return false;
}

async function ensureDecentToken(session, force = false) {
  if (!currentDecentSession(session) || !session.token) throw new Error('Signed out');
  const state = decentRenewals.get(session) || { delay: 0, retryAt: 0 };
  if (state.pending) return state.pending;
  if (!session.refreshToken) {
    if (force || isDecentTokenExpired(session)) {
      requireDecentLogin();
      throw new Error('Authorization expired');
    }
    scheduleDecentRenewal(session);
    return;
  }
  if (!force && !state.retryAt && (!session.expiresAt || session.expiresAt > Date.now() + decentLeadMs)) {
    scheduleDecentRenewal(session);
    return;
  }
  if (Date.now() < state.retryAt) {
    if (!force && !isDecentTokenExpired(session)) return;
    throw new Error('Retry later');
  }

  async function rotate() {
    if (!currentDecentSession(session)) throw new Error('Session changed');
    try {
      const rotated = await refreshDecentSession(session.refreshToken);
      if (!currentDecentSession(session)) throw new Error('Session changed');
      Object.assign(session, rotated);
      if (!persistDecentGrant()) throw new Error('Authorization storage failed');
      state.delay = state.retryAt = 0;
      scheduleDecentRenewal(session);
    } catch (err) {
      if (!currentDecentSession(session)) throw err;
      if (err?.permanent ?? (err?.code === 'invalid_grant')) {
        requireDecentLogin();
      } else {
        state.delay = Math.min(300_000, state.delay * 2 || 5000);
        state.retryAt = Date.now() + state.delay;
        scheduleDecentRenewal(session, state.delay);
        if (!force && !isDecentTokenExpired(session)) return;
      }
      throw err;
    }
  }
  decentRenewals.set(session, state);
  const locks = globalThis.navigator?.locks;
  state.pending = (locks ? locks.request(CLOUD_STORAGE_KEY, rotate) : rotate())
    .finally(() => { state.pending = null; });
  return state.pending;
}

function resumeDecentSession() {
  const session = ui.decentCloud;
  if (session.token) void ensureDecentToken(session).catch(() => {});
}

async function withDecentToken(session, request) {
  await ensureDecentToken(session);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!currentDecentSession(session)) throw new Error('Session changed');
    const token = session.token;
    try {
      return await request(token);
    } catch (err) {
      if (err?.status !== 401 || !currentDecentSession(session)) throw err;
      if (attempt) {
        if (token === session.token) requireDecentLogin();
        throw err;
      }
      if (token === session.token) await ensureDecentToken(session, true);
    }
  }
}

async function checkSavedDecentAccount() {
  const session = ui.decentCloud;
  if (session.expired) return requireDecentLogin();
  if (session.token) await withDecentToken(session, decentCheckAccount).catch(() => {});
}

function omitWorkspaceCredentials(key, value) {
  if (/^(?:decentCloud|(?:access|refresh|id)?_?token|password|authorization)$/i.test(key)) return undefined;
  if (value && (value === ui.decentCloud.token || value === ui.decentCloud.refreshToken)) return undefined;
  return value;
}

async function triggerDecentShotUpload(shot, silent = false) {
  if (!shot || !ui.decentCloud.token || ui.decentCloudBusy) return;
  const session = ui.decentCloud;
  ui.decentCloudBusy = true;
  render();
  try {
    let rawDecaidShot = null;
    if (bridge.state.mode === 'live' && shot.id) {
      try {
        rawDecaidShot = await bridge.api('GET', '/shots/' + encodeURIComponent(shot.id));
      } catch {}
      if (rawDecaidShot && String(rawDecaidShot.id) !== shot.id) throw new Error('Shot ID mismatch');
    }
    const profile = (bridge.state.profiles || []).find((p) => p.id === shot.profileId) || bridge.getActiveProfile();
    const payload = buildShotRecordPayload(shot, {
      profile,
      machineName: bridge.state.machineName,
      serialNumber: rawDecaidShot?.machine?.serialNumber || '',
      rawDecaidShot,
    });
    const alreadyUploaded = Boolean(ui.decentCloud.uploadedIds?.[shot.id]);
    if (session !== ui.decentCloud) return;
    const res = await withDecentToken(session, token => uploadShotToDecent(token, payload, { replace: alreadyUploaded }));
    if (!currentDecentSession(session)) return;
    ui.decentCloud.uploadedIds = { ...(ui.decentCloud.uploadedIds || {}), [shot.id]: Date.now() };
    saveDecentCloudPrefs(ui.decentCloud);
    if (alreadyUploaded) {
      showToast(tr('☁ 已更新 Decent 云端曲线记录', '☁ Updated shot on Decent Cloud'));
    } else if (res.duplicate) {
      showToast(tr('☁ 该曲线已存在于 Decent 云端', '☁ Shot already exists on Decent Cloud'));
    } else {
      showToast(tr('☁ 已上传至 Decent 官方云端', '☁ Uploaded to Decent Cloud'));
    }
  } catch (err) {
    if (session !== ui.decentCloud) return;
    if (!silent) showToast(tr('☁ 上传失败，请稍后重试', '☁ Upload failed. Please try again later.'));
  } finally {
    ui.decentCloudBusy = false;
    render();
  }
}
let prevMachineState = 'idle',
  prevUiKey = '',
  prevProfilesRevision = -1,
  prevProfilesRenderRev = -1;
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const tr = (zh, en) => (ui.lang === 'en' ? en : ui.lang === 'zh-TW' ? toTrad(zh) : zh);
const reading = (s, v, scale = false) =>
  Number.isFinite(v) && !(s.mode === 'live' && (scale ? s.scaleStale : s.stale)) ? v.toFixed(1) : '—';
const isLowWater = (state) =>
  !state.autoRefill &&
  Number.isFinite(state.waterLevel) &&
  Number.isFinite(state.waterRefillLevel) &&
  state.waterLevel <= state.waterRefillLevel;
const tank = (state) => {
  if (!Number.isFinite(state.waterLevel)) return '—';
  const mm = state.waterLevel;
  const fullMm = ui.waterFullMm > 0 ? ui.waterFullMm : 80;
  if (ui.waterUnit === 'pct') return Math.min(100, Math.max(0, Math.round((mm / fullMm) * 100))) + '%';
  if (ui.waterUnit === 'ml') return '≈' + Math.max(0, Math.round((mm / fullMm) * ui.waterFullMl)) + ' mL';
  return Math.trunc(mm) + ' mm';
};
function renderUpdateBanner(state) {
  if (!ui.availableUpdate || state.mode !== 'live') return '';
  if (['espresso', 'steam', 'hotwater', 'flush', 'steamrinse'].includes(state.machineState)) return '';
  if (ui.updateApplied) {
    return `<div class="update-banner" role="status">
      <span>${tr(`已更新至 ${ui.availableUpdate.version}，刷新页面即可生效`, `Updated to ${ui.availableUpdate.version}. Reload to apply.`)}</span>
      <div class="update-banner-actions">
        <button class="btn-primary sm" data-action="reload-page">${tr('立即刷新', 'Reload')}</button>
      </div>
    </div>`;
  }
  return `<div class="update-banner" role="status">
    <span>${tr(`发现 CremaFlow 新版本 ${ui.availableUpdate.version}`, `New CremaFlow ${ui.availableUpdate.version} available`)}</span>
    <div class="update-banner-actions">
      <button class="btn-primary sm" data-action="apply-skin-update" ${ui.updatingSkin ? 'disabled' : ''}>${ui.updatingSkin ? tr('更新中…', 'Updating…') : tr('立即更新', 'Update Now')}</button>
      <button class="pill-btn sm" data-action="dismiss-update" aria-label="${tr('今日不再提示', 'Dismiss')}">×</button>
    </div>
  </div>`;
}

function getSafetyBarData(s) {
  const active = isActiveRunState(s.machineState);
  const show = Boolean(active || s.starting || s.stopStatus);
  const processPage = ['ready', 'extract', 'steam'].includes(ui.page);
  const localStop = processPage && (!ui.extractFullscreen || s.machineState === 'espresso');
  let status = '';
  if (s.stopStatus === 'failed')
    status = tr(
      '停机未确认，请立即核对机器并使用实体停止键',
      'Stop unconfirmed. Check machine and use physical stop.',
    );
  else if (s.stopStatus) status = tr('正在确认停机…', 'Confirming stop…');
  else if (s.starting) status = tr('启动状态未确认', 'Start unconfirmed');
  else if (s.mode === 'live' && s.noMachineAtStartup)
    status = tr('未连接咖啡机，可在设置中开启演示', 'No machine connected. Demo is available in Settings.');
  else if (s.mode === 'live' && (!s.connected || s.stale))
    status = tr('机器状态未知，请核对设备', 'Machine status unknown');
  else if (s.saving) status = tr('配方写入中，等待回读…', 'Waiting for settings confirmation…');
  else if (s.mode === 'live' && !s.workflowReady)
    status = tr('配方未确认，核对机器设置后重新同步', 'Check machine settings and resync');
  else if (s.mode === 'live' && s.ghcRequired === null)
    status = tr('未读到 GHC 状态，请重新同步', 'GHC status unavailable. Please resync.');
  else if (s.mode === 'live' && s.ghcRequired === true && !show && (!processPage || ui.quickPanelOpen))
    status = tr('GHC 机身控制已启用，请用机身按键启动', 'GHC enabled. Use machine controls to start.');
  if (!show && !status) return null;
  const retry =
    s.mode === 'live' && s.connected && !s.saving && !show && (!s.workflowReady || s.ghcRequired === null);
  // The mode-specific button already explains GHC. Keep connection and stop warnings visible.
  if (localStop && show && !status) return null;
  return { show, localStop, status, retry, text: status || esc(s.machineState.toUpperCase()) };
}

function shouldDockSafetyInQuickPanel(s) {
  if (!ui.quickPanelOpen || !canOpenQuickPanel(s)) return false;
  const info = getSafetyBarData(s);
  return Boolean(info && !info.show);
}

function safetyBar(s) {
  const info = getSafetyBarData(s);
  if (!info) return '';
  if (!info.show && shouldDockSafetyInQuickPanel(s)) return '';
  return `<div class="guard-bar" role="status">${info.text}
 ${info.retry ? '<button class="pill-btn" data-action="sync">' + tr('重新同步', 'Resync') + '</button>' : ''}
 ${info.show && !info.localStop ? '<button class="guard-stop" data-action="stop">' + t(ui.lang, 'stop') + '</button>' : ''}</div>`;
}

function savePrefs() {
  const payload = {
    theme: ui.theme,
    lang: ui.lang,
    showGhost: ui.showGhost,
    showGhc: ui.showGhc,
    showAutoRefill: ui.showAutoRefill,
    waterUnit: ui.waterUnit,
    waterFullMm: ui.waterFullMm,
    waterFullMl: ui.waterFullMl,
    flushSeconds: ui.flushSeconds,
    chimeEnabled: ui.chimeEnabled,
    chimeTone: ui.chimeTone,
    beanAutoDeduct: ui.beanAutoDeduct,
    beanLowStock: ui.beanLowStock,
    beanSyncDefaults: ui.beanSyncDefaults,
    historyAutoCleanDays: ui.historyAutoCleanDays,
    favoriteSlots: ui.favoriteSlots,
    slotsCustomized: ui.slotsCustomized,
    screensaverEnabled: ui.screensaverEnabled,
    screensaverMinutes: ui.screensaverMinutes,
    screensaverTheme: ui.screensaverTheme,
    recipeLocked: ui.recipeLocked,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {}
  if (typeof bridge !== 'undefined' && bridge.mode === 'live') {
    bridge.saveKv('prefs', payload);
  }
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', ui.theme);
  document.documentElement.lang = ui.lang === 'en' ? 'en' : ui.lang === 'zh-TW' ? 'zh-TW' : 'zh-CN';
}

function isConfirmBlocked(state) {
  if (ui.confirmModal?.allowAnyState) return false;
  return (
    state.mode === 'live' &&
    (state.machineState !== 'idle' || state.stale || !state.connected || Boolean(state.stopStatus))
  );
}

function closeConfirmModal(result = false) {
  const modal = ui.confirmModal;
  if (!modal) return false;
  ui.confirmModal = null;
  modal.resolve(result);
  return true;
}

function confirmFlushTime(currentTimeout, seconds) {
  return new Promise((resolve) => {
    if (isConfirmBlocked(bridge.state)) {
      resolve(false);
      return;
    }
    ui.confirmModal = { currentTimeout, seconds, resolve };
    render();
  });
}

function confirmDialog({ title, body, okLabel, cancelLabel, danger = false, allowAnyState = false }) {
  return new Promise((resolve) => {
    if (!allowAnyState && isConfirmBlocked(bridge.state)) {
      showToast(tr('机器未连接或非空闲，暂不可执行该操作', 'Machine offline or not idle'));
      resolve(false);
      return;
    }
    ui.confirmModal = { title, body, okLabel, cancelLabel, danger, allowAnyState, resolve };
    render();
  });
}

function showToast(msg) {
  ui.toast = msg;
  render();
  setTimeout(() => {
    if (ui.toast === msg) {
      ui.toast = null;
      document.getElementById('app-toast')?.remove();
    }
  }, 1800);
}

function initDefaultFavoriteSlots() {
  // Auto-populate first 3 slots with real Decaid profiles if user hasn't customized yet
  const anyMatched = ui.favoriteSlots.some((id) => id && bridge.profiles.some((p) => p.id === id));
  if (!anyMatched && !ui.slotsCustomized && bridge.profiles.length) {
    ui.favoriteSlots = [
      bridge.profiles[0]?.id || null,
      bridge.profiles[1]?.id || null,
      bridge.profiles[2]?.id || null,
      null,
      null,
    ];
  }
}

// Session-only measurements, never copy the planned yield or the empty cup weight.
let lastYield = null;
const bridge = new DecaidBridge(
  (state) => {
    if (state.profilesRevision !== prevProfilesRevision && !state.profilesLoading) {
      prevProfilesRevision = state.profilesRevision;
      initDefaultFavoriteSlots();
    }
    const key = [
      state.mode,
      state.connected,
      state.noMachineAtStartup,
      bridge.canSwitchDemo,
      state.machineName,
      state.stale,
      state.scaleConnected,
      state.scaleStale,
      state.stopStatus,
      state.starting,
      state.workflowReady,
      state.ghcRequired,
      state.saving,
      bridge.command,
      state.revision,
      state.live.purging,
      state.liveShotSync?.sessionId,
      state.liveShotSync?.status,
      state.liveShotSync?.shotId,
      state.liveShotSync?.detailLoaded,
    ].join('/');
    const profilesChanged = state.profilesRevision !== prevProfilesRenderRev;
    prevProfilesRenderRev = state.profilesRevision;
    const stateChanged = state.machineState !== prevMachineState || key !== prevUiKey;
    prevUiKey = key;
    const justStopped = state.stopped && state.stopped !== lastStop;
    lastStop = state.stopped;
    if (state.machineState !== prevMachineState && ['espresso','steam','hotwater'].includes(state.machineState))
      Object.assign(sceneMotion,{scene:null,finish:null,tick:null,surfaceMass:null});
    const overlaysDismissed = isActiveRunState(state.machineState) ? dismissOverlaysForRun() : false;
    const modalDismissed = ui.confirmModal && isConfirmBlocked(state) && closeConfirmModal(false);
    syncLiveRecap(state);
    if (lastYield?.mode !== state.mode) lastYield = null;
    if (ui.recapShot && Number.isFinite(ui.recapShot.yield))
      lastYield = { mode: state.mode, grams: ui.recapShot.yield };
    if(state.mode==='demo' && prevMachineState==='espresso' && state.machineState==='idle' && isServiceProfile(bridge.getActiveProfile())){
      ui.recapShot=null;ui.extractScrub=null;ui.extractFullscreen=false;
      ui.page='ready';lastYield=null;state.stopped=null;bridge.stopFrame=null;
      showToast(justStopped?tr('方案演示已停止','Simulation stopped'):tr('方案演示完成','Simulation complete'));
      render();
    } else if (justStopped) {
      if (state.stopped.kind === 'espresso') {
        const grams = state.stopped.live?.weight;
        lastYield = { mode: state.mode, grams: state.stopped.scaleStale ? null : grams };
      }
      pendingAutoUploadSessionId = null;
      ui.recapShot = null;
      ui.extractScrub = null;
      ui.page = state.stopped.kind === 'espresso' ? 'extract' : 'steam';
      if (ui.page === 'steam') ui.steamTab = state.stopped.kind === 'steam' ? 'steam' : 'water';
      render();
    } else if (state.machineState === 'espresso' && prevMachineState !== 'espresso') {
      pendingAutoUploadSessionId = null;
      ui.recapShot = null;
      ui.extractScrub = null;
      ui.copilotTaste = null;
      lastYield = null;
      ui.firstDropPlayed = false;
      ui.page = 'extract';
      render();
    } else if (prevMachineState === 'espresso' && state.machineState === 'idle' && !state.stopStatus) {
      if (ui.chimeEnabled) playChime(ui.chimeTone);
      ui.extractFullscreen = false;
      ui.scrubSample = null;
      ui.extractScrub = null;
      if (state.mode === 'live') {
        const sync = state.liveShotSync;
        const confirmedShot = sync?.status === 'matched' && sync.shot?.id ? sync.shot : null;
        ui.selectedShotId = confirmedShot?.id || null;
        const recapSamples = state.samples.length > 1 ? state.samples.slice() : (confirmedShot?.samples || []).slice();
        if (recapSamples.length > 1) {
          const lastPt = recapSamples[recapSamples.length - 1];
          const profile = bridge.getActiveProfile();
          ui.recapShot = confirmedShot
            ? {
                ...confirmedShot,
                id: confirmedShot.id,
                sessionId: sync.sessionId,
                syncStatus: 'matched',
                samples: recapSamples,
                dose: confirmedShot.dose || state.dose,
                yield: confirmedShot.yield || (Number.isFinite(lastPt?.weight) ? +lastPt.weight.toFixed(1) : +state.live.weight.toFixed(1)),
                targetYield: state.targetYield,
                duration: Number.isFinite(confirmedShot.duration) ? confirmedShot.duration : (Number.isFinite(lastPt?.t) ? +lastPt.t.toFixed(1) : +state.live.elapsed.toFixed(1)),
              }
            : {
                id: null,
                sessionId: sync?.sessionId ?? null,
                syncStatus: sync?.status || 'syncing',
                profileId: profile?.id || state.profileId,
                profileTitle: profile?.title || { zh: '当前方案', en: 'Current Profile' },
                dose: state.dose,
                yield: Number.isFinite(lastPt?.weight) ? +lastPt.weight.toFixed(1) : +state.live.weight.toFixed(1),
                targetYield: state.targetYield,
                duration: Number.isFinite(lastPt?.t) ? +lastPt.t.toFixed(1) : +state.live.elapsed.toFixed(1),
                samples: recapSamples,
                beanZh: state.bean?.nameZh || '',
                beanEn: state.bean?.nameEn || '',
                interrupted: false,
              };
          ui.page = 'extract';
          if (ui.decentCloud.token && ui.decentCloud.autoUpload) {
            if (confirmedShot?.id) {
              if (!ui.decentCloud.uploadedIds?.[confirmedShot.id] && !autoUploadedShotIds.has(confirmedShot.id)) {
                autoUploadedShotIds.add(confirmedShot.id);
                triggerDecentShotUpload(ui.recapShot, true);
              }
            } else if (sync?.sessionId != null) {
              pendingAutoUploadSessionId = sync.sessionId;
            }
          }
        } else {
          ui.recapShot = null;
          ui.page = 'ready';
        }
      } else {
        const latestShot = state.history[0] || null;
        ui.selectedShotId = latestShot?.id || null;
        const recapSamples = state.samples.length > 1 ? state.samples.slice() : (latestShot?.samples || []).slice();
        if (recapSamples.length > 1) {
          const lastPt = recapSamples[recapSamples.length - 1];
          const profile = bridge.getActiveProfile();
          ui.recapShot = latestShot && Math.abs((latestShot.duration || 0) - (lastPt?.t || 0)) < 3
            ? { ...latestShot, samples: recapSamples, targetYield: state.targetYield, dose: state.dose }
            : {
                id: latestShot?.id || null,
                profileId: profile?.id || state.profileId,
                profileTitle: profile?.title || { zh: '当前方案', en: 'Current Profile' },
                dose: state.dose,
                yield: Number.isFinite(lastPt?.weight) ? +lastPt.weight.toFixed(1) : +state.live.weight.toFixed(1),
                targetYield: state.targetYield,
                duration: Number.isFinite(lastPt?.t) ? +lastPt.t.toFixed(1) : +state.live.elapsed.toFixed(1),
                samples: recapSamples,
                beanZh: state.bean?.nameZh || '',
                beanEn: state.bean?.nameEn || '',
                interrupted: false,
              };
          ui.page = 'extract';
        } else {
          ui.recapShot = null;
          ui.page = 'ready';
        }
      }
      lastYield = { mode: state.mode, grams: ui.recapShot?.yield ?? state.samples.at(-1)?.weight };
      render();
    } else if (stateChanged || modalDismissed || overlaysDismissed) {
      // Re-render once on actual machine state transitions (e.g. idle <-> steam)
      render();
    } else if (profilesChanged) {
      if (ui.page !== 'profiles' || !updateProfilesPartialDOM(state)) render();
      else updateTopBarLiveDOM(state);
    } else if (ui.page === 'extract' && state.machineState === 'espresso') {
      updateExtractLiveDOM(state);
    } else if (ui.page === 'steam' && (state.machineState === 'steam' || state.machineState === 'hotwater')) {
      updateSteamLiveDOM(state);
    } else {
      // CRITICAL: Never rebuild full DOM on WebSocket telemetry ticks while idle/browsing
      // (otherwise scrolling in Profiles or Settings snaps back to top!)
      updateTopBarLiveDOM(state);
    }
    prevMachineState = state.machineState;
  },
  (notice) => {
    showToast(tr(notice.zh, notice.en));
  },
);

function localize(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return esc(ui.lang === 'zh-TW' ? toTrad(obj) : obj);
  if (ui.lang === 'zh-TW') return esc(obj['zh-TW'] || toTrad(obj.zh || obj.en || ''));
  return esc(obj[ui.lang] || obj.zh || obj.en || '');
}

function ensureParamBaseline(state) {
  if (!state.profileId) return null;
  if (!ui.paramBaseline || ui.paramBaseline.profileId !== state.profileId) {
    const p = bridge.getActiveProfile();
    ui.paramBaseline = {
      profileId: state.profileId,
      dose: Number.isFinite(p?.dose) && p.dose > 0 ? +p.dose.toFixed(1) : +state.dose.toFixed(1),
      targetYield: Number.isFinite(p?.yield) && p.yield > 0 ? +p.yield.toFixed(1) : +state.targetYield.toFixed(1),
      targetTemp: Number.isFinite(p?.temp) && p.temp > 0 ? +p.temp.toFixed(1) : +state.targetTemp.toFixed(1),
    };
  }
  return ui.paramBaseline;
}

function iconCup() {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>`;
}

function iconDrop() {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;
}

function iconWater() {
  return `<svg class="stat-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l5.2 6.2a6.8 6.8 0 1 1-10.4 0z"/></svg>`;
}

function iconScale() {
  return `<svg class="stat-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M7 10h10"/><circle cx="12" cy="15" r="1.5"/></svg>`;
}

function iconTemp() {
  return `<svg class="stat-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0Z"/><path d="M12 11v6"/></svg>`;
}

function iconMoon() {
  return `<svg class="btn-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/></svg>`;
}

function iconSun() {
  return `<svg class="btn-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`;
}

function iconChart() {
  return `<svg class="btn-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19h18"/><path d="M5 15l4.5-5 4 3 5.5-7"/></svg>`;
}

function iconPower() {
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>`;
}
function iconGear(size = 15) {
  return `<svg class="btn-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 .99-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51.99H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`;
}

function iconSliders(size = 15, knobFill = 'var(--bg)') {
  return `<svg class="btn-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2.2" fill="${knobFill}"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2.2" fill="${knobFill}"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="10" cy="18" r="2.2" fill="${knobFill}"/></svg>`;
}

function canOpenQuickPanel(state = bridge.state) {
  if (ui.page !== 'ready') return false;
  const busyState = isActiveRunState(state.machineState);
  return !busyState && !state.starting && !state.stopStatus;
}

function iconPlay() {
  return `<svg class="btn-ico" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.03 4.75a1 1 0 0 0-1.53.85Z"/></svg>`;
}

function iconGhc() {
  return `<svg class="btn-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="10" rx="3"/><path d="M9 15v3a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-3"/><circle cx="12" cy="10" r="1.5"/></svg>`;
}

function iconDockSteam() {
  return `<svg class="dock-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18c-1.2-1.8-1.2-3.4 0-5.2s1.2-3.4 0-5.2"/><path d="M12 19c-1.3-2-1.3-3.8 0-5.8s1.3-3.8 0-5.8"/><path d="M17 18c-1.2-1.8-1.2-3.4 0-5.2s1.2-3.4 0-5.2"/></svg>`;
}

function iconDockWater() {
  return `<svg class="dock-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l5.6 6.7a7.3 7.3 0 1 1-11.2 0Z"/><path d="M9.5 14.5a3.2 3.2 0 0 0 3.2 2.7"/></svg>`;
}

function iconDockFlush() {
  return `<svg class="dock-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14"/><path d="M7 7v2.2a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V7"/><path d="M8.5 15v2.5M12 14.5v3.5M15.5 15v2.5"/></svg>`;
}

function iconDockTare() {
  return `<svg class="dock-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h16"/><rect x="3" y="10" width="18" height="9" rx="2.5"/><path d="M9 14.5h6"/><path d="M12 5.5v2.5"/></svg>`;
}

function iconDockSettings() {
  return iconGear(19).replace('class="btn-ico"', 'class="dock-ico"');
}

function shortScaleName(rawName) {
  const raw = String(rawName ?? '').trim();
  if (!raw) return tr('蓝牙秤', 'Scale');
  let cleaned = raw
    .replace(/[-_#\s]+(?:[0-9a-f]{4,}|\d{3,})$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!cleaned) cleaned = raw;
  const words = cleaned.split(/\s+/).filter(Boolean);
  const modelBrands = new Set(['acaia', 'felicita', 'fellow', 'hiroia']);
  const generic = new Set(['scale', 'coffee', 'espresso', 'ble', 'mini', 'pro', 'plus', 's', 'v2', 'v3', 'sc']);
  let pick = words[0];
  if (words.length >= 2 && modelBrands.has(words[0].toLowerCase())) {
    const second = words[1];
    if (!generic.has(second.toLowerCase()) && second.length >= 3) pick = second;
  }
  if (/^[A-Z0-9]+$/.test(pick) || /^[a-z0-9]+$/.test(pick)) {
    pick = pick.charAt(0).toUpperCase() + pick.slice(1).toLowerCase();
  }
  if (pick.length > 10) pick = `${pick.slice(0, 9)}…`;
  return pick;
}

function renderTopWaterInner(state) {
  const low = isLowWater(state);
  const autoTag = state.autoRefill ? `<span class="stat-auto-tag">${tr('自动', 'Auto')}</span>` : '';
  const isLive = state.mode === 'live';
  const label = low
    ? tr('请加水', 'Low')
    : isLive
      ? tr('水位', 'Level')
      : ui.lang === 'en'
        ? 'Water'
        : tr('<span class="stat-label-extra">剩余</span>水量', 'Water');
  return `${iconWater()}<span class="stat-label">${label}</span><span class="stat-val">${esc(tank(state))}</span>${autoTag}`;
}

function renderTopScaleInner(state) {
  if (!state.scaleConnected) {
    return `${iconScale()}<span class="stat-label stat-offline">${tr('秤未连接', 'No Scale')}</span><span class="dot off"></span>`;
  }
  const name = shortScaleName(state.scaleName);
  const val = reading(state, state.scaleWeight, true);
  const unit = val === '—' ? '' : '<span class="stat-unit">g</span>';
  return `${iconScale()}<span class="stat-label scale-name" title="${esc(state.scaleName)}">${esc(name)}</span><span class="stat-val">${esc(val)}</span>${unit}<span class="dot${state.scaleStale ? ' off' : ''}"></span>`;
}

function renderTopTempInner(state) {
  const val = reading(state, state.live.temp);
  const unit = val === '—' ? '' : '<span class="stat-unit">°C</span>';
  return `${iconTemp()}<span class="stat-label">${tr('水温', 'Temp')}</span><span class="stat-val">${esc(val)}</span>${unit}`;
}

function renderTopBar(state) {
  const isSubPage = ['profiles', 'history', 'settings'].includes(ui.page) || (ui.page === 'extract' && !ui.recapShot && state.machineState !== 'espresso' && !state.stopped);
  const brandFull = ui.theme === 'crema' ? t(ui.lang, 'brandCrema') : t(ui.lang, 'brandNaked');
  const brandLabel = ui.theme === 'crema' ? tr('映杯', 'Crema') : tr('鎏金', 'Naked');
  const active =
    state.machineState === 'espresso' || state.machineState === 'steam' || state.machineState === 'hotwater';
  const isRecap = ui.page === 'extract' && Boolean(ui.recapShot) && state.machineState !== 'espresso' && !state.stopped;
  const profile = bridge.getActiveProfile();

  let badgeText = t(ui.lang, 'readyIdle');
  if (state.machineState === 'espresso') {
    badgeText = `${t(ui.lang, 'stagePrefix', state.stageIndex || 1, profile.steps.length)} · ${stage15(state.stageName)}`;
  } else if (state.machineState === 'steam') {
    badgeText = t(ui.lang, 'steaming');
  } else if (state.machineState === 'hotwater') {
    badgeText = t(ui.lang, 'dispensing');
  } else if (isRecap) {
    badgeText = tr('萃取完成', 'Finished');
  }

  if (state.stopped) badgeText = tr('已手动停止', 'Stopped manually');
  if (state.mode === 'live' && state.noMachineAtStartup) badgeText = tr('未连接', 'Offline');
  else if (state.mode === 'live' && (state.stale || !state.connected)) badgeText = tr('状态未知', 'Unknown');
  else if (state.machineState === 'sleeping') badgeText = tr('休眠中', 'Sleeping');
  else if (state.machineState === 'flush') badgeText = tr('冲洗中', 'Flushing');
  else if (!active && state.machineState !== 'idle' && !isRecap) badgeText = esc(state.machineState);
  else if (isGhcUnknown(state) && !active && !state.stopped && !isRecap) badgeText = tr('正在确认启动方式', 'Checking start mode');


  return `
  <header class="topbar topbar-v13${ui.page === 'extract' ? ' on-extract' : ''}">
    <div class="topbar-left">
      ${
        isSubPage
          ? `<button class="icon-btn topbar-back" data-action="go" data-page="${ui.page !== 'extract' && state.machineState === 'espresso' ? 'extract' : 'ready'}">← ${t(ui.lang, 'back')}</button>`
          : ''
      }
      <div class="brand-mark" data-action="go" data-page="ready" title="${esc(brandFull)}">
        ${ui.theme === 'crema' ? iconCup() : iconDrop()}
        <span class="brand-title">${brandLabel}</span>
      </div>
      ${
        isRecap
          ? `<button class="topbar-recipe-pill tabular" data-action="go" data-page="ready" title="${tr('返回待机微调配方', 'Back to edit recipe')}">
              ${tr('下次', 'Next')} ${state.dose.toFixed(0)}g → ${state.targetYield.toFixed(0)}g · ${state.targetTemp.toFixed(0)}°C ▾
            </button>`
          : ''
      }
    </div>

    <div class="topbar-center topbar-hw-primary">
      ${
        ui.page === 'ready'
          ? `<button type="button" class="stat-chip stat-machine is-quick-trigger" data-action="open-quick-panel" data-tab="devices" data-focus="machine" ${canOpenQuickPanel(state) ? '' : 'disabled'} title="${esc(state.machineName)}">${esc(state.machineName)}</button>
             <span class="topbar-sep"></span>
             ${ui.showAutoRefill ? `<button type="button" id="top-water" class="stat-chip js-top-water is-quick-trigger${isLowWater(state) ? ' is-low-water' : ''}" data-action="open-quick-panel" data-tab="devices" data-focus="water" ${canOpenQuickPanel(state) ? '' : 'disabled'}>${renderTopWaterInner(state)}</button><span class="topbar-sep"></span>` : ''}
             <button type="button" id="top-scale" class="stat-chip js-top-scale is-quick-trigger${state.scaleConnected ? '' : ' is-disconnected'}" data-action="open-quick-panel" data-tab="devices" data-focus="scale" ${canOpenQuickPanel(state) ? '' : 'disabled'}>${renderTopScaleInner(state)}</button>
             <span class="topbar-sep"></span>
             <button type="button" id="top-temp" class="stat-chip js-top-temp is-quick-trigger" data-action="open-quick-panel" data-tab="common" data-focus="temp" ${canOpenQuickPanel(state) ? '' : 'disabled'}>${renderTopTempInner(state)}</button>`
          : `<span class="stat-chip stat-machine" title="${esc(state.machineName)}">${esc(state.machineName)}</span>
             <span class="topbar-sep"></span>
             ${ui.showAutoRefill ? `<span id="top-water" class="stat-chip js-top-water${isLowWater(state) ? ' is-low-water' : ''}">${renderTopWaterInner(state)}</span><span class="topbar-sep"></span>` : ''}
             <span id="top-scale" class="stat-chip js-top-scale${state.scaleConnected ? '' : ' is-disconnected'}">${renderTopScaleInner(state)}</span>
             <span class="topbar-sep"></span>
             <span id="top-temp" class="stat-chip js-top-temp">${renderTopTempInner(state)}</span>`
      }
    </div>

    <div class="topbar-right">
      <span class="status-badge ${active ? '' : isRecap ? 'is-recap' : 'idle'}">
        <span class="dot ${active ? 'pulse' : ''}"></span>
        <span class="status-text">${badgeText}</span>
      </span>
      ${state.mode === 'demo' ? `<span class="status-badge idle demo-badge">${t(ui.lang, 'demoTag')}</span>` : ''}
      ${
        ui.page === 'ready'
          ? `<button class="icon-btn square ${ui.recipeLocked ? 'active' : ''}" data-action="toggle-recipe-lock" title="${ui.recipeLocked ? tr('配方已锁定（点击解锁）', 'Recipe locked (tap to unlock)') : tr('锁定配方防误触', 'Lock recipe against wet-hand touches')}" aria-label="${tr('配方防误触锁', 'Recipe Lock')}">${ui.recipeLocked ? '🔒' : '🔓'}</button>`
          : ''
      }
      <button class="icon-btn" data-action="toggle-theme" title="${tr('切换主题', 'Switch Theme')}">${ui.theme === 'crema' ? `${iconMoon()}<span>${tr('鎏金', 'Night')}</span>` : `${iconSun()}<span>${tr('映杯', 'Day')}</span>`}</button>
      <button class="icon-btn" data-action="toggle-lang">${ui.lang === 'zh' ? '简体' : ui.lang === 'zh-TW' ? '繁體' : 'EN'}</button>
      <button class="icon-btn square ${ui.page === 'settings' ? 'active' : ''}" data-action="go" data-page="settings" title="${t(ui.lang, 'settings')}" aria-label="${t(ui.lang, 'settings')}">${iconGear(19)}${t(ui.lang, 'settings')}</button>
      <button class="icon-btn square ${state.machineState === 'sleeping' ? 'active' : ''}" data-action="machine-sleep-toggle" data-power="${state.machineState==='sleeping'?'wake':'sleep'}"  title="${state.machineState === 'sleeping' ? tr('唤醒机器', 'Wake Machine') : tr('长按 0.8 秒休眠','Hold 0.8s to sleep')}" aria-label="${state.machineState === 'sleeping' ? tr('唤醒机器', 'Wake Machine') : tr('长按 0.8 秒休眠','Hold 0.8s to sleep')}">${iconPower()}${state.machineState==='sleeping'?tr('唤醒','Wake'):tr('休眠','Sleep')}</button>
    </div>
  </header>`;
}

const BEAN_RECIPES_KEY = 'cremaflow.beanRecipes.v1';
const DRINK_TEMPLATES = [
  { id: 'latte', zh: '拿铁', en: 'Latte', nextKind: 'steam', presetId: 'latte', nextZh: '标准拿铁打奶 (158°C · 30s)', nextEn: 'Latte Steam (158°C · 30s)' },
  { id: 'flatwhite', zh: '澳白', en: 'Flat White', nextKind: 'steam', presetId: 'flatwhite', nextZh: '澳白微奶泡 (155°C · 25s)', nextEn: 'Flat White Steam (155°C · 25s)' },
  { id: 'americano', zh: '美式', en: 'Americano', nextKind: 'water', presetId: 'americano', nextZh: '美式兑水 (92°C · 120mL)', nextEn: 'Americano Water (92°C · 120mL)' },
];

function loadBeanRecipes() {
  try { return JSON.parse(localStorage.getItem(BEAN_RECIPES_KEY) || '{}') || {}; } catch { return {}; }
}
function saveBeanRecipeForBatch(batch, state) {
  if (!batch?.id) return;
  const map = loadBeanRecipes();
  const profile = bridge.getActiveProfile();
  map[batch.id] = {
    profileId: profile?.id || state.profileId,
    profileTitle: localize(profile?.title) || '',
    dose: +Number(state.dose || 18).toFixed(1),
    targetYield: +Number(state.targetYield || 36).toFixed(1),
    targetTemp: +Number(state.targetTemp || 92).toFixed(1),
    grind: batch.grind || '',
  };
  try { localStorage.setItem(BEAN_RECIPES_KEY, JSON.stringify(map)); } catch {}
}

function buildDialInCopilot(taste, shot, state) {
  if (!taste || taste === 'balanced' || !shot) return null;
  const dose = Number(shot.dose) || Number(state.dose) || 18;
  const curYield = Number(shot.targetYield || shot.yield) || Number(state.targetYield) || 36;
  const curTemp = Number(state.targetTemp) || 92;
  const ratio = (curYield / Math.max(1, dose)).toFixed(2);
  if (taste === 'sour') {
    const nextYield = Math.min(60, Math.round(curYield + Math.max(4, dose * 0.25)));
    const nextTemp = Math.min(96, +(curTemp + 1).toFixed(1));
    return {
      taste,
      desc: tr(
        `当前萃取率偏低（1:${ratio}），建议磨豆机调细 1 格，或拉长液重并小幅提温以补足甜感。`,
        `Under-extracted (1:${ratio}). Grind 1 step finer, or extend yield & raise temp for sweetness.`,
      ),
      cta: tr(`⚡ 应用下杯：${curYield.toFixed(0)}g → ${nextYield}g · ${nextTemp}°C`, `⚡ Next: ${curYield.toFixed(0)}g → ${nextYield}g · ${nextTemp}°C`),
      patch: { targetYield: nextYield, targetTemp: nextTemp },
    };
  }
  if (taste === 'bitter') {
    const nextYield = Math.max(18, Math.round(curYield - Math.max(4, dose * 0.2)));
    const nextTemp = Math.max(84, +(curTemp - 1.5).toFixed(1));
    return {
      taste,
      desc: tr(
        `可能存在过萃或苦涩尾韵（1:${ratio}），建议研磨调粗 1 格，或缩短液重并降温。`,
        `Possible over-extraction (1:${ratio}). Grind 1 step coarser, or shorten yield & lower temp.`,
      ),
      cta: tr(`⚡ 应用下杯：${curYield.toFixed(0)}g → ${nextYield}g · ${nextTemp}°C`, `⚡ Next: ${curYield.toFixed(0)}g → ${nextYield}g · ${nextTemp}°C`),
      patch: { targetYield: nextYield, targetTemp: nextTemp },
    };
  }
  const nextDose = Math.min(24, +(dose + 0.5).toFixed(1));
  const nextYield = Math.max(18, Math.round(curYield - 3));
  return {
    taste,
    desc: tr(
      `口感偏单薄水感（1:${ratio}），建议小幅加粉并微缩粉液比以提升醇厚度。`,
      `Thin body (1:${ratio}). Increase dose slightly and tighten ratio for more body.`,
    ),
    cta: tr(`⚡ 应用下杯：粉量 ${nextDose}g · 液重 ${nextYield}g`, `⚡ Next: ${nextDose}g dose · ${nextYield}g yield`),
    patch: { dose: nextDose, targetYield: nextYield },
  };
}

function renderSubBar(state) {
  if (ui.page !== 'ready' && ui.page !== 'extract') return '';
  if (ui.page === 'extract' && ui.extractFullscreen) return '';
  const batch = pantry ? currentBatch() : null;
  const beanTitle = batch ? esc(beanName(batch)) : tr('选择咖啡豆', 'Select bean');
  const isRecap = ui.page === 'extract' && Boolean(ui.recapShot) && state.machineState !== 'espresso' && !state.stopped;
  const recapShot = isRecap ? ui.recapShot : null;
  const curDrink = ui.drinkQueue[0] || null;

  return `
  <div class="subbar-v13 ${isRecap ? 'is-recap-subbar' : ''}">
    <div class="subbar-left">
      ${
        isRecap && recapShot
          ? (() => {
              const ghost = ui.pinnedGhost?.samples?.length ? ui.pinnedGhost.samples : state.ghostSamples;
              const score = ui.showGhost ? computeConsistencyScore(recapShot.samples, ghost) : null;
              return `<span class="subbar-chip is-recap-tag">✓ ${tr('本杯复盘', 'Shot recap')}${score !== null ? ` · ${tr('一致性', 'Match')} ${score}%` : ''}</span>`;
            })()
          : ''
      }
      ${
        !isRecap
          ? `<button type="button" class="subbar-chip subbar-bean ${batch && (batch.left < state.dose || (ui.beanLowStock > 0 && batch.left <= ui.beanLowStock)) ? 'is-low-bean' : ''}" data-beans="open" ${isBeanActionBlocked() ? 'disabled' : ''}>
              <span class="subbar-bean-dot"></span>
              ${tr('豆仓','Beans')} <span class="subbar-bean-name">${beanTitle}</span>
              ${batch?.grind ? `<span class="subbar-muted">· ${tr('研磨', 'Grind')} ${esc(batch.grind)}</span>` : ''}
              ${batch && batch.left < state.dose ? `<span class="subbar-low-tag">${tr('余量不足', 'Low')}</span>` : ''}
            </button>
            ${
              curDrink
                ? `<button type="button" class="subbar-chip is-active" data-action="toggle-queue-menu">
                    ${tr('出品单', 'Queue')} (${ui.drinkQueue.length}) · ${tr(curDrink.zh, curDrink.en)}
                  </button>`
                : `<button type="button" class="subbar-chip" data-action="toggle-queue-menu">+ ${tr('出品单', 'Queue')}</button>`
            }`
          : ''
      }
      ${
        ui.page === 'ready'
          ? (() => {
              const pinnedCount = ui.favoriteSlots.filter((id) => id && bridge.profiles.some((p) => p.id === id)).length;
              return `<button class="subbar-chip nav-entry" data-action="go" data-page="profiles"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>${tr('方案库','Profiles')}</button><div class="fav-dropdown-wrap">
                <button type="button" class="subbar-chip ${ui.favMenuOpen ? 'is-active' : ''}" data-action="toggle-fav-menu">
                  ★ ${tr('常用方案', 'Presets')}${pinnedCount ? ` (${pinnedCount})` : ''} ▾
                </button>
                ${
                  ui.favMenuOpen
                    ? `<div class="fav-dropdown-menu">
                        <div class="fav-dropdown-head">
                          <span>${tr('常用 / 预设方案', 'Favorite & Preset Profiles')}</span>
                          <button type="button" class="fav-dropdown-all" data-action="go" data-page="profiles">${tr('全部方案库 ›', 'All profiles ›')}</button>
                        </div>
                        <div class="fav-dropdown-list">
                          ${ui.favoriteSlots
                            .map((slotId, idx) => {
                              const slotProfile = slotId ? bridge.profiles.find((p) => p.id === slotId) : null;
                              if (!slotProfile) {
                                return `<button type="button" class="fav-dropdown-item is-empty" data-action="assign-slot" data-slot="${idx}">+ ${tr(`添加常用方案 ${idx + 1}`, `Pin preset ${idx + 1}`)}</button>`;
                              }
                              const isCurrent = slotProfile.id === state.profileId;
                              return `<div class="fav-dropdown-item ${isCurrent ? 'is-current' : ''}">
                                <button type="button" class="fav-dropdown-pick" data-action="pick-slot" data-slot="${idx}" data-id="${esc(slotProfile.id)}">
                                  <span class="fav-dropdown-star">${isCurrent ? '●' : '★'}</span>
                                  <span class="fav-dropdown-name">${localize(slotProfile.title)}</span>
                                </button>
                                <button type="button" class="fav-dropdown-clear" data-action="clear-slot" data-slot="${idx}" title="${tr('移除收藏', 'Remove')}">×</button>
                              </div>`;
                            })
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }
              </div>`;
            })()
          : ''
      }
      ${
        ui.page === 'ready'
          ? `<button class="subbar-chip nav-entry ${ui.quickPanelOpen ? 'active' : ''}" data-action="toggle-quick-panel" ${canOpenQuickPanel(state) ? '' : 'disabled'} title="${tr('快捷控制中心', 'Quick Control')}" aria-label="${tr('快捷控制中心', 'Quick Control')}" aria-expanded="${ui.quickPanelOpen ? 'true' : 'false'}">${iconSliders(17, 'currentColor')}<span class="quick-trigger-label quick-trigger-label-full">${tr('快捷调节', 'Quick Control')}</span><span class="quick-trigger-label quick-trigger-label-short">${tr('快捷', 'Quick')}</span></button>`
          : ''
      }
      ${
        isRecap && recapShot?.id
          ? `<button class="subbar-chip ${ui.decentCloud.uploadedIds?.[recapShot.id] ? 'is-active' : ''}" data-action="decent-upload-shot" data-id="${esc(recapShot.id)}" ${ui.decentCloudBusy ? 'disabled' : ''}>${ui.decentCloudBusy ? tr('上传中…', 'Uploading…') : ui.decentCloud.uploadedIds?.[recapShot.id] ? tr('☁ 已同步 Decent ✓', '☁ Synced ✓') : tr('☁ 上传 Decent', '☁ Decent Cloud')}</button>
             <button class="subbar-chip" data-action="v120-open-share" data-id="${esc(recapShot.id)}">↗ ${tr('分享卡片', 'Share')}</button>`
          : isRecap && state.mode === 'live'
            ? `<span class="subbar-chip is-sync-pending" role="status">${recapShot?.syncStatus === 'unconfirmed' ? tr('等待同步（暂不可评分/上传）', 'Waiting for sync') : tr('正在同步本杯记录…', 'Syncing shot record…')}</span>`
            : ''
      }
    </div>

    <div class="subbar-right">
      ${
        !isRecap
          ? (() => {
              const prof = bridge.getActiveProfile();
              const steps = Array.isArray(prof?.steps) ? prof.steps : [];
              const totalDur = getPlannedDuration(prof);
              return `<span class="subbar-hw-text subbar-hw-fallback">
                ${
                  ui.page === 'ready'
                    ? `<button type="button" class="stat-machine is-quick-trigger" data-action="open-quick-panel" data-tab="devices" data-focus="machine" ${canOpenQuickPanel(state) ? '' : 'disabled'} title="${esc(state.machineName)}">${esc(state.machineName)}</button>
                       ${ui.showAutoRefill ? ` · <button type="button" class="js-top-water is-quick-trigger${isLowWater(state) ? ' is-low-water' : ''}" data-action="open-quick-panel" data-tab="devices" data-focus="water" ${canOpenQuickPanel(state) ? '' : 'disabled'}>${renderTopWaterInner(state)}</button>` : ''}
                       · <button type="button" class="js-top-scale is-quick-trigger${state.scaleConnected ? '' : ' is-disconnected'}" data-action="open-quick-panel" data-tab="devices" data-focus="scale" ${canOpenQuickPanel(state) ? '' : 'disabled'}>${renderTopScaleInner(state)}</button>
                       · <button type="button" class="js-top-temp is-quick-trigger" data-action="open-quick-panel" data-tab="common" data-focus="temp" ${canOpenQuickPanel(state) ? '' : 'disabled'}>${renderTopTempInner(state)}</button>`
                    : `<span class="stat-machine" title="${esc(state.machineName)}">${esc(state.machineName)}</span>
                       ${ui.showAutoRefill ? ` · <span class="js-top-water${isLowWater(state) ? ' is-low-water' : ''}">${renderTopWaterInner(state)}</span>` : ''}
                       · <span class="js-top-scale${state.scaleConnected ? '' : ' is-disconnected'}">${renderTopScaleInner(state)}</span>
                       · <span class="js-top-temp">${renderTopTempInner(state)}</span>`
                }
              </span>
              <span class="subbar-status-meta tabular">
                ${steps.length ? `<span><strong>${steps.length}</strong> ${tr('阶段', 'stages')}</span><span class="subbar-meta-sep">·</span><span>${tr('方案上限', 'Max')} <strong>${totalDur}s</strong></span>` : ''}
                ${batch ? `${steps.length ? '<span class="subbar-meta-sep">·</span>' : ''}<span>${tr('余豆', 'Stock')} <strong>${Math.round(batch.left)}g</strong></span>` : ''}
              </span>`;
            })()
          : ''
      }
      ${ui.page === 'extract' ? `<button class="subbar-chip ${ui.showResistance ? 'is-active' : ''}" data-action="toggle-resistance">${tr('阻力曲线', 'Resistance')}</button>` : ''}
      <button class="subbar-chip ${ui.showGhost ? 'is-active' : ''}" data-action="toggle-ghost">${ui.showGhost ? t(ui.lang, 'ghostOn') : t(ui.lang, 'ghostOff')}</button>
      <button class="subbar-chip" data-action="go" data-page="history">${tr('历史记录', 'History')}</button>
    </div>
  </div>
  ${
    ui.queueMenuOpen
      ? `<div class="queue-drawer-v13">
          <div class="queue-drawer-left">
            <span class="queue-drawer-title">${tr('连续出品队列', 'Drink Queue')}</span>
            ${DRINK_TEMPLATES.map((d) => `<button class="subbar-chip" data-action="queue-add" data-drink="${d.id}">+ ${tr(d.zh, d.en)}</button>`).join('')}
          </div>
          <div class="queue-drawer-right">
            ${
              ui.drinkQueue.length
                ? ui.drinkQueue
                    .map((d, idx) => `<span class="subbar-chip ${idx === 0 ? 'is-active' : ''}">${idx + 1}. ${tr(d.zh, d.en)}</span>`)
                    .join('') + `<button class="subbar-chip" data-action="queue-clear">${tr('清空', 'Clear')}</button>`
                : `<span class="subbar-muted">${tr('添加饮品后，萃取完成会自动递出下一步打奶/热水', 'Add drinks to chain brew → steam/water automatically')}</span>`
            }
          </div>
        </div>`
      : ''
  }
  ${
    ui.beanRecipePrompt && ui.page === 'ready'
      ? `<div class="bean-sync-banner">
          <div class="bean-sync-info">
            <strong>${tr('已切换豆子：', 'Bean: ')}${esc(ui.beanRecipePrompt.beanName)}</strong>
            <span>${tr('上次最佳配方', 'Saved recipe')}：${esc(ui.beanRecipePrompt.recipe.profileTitle || '')} · ${ui.beanRecipePrompt.recipe.dose}g → ${ui.beanRecipePrompt.recipe.targetYield}g · ${ui.beanRecipePrompt.recipe.targetTemp}°C</span>
          </div>
          <div class="bean-sync-actions">
            <button class="subbar-chip" data-action="dismiss-bean-recipe">${tr('仅换豆', 'Keep current')}</button>
            <button class="subbar-chip is-active" data-action="apply-bean-recipe">✓ ${tr('一键同步配方', 'Sync Recipe')}</button>
          </div>
        </div>`
      : ''
  }`;
}

const beanKey = 'cremaflow.beans.v1';
const beanIcon = `<svg viewBox="0 0 48 48" width="36" height="36" fill="none" aria-hidden="true">
  <g transform="rotate(32 24 24)"><ellipse cx="24" cy="24" rx="14" ry="20" fill="currentColor"/>
  <path d="M23 4C13 20 35 25 24 44" stroke="var(--bg)" stroke-width="2.5" stroke-linecap="round"/></g></svg>`;
const roastLabels = [['浅烘','Light'],['中浅烘','Medium light'],['中烘','Medium'],['中深烘','Medium dark'],['深烘','Dark']];
let pantry, beanDialog, beanQuery = '', beanFilter = 'all', beanSaved = true;
let storageConflict = false;
let beanDirty = false;
let beanSuspended = false;
let viewedBatch = null;
let beanScroll = 0;
function allowDiscard() {
  return !beanDirty || window.confirm(tr('放弃尚未保存的修改？','Discard unsaved edits?'));
}

function beanDate(daysAgo = 0) {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo)).toISOString().slice(0,10);
}
function restDays(record) {
  return record.roasted ? Math.round((Date.parse(beanDate()) - Date.parse(record.roasted)) / 86400000) : null;
}
function samplePantry() { return {records:[],active:null}; }
function currentBatch() {
  return pantry.records.find(record => record.id === pantry.active && !record.archived);
}
function beanName(record) {
  return ui.lang === 'en' && record.en ? record.en : ui.lang === 'zh-TW' ? toTrad(record.name) : record.name;
}
function savePantry() {
  if (!storageConflict) {
    try {
      localStorage.setItem(beanKey,JSON.stringify(pantry));
      beanSaved = true;
    } catch { beanSaved = false; }
  } else beanSaved = false;
  syncBean();
}
function syncBean() {
  const current = currentBatch();
  bridge.state.bean = current ? {
    nameZh:current.name,nameEn:current.en || current.name,remainingG:current.left,roastDays:restDays(current) ?? '—',
  } : {nameZh:'未选豆',nameEn:'No beans selected',remainingG:0,roastDays:'—'};
}
function usesCoffee(profile) {
  return !['utility','tea'].includes(profileGroup(profile)) &&
    !['water','hotwater','steam','flush','test'].includes(profile.raw?.beverage_type);
}
function beanHistory(shot) {
  if (shot.beanStatus === 'other') return tr('非咖啡萃取 · 未扣豆','No coffee used');
  const name = esc(ui.lang === 'en' ? shot.beanEn : tr(shot.beanZh || '', shot.beanEn || ''));
  const batch = shot.batchDate ? ' · ' + esc(shot.batchDate) : '';
  const status = {
    low:tr('余量不足，未扣减','Insufficient stock, not deducted'),
    stopped:tr('中止未扣减','Stopped, not deducted'),
    none:tr('未扣减','No deduction'),
    used:tr('扣减 ','Used ') + shot.dose + ' g',
  }[shot.beanStatus];
  return name + batch + (status ? ' · ' + status : '');
}
function useDose(shot,profile,batch = currentBatch()) {
  if (!usesCoffee(profile)) {
    shot.beanStatus = 'other';
    return;
  }
  shot.batchId = batch?.id;
  shot.batchDate = batch?.roasted;
  if (!ui.beanAutoDeduct) {
    shot.beanStatus = 'none';
    return;
  }
  if (!batch || batch.archived || !(shot.dose > 0) || !(shot.yield > 0) || shot.interrupted || batch.left < shot.dose) {
    shot.beanStatus = shot.interrupted ? 'stopped' : batch && batch.left < shot.dose ? 'low' : 'none';
    return;
  }
  shot.beanStatus = 'used';
  batch.left = +(batch.left - shot.dose).toFixed(1);
  batch.opened ||= beanDate();
  if (!batch.left) {
    batch.archived = true;
    if (pantry.active === batch.id) pantry.active = null;
  }
  if (bridge.mode !== 'live') savePantry();
}
function beanMeter(batch) {
  const percent = Math.min(100,100 * batch.left / batch.total);
  const low = batch.left < Math.max(bridge.state.dose, ui.beanLowStock || 0);
  return `<span class="bean-meter ${low?'low':''}"><span class="bean-track"><i style="width:${percent}%"></i></span>
    <span><b>${batch.left}</b> / ${batch.total} g</span></span>`;
}
function beanAge(batch) {
  const days = restDays(batch);
  return days === null ? tr('未填烘焙日期','No roast date') : tr('养豆 '+days+' 天',days+' days off roast');
}
function isBeanActionBlocked() {
  return isActiveRunState(bridge.state.machineState);
}
function beanCard() {
  const batch = currentBatch();
  return `<button type="button" class="bean-card" data-beans="open" ${isBeanActionBlocked() ? 'disabled' : ''}>
    <span class="bean-flex"><span class="bean-emblem">${beanIcon}</span>
    <span class="bean-info"><strong>${batch ? esc(beanName(batch)) : tr('＋ 选择或添加咖啡豆','＋ Select or add beans')}</strong>
    <small>${batch ? beanAge(batch)+' · '+tr(...roastLabels[batch.roast])+(batch.grind ? ' · '+tr('研磨','Grind')+' '+esc(batch.grind) : '') : tr('我的咖啡豆','My beans')}</small></span>
    <span class="bean-more">${tr('切换豆子','Switch')} ›</span></span>
    ${batch ? beanMeter(batch) : ''}
    ${batch && batch.left < bridge.state.dose ? `<small class="low">${tr('余量不足一杯 · 本次不扣减','Low stock · No deduction')}</small>` : batch && ui.beanLowStock > 0 && batch.left <= ui.beanLowStock ? `<small class="low">${tr(`库存低于 ${ui.beanLowStock}g · 记得补豆`, `Below ${ui.beanLowStock}g · Time to restock`)}</small>` : ''}
    ${beanSaved ? '' : `<small class="low">${tr('未保存 · 请检查浏览器存储','Not saved · Check browser storage')}</small>`}
  </button>`;
}
function beanNav(title,right) {
  return `<header class="bean-flex"><button data-beans="back">← ${tr('返回','Back')}</button>
    <h2 id="bean-title">${title}</h2>${right}</header>`;
}
function beanList() {
  beanDirty = false;
  viewedBatch = null;
  const filters = [['all',tr('全部','All')],['active',tr('使用中','Current')],['opened',tr('已开封','Opened')],['archived',tr('归档','Archived')]];
  const matches = (batch,key) => key==='archived' ? batch.archived :
    !batch.archived && (key==='all' || (key==='active' ? batch.id===pantry.active : !!batch.opened));
  beanDialog.dataset.view = 'list';
  beanDialog.innerHTML = beanNav(tr('我的咖啡豆','My beans'),`<button class="bean-primary" data-beans="add">＋ ${tr('添加','Add')}</button>`) +
    `<div class="bean-tools">
      <input type="search" aria-label="${tr('搜索咖啡豆','Search coffee')}" placeholder="${tr('搜索名称、产地、烘焙商或风味','Search coffee, origin, roaster or flavor')}" value="${esc(beanQuery)}">
      <nav>${filters.map(([key,label])=>`<button data-beans="filter" data-key="${key}" aria-pressed="${key===beanFilter}">${label} <small>${pantry.records.filter(batch=>matches(batch,key)).length}</small></button>`).join('')}</nav>
    </div><div class="bean-list"></div>
    <footer>${beanSaved ? tr('仅保存在本机浏览器 · 仅完成咖啡萃取且余量充足时扣豆，手动停止不扣减','Local only · Completed coffee shots deduct one dose if stock is sufficient') : tr('当前浏览器无法保存，关闭后将丢失修改','Storage unavailable. Changes are temporary.')}</footer>`;
  const search = beanDialog.querySelector('input');
  function populate() {
    beanQuery = search.value;
    const batches = pantry.records.filter(batch => matches(batch,beanFilter) &&
      [batch.name,batch.en,batch.origin,batch.roaster,batch.flavor,batch.process,batch.variety,batch.roasted].join(' ').toLowerCase().includes(beanQuery.trim().toLowerCase()))
      .sort((first,second)=>Number(second.id===pantry.active)-Number(first.id===pantry.active));
    beanDialog.querySelector('.bean-list').innerHTML = batches.map(batch => {
      const selected = batch.id === pantry.active;
      const info = [batch.origin,batch.process,tr(...roastLabels[batch.roast]),beanAge(batch)].filter(Boolean).join(' · ');
      return `<article data-id="${esc(batch.id)}" class="${selected?'selected':''}">
        <button class="bean-pick" data-beans="details">
          <span class="bean-emblem roast-${batch.roast}">${beanIcon}</span>
          <span class="bean-info"><strong>${esc(beanName(batch))}</strong>
          <small>${esc(info)}</small><small>${esc([batch.roaster,batch.roasted,batch.flavor].filter(Boolean).join(' · '))}</small></span>
          <span class="bean-stock"><small>${selected?tr('✓ 使用中','✓ Current'):batch.archived?tr('已归档','Archived'):tr('剩余库存','Remaining')}${batch.example?tr(' · 示例',' · Sample'):''}</small>
          ${beanMeter(batch)}${batch.left < bridge.state.dose && !batch.archived ? `<small class="low">${tr('余量不足一杯','Low stock')}</small>` : ''}</span>
        </button>
        <div class="bean-actions">
          ${!selected && !batch.archived ? `<button data-beans="pick">${tr('选择该豆种','Select this coffee')}</button>` : ''}
          <button data-beans="edit">${tr('编辑','Edit')}</button>
        </div>
      </article>`;
    }).join('') || `${cfBeanEmpty(pantry.records.length,beanQuery,beanFilter)}`;
  }
  search.oninput = populate;
  populate();
  beanDialog.querySelector('.bean-list').scrollTop = beanScroll;
}
function beanDetails(batch) {
  beanDirty = false;
  viewedBatch = batch;
  beanDialog.dataset.view = 'details';
  const selected = batch.id === pantry.active;
  const dose = bridge.state.dose;
  const fields = [
    [tr('烘焙商','Roaster'),batch.roaster],
    [tr('国家 / 产地','Origin'),batch.origin],
    [tr('品种','Variety'),batch.variety],
    [tr('处理法','Process'),batch.process],
    [tr('烘焙程度','Roast'),tr(...roastLabels[batch.roast])],
    [tr('烘焙日期','Roasted'),batch.roasted],
    [tr('开封日期','Opened'),batch.opened || tr('未开封','Sealed')],
    [tr('默认参数','Default recipe'), batch.defaultDose || batch.defaultYield ? `${batch.defaultDose || '—'}g → ${batch.defaultYield || '—'}g` : '—'],
    [tr('风味描述','Flavor'),batch.flavor],
    [tr('备注','Notes'),batch.note],
  ];
  beanDialog.innerHTML = beanNav(tr('咖啡豆详情','Bean details'),`<button data-beans="edit">${tr('编辑','Edit')}</button>`) +
    `<section class="batch-details">
      <div class="bean-flex"><span class="bean-emblem roast-${batch.roast}">${beanIcon}</span>
        <div class="bean-info"><strong>${esc(beanName(batch))}</strong>
          <small>${beanAge(batch)}${selected?tr(' · 使用中',' · Current'):batch.archived?tr(' · 已归档',' · Archived'):''}</small>
        </div>
      </div>
      ${beanMeter(batch)}
      <small>${tr('每杯用粉 ','Dose ')}${dose} g · ${tr('预计还可制作 ','About ')}${Math.floor(batch.left / dose)}${tr(' 杯',' cups left')}</small>
      <dl>${fields.map(([title,value])=>`<div><dt>${title}</dt><dd>${esc(value || '—')}</dd></div>`).join('')}</dl>
    </section>
    <footer>${batch.archived ? tr('请先在编辑中恢复该批次','Restore this batch in Edit before selecting it') :
      `<button class="bean-primary" data-beans="pick">${tr('选择该豆种','Select this coffee')}</button>`}</footer>`;
}

function beanForm(existing, copy = false) {
  beanDirty = false;
  const editing = existing && !copy;
  const batch = {...existing};
  if (!editing) Object.assign(batch,{roasted:'',opened:'',total:batch.total || 250,left:batch.total || 250,note:''});
  const field = (key,label,type='text',attributes='') => `<label>${label}<input name="${key}" type="${type}" value="${esc(batch[key])}" ${attributes}></label>`;
  const dates = `max="${beanDate()}"`;
  beanDialog.dataset.view = 'edit';
  beanDialog.innerHTML = beanNav(editing ? tr('编辑咖啡豆','Edit beans') : copy ? tr('新批次','New batch') : tr('添加咖啡豆','Add beans'),
    `<button class="bean-primary" type="submit" form="batch-form">${tr('保存','Save')}</button>`) +
    `<form id="batch-form">
      <fieldset><legend>${tr('咖啡豆信息','Coffee')}</legend>
      ${field('name',tr('名称 *','Name *'),'text','required maxlength="80"')}
      ${field('roaster',tr('烘焙商','Roaster'))}
      ${field('origin',tr('国家 / 产地','Origin'))}
      ${field('variety',tr('品种','Variety'))}
      ${field('process',tr('处理法','Process'),'text','list="process-options"')}
      <datalist id="process-options">${[['日晒','Natural'],['水洗','Washed'],['蜜处理','Honey'],['厌氧','Anaerobic'],['湿刨','Wet hulled']].map(pair=>`<option value="${tr(...pair)}">`).join('')}</datalist>
      <label>${tr('烘焙程度','Roast')}<select name="roast">${roastLabels.map((pair,index)=>`<option value="${index}" ${index===(batch.roast??1)?'selected':''}>${tr(...pair)}</option>`).join('')}</select></label>
      </fieldset>
      <fieldset><legend>${tr('批次和库存','Batch and stock')}</legend>
      ${field('roasted',tr('烘焙日期','Roasted'),'date',dates)}${field('opened',tr('开封日期','Opened'),'date',dates)}
      ${field('total',tr('初始重量 (g)','Initial weight (g)'),'number','required min="0.1" step="0.1"')}
      ${field('left',tr('当前余量 (g)','Remaining (g)'),'number','required min="0" step="0.1"')}
      ${field('defaultDose',tr('默认粉量 (g，选填)','Default dose (g, optional)'),'number','min="12" max="24" step="0.5" placeholder="18"')}
      ${field('defaultYield',tr('默认液重 (g，选填)','Default yield (g, optional)'),'number','min="18" max="250" step="1" placeholder="36"')}
      ${field('grind',tr('常用研磨度（选填）','Grind setting (optional)'),'text','maxlength="40" placeholder="Niche 15"')}
      </fieldset>
      <fieldset><legend>${tr('品鉴记录','Tasting notes')}</legend>
      ${field('flavor',tr('风味描述','Flavor'))}${field('note',tr('备注','Notes'))}
      </fieldset>
      <div class="bean-warning" role="alert"></div>
      ${editing ? `<div class="bean-flex"><button type="button" data-beans="copy">${tr('＋ 同款新批次','＋ New batch')}</button>
        <button type="submit" data-beans="archive">${batch.archived?tr('保存并恢复','Save & restore'):tr('保存并归档','Save & archive')}</button></div>` : ''}
    </form>`;
  const form = beanDialog.querySelector('form');
  form.oninput = () => {beanDirty = true;};
  form.onkeydown = event => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
      event.preventDefault();
      form.requestSubmit();
    }
  };
  const fields = form.elements;
  const warning = message => {
    const notice = form.querySelector('.bean-warning');
    notice.textContent = message;
    notice.scrollIntoView({block:'nearest'});
  };
  let changed = !!editing;
  fields.left.oninput = () => {changed = true;};
  fields.total.oninput = () => {if (!changed) fields.left.value = fields.total.value;};
  const initialLeft = editing ? existing.left : null;
  form.onsubmit = event => {
    event.preventDefault();
    if (isBeanActionBlocked()) return warning(tr('请等萃取/蒸汽结束后保存', 'Wait until brewing finishes to save'));
    const toggleArchive = editing && event.submitter?.dataset.beans === 'archive';
    const data = {};
    new FormData(form).forEach((v, k) => { data[k] = v; });
    data.name = data.name.trim();
    data.grind = String(data.grind || '').trim();
    if (!data.name) return warning(tr('请填写咖啡豆名称','Enter a name'));
    for (const key of ['total','left','roast']) data[key] = Number(data[key]);
    if (editing && data.left === initialLeft) data.left = existing.left;
    for (const key of ['defaultDose','defaultYield']) {
      data[key] = data[key] === '' || data[key] == null ? null : Number(data[key]);
      if (data[key] != null && (!Number.isFinite(data[key]) || data[key] <= 0))
        return warning(tr('请检查默认粉量与液重','Check default dose and yield'));
    }
    if (!Number.isFinite(data.left) || !Number.isFinite(data.total) || data.total <= 0 || data.left < 0 || data.left > data.total)
      return warning(tr('请检查初始重量和余量','Check initial and remaining weights'));
    if (data.opened > beanDate() || data.roasted > beanDate()) return warning(tr('日期不能晚于今天','Date cannot be in the future'));
    if (data.roasted && data.opened && data.opened < data.roasted) return warning(tr('开封日期不能早于烘焙日期','Opening date precedes roasting'));
    if (toggleArchive && existing.archived && !data.left) return warning(tr('恢复前请填写剩余重量','Enter a positive remaining weight before restoring'));
    const record = editing ? existing : {id: (typeof crypto !== 'undefined' && crypto.randomUUID?.()) ?? (typeof crypto !== 'undefined' && crypto.getRandomValues ? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-') : `bean-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)};
    if (!editing) pantry.records.unshift(record);
    const archive = !data.left || (toggleArchive ? !existing.archived : !!(editing && existing.archived));
    if (record.name !== data.name) record.en = '';
    Object.assign(record,data,{example:false,archived:archive});
    if (archive && pantry.active === record.id) pantry.active = null;
    savePantry();
    beanDetails(record);
  };
  if (editing) {
    form.querySelector('[data-beans=copy]').onclick = () => {
      if (allowDiscard()) beanForm(existing,true);
    };
  }
}
function setupBeans() {
  try {
    const saved = localStorage.getItem(beanKey);
    pantry = saved == null ? samplePantry() : JSON.parse(saved);
    if ((pantry?.shots != null && !Array.isArray(pantry.shots)) || !Array.isArray(pantry?.records) || !pantry.records.every(batch =>
      typeof batch?.id === 'string' && typeof batch.name === 'string' &&
      Number.isInteger(batch.roast) && roastLabels[batch.roast] &&
      Number.isFinite(batch.total) && batch.total > 0 && Number.isFinite(batch.left) &&
      batch.left >= 0 && batch.left <= batch.total &&
      (!batch.roasted || Number.isFinite(Date.parse(batch.roasted)))
    )) throw Error('Invalid batch');
  } catch {
    storageConflict = true;
    pantry = samplePantry();
  }
  savePantry();
  // Demo runs in the installed skin never consume real inventory.
  bridge.onDose = shot => { shot.beanStatus = 'none'; };
  bridge.selectedBatch = () => currentBatch()?.id;
  bridge.restoreBean = shot => {
    const entry = pantry.shots?.find(item => item.id === shot.id);
    if (entry) Object.assign(shot, entry);
  };
  bridge.recordBean = (shot, run) => {
    if (!run || !shot.id || shot.id === 'undefined' || shot.id === 'null' ||
        pantry.shots?.some(item => item.id === shot.id)) return;
    const batch = pantry.records.find(item => item.id === run.batchId);
    if (!batch) return;
    shot.beanZh = batch.name;
    shot.beanEn = batch.en || batch.name;
    shot.dose ||= run.dose;
    shot.interrupted = run.stopped;
    useDose(shot,run.profile,batch);
    const {id,beanZh,beanEn,batchId,batchDate,beanStatus,dose} = shot;
    pantry.shots = [{id,beanZh,beanEn,batchId,batchDate,beanStatus,dose},
      ...(pantry.shots || [])].slice(0,200);
    savePantry();
  };
  beanDialog = document.createElement('dialog');
  beanDialog.className = 'bean-dialog';
  beanDialog.setAttribute('aria-labelledby','bean-title');
  document.body.append(beanDialog);
  beanDialog.oncancel = event => {
    if (!allowDiscard()) event.preventDefault();
  };
  beanDialog.onclose = () => { if (!isBeanActionBlocked()) render(); };
  document.addEventListener('click',event => {
    const button = event.target.closest('[data-beans]');
    if (!button || (isBeanActionBlocked() && button.dataset.beans !== 'back')) return;
    const action = button.dataset.beans;
    if (!button.isConnected) return;
    const record = viewedBatch ?? pantry.records.find(batch => batch.id === button.closest('article')?.dataset.id);
    if (beanDialog.dataset.view === 'list') beanScroll = beanDialog.querySelector('.bean-list').scrollTop;
    if (action === 'open') {
      if (!beanSuspended) {
        beanQuery = '';
        beanFilter = 'all';
        beanScroll = 0;
        beanList();
      }
      beanSuspended = false;
      if (typeof beanDialog.showModal === 'function') beanDialog.showModal();
      else beanDialog.setAttribute('open', '');
    } else if (action === 'back') {
      if (!allowDiscard()) return;
      if (beanDialog.dataset.view === 'edit' && viewedBatch) beanDetails(viewedBatch);
      else if (beanDialog.dataset.view !== 'list') beanList();
      else if (typeof beanDialog.close === 'function') beanDialog.close();
      else { beanDialog.removeAttribute('open'); beanDialog.onclose?.(); }
    } else if (action === 'filter') {
      beanFilter = button.dataset.key;
      beanScroll = 0;
      beanList();
    } else if (action === 'add') beanForm(null);
    else if (action === 'details' && record) beanDetails(record);
    else if (action === 'edit') beanForm(record);
    else if (action === 'pick' && record && !record.archived) {
      pantry.active = record.id;
      savePantry();
      const savedRecipe = loadBeanRecipes()[record.id];
      if (savedRecipe && bridge.idle) {
        ui.beanRecipePrompt = { beanName: beanName(record), recipe: savedRecipe };
      } else {
        ui.beanRecipePrompt = null;
      }
      if (ui.beanSyncDefaults && bridge.idle && (bridge.mode === 'demo' || bridge.state.workflowReady)) {
        if (Number.isFinite(record.defaultDose) && record.defaultDose >= 12 && record.defaultDose <= 24)
          bridge.updateParam('dose', record.defaultDose);
        if (Number.isFinite(record.defaultYield) && record.defaultYield >= 18)
          bridge.updateParam('targetYield', Math.min(bridge.mode === 'demo' ? 500 : 90, record.defaultYield));
      }
      ui.page = 'ready';
      if (typeof beanDialog.close === 'function') beanDialog.close();
      else { beanDialog.removeAttribute('open'); beanDialog.onclose?.(); }
    }
  });
}

function getDisplayStageIndices(steps) {
  if (!Array.isArray(steps) || !steps.length) return [];
  return steps.map((_, idx) => idx);
}

function getPlannedDuration(profile) {
  const steps = Array.isArray(profile?.steps) ? profile.steps : [];
  const total = steps.reduce((acc, s) => acc + Math.max(0, Number(s.duration) || 0), 0);
  return total || 28;
}

function getStageTargetInfo(profile, stageIndex1Based, live) {
  const steps = Array.isArray(profile?.steps) ? profile.steps : [];
  const idx = Math.max(0, Math.min(steps.length - 1, (Number(stageIndex1Based) || 1) - 1));
  const step = steps[idx];
  if (!step) {
    return { label: tr('目标', 'Target'), val: '—', unit: 'bar', deltaLabel: tr('压力 Δ', 'Pressure Δ'), deltaVal: '—', deltaUnit: 'bar', deltaClass: '' };
  }
  const isFlow = step.pump === 'flow';
  const target = isFlow ? Number(step.flow) || 0 : Number(step.pressure) || 0;
  const actual = isFlow ? Number(live?.flow) : Number(live?.pressure);
  const diff = Number.isFinite(actual) ? actual - target : NaN;
  const deltaStr = Number.isFinite(diff) ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}` : '—';
  const deltaClass = Number.isFinite(diff) ? (Math.abs(diff) <= 0.35 ? 'is-ok' : 'is-warn') : '';
  return {
    label: isFlow ? tr('目标流速', 'Flow target') : tr('目标压力', 'Target'),
    val: target.toFixed(2),
    unit: isFlow ? 'mL/s' : 'bar',
    deltaLabel: isFlow ? tr('流速 Δ', 'Flow Δ') : tr('压力 Δ', 'Pressure Δ'),
    deltaVal: deltaStr,
    deltaUnit: isFlow ? 'mL/s' : 'bar',
    deltaClass,
  };
}

function renderMilestoneBarHTML(milestones) {
  const dropStr = milestones.firstDropT !== null ? `${milestones.firstDropT.toFixed(1)}s` : '—';
  const brewStr = milestones.brewStartT !== null ? `${milestones.brewStartT.toFixed(1)}s` : '—';
  const peakStr = milestones.peakT !== null ? `${milestones.peakT.toFixed(1)}s` : '—';
  return `
    <span class="ms-left">
      <span><i class="ms-dot" style="background:var(--cup-flow)"></i>${tr('初滴', 'Drop')} <strong>${dropStr}</strong></span>
      <span class="ms-sep">·</span>
      <span><i class="ms-dot" style="background:var(--flow)"></i>${tr('计量起点', 'Vol. start')} <strong>${brewStr}</strong></span>
      <span class="ms-sep">·</span>
      <span><i class="ms-dot" style="background:var(--pressure)"></i>${tr('峰值', 'Peak')} <strong>${peakStr}</strong></span>
    </span>
    <span class="ms-right">
      ${tr('总耗时', 'Total')} <strong>${milestones.totalT.toFixed(1)}s</strong>
      <span class="ms-sep">·</span>
      ${tr('有效出液', 'Flow time')} <strong>${milestones.flowT.toFixed(1)}s</strong>
    </span>`;
}

function renderStageCardsHTML(profile, { mode = 'ready', activeStageIndex = -1, stageDeltas = [] } = {}) {
  const steps = Array.isArray(profile?.steps) ? profile.steps : [];
  const indices = getDisplayStageIndices(steps);
  if (!indices.length) return '';
  let tCursor = 0;
  const ranges = steps.map((s) => {
    const dur = Math.max(0, Number(s.duration) || 0);
    const start = tCursor;
    const end = tCursor + dur;
    tCursor = end;
    return { start, end, dur };
  });
  return `
  <div class="stage-cards-grid stage-timeline-v14${indices.length > 4 ? ' is-scrollable' : ''}" data-count="${indices.length}">
    ${indices
      .map((i) => {
        const step = steps[i];
        const isFlow = step.pump === 'flow';
        const val = isFlow ? Number(step.flow) || 0 : Number(step.pressure) || 0;
        const unit = isFlow ? 'mL/s' : 'bar';
        const { start, end } = ranges[i];
        const num = String(i + 1).padStart(2, '0');
        const name = step.name ? stage15(step.name) : `${tr('阶段', 'Stage')} ${i + 1}`;
        const isActive = mode !== 'ready' && i === activeStageIndex;
        const deltaInfo = stageDeltas.find((d) => d.index === i);
        let subText = isFlow ? tr('控流', 'Flow') : tr('控压', 'Press');
        if (mode === 'recap' && deltaInfo && deltaInfo.avgDelta !== null) {
          subText = `Δ ${deltaInfo.avgDelta.toFixed(2)} ${deltaInfo.unit}`;
        } else if (mode === 'extract' && isActive) {
          subText = tr('执行中', 'Active');
        }
        return `
        <button type="button" class="stage-card-v13 stage-tl-item ${isActive ? 'is-active' : ''}" data-action="pe-open" data-id="${esc(profile.id)}" data-stage-idx="${i}" title="${tr('点击编辑方案阶段', 'Tap to edit profile stages')}">
          <div class="scard-top">
            <span class="scard-name"><em class="scard-num tabular">${num}</em> ${name}</span>
            <span class="scard-dur tabular">${start}–${end}s</span>
          </div>
          <div class="scard-mid">
            <span class="scard-val ${isFlow ? 'flow' : 'pressure'} tabular">${val.toFixed(1)}<small>${unit}</small></span>
            <span class="scard-sub">${subText}</span>
          </div>
          <div class="scard-track"><span class="scard-track-fill"></span></div>
        </button>`;
      })
      .join('')}
  </div>`;
}

function getEstimatedShotTime(profile, history = []) {
  const matched = Array.isArray(history)
    ? history.filter((h) => h.profileId === profile?.id && !h.interrupted && Number(h.duration) > 5 && Number(h.duration) < 90)
    : [];
  if (matched.length) {
    const avg = matched.slice(0, 5).reduce((acc, h) => acc + Number(h.duration), 0) / Math.min(5, matched.length);
    return { seconds: Number(avg.toFixed(1)), count: Math.min(matched.length,5), isRef: true };
  }
  return { seconds: getPlannedDuration(profile), isRef: false };
}

// All standard process views use the same six touch targets. Mode selection
// never issues a machine command. The final target owns start and stop.
function renderProcessDock(state, mode) {
  const ghc = state.mode === 'live' && state.ghcRequired === true;
  const unknown = isGhcUnknown(state);
  const running = isActiveRunState(state.machineState);
  const locked = running || state.starting || state.stopStatus;
  const modes = [
    ['espresso', 'go', 'ready', iconCup(), tr('萃取', 'Espresso')],
    ['steam', 'go', 'steam', iconDockSteam(), t(ui.lang, 'steam')],
    ['water', 'open-water', '', iconDockWater(), t(ui.lang, 'hotWater')],
  ];
  const navigation = modes.map(([key, action, page, icon, label]) => {
    const current = key === mode;
    return `<button class="util-link${current ? ' is-cur' : ''}" data-action="${action}"
      ${page ? `data-page="${page}"` : ''} data-mode="${key}" aria-pressed="${current}" ${locked ? 'disabled' : ''}>
      ${icon}<span>${label}</span></button>`;
  }).join('');
  const [action, start, physical, stop] = {
    espresso: ['start-espresso', state.mode === 'demo' ? t(ui.lang, 'demoBrew') : t(ui.lang, 'startBrew'),
      tr('机身启动萃取', 'Brew on Machine'), tr('停止萃取', 'Stop brew')],
    steam: ['start-steam', t(ui.lang, 'startSteam'), tr('机身启动蒸汽', 'Steam on Machine'), t(ui.lang, 'stopSteam')],
    water: ['hotwater-go', t(ui.lang, 'startWater'), tr('机身启动热水', 'Water on Machine'), t(ui.lang, 'stopWater')],
  }[mode];
  const label = unknown ? tr('确认启动方式中', 'Checking mode') : ghc ? physical : start;
  const sameRun = state.machineState === (mode === 'water' ? 'hotwater' : mode);
  return `<div class="footer-unified-row">
    ${navigation}
    <button class="util-link${ghc ? ' is-ghc' : ''}" data-action="flush">${iconDockFlush()}<span>${ghc ? tr('机身冲洗', 'Machine Flush') : t(ui.lang, 'flush')}</span></button>
    <button class="util-link" data-action="tare">${iconDockTare()}<span>${t(ui.lang, 'tare')}</span></button>
    ${locked
      ? `<button class="btn-stop btn-stop-v13" data-action="stop">${sameRun ? stop : t(ui.lang, 'stop')}</button>`
      : `<button class="btn-primary btn-brew-v13 ${state.mode === 'demo' ? 'is-demo' : 'is-live'}${ghc ? ' is-ghc' : ''}" data-action="${action}" ${unknown ? 'disabled' : ''}>
          ${ghc ? iconGhc() : iconPlay()}<span>${label}</span></button>`}
  </div>`;
}

let curveSession = null;

function curveKey(profile) {
  return JSON.stringify([bridge.mode, profile?.id, profile?.raw || profile?.steps]);
}

function profileCopy(d) {
  const copy = { ...d.raw, title: d.title.trim() || 'Custom Profile',
    target_weight: Number(d.target_weight), steps: d.steps };
  delete copy.id;
  delete copy.title_en;
  delete copy.title_zh;
  if (copy.translations) {
    copy.translations = JSON.parse(JSON.stringify(copy.translations));
    for (const entry of Object.values(copy.translations)) {
      if (entry && typeof entry === 'object') delete entry.title;
    }
  }
  return copy;
}

function endCurveEdit() {
  curveSession = null;
  ui.curveEditMode = false;
}

function savedProfilesKey() {
  return 'cremaflow.savedProfiles.' + bridge.mode;
}

function savedProfileIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(savedProfilesKey()));
    return Array.isArray(ids) ? ids : [];
  } catch { return []; }
}

function planProfileTitle(profile, state) {
  const name = localize(profile.title);
  const label = tr('方案详情', 'Profile details');
  const text = `<span class="plan-profile-name">${name}</span>`;
  if (!profile.id || !bridge.profiles.some(p => p.id === profile.id)) {
    return `<span class="plan-curve-note">${text}</span>`;
  }
  const service = state.mode === 'demo' && isServiceProfile(profile);
  const notice = service ? tr('仅演示曲线，不计入咖啡历史', 'Trace only · excluded from shot history') : '';
  return `<button type="button" class="cf-info" data-action="profile-detail" data-id="${esc(profile.id)}"
    aria-label="${label} · ${name}" title="${label} · ${name}" aria-haspopup="dialog">
    ${cfIcon('M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5M12 8h.01',19)}
    <span class="plan-profile-caption">${text}${notice ? `<small>${notice}</small>` : ''}</span>
  </button>`;
}

// A live shot must keep the stop key on screen, even when showing a long name.
function cupProfile(profile, running = false) {
  const name = localize(profile.title);
  const action = running
    ? 'data-action="show-profile-name" aria-expanded="false" aria-controls="profile-full"'
    : 'data-action="go" data-page="profiles"';
  const label = running ? tr('当前方案', 'Current profile') : t(ui.lang, 'profilesLink');
  return `<div class="cup-profile-row">
    <button type="button" class="cup-profile" ${action} aria-label="${label} · ${name}">
      ${cfIcon('M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',17)}
      <span class="cup-profile-name">${name}</span>
      ${cfIcon(running ? 'M6 15l6-6 6 6' : 'M9 6l6 6-6 6',16)}
    </button>
    ${running ? `<div id="profile-full" class="cup-profile-full" hidden>${name}</div>` : ''}
  </div>`;
}

function renderReadyPage(state) {
  const profile = curveSession?.draft || bridge.getActiveProfile();
  const base = ensureParamBaseline(state);
  const diffDose = base && Math.abs(state.dose - base.dose) >= 0.05;
  const diffYield = base && Math.abs(state.targetYield - base.targetYield) >= 0.05;
  const diffTemp = base && Math.abs(state.targetTemp - base.targetTemp) >= 0.05;
  const anyDiff = diffDose || diffYield || diffTemp;
  const ratio = (state.targetYield / Math.max(1, state.dose)).toFixed(1);
  const est = getEstimatedShotTime(profile, state.history);
  const estTime = getPlannedDuration(profile);
  return `
  <main class="main-stage main-stage-v13">
    <div class="stage-body-v13">
      <section class="visual-col visual-card-v13">
        <div class="visual-hero brew-hero"><canvas id="scene-canvas"></canvas></div>
        <div class="visual-summary-strip">
          <div class="visual-ratio-line">${tr('预计粉液比', 'Target ratio')} 1 : ${ratio} · ${profile.steps.length} ${tr('阶段', 'stages')}</div>
          <div class="visual-big-pair tabular">
            <div class="visual-big-cell">
              <div class="visual-big-label">${est.isRef ? tr(`同方案均时 · ${est.count} 杯`, `Profile avg · ${est.count} ${est.count===1?'shot':'shots'}`) : tr('上限时长', 'Max time')}</div>
              <div class="visual-big-val">${est.seconds}<span>s</span></div>
            </div>
            <div class="visual-big-cell">
              <div class="visual-big-label">${lastYield ? tr('上杯出液', 'Last yield') : tr('实际出液', 'Actual yield')}</div>
              <div id="ready-yield" class="visual-big-val is-accent">${!lastYield ? '0.0' : Number.isFinite(lastYield.grams) ? Math.max(0, lastYield.grams).toFixed(1) : '—'}<span>g</span></div>
            </div>
          </div>
        </div>
      </section>

      <section class="content-col ready-col-v13">
        <div class="param-strip is-compact">
          <div class="param-cell">
            <div class="param-value">${state.dose.toFixed(1)}<span class="param-unit">g</span></div>
            <div class="param-label">${t(ui.lang, 'dose')}${diffDose ? `<button class="param-revert-btn" data-action="revert-param" data-key="dose" title="${tr('还原粉量至 ' + base.dose + 'g', 'Revert dose to ' + base.dose + 'g')}">↺ ${base.dose}</button>` : ''}</div>
            <div class="stepper">
              <button class="step-btn" data-action="step" data-key="dose" data-delta="-0.5" ${ui.recipeLocked ? 'disabled' : ''}>−</button>
              <button class="step-btn" data-action="step" data-key="dose" data-delta="0.5" ${ui.recipeLocked ? 'disabled' : ''}>+</button>
            </div>
          </div>
          <div class="param-cell">
            <div class="param-value accent">${state.targetYield.toFixed(1)}<span class="param-unit">g</span></div>
            <div class="param-label">${state.mode === 'demo' && profile.raw && !(Number(profile.raw.target_weight) > 0) ? tr('模拟液重', 'Demo yield') : t(ui.lang, 'yield')}${diffYield && !ui.recipeLocked ? `<button class="param-revert-btn" data-action="revert-param" data-key="targetYield" title="${tr('还原液重至 ' + base.targetYield + 'g', 'Revert yield to ' + base.targetYield + 'g')}">↺ ${base.targetYield}</button>` : ''}</div>
            <div class="stepper">
              <button class="step-btn" data-action="step" data-key="targetYield" data-delta="-1" ${ui.recipeLocked ? 'disabled' : ''}>−</button>
              <button class="step-btn" data-action="step" data-key="targetYield" data-delta="1" ${ui.recipeLocked ? 'disabled' : ''}>+</button>
            </div>
          </div>
          <div class="param-cell">
            <div class="param-value">1 : ${ratio}</div>
            <div class="param-label">${t(ui.lang, 'ratio')}</div>
            <div class="sub-line ratio-sub">${ui.recipeLocked ? `🔒 ${tr('配方已锁定', 'Recipe locked')}` : anyDiff ? `<button class="param-revert-all" data-action="revert-all-params">${tr('↺ 还原全部', '↺ Revert all')}</button>` : `${state.dose.toFixed(0)}g → ${state.targetYield.toFixed(0)}g`}</div>
          </div>
          <div class="param-cell">
            <div class="param-value temp">${state.targetTemp.toFixed(1)}<span class="param-unit">°C</span></div>
            <div class="param-label">${t(ui.lang, 'temp')}${diffTemp && !ui.recipeLocked ? `<button class="param-revert-btn" data-action="revert-param" data-key="targetTemp" title="${tr('还原水温至 ' + base.targetTemp + '°C', 'Revert temp to ' + base.targetTemp + '°C')}">↺ ${base.targetTemp}</button>` : ''}</div>
            <div class="stepper">
              <button class="step-btn" data-action="step" data-key="targetTemp" data-delta="-0.5" ${ui.recipeLocked ? 'disabled' : ''}>−</button>
              <button class="step-btn" data-action="step" data-key="targetTemp" data-delta="0.5" ${ui.recipeLocked ? 'disabled' : ''}>+</button>
            </div>
          </div>
        </div>

        <div class="plan-curve-card">
          <div class="plan-curve-head">
            ${curveSession ? `
            <span class="plan-curve-note">${tr('草稿 · 未应用','Draft · Not applied')}</span>
            <span class="plan-curve-legend">
              <button class="curve-drag-toggle" data-action="curve-undo" ${curveSession.undo.length ? '' : 'disabled'}>${tr('撤销','Undo')}</button>
              <button class="curve-drag-toggle is-active" data-action="pe-open" data-id="${esc(profile.id)}">${tr('另存 / 导出','Save / Export')}</button>
              <button class="curve-drag-toggle" data-action="toggle-curve-edit">${tr('放弃','Discard')}</button>
            </span>` : `
            ${planProfileTitle(profile, state)}
            <span class="plan-curve-legend">
              <span><i class="ms-dot" style="background:var(--pressure)"></i>${tr('压力 bar', 'bar')}</span>
              <span><i class="ms-dot" style="background:var(--flow)"></i>${tr('流速 mL/s', 'mL/s')}</span>
              <span><i class="ms-dot" style="background:var(--weight)"></i>${tr('目标 g', 'g')}</span>
              <button type="button" class="curve-drag-toggle" data-action="toggle-curve-edit" ${ui.recipeLocked || !profile.steps?.length ? 'disabled' : ''}>${tr('编辑曲线', 'Edit curve')}</button>
            </span>` }
          </div>
          <div class="plan-curve-host" style="position:relative;">
            ${renderPlanProfileSVG(profile, ui.theme, ui.lang, state.targetYield, localize, ui.curveEditMode)}
            <div id="plan-drag-tip" class="plan-drag-tip" style="display:none;"></div>
          </div>
        </div>

        <div class="stages-section-v13">
          <div class="stages-head-v13">
            <span><strong>${tr('阶段设定', 'Stages')}</strong> · ${tr('点击阶段卡片直接编辑', 'Tap a stage to edit')}</span>
            <span class="tabular">${est.isRef ? tr('方案上限','Max')+' '+estTime+'s' : profile.steps.length+' '+tr('阶段','stages')}</span>
          </div>
          ${renderStageCardsHTML(profile, { mode: 'ready' })}
        </div>
      </section>
    </div>

    <footer class="footer-v13 footer-v14-ready">
      ${renderProcessDock(state, 'espresso')}
    </footer>
  </main>`;
}


function reportValue(value, places) {
  return Number.isFinite(value) ? value.toFixed(places) : '—';
}
function cupRatio(shot) {
  return Number.isFinite(shot.dose) && shot.dose>0 && Number.isFinite(shot.yield) && shot.yield>0
    ? `1:${reportValue(shot.yield/shot.dose,1)}` : '';
}
function historySummary(shot, ratio=false) {
  const just = (value,unit) => Number.isFinite(value) ? reportValue(value,1)+unit : '—';
  const value = ratio && cupRatio(shot);
  const pair = value ? ` (${value})` : '';
  return `${just(shot.dose,'g')} → ${just(shot.yield,'g')}${pair} · ${just(shot.duration,'s')}`;
}
function historyWithTrace(shot) {
  if (!shot) return null;
  const rows = shot.samples;
  return Array.isArray(rows) && rows.every((p,i)=>Number.isFinite(p?.t) && p.t>=0 && (!i || p.t>=rows[i-1].t))
    ? shot : {...shot,samples:[]};
}
function historyReadout(sample) {
  const f = reportValue;
  return `<span><strong>${f(sample.t,2)} s</strong></span>
    <span style="color:var(--pressure)">${f(sample.pressure,2)} bar</span>
    <span style="color:var(--flow)">${f(sample.flow,2)} mL/s</span>
    <span style="color:var(--temp)">${f(sample.temp,1)} °C</span>
    <span style="color:var(--weight)">${f(sample.weight,1)} g</span>
    <small>${tr('点曲线查看读数','Tap chart for values')}</small>`;
}

function analysisBlock(analysis, shot, actions='') {
  const {code,level,badge,e,tip,summary,goal} = analysis;
  const key = JSON.stringify([ui.page,shot?.id,shot?.profileId,shot?.duration,shot?.yield,!!shot?.interrupted]);
  const expanded = ui.analysisKey===key;
  const icon = `<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none"
    stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 4v16h18M6 15c3 0 2-9 5-9s2 6 5 6h5"/></svg>`;
  const stat = (label, value, jump='', when=null) => {
    const inner = `<span>${label}</span><strong>${value}</strong>`;
    return jump && when!=null ? `<button type="button" data-action="analysis-jump" data-jump="${jump}" data-time="${when}"
      aria-label="${tr('在曲线上定位','Locate on chart')} ${label} ${value}">${inner}</button>` : `<div>${inner}</div>`;
  };
  const metrics = e ? `<div class="shot-metrics tabular">
    ${stat(tr('初滴','First drop'),`${e.drop.toFixed(1)} s`,'drop',e.drop)}
    ${stat(tr('初滴后时长','After drop'),`${e.span.toFixed(1)} s`)}
    ${stat(tr('平均杯流','Avg. cup flow'),`${e.average.toFixed(2)} g/s`)}
    ${stat(tr('峰值压力','Peak pressure'),`${reportValue(e.peak,2)} bar`,'peak',e.peakAt)}
  </div>` : '';
  const context = [summary, cupRatio(shot)].filter(Boolean);
  if (code==='target' && goal && reportValue(shot.yield,1)!==reportValue(goal,1))
    context.push(`${tr('目标','Target')} ${reportValue(goal,1)} g`);
  return `<section class="recap-diag-strip shot-report is-${level}" data-result="${code}" data-key="${esc(key)}">
    <div class="shot-heading">
      <button type="button" data-action="shot-analysis" aria-expanded="${expanded}" aria-controls="shot-analysis-details">
        ${icon}<span class="shot-copy">
          <span class="shot-label"><strong>${tr('本杯分析','Shot analysis')}</strong>
            <span class="shot-verdict">${esc(badge)}</span></span>
          <span class="shot-context tabular">${esc(context.join(' · '))}</span>
        </span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 7 5 5 5-5"/></svg>
      </button>
      ${actions}
    </div>
    <div id="shot-analysis-details" ${expanded?'':'hidden'}>
      ${metrics}
      <p>${esc(tip)}</p>
    </div>
  </section>`;
}

function analysisAction(el) {
  const panel = el.closest('.shot-report');
  if (!panel) return;
  const chart = ui.page==='history' ? historyChart : extractChart;
  const reveal = {block:'nearest',inline:'nearest',behavior:'instant'};
  if (el.dataset.action==='shot-analysis') {
    const open = el.getAttribute('aria-expanded')!=='true';
    ui.analysisKey = open ? panel.dataset.key : null;
    el.setAttribute('aria-expanded', String(open));
    panel.querySelector('#shot-analysis-details').hidden = !open;
    if (open) panel.scrollIntoView(reveal);
  } else if (chart?.onScrub && chart.lastDrawArgs?.samples?.length) {
    const t = Number(el.dataset.time);
    if (!Number.isFinite(t)) return;
    const args = chart.lastDrawArgs;
    const pt = args.samples.reduce((a,b)=> Math.abs(b.t-t)<Math.abs(a.t-t) ? b : a);
    chart.scrubT=pt.t;
    if (args.profileSteps?.[pt.stage]) args.activeStageIndex=pt.stage;
    chart.onScrub(pt.t);
    chart.canvas.scrollIntoView(reveal);
    panel.parentElement.querySelector('.tele-strip-6, #scrub-bar')?.scrollIntoView(reveal);
    panel.querySelectorAll('[data-jump]').forEach(x=>x.setAttribute('aria-pressed',String(x===el)));
  }
  if (chart?.lastDrawArgs && chart.canvas?.isConnected) chart.draw(chart.lastDrawArgs);
}

// Reuse original actions and report values. Only rearrange a frozen shot.
function arrangeReview(root,state){
  const $=s=>root.querySelector(s);
  const report=$('.extract-col-v13 > .shot-report');
  if(!report){ui.allTraces=false;return}
  const main=$('.is-extract-page'),left=$('.visual-col');
  main.classList.add('review14');
  main.classList.toggle('all-traces',!!ui.allTraces);
  const details=$('#shot-analysis-details'),tab=$('[data-action=shot-analysis]');
  const verdict=$('.shot-verdict'),actions=$('.recap-diag-actions'),advice=$('.copilot-strip-v13');
  const done=state.stopped?.kind!=='espresso';
  const shot=done?ui.recapShot:{dose:state.dose,yield:state.live.weight,duration:state.live.elapsed,samples:state.samples};
  const ratio=cupRatio(shot);
  const summary=$('#visual-summary-box');
  const context=$('.shot-context');
  const goal=done?shot.targetYield:state.targetYield;
  const goalText=Number.isFinite(goal)&&!shot.simulatedGoal&&Math.abs(shot.yield-goal)>.05?
    ' · '+tr('目标','Goal')+' '+reportValue(goal,1)+' g':'';
  summary.innerHTML=`<div><span>${tr('萃取时长','Time')}</span><b>${reportValue(shot.duration,1)}<small>s</small></b></div>
    <div><span>${tr('粉液比','Ratio')}</span><b>${esc(ratio||'—')}</b></div>
    <div><span>${tr('实测出液','Yield')}</span><b>${reportValue(shot.yield,1)}<small>g</small></b></div>`;
  const header=document.createElement('div');
  header.className='verdict14';
  header.append(verdict);
  if(goalText)header.append(goalText);
  details.prepend(header);
  context.remove();
  const tip=details.querySelector('p');
  header.after(tip);
  if(actions?.querySelector('button')){
    const ratings=actions.querySelector('.recap-quick-rate');
    if(ratings)ratings.insertAdjacentHTML('beforebegin','<span>'+tr('口味','Taste')+'</span>');
    details.append(actions);
    if(advice)details.append(advice);
  }
  tab.textContent=tr('本杯分析','Shot analysis');
  tab.setAttribute('aria-pressed',String(!details.hidden));
  const tabs=document.createElement('div');
  tabs.className='tabs14';
  tabs.innerHTML=`<button type="button" aria-pressed="${details.hidden}" data-action="show-cup">${tr('出杯画面','Cup view')}</button>`;
  tabs.append(tab);
  report.replaceChildren(tabs,details);
  left.prepend(report);
  left.classList.toggle('report-open',!details.hidden);
  // Keep the fixed summary visible during scrubbing. Only the cursor values change.
  const strip=$('.tele-strip-6');
  const legend=document.createElement('div');
  legend.className='legend14';
  legend.innerHTML=`<div class="keys14">
     ${[['pressure',tr('压力','Pressure'),'bar'],['flow',tr('进水','Inlet'),'mL/s'],['weight',tr('液重','Weight'),'g']].map(([key,label,unit])=>
       `<span style="--key:var(--${key})">${label}<b id="rv-${key}"></b><small>${unit}</small></span>`).join('')}
     </div>
     <button data-action="traces14" aria-pressed="${!!ui.allTraces}">${cfIcon('M3 6h18M3 12h18M3 18h18M9 4v4M15 10v4M7 16v4',17)}
     ${ui.allTraces?tr('主要曲线','Main curves'):tr('全部曲线','All curves')}</button>`;
  strip.before(legend);
  const milestones=$('#extract-milestones');
  const scrub=$('#extract-scrub-pill');
  const first=milestones.querySelector('.ms-left span');
  const rest=milestones.querySelectorAll('.ms-left span:not(.ms-sep)');
  const hint=document.createElement('span');
  hint.className='hint14';
  hint.textContent=tr('拖动查看读数','Drag for readings');
  milestones.replaceChildren(first,rest[1],rest[2],hint,scrub);
  if(ui.extractScrub)refreshReview(ui.extractScrub);
  const stages=$('.stages-section-v13');
  const grid=stages.querySelector('.stage-timeline-v14');
  if(grid){
    const limit=innerWidth<1000&&ui.lang==='en'?3:4;
    const n=grid.children.length;
    const shown=n>limit && innerWidth<930 ? (ui.lang==='en'?2:3) : Math.min(n,limit);
    grid.style.setProperty('--shown',String(shown));
    grid.classList.toggle('is-scrollable',n>shown);
    for(const btn of grid.children){
      btn.title=btn.textContent.trim().replace(/\s+/g,' ')+' · '+btn.title;
    }
  }
  const head=stages.querySelector('.stages-head-v13');
  head.replaceChildren();
  // The first child remains the sentinel for the original stage paging controls.
  head.append(document.createElement('span'));
  if(done){
    const status=$('.process-status');
    const next=status.querySelector('[data-action=queue-next-step]');
    if(next)status.replaceChildren(next);
    else status.remove();
  }
}

function refreshReview(pt){
  const main=document.querySelector('.review14');
  if(!main)return;
  main.classList.add('scrubbing14');
  for(const [k,n] of [['pressure',2],['flow',2],['weight',pt.weight>0&&pt.weight<1?2:1]]){
    main.querySelector('#rv-'+k).textContent=reportValue(pt[k],n);
  }
  main.querySelectorAll('[data-jump]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.time)===pt.t)));
}

function reviewAction(action,el){
  const main=el.closest('.review14');
  if(!main)return false;
  if(action==='traces14'){
    ui.allTraces=!ui.allTraces;
    render();
    document.querySelector('[data-action=traces14]')?.focus({preventScroll:true});
    return true;
  }
  if(action!=='show-cup'&&action!=='shot-analysis')return false;
  const open=action==='shot-analysis', panel=main.querySelector('.shot-report');
  ui.analysisKey=open?panel.dataset.key:null;
  panel.querySelector('#shot-analysis-details').hidden=!open;
  panel.closest('.visual-col').classList.toggle('report-open',open);
  const tab=panel.querySelector('[data-action=shot-analysis]');
  tab.setAttribute('aria-expanded',String(open));
  tab.setAttribute('aria-pressed',String(open));
  panel.querySelector('[data-action=show-cup]').setAttribute('aria-pressed',String(!open));
  return true;
}

function renderExtractPage(state) {
  const profile = bridge.getActiveProfile();
  const isStopped = Boolean(state.stopped && state.stopped.kind === 'espresso');
  const isRecap = Boolean(ui.recapShot) && state.machineState !== 'espresso' && !isStopped;
  const activeSamples = isRecap ? ui.recapShot.samples || [] : state.samples || [];
  const scrubPt = (isRecap || isStopped) && ui.extractScrub ? ui.extractScrub : null;
  const lastSample = activeSamples.length ? activeSamples[activeSamples.length - 1] : null;
  const currentLive = scrubPt
    ? {
        pressure: scrubPt.pressure,
        flow: scrubPt.flow,
        temp: scrubPt.temp,
        weight: scrubPt.weight,
        cupFlow: scrubPt.cupFlow,
        elapsed: scrubPt.t,
      }
    : isRecap && lastSample
      ? {
          pressure: lastSample.pressure,
          flow: lastSample.flow,
          temp: lastSample.temp,
          weight: Number.isFinite(ui.recapShot.yield) ? ui.recapShot.yield : lastSample.weight,
          cupFlow: lastSample.cupFlow,
          elapsed: Number.isFinite(ui.recapShot.duration) ? ui.recapShot.duration : lastSample.t,
        }
      : state.live;

  const dose = isRecap && Number.isFinite(ui.recapShot.dose) ? ui.recapShot.dose : state.dose;
  const targetYield = isRecap && Number.isFinite(ui.recapShot.targetYield) ? ui.recapShot.targetYield : state.targetYield;
  const ratio = (targetYield / Math.max(1, dose)).toFixed(1);
  const actualWeight = Number.isFinite(currentLive.weight) ? currentLive.weight : 0;
  const actualRatio = (actualWeight / Math.max(1, dose)).toFixed(2);
  const pct =
    targetYield > 0 && !(state.mode === 'live' && state.scaleStale && !isRecap)
      ? Math.min(100, Math.round((actualWeight / targetYield) * 100))
      : 0;
  const beanLabel = ui.lang === 'en' ? state.bean.nameEn : tr(state.bean.nameZh || '', state.bean.nameEn || '');
  const milestones = computeShotMilestones(activeSamples, profile);
  const stageDeltas = computeStageDeltas(activeSamples, profile);

  let activeStageIdx = Math.max(0, (state.stageIndex || 1) - 1);
  if (isRecap || isStopped) {
    const tRef = scrubPt ? Number(scrubPt.t) : Number(currentLive.elapsed) || 0;
    const matched = stageDeltas.find((d) => tRef >= d.start && tRef < d.end);
    activeStageIdx = matched ? matched.index : (stageDeltas.findLast(d=>d.reached)?.index ?? 0);
  }
  const targetInfo = getStageTargetInfo(profile, activeStageIdx + 1, currentLive);

  if (ui.extractFullscreen) {
    return `
    <main class="main-stage extract-fullscreen">
      <section class="extract-fs-info">
        <div class="extract-fs-eyebrow">${state.mode === 'demo' ? tr('DECAID · 离线演示', 'DECAID · DEMO') : tr('DECAID · 实时萃取', 'DECAID · LIVE BREW')}</div>
        <h1 class="extract-fs-title">${localize(profile.title)}</h1>
        <div class="extract-fs-sub">${esc(beanLabel)}</div>
        <div class="extract-fs-chips tabular">
          <span>${dose.toFixed(1)} g</span>
          <span>${targetYield.toFixed(1)} g</span>
          <span>1 : ${ratio}</span>
          <span>${state.targetTemp.toFixed(1)} °C</span>
        </div>
        <div class="extract-fs-hero-metrics tabular">
          <div class="extract-fs-big">
            <div id="m-time" class="param-value">${(Number(currentLive.elapsed) || 0).toFixed(1)}<span class="param-unit">s</span></div>
            <div class="param-label">${t(ui.lang, 'time')}</div>
          </div>
          <div class="extract-fs-big">
            <div id="m-weight" class="param-value weight">${isRecap ? actualWeight.toFixed(1) : reading(state, currentLive.weight, true)}<span class="param-unit">g</span></div>
            <div class="param-label">${t(ui.lang, 'weight')}</div>
            <div class="weight-bar"><div id="m-weight-bar" class="weight-bar-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
        <div class="extract-fs-sub-metrics tabular">
          <div><div id="m-pressure" class="param-value pressure">${isRecap ? (Number(currentLive.pressure) || 0).toFixed(1) : reading(state, currentLive.pressure)}<span class="param-unit">bar</span></div><div class="param-label">${t(ui.lang, 'pressure')}</div></div>
          <div><div id="m-flow" class="param-value flow">${isRecap ? (Number(currentLive.flow) || 0).toFixed(1) : reading(state, currentLive.flow)}<span class="param-unit">mL/s</span></div><div class="param-label">${t(ui.lang, 'flow')}</div></div>
          <div><div id="m-temp" class="param-value temp">${isRecap ? (Number(currentLive.temp) || 0).toFixed(1) : reading(state, currentLive.temp)}<span class="param-unit">°C</span></div><div class="param-label">${t(ui.lang, 'temp')}</div></div>
        </div>
        <div id="extract-cupflow" class="sub-line tabular">${t(ui.lang, 'cupFlow')} ${isRecap ? cfCupRate(currentLive.cupFlow) : (reading(state, currentLive.cupFlow, true)==='—'?'—':cfCupRate(currentLive.cupFlow))} g/s</div>
        <div class="bottom-dock">
          <button class="pill-btn" data-action="toggle-extract-fullscreen">${tr('退出大屏', 'Exit Fullscreen')}</button>
          ${isRecap || isStopped ? `<button class="btn-primary" data-action="start-espresso">↻ ${tr('再来一杯', 'Brew again')}</button>` : `<button class="btn-stop" data-action="stop">${t(ui.lang, 'stop')}</button>`}
        </div>
      </section>
      <section class="extract-fs-visual" data-action="toggle-extract-fullscreen" title="${tr('点击退出大屏', 'Tap to exit fullscreen')}">
        <button class="extract-fs-close" data-action="toggle-extract-fullscreen" aria-label="${tr('退出大屏', 'Exit Fullscreen')}">✕</button>
        <div class="visual-hero brew-hero extract-fs-hero"><canvas id="scene-canvas"></canvas></div>
      </section>
    </main>`;
  }

  const diagShot = isRecap
    ? ui.recapShot
    : isStopped
      ? { duration: state.live.elapsed, dose, yield: state.live.weight, targetYield, samples: activeSamples, interrupted: true }
      : null;
  const diag = diagShot ? analyzeShotDialIn(diagShot, tr) : null;
  const copilot = isRecap ? buildDialInCopilot(ui.copilotTaste, ui.recapShot, state) : null;
  const isPinned = Boolean(ui.recapShot?.id && ui.pinnedGhost?.shotId === ui.recapShot.id);
  const isBrewing = state.machineState === 'espresso';
  const isNearGoal = isBrewing && pct >= 85 && pct < 100;
  const nextDrink = isRecap && ui.drinkQueue.length ? ui.drinkQueue[0] : null;

  const fmtVal = (v, isScale = false) =>
    isRecap || scrubPt ? (Number.isFinite(Number(v)) ? Number(v).toFixed(isScale ? 1 : 2) : '—') : reading(state, v, isScale);

  return `
  <main class="main-stage main-stage-v13 is-extract-page ${isBrewing ? 'is-brewing-focus' : ''}">
    <div class="stage-body-v13">
      <section class="visual-col visual-card-v13">
        <button type="button" class="visual-fs-btn" data-action="toggle-extract-fullscreen" title="${tr('点击切换大屏显示', 'Fullscreen view')}" aria-label="${tr('全屏显示', 'Fullscreen')}">⛶</button>
        <div class="visual-hero brew-hero is-zoomable" data-action="toggle-extract-fullscreen" title="${tr('点击切换大屏显示', 'Tap for fullscreen view')}"><canvas id="scene-canvas"></canvas></div>
        ${cupProfile(profile, isBrewing)}
        <div id="visual-summary-box" class="visual-summary-strip ${isNearGoal ? 'is-near-goal' : ''}">
          <div id="m-ratio-line" class="visual-ratio-line tabular">${isNearGoal ? `✦ ${pct}% · ${tr('即将达成 · 准备移杯', 'Almost there · Prepare cup')}` : `${pct}% · ${tr('粉液比', 'Ratio')} 1 : ${actualRatio}`}</div>
          <div class="visual-big-pair tabular">
            <div class="visual-big-cell">
              <div class="visual-big-label">${tr('萃取时长', 'Time')}</div>
              <div id="m-time" class="visual-big-val">${(Number(currentLive.elapsed) || 0).toFixed(1)}<span>s</span></div>
            </div>
            <div class="visual-big-cell">
              <div class="visual-big-label">${isRecap ? tr('实测出液', 'Saved yield') : tr('当前出液', 'Yield')}</div>
              <div id="m-weight" class="visual-big-val is-accent">${isRecap || scrubPt ? actualWeight.toFixed(1) : reading(state, currentLive.weight, true)}<span>g</span></div>
            </div>
          </div>
        </div>
      </section>

      <section class="content-col extract-col-v13">
        <div class="tele-strip-6 tabular">
          <div class="tele-cell">
            <div class="tele-label"><i class="tele-bar" style="background:var(--pressure)"></i>${t(ui.lang, 'pressure')}</div>
            <div id="m-pressure" class="tele-val pressure">${fmtVal(currentLive.pressure)}<small>bar</small></div>
          </div>
          <div class="tele-cell">
            <div class="tele-label"><i class="tele-bar is-dashed" style="background:var(--ink-muted)"></i><span id="m-target-label">${targetInfo.label}</span></div>
            <div id="m-target" class="tele-val">${targetInfo.val}<small>${targetInfo.unit}</small></div>
          </div>
          <div class="tele-cell">
            <div class="tele-label"><span id="m-delta-label">${targetInfo.deltaLabel}</span></div>
            <div id="m-delta" class="tele-val ${targetInfo.deltaClass}">${targetInfo.deltaVal}<small>${targetInfo.deltaUnit}</small></div>
          </div>
          <div class="tele-cell">
            <div class="tele-label"><i class="tele-bar" style="background:var(--flow)"></i>${tr('进水', 'Inlet')}</div>
            <div id="m-flow" class="tele-val flow">${fmtVal(currentLive.flow)}<small>mL/s</small></div>
          </div>
          <div class="tele-cell">
            <div class="tele-label"><i class="tele-bar" style="background:var(--cup-flow)"></i>${tr('杯流', 'Cup flow')}</div>
            <div id="m-cupflow" class="tele-val cupflow">${(fmtVal(currentLive.cupFlow, true)==='—'?'—':cfCupRate(currentLive.cupFlow))}<small>g/s</small></div>
          </div>
          <div class="tele-cell">
            <div class="tele-label"><i class="tele-bar" style="background:var(--temp)"></i>${t(ui.lang, 'temp')}</div>
            <div id="m-temp" class="tele-val temp">${isRecap || scrubPt ? (Number(currentLive.temp) || 0).toFixed(1) : reading(state, currentLive.temp)}<small>°C</small></div>
          </div>
        </div>

        <div class="chart-wrap chart-wrap-v13">
          <div class="chart-canvas-host">
            <canvas id="extract-chart"></canvas>
          </div>
          <div id="extract-milestones" class="milestone-bar tabular">
            ${renderMilestoneBarHTML(milestones)}
          </div>
        </div>

        ${
          diag
            ? analysisBlock(diag, diagShot, `<div class="recap-diag-actions">
                  ${
                    isRecap && (state.mode !== 'live' || ui.recapShot?.id)
                      ? `<span class="recap-quick-rate">
                          ${[
                            ['balanced', '👍', tr('均衡', 'Balanced')],
                            ['sour', '🍋', tr('偏酸', 'Sour')],
                            ['bitter', '☕', tr('偏苦', 'Bitter')],
                            ['thin', '💧', tr('偏淡', 'Thin')],
                          ]
                            .map(
                              ([k, icon, tip]) =>
                                `<button type="button" class="quick-rate-btn ${ui.copilotTaste === k ? 'is-active' : ''}" data-action="copilot-taste" data-taste="${k}" data-id="${esc(ui.recapShot?.id || '')}" title="${tip}">${icon}</button>`,
                            )
                            .join('')}
                        </span>`
                      : ''
                  }
                  ${
                    ui.recapShot?.id
                      ? `<button class="recap-pin-btn ${isPinned ? 'is-pinned' : ''}" data-action="v120-pin-ghost" data-id="${esc(ui.recapShot.id)}">${isPinned ? tr('已设参考线 ✓', 'Pinned ✓') : tr('设为参考线 ›', 'Pin ghost ›')}</button>`
                      : ''
                  }
                </div>`)
            : ''
        }
        ${
          copilot
            ? `<div class="copilot-strip-v13">
                <span class="copilot-strip-text">✦ ${esc(copilot.desc)}</span>
                <button type="button" class="copilot-apply-btn" data-action="apply-copilot">${esc(copilot.cta)}</button>
              </div>`
            : ''
        }

        <div class="stages-section-v13">
          <div class="stages-head-v13">
            <span>
              <strong>${isRecap || isStopped ? tr('阶段复盘', 'Shot stages') : tr('萃取阶段', 'Stages')}</strong>
              · <span id="extract-stage-label">${isRecap || isStopped ? tr('拖动上方曲线可逐帧回放', 'Drag chart to replay') : stage15(state.stageName || profile.title)}</span>
              <span id="extract-scrub-pill" class="scrub-reset-pill" style="${scrubPt ? '' : 'display:none;'}">
                <button type="button" data-action="reset-extract-scrub">${tr('回放中', 'Scrub')} <strong id="extract-scrub-t">${scrubPt ? scrubPt.t : ''}s</strong> · ${tr('重置', 'Reset')}</button>
              </span>
            </span>
            ${
              isRecap || isStopped
                ? ''
                : `<span id="extract-stage-count" class="tabular">${t(ui.lang, 'stagePrefix', state.stageIndex || 1, profile.steps.length)}</span>`
            }
          </div>
          ${renderStageCardsHTML(profile, {
            mode: isRecap || isStopped ? 'recap' : 'extract',
            activeStageIndex: activeStageIdx,
            stageDeltas,
          })}
        </div>
      </section>
    </div>

    <footer class="footer-v13 footer-v14-ready process-footer">
      <div class="process-status">
        <div class="footer-scale-zone">
          <div class="footer-scale-readout tabular">
            <span class="footer-scale-tag">${tr('还差', 'Left')}</span>
            <strong id="m-footer-weight">${Math.max(0,targetYield-actualWeight).toFixed(1)}g</strong>
          </div>
          <div class="footer-progress-wrap">
            <div class="footer-progress-track"><div id="m-weight-bar" class="footer-progress-fill" style="width:${pct}%"></div></div>
            <div class="footer-progress-meta tabular">
              <span id="m-footer-ratio">${tr('粉液比', 'Ratio')} 1 : ${actualRatio}</span>
              <span>${tr('目标', 'Goal')} ${targetYield.toFixed(1)}g</span>
            </div>
          </div>
        </div>
        ${nextDrink ? `<button class="btn-sec-v13" data-action="queue-next-step">
          ${nextDrink.nextKind === 'steam' ? iconDockSteam() : iconDockWater()}
          ${tr('下一步：' + nextDrink.nextZh, 'Next: ' + nextDrink.nextEn)}</button>` : ''}
      </div>
      ${renderProcessDock(state, 'espresso')}
    </footer>
  </main>`;
}

function updateTopBarLiveDOM(state) {
  const waterHtml = renderTopWaterInner(state);
  const lowWater = isLowWater(state);
  document.querySelectorAll('.js-top-water, #top-water').forEach((el) => {
    el.innerHTML = waterHtml;
    el.classList.toggle('is-low-water', lowWater);
  });
  const scaleHtml = renderTopScaleInner(state);
  document.querySelectorAll('.js-top-scale, #top-scale').forEach((el) => {
    el.innerHTML = scaleHtml;
    el.classList.toggle('is-disconnected', !state.scaleConnected);
  });
  const tempHtml = renderTopTempInner(state);
  document.querySelectorAll('.js-top-temp, #top-temp').forEach((el) => {
    el.innerHTML = tempHtml;
  });

}

function updateExtractLiveDOM(state) {
  updateTopBarLiveDOM(state);
  const profile = bridge.getActiveProfile();
  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const weightVal = Number.isFinite(state.live.weight) ? state.live.weight : 0;
  const pct =
    state.targetYield > 0 && !(state.mode === 'live' && state.scaleStale)
      ? Math.min(100, Math.round((weightVal / state.targetYield) * 100))
      : 0;
  const actualRatio = (weightVal / Math.max(1, state.dose)).toFixed(2);
  const targetInfo = getStageTargetInfo(profile, state.stageIndex || 1, state.live);

  setHtml('m-pressure', `${reading(state, state.live.pressure)}<small>bar</small>`);
  setHtml('m-target', `${targetInfo.val}<small>${targetInfo.unit}</small>`);
  setText('m-target-label', targetInfo.label);
  const deltaEl = document.getElementById('m-delta');
  if (deltaEl) {
    deltaEl.innerHTML = `${targetInfo.deltaVal}<small>${targetInfo.deltaUnit}</small>`;
    deltaEl.className = `tele-val ${targetInfo.deltaClass}`;
  }
  setText('m-delta-label', targetInfo.deltaLabel);
  setHtml('m-flow', `${reading(state, state.live.flow)}<small>mL/s</small>`);
  setHtml('m-cupflow', `${(reading(state, state.live.cupFlow, true)==='—'?'—':cfCupRate(state.live.cupFlow))}<small>g/s</small>`);
  setHtml('m-temp', `${reading(state, state.live.temp)}<small>°C</small>`);
  setHtml('m-weight', `${reading(state, state.live.weight, true)}<span>g</span>`);
  setHtml('m-time', `${state.live.elapsed.toFixed(1)}<span>s</span>`);
  const nearGoal = pct >= 85 && pct < 100;
  setText('m-ratio-line', nearGoal ? `✦ ${pct}% · ${tr('即将达成 · 准备移杯', 'Almost there · Prepare cup')}` : `${pct}% · ${tr('粉液比', 'Ratio')} 1 : ${actualRatio}`);
  const summaryBox = document.getElementById('visual-summary-box');
  if (summaryBox) summaryBox.classList.toggle('is-near-goal', nearGoal);
  setText('m-footer-weight', `${Math.max(0,state.targetYield-weightVal).toFixed(1)}g`);
  setText('m-footer-ratio', `${tr('粉液比', 'Ratio')} 1 : ${actualRatio}`);
  setText('extract-cupflow', `${t(ui.lang, 'cupFlow')} ${(reading(state, state.live.cupFlow, true)==='—'?'—':cfCupRate(state.live.cupFlow))} g/s`);

  const bar = document.getElementById('m-weight-bar');
  if (bar) bar.style.width = `${pct}%`;

  const milestones = computeShotMilestones(state.samples, profile);
  if (milestones.firstDropT !== null && !ui.firstDropPlayed) {
    ui.firstDropPlayed = true;
    if (ui.chimeEnabled) playFirstDropTone();
  }
  liveValues15(state);
  syncGlassProgress();
  setHtml('extract-milestones', renderMilestoneBarHTML(milestones));

  const badge = document.querySelector('.status-badge');
  if (badge && !state.stale) {
    badge.innerHTML = `<span class="dot pulse"></span><span class="status-text">${t(ui.lang, 'stagePrefix', state.stageIndex || 1, profile.steps.length)} · ${stage15(state.stageName)}</span>`;
  }
  const activeStageIdx = Math.max(0, (state.stageIndex || 1) - 1); cfFollowStage(activeStageIdx);
  setText('extract-stage-label', stage15(state.stageName || profile.title));
  setText('extract-stage-count', t(ui.lang, 'stagePrefix', state.stageIndex || 1, profile.steps.length));
  document.querySelectorAll('.stage-card-v13[data-stage-idx]').forEach((card) => {
    const idx = Number(card.dataset.stageIdx);
    const isNow = idx === activeStageIdx;
    card.classList.toggle('is-active', isNow);
    const subEl = card.querySelector('.scard-sub');
    if (subEl) {
      const step = profile.steps[idx];
      subEl.textContent = isNow
        ? `• ${tr('正在执行', 'Active now')}`
        : step?.pump === 'flow'
          ? tr('控流阶段', 'Flow control')
          : tr('控压阶段', 'Pressure control');
    }
  });

  if (extractChart) {
    extractChart.draw({
      samples: state.samples,
      ghostSamples: ui.pinnedGhost?.samples?.length ? ui.pinnedGhost.samples : state.ghostSamples,
      showGhost: ui.showGhost,
      preinfusionEnd: profile.preinfusionEnd || 6,
      targetYield: state.targetYield,
      theme: ui.theme,
      preinfusionLabel: t(ui.lang, 'preinfusionMark', profile.preinfusionEnd || 6),
      profileSteps: profile.steps,
      activeStageIndex: Math.max(0, (state.stageIndex || 1) - 1),
      firstDropT: milestones.firstDropT,
      firstDropLabel: milestones.firstDropT !== null ? `${tr('初滴', 'First drop')} ${milestones.firstDropT.toFixed(1)}s` : '',
      localizeStep: stage15,
      showResistance: ui.showResistance,
    });
  }
}

function processStats(state, water) {
  const frame = displayFrame(state);
  const target = water ? frame.hotWaterVolume : frame.steamDuration;
  const amount = Math.floor((water ? frame.live.waterDispensed : frame.live.steamElapsed) ?? 0);
  const progress = Math.min(100, Math.floor((water ? frame.live.waterProgress : frame.live.steamProgress) ?? 0));
  return { target, amount, progress, unit: water ? 'mL' : 's' };
}

function processPanel(state, water) {
  const active = state.machineState === (water ? 'hotwater' : 'steam');
  const { target, unit } = processStats(state, water);
  const cards = water ? [
    [tr('设定水温','Temperature'), state.hotWaterTemp, '°C'],
    [tr('目标水量','Target'), target, unit],
    state.mode === 'live'
      ? [tr('实时流量','Flow'), active && !state.stale && Number.isFinite(state.live.flow) ? state.live.flow.toFixed(1) : '—', 'mL/s']
      : [tr('模拟流量','Demo flow'), 14, 'mL/s'],
  ] : [
    [tr('蒸汽温度','Temperature'), state.steamTemp, '°C'],
    [tr('设定流量','Flow'), state.steamFlow.toFixed(1), 'mL/s'],
    [tr('目标时间','Duration'), target, unit],
  ];
  const display = active || state.stopped;
  return `<div class="process ${water ? 'water' : 'milk'} ${display ? 'running' : ''}">
    <div class="process-metrics">${cards.map(([label, value, suffix]) =>
      `<div>${label}<strong><span${water && label === tr('实时流量','Flow') ? ' id="process-flow"' : ''}>${value}</span> <small>${suffix}</small></strong></div>`).join('')}</div>
    ${display ? `<div class="process-live">
      <div class="process-line"><b>${water ? tr('已注入','Dispensed') : tr('已运行','Elapsed')}</b>
        <span>${state.stopped ? tr('已停止','Stopped') : water ? tr('正在注水','Pouring') : tr('正在打奶泡','Steaming')}</span></div>
      <div class="process-line"><div><strong id="process-value"></strong> ${unit}</div><b id="process-percent"></b></div>
      <div class="process-track"><div id="process-fill"></div></div>
      <div class="process-line">${[0, .25, .5, .75, 1].map(part => `<small>${Math.round(part * target)}</small>`).join('')}</div>
      <div class="process-line"><span>${tr('剩余','Remaining')} <b id="process-left"></b> ${unit}</span>
        <span>${tr('目标','Target')} ${target} ${unit}</span></div>
    </div>` : ''}
  </div>`;
}

const STEAM_PRESETS = [
  { id: 'flatwhite', zh: '澳白 / 小杯', en: 'Flat White', subZh: '轻薄微奶泡', subEn: 'Silky microfoam', temp: 155, flow: 2.2, duration: 25 },
  { id: 'latte', zh: '标准拿铁', en: 'Latte', subZh: '丝滑拉花奶泡', subEn: 'Balanced latte foam', temp: 158, flow: 2.4, duration: 30 },
  { id: 'large', zh: '大杯 / 燕麦奶', en: 'Large / Oat', subZh: '绵密厚奶泡', subEn: 'Dense textured milk', temp: 160, flow: 2.6, duration: 38 },
];

const WATER_PRESETS = [
  { id: 'warmcup', zh: '一键温杯', en: 'Warm Cup', subZh: '快速预热杯壁', subEn: 'Quick cup preheat', temp: 90, volume: 60 },
  { id: 'americano', zh: '美式兑水', en: 'Americano', subZh: '经典黑咖比例', subEn: 'Classic dilution', temp: 92, volume: 120 },
  { id: 'tea', zh: '泡茶 / 大杯', en: 'Tea / Large', subZh: '高水温大容量', subEn: 'High-temp pour', temp: 95, volume: 200 },
];

function refreshProcess(state) {
  const isWater = ui.steamTab === 'water';
  const { target, amount, progress, unit } = processStats(state, isWater);
  const frame = displayFrame(state);
  const unknown = frame.mode === 'live' && (frame.stale || (isWater && frame.live.waterUnknown));
  const valStr = unknown ? '—' : (frame.mode === 'live' && isWater ? '≈' : '') + amount;

  processReadout(frame,isWater,amount,target,unknown);
  const valueEl = document.getElementById('process-value');
  if (valueEl) valueEl.innerHTML = `${valStr}<span>${unit}</span>`;
  const ratioEl = document.getElementById('steam-ratio-line');
  if (ratioEl) {
    if (isWater) {
      const sw = reading(frame, frame.scaleWeight, true);
      ratioEl.textContent = `${unknown ? '—' : progress + '%'} · ${tr('水温', 'Temp')} ${frame.hotWaterTemp}°C · ${tr('秤', 'Scale')} ${sw === '—' ? '—' : sw + 'g'}`;
    } else {
      ratioEl.textContent = `${unknown ? '—' : progress + '%'} · ${tr('蒸汽', 'Steam')} ${frame.steamTemp}°C · ${frame.steamFlow.toFixed(1)} mL/s`;
    }
  }
  if (isWater) {
    const meta = document.getElementById('process-meta');
    const sw = reading(frame, frame.scaleWeight, true);
    if (meta) meta.textContent = `${frame.hotWaterTemp}°C · ${tr('秤', 'Scale')} ${sw === '—' ? '—' : sw + 'g'}`;
  }
  const progText = document.getElementById('steam-prog-text');
  if (progText) progText.textContent = `${valStr}${unit} / ${target}${unit}`;
  const progFill = document.getElementById('steam-prog-fill');
  if (progFill) progFill.style.width = `${unknown ? 0 : progress}%`;
}

function renderSteamPage(state) {
  const isSteaming = state.machineState === 'steam';
  const isHotWater = state.machineState === 'hotwater';
  if (isSteaming || isHotWater) ui.steamTab = isSteaming ? 'steam' : 'water';
  const isWater = ui.steamTab === 'water';
  const isStopped = Boolean(state.stopped && ((isWater && state.stopped.kind === 'hotwater') || (!isWater && state.stopped.kind === 'steam')));
  const active = isWater ? isHotWater : isSteaming;
  const frame = displayFrame(state);
  const { target, amount, progress, unit } = processStats(state, isWater);
  const unknown = frame.mode === 'live' && (frame.stale || (isWater && frame.live.waterUnknown));
  const valStr = unknown ? '—' : (frame.mode === 'live' && isWater ? '≈' : '') + amount;
  const sw = reading(frame, frame.scaleWeight, true);

  return `
  <main class="main-stage main-stage-v13">
    <div class="stage-body-v13">
      <section class="visual-col visual-card-v13">
        <div class="visual-hero"><canvas id="scene-canvas"></canvas></div>
        <div class="visual-summary-strip">
          <div id="steam-ratio-line" class="visual-ratio-line tabular">
            ${
              isWater
                ? `${unknown ? '—' : progress + '%'} · ${tr('水温', 'Temp')} ${state.hotWaterTemp}°C · ${tr('秤', 'Scale')} ${sw === '—' ? '—' : sw + 'g'}`
                : `${unknown ? '—' : progress + '%'} · ${tr('蒸汽', 'Steam')} ${state.steamTemp}°C · ${state.steamFlow.toFixed(1)} mL/s`
            }
          </div>
          <div class="visual-big-pair tabular">
            <div class="visual-big-cell">
              <div class="visual-big-label">${isWater ? tr('已出水量', 'Dispensed') : tr('已打时长', 'Elapsed')}</div>
              <div id="process-value" class="visual-big-val">${valStr}<span>${unit}</span></div>
            </div>
            <div class="visual-big-cell">
              <div class="visual-big-label">${isWater ? tr('目标水量', 'Target vol') : tr('目标时长', 'Target time')}</div>
              <div class="visual-big-val is-accent">${target}<span>${unit}</span></div>
            </div>
          </div>
        </div>
      </section>

      <section class="content-col steam-col-v13">
        <div class="steam-head-v13">
          <div>
            <h1 class="steam-title-v13">${isWater ? tr('热水', 'Hot Water') : tr('蒸汽打奶', 'Milk Steaming')}</h1>
            <div class="steam-sub-v13">${isWater ? t(ui.lang, 'hotWaterSub') : t(ui.lang, 'milkSub')}</div>
          </div>
        </div>

        <div class="preset-cards-grid">
          ${
            !isWater
              ? STEAM_PRESETS.map((p) => {
                  const isMatch = state.steamTemp === p.temp && Math.abs(state.steamFlow - p.flow) < 0.05 && state.steamDuration === p.duration;
                  return `
                  <button type="button" class="stage-card-v13 ${isMatch ? 'is-active' : ''}" data-action="apply-steam-preset" data-preset="${p.id}" ${active ? 'disabled' : ''}>
                    <div class="scard-top">
                      <span class="scard-name">${tr(p.zh, p.en)}</span>
                      <span class="scard-arrow">${isMatch ? '✓' : '›'}</span>
                    </div>
                    <div class="scard-mid">
                      <span class="scard-val is-gold tabular">${p.temp}<small>°C</small></span>
                      <span class="scard-dur tabular">${p.duration}s</span>
                    </div>
                    <div class="scard-sub">${p.flow.toFixed(1)} mL/s · ${tr(p.subZh, p.subEn)}</div>
                  </button>`;
                }).join('')
              : WATER_PRESETS.map((p) => {
                  const isMatch = state.hotWaterTemp === p.temp && state.hotWaterVolume === p.volume;
                  return `
                  <button type="button" class="stage-card-v13 ${isMatch ? 'is-active' : ''}" data-action="apply-water-preset" data-preset="${p.id}" ${active ? 'disabled' : ''}>
                    <div class="scard-top">
                      <span class="scard-name">${tr(p.zh, p.en)}</span>
                      <span class="scard-arrow">${isMatch ? '✓' : '›'}</span>
                    </div>
                    <div class="scard-mid">
                      <span class="scard-val flow tabular">${p.temp}<small>°C</small></span>
                      <span class="scard-dur tabular">${p.volume}mL</span>
                    </div>
                    <div class="scard-sub">${tr(p.subZh, p.subEn)}</div>
                  </button>`;
                }).join('')
          }
        </div>

        <div class="slider-card-v13">
          ${
            !isWater
              ? `
            <div class="slider-row">
              <div class="slider-label-col">
                <div class="eyebrow">${t(ui.lang, 'steamTemp')}</div>
                <div class="slider-val">${state.steamTemp}<span class="param-unit">°C</span></div>
                ${state.steamTemp > 160 ? `<div class="slider-inline-warn">${tr('超过 160°C 需固件支持', '>160°C needs firmware')}</div>` : ''}
              </div>
              <input type="range" class="luxury-slider" min="135" max="170" step="1" value="${state.steamTemp}" data-slider="steamTemp" />
            </div>
            <div class="slider-row">
              <div class="slider-label-col">
                <div class="eyebrow">${t(ui.lang, 'steamFlow')}</div>
                <div class="slider-val">${state.steamFlow.toFixed(1)}<span class="param-unit">mL/s</span></div>
              </div>
              <input type="range" class="luxury-slider" min="1.0" max="3.5" step="0.1" value="${state.steamFlow}" data-slider="steamFlow" />
            </div>
            <div class="slider-row" style="border-bottom:none;">
              <div class="slider-label-col">
                <div class="eyebrow">${t(ui.lang, 'steamDuration')}</div>
                <div class="slider-val">${state.steamDuration}<span class="param-unit">s</span></div>
              </div>
              <input type="range" class="luxury-slider" min="10" max="60" step="1" value="${state.steamDuration}" data-slider="steamDuration" />
            </div>`
              : `
            <div class="slider-row">
              <div class="slider-label-col">
                <div class="eyebrow">${t(ui.lang, 'waterTemp')}</div>
                <div class="slider-val">${state.hotWaterTemp}<span class="param-unit">°C</span></div>
              </div>
              <input type="range" class="luxury-slider" min="60" max="98" step="1" value="${state.hotWaterTemp}" data-slider="hotWaterTemp" />
            </div>
            <div class="slider-row" style="border-bottom:none;">
              <div class="slider-label-col">
                <div class="eyebrow">${t(ui.lang, 'waterVol')}</div>
                <div class="slider-val">${state.hotWaterVolume}<span class="param-unit">mL</span></div>
              </div>
              <input type="range" class="luxury-slider" min="30" max="250" step="10" value="${state.hotWaterVolume}" data-slider="hotWaterVolume" />
            </div>`
          }
        </div>
      </section>
    </div>

    <footer class="footer-v13 footer-v14-ready process-footer">
      <div class="process-status">
        <div class="footer-scale-zone">
          <div class="footer-scale-readout tabular">
            <strong id="steam-prog-text">${valStr}${unit} / ${target}${unit}</strong>
          </div>
          <div class="footer-progress-wrap">
            <div class="footer-progress-track"><div id="steam-prog-fill" class="footer-progress-fill" style="width:${unknown ? 0 : progress}%"></div></div>
            <div class="footer-progress-meta tabular">
              <span>${isStopped ? tr('已手动停止', 'Stopped manually') : active ? (isWater ? tr('正在注水…', 'Pouring…') : tr('正在打奶泡…', 'Steaming…')) : (isWater ? tr('定量出水', 'Volume limit') : tr('定时蒸汽', 'Timed steam'))}</span>
              <span id="process-meta">${isWater ? `${state.hotWaterTemp}°C · ${tr('秤', 'Scale')} ${sw === '—' ? '—' : sw + 'g'}` : `${state.steamTemp}°C · ${state.steamFlow.toFixed(1)} mL/s`}</span>
            </div>
          </div>
        </div>
          ${
            !isWater
              ? `<button class="btn-sec-v13 ${state.live.purging ? 'is-active' : ''}" data-action="purge">${state.live.purging ? t(ui.lang, 'purging') : t(ui.lang, 'purgeWand')}</button>`
              : ''
          }
      </div>
      ${renderProcessDock(state, isWater ? 'water' : 'steam')}
    </footer>
  </main>`;
}

function updateSteamLiveDOM(state) {
  refreshProcess(state);
  updateTopBarLiveDOM(state);
}

function updateProfilesPartialDOM(state) {
  const grid = document.querySelector('.profile-grid');
  if (!grid) return false;
  const searchEl = document.getElementById('profile-search-input');
  if (searchEl) ui.profileQuery = searchEl.value;
  const view = document.createElement('template');
  view.innerHTML = renderProfilesPage(state);
  for (const sel of ['#profile-count', '[data-action="refresh-profiles"]', '.profile-filters', '.profile-grid']) {
    const cur = document.querySelector(sel);
    const next = view.content.querySelector(sel);
    if (cur && next) cur.replaceWith(next);
  }
  const curStatus = document.querySelector('.profiles-status');
  const nextStatus = view.content.querySelector('.profiles-status');
  if (curStatus && nextStatus) curStatus.replaceWith(nextStatus);
  else if (curStatus) curStatus.remove();
  else if (nextStatus) document.querySelector('.profile-grid')?.before(nextStatus);
  return true;
}

function profileGroup(profile) {
  const kind = profile.raw?.beverage_type;
  const title = profile.title.en.toLowerCase();
  if (/^tea[ /]/.test(title) || kind === 'tea') return 'tea';
  if (['cleaning', 'calibrate', 'manual'].includes(kind) || title === 'steam only') return 'utility';
  if (kind === 'pourover' || /^(pour over|filter)/.test(title)) return 'filter';
  return 'espresso';
}

function renderProfilesPage(state) {
  const q = toSimp(ui.profileQuery.trim()).toLowerCase();
  const mine = new Set(savedProfileIds());
  const groups = [
    ['all', tr('全部','All')], ['mine', tr('我的方案','My profiles')], ['favorites', tr('常用','Favorites')],
    ['espresso', tr('意式','Espresso')], ['filter', tr('手冲与过滤','Pour-over')],
    ['tea', tr('茶饮','Tea')], ['utility', tr('手动与维护','Manual & care')],
  ];
  const matches = (profile, group) => group === 'all' ||
    (group === 'mine' ? mine.has(profile.id) : group === 'favorites' ? ui.favoriteSlots.includes(profile.id) : profileGroup(profile) === group);
  const group = ui.profileGroup || 'all';
  const list = bridge.profiles.filter((p) => {
    if (!matches(p, group)) return false;
    if (!q) return true;
    return toSimp(`${p.title.zh} ${p.title.en} ${p.notes.zh} ${p.notes.en} ${p.category?.zh || ''} ${p.category?.en || ''} ${p.raw?.author || ''}`)
      .toLowerCase()
      .includes(q);
  });

  const strokeCol = ui.theme === 'naked' ? '#d8b982' : '#c2593b';
  const totalCount = bridge.profiles.length;
  const countText = q || group !== 'all'
    ? tr(`${list.length} / ${totalCount} 个方案`, `${list.length} / ${totalCount} profiles`)
    : t(ui.lang, 'profileCount', totalCount);
  const sourceLabel =
    state.profilesSource === 'decaid'
      ? state.mode === 'demo'
        ? tr('来源：Decaid 本地（只读）', 'Source: Decaid Local (Read-only)')
        : tr('来源：Decaid 本地', 'Source: Decaid Local')
      : state.profilesSource === 'demo'
        ? tr('来源：Decaid 默认方案库', 'Source: Decaid default profiles')
        : tr('来源：Decaid 本地', 'Source: Decaid Local');

  let statusNotice = '';
  let statusKind = '';
  if (state.profilesError && state.profilesCached) {
    statusKind = 'warn';
    statusNotice = tr(
      'Decaid 方案刷新失败，当前显示缓存数据，请检查连接后重试。',
      'Failed to refresh Decaid profiles. Showing cached data.',
    );
  } else if (state.profilesError && state.mode === 'live') {
    statusKind = 'error';
    statusNotice = tr(
      '无法从 Decaid 加载方案，请检查连接后点击刷新。',
      'Failed to load profiles from Decaid. Check connection and refresh.',
    );
  } else if (state.profilesError && state.mode === 'demo') {
    statusKind = 'warn';
    statusNotice = tr(
      'Decaid 离线或不可达，当前显示 Decaid 默认方案库。',
      'Decaid offline. Showing Decaid default profiles.',
    );
  } else if (state.mode === 'demo' && state.profilesSource === 'demo') {
    statusKind = 'info';
    statusNotice = tr(
      '离线演示模式：当前显示 Decaid 默认方案库。',
      'Offline demo mode: showing Decaid default profiles.',
    );
  }

  let emptyText = '';
  if (!list.length) {
    if (q) emptyText = tr('未找到匹配的方案', 'No matching profiles found');
    else if (state.profilesLoading) emptyText = tr('正在从 Decaid 加载方案…', 'Loading profiles from Decaid…');
    else if (state.profilesError)
      emptyText = tr('方案加载失败，请检查 Decaid 连接后点击刷新', 'Failed to load profiles. Check Decaid and refresh.');
    else emptyText = tr('Decaid 当前没有可见方案', 'No visible profiles in Decaid');
  }

  const pinnedCount = ui.favoriteSlots.filter(Boolean).length;
  return `
  <main class="page-scroll profiles-page profiles-page-v13">
    <div class="profiles-toolbar-v13">
      <div class="profiles-toolbar-top">
        <div class="profile-filters" role="group" aria-label="${tr('方案分类','Categories')}">
          ${groups.map(([key,label]) => {
            const count = bridge.profiles.filter(profile => matches(profile, key)).length;
            if (!count && key !== 'all' && key !== group) return '';
            return `<button data-action="profile-group" data-group="${key}" aria-pressed="${key === group}">${key === 'favorites' ? '★ ' : ''}${label} <small>${count}</small></button>`;
          }).join('')}
        </div>
        <div class="profiles-actions">
          <button class="pill-btn sm" data-action="v120-import-profile">${tr('↑ 导入配方', '↑ Import')}</button>
          <input id="v120-profile-file-input" type="file" accept=".json,application/json" style="display:none" />
          <button class="pill-btn sm" data-action="refresh-profiles" ${state.profilesLoading ? 'disabled' : ''}>${state.profilesLoading ? tr('刷新中…', 'Refreshing…') : tr('↻ 刷新', '↻ Refresh')}</button>
          <input id="profile-search-input" class="profile-search" type="search" value="${esc(ui.profileQuery)}" placeholder="${t(ui.lang, 'searchProfiles')}" />
        </div>
      </div>
      <div class="profiles-toolbar-meta">
        <span id="profile-count">${countText} · ${sourceLabel}${statusNotice ? ` · <span class="profiles-inline-notice is-${statusKind}">${statusNotice}</span>` : ''}</span>
        <span class="tabular">${ui.assigningSlotIndex !== null ? t(ui.lang, 'assignSlotHint', ui.assigningSlotIndex + 1) : tr(`首页快捷槽 ${pinnedCount} / ${ui.favoriteSlots.length} · 点星标直接固定`, `Pinned ${pinnedCount} / ${ui.favoriteSlots.length} · Tap ★ to pin`)}</span>
      </div>
    </div>

    <div class="library-current">${tr('当前方案','Current profile')} · <strong>${localize(bridge.getActiveProfile().title)}</strong></div>
    <div class="profile-grid">
      ${
        list.length
          ? list
              .map((p) => {
                const active = p.id === state.profileId;
                const isPinned = ui.favoriteSlots.includes(p.id);
                const stepCount = Array.isArray(p.steps) ? p.steps.length : 0;
                return `
        <div tabindex="0" class="profile-item profile-item-v13 ${active ? 'active' : ''}" data-action="select-profile" data-id="${esc(p.id)}">
          <div class="profile-thumb">
            ${renderColoredThumbSVG(p, ui.theme)}
          </div>
          <div class="profile-meta">
            <div class="profile-item-head">
              <div class="profile-item-name">${localize(p.title)}</div>
              ${stepCount > 0 ? `<span class="profile-stage-badge">${stepCount} ${tr('阶段', 'st')}</span>` : ''}
            </div>
            <div class="profile-item-note">${localize(p.notes)}</div>
          </div>
          <div class="profile-specs tabular">
            <span style="font-weight:700;color:${active ? 'var(--accent)' : 'var(--ink)'};">${p.dose.toFixed(0)}g → ${p.raw && !(Number(p.raw.target_weight) > 0) ? '—' : p.yield.toFixed(0) + 'g'}</span>
            <span style="color:var(--ink-muted);">${p.temp.toFixed(1)}°C · ${p.peakPressure.toFixed(1)}b</span>
            <div class="profile-card-btns">
              <button class="profile-star-chip ${isPinned ? 'is-pinned' : ''}" data-action="toggle-pin-profile" data-id="${esc(p.id)}" title="${isPinned ? tr('取消首页收藏', 'Unpin from Home') : tr('收藏到首页快捷槽', 'Pin to Home slot')}">${isPinned ? '★' : '☆'}</button>
              <button class="profile-edit-chip" data-action="profile-detail" data-id="${esc(p.id)}" title="${tr('查看完整介绍与曲线阶段', 'View full profile notes & stages')}">${tr('详情', 'Info')}</button>
              <button class="profile-edit-chip" data-action="pe-open" data-id="${esc(p.id)}" title="${tr('编辑分段曲线', 'Edit steps')}">${tr('编辑', 'Edit')}</button>
            </div>
          </div>
        </div>`;
              })
              .join('')
          : `<div class="profiles-empty" role="status">${emptyText}</div>`
      }
    </div>
  </main>`;
}

function currentHistoryShot(state) {
  const filteredHistory = ui.historyOnlyBest ? state.history.filter((h) => h.rating === 'like') : state.history;
  const displayHistory = filteredHistory.length ? filteredHistory : state.history;
  const shot = displayHistory.find((s) => s.id === ui.selectedShotId) || displayHistory[0];
  return {shot:historyWithTrace(shot),displayHistory};
}
function renderHistoryPage(state) {
  if (ui.historyMode === 'steam') return renderSteamHistoryView(ui, esc, tr);
  if (ui.historyMode === 'insights') return renderInsightsView(state.history, pantry?.records || [], ui, esc, tr, localize);
  const {shot,displayHistory} = currentHistoryShot(state);
  if (!shot)
    return `<main class="page-scroll" style="padding:20px 26px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><div class="profile-sub">${tr('暂无可用记录', 'No history available')}</div><div class="segmented"><button class="active" data-action="history-mode" data-mode="espresso">${tr('萃取记录', 'Espresso')}</button><button data-action="history-mode" data-mode="steam">${tr('蒸汽记录', 'Steam')}</button><button data-action="history-mode" data-mode="insights">${tr('统计看板', 'Insights')}</button></div></div></main>`;
  const compareShot = ui.compareShotId && ui.compareShotId !== shot.id
    ? historyWithTrace(state.history.find((s) => s.id === ui.compareShotId))
    : null;
  const dialIn = analyzeShotDialIn(shot, tr, compareShot);
  const compareMeta = compareShot ? computeShotComparison(shot, compareShot) : null;
  const isPinned = ui.pinnedGhost?.shotId === shot.id;
  const milestones = computeShotMilestones(shot.samples || [], null);
  const scrub = (shot.samples?.includes(ui.scrubSample) && ui.scrubSample) ||
    shot.samples?.at(-1) || {
      t: shot.duration,
      pressure: 0,
      flow: 0,
      temp: shot.temp,
      weight: shot.yield,
    };
  const selectedSet = new Set(ui.historySelectedIds);
  const allSelected = displayHistory.length > 0 && displayHistory.every((item) => selectedSet.has(item.id));

  return `
  <main class="history-layout history-layout-v13">
    <aside class="history-list">
      <div class="history-list-head">
        <div class="segmented" style="transform:scale(0.88);transform-origin:left center;">
          <button class="active" data-action="history-mode" data-mode="espresso">${tr('萃取', 'Shots')}</button>
          <button data-action="history-mode" data-mode="steam">${tr('蒸汽', 'Steam')}</button>
          <button data-action="history-mode" data-mode="insights">${tr('统计', 'Stats')}</button>
        </div>
        <div style="display:flex;gap:5px;align-items:center;">
          <button class="pill-btn sm ${ui.historyOnlyBest ? 'active' : ''}" data-action="history-toggle-best" title="${tr('仅看最佳', 'Best only')}">★</button>
          <button class="pill-btn sm ${ui.historyManaging ? 'active' : ''}" data-action="history-toggle-manage">${ui.historyManaging ? tr('完成', 'Done') : tr('管理', 'Manage')}</button>
        </div>
      </div>
      ${
        ui.historyManaging
          ? `<div class="history-manage-bar">
              <div class="history-manage-row">
                <button class="pill-btn sm" data-action="history-select-all">${allSelected ? tr('取消全选', 'Clear') : tr('全选', 'Select all')}</button>
                <button class="pill-btn sm" data-action="history-export" ${selectedSet.size ? '' : 'disabled'}>${tr('导出 JSON', 'Export')} (${selectedSet.size})</button>
                <button class="pill-btn sm danger" data-action="history-delete-selected" ${selectedSet.size ? '' : 'disabled'}>${tr('删除', 'Delete')}</button>
              </div>
              <label class="history-autoclean-row">
                <span>${tr('自动清理', 'Auto-clean')}</span>
                <select data-setting-select="historyAutoCleanDays">
                  ${[
                    [0, tr('关闭（默认）', 'Off (default)')],
                    [30, tr('保留 30 天', 'Keep 30 days')],
                    [60, tr('保留 60 天', 'Keep 60 days')],
                    [90, tr('保留 90 天', 'Keep 90 days')],
                    [180, tr('保留 180 天', 'Keep 180 days')],
                  ]
                    .map(([d, label]) => `<option value="${d}" ${ui.historyAutoCleanDays === d ? 'selected' : ''}>${label}</option>`)
                    .join('')}
                </select>
              </label>
            </div>`
          : ''
      }
      ${displayHistory
        .map(
          (item) => `
        <div class="history-item ${item.id === shot.id ? 'active' : ''} ${selectedSet.has(item.id) ? 'is-checked' : ''}" data-action="${ui.historyManaging ? 'history-toggle-select' : 'select-shot'}" data-id="${esc(item.id)}">
          <div style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600;">
            ${ui.historyManaging ? `<input type="checkbox" class="history-check" ${selectedSet.has(item.id) ? 'checked' : ''} tabindex="-1" />` : ''}
            <span>${localize(item.profileTitle)}${item.interrupted ? tr(" · 手动停止"," · Stopped") : ""}</span>
            ${item.rating === 'like' ? `<span class="history-tag-best">${tr('最佳', 'Best')}</span>` : ''}
          </div>
          <div style="font-size:11.5px;color:var(--ink-muted);margin-top:2px;">${beanHistory(item)}</div>
          <div style="font-size:11.5px;color:var(--ink-soft);margin-top:4px;" class="tabular">${historySummary(item)} · ${esc(item.timestamp)}</div>
        </div>
      `,
        )
        .join('')}
    </aside>

    <section class="content-col history-mid-v13">
      <div class="history-detail-head">
        <button class="pill-btn sm history-reuse" data-action="brew-again" data-id="${esc(shot.id)}">${tr('复用配方', 'Use recipe')}</button>
        <div style="min-width:0;">
          <div class="eyebrow">${esc(shot.timestamp)} · ${historySummary(shot,true)}</div>
          <h2 class="history-detail-title">${localize(shot.profileTitle)}</h2>
          <div class="bean-history">${beanHistory(shot)}</div>
        </div>
        <div class="history-extra-actions" style="margin-top:0;">
          <button class="pill-btn sm ${ui.showResistance ? 'active' : ''}" data-action="toggle-resistance">${tr('阻力曲线', 'Resistance')}</button>
          <button class="pill-btn sm ${ui.compareShotId === shot.id ? 'active' : ''}" data-action="v120-set-compare" data-id="${esc(shot.id)}">${ui.compareShotId === shot.id ? tr('对比基准 ✓', 'Base ✓') : tr('设为对比杯', 'Compare')}</button>
          <button class="pill-btn sm ${isPinned ? 'active' : ''}" data-action="v120-pin-ghost" data-id="${esc(shot.id)}">${isPinned ? tr('已设参考线 ✓', 'Pinned ✓') : tr('设为参考线', 'Pin reference')}</button>
          <button class="pill-btn sm ${ui.decentCloud.uploadedIds?.[shot.id] ? 'active' : ''}" data-action="decent-upload-shot" data-id="${esc(shot.id)}" ${ui.decentCloudBusy ? 'disabled' : ''}>${ui.decentCloudBusy ? tr('上传中…', 'Uploading…') : ui.decentCloud.uploadedIds?.[shot.id] ? tr('☁ 已同步 ✓', '☁ Synced ✓') : tr('☁ 上传 Decent', '☁ Decent Cloud')}</button>
          <button class="pill-btn sm" data-action="v120-open-share" data-id="${esc(shot.id)}">↗ ${tr('分享', 'Share')}</button>
        </div>
      </div>

      ${analysisBlock(dialIn, shot)}
      ${
        compareShot && compareMeta
          ? `<div class="compare-pill" style="margin-top:0;">
              <span>${tr('虚线对比：', 'Comparing: ')}<strong>${localize(compareShot.profileTitle)}</strong> (${esc(compareShot.timestamp)}) · <strong class="tabular" style="color:var(--accent);">${compareMeta.summary}</strong></span>
              <button class="pill-btn sm" data-action="v120-clear-compare">${tr('取消对比', 'Clear')}</button>
            </div>`
          : ''
      }

      <div class="chart-wrap chart-wrap-v13">
        <div id="scrub-bar" class="history-scrub-head tabular">
          ${historyReadout(scrub)}
        </div>
        <div class="chart-canvas-host"><canvas id="history-chart"></canvas></div>
        <div class="milestone-bar tabular">
          ${renderMilestoneBarHTML(milestones)}
        </div>
      </div>


    </section>

    <aside class="taste-panel taste-panel-v13">
      <div class="eyebrow" style="color:var(--accent);">${t(ui.lang, 'tastingNotes')}</div>
      <div class="segmented" style="width:100%;justify-content:space-between;">
        ${['like', 'ok', 'dislike']
          .map(
            (r) => `
          <button style="flex:1;" class="${shot.rating === r ? 'active' : ''}" data-action="rate-shot" data-id="${esc(shot.id)}" data-rating="${r}">${t(ui.lang, r)}</button>
        `,
          )
          .join('')}
      </div>

      <div class="taste-sliders-v13">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;"><span>${t(ui.lang, 'acidity')}</span><span class="tabular">${shot.acidity}/10</span></div>
          <input type="range" class="luxury-slider" min="1" max="10" value="${shot.acidity}" data-shot-slider="acidity" data-id="${esc(shot.id)}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;"><span>${t(ui.lang, 'sweetness')}</span><span class="tabular">${shot.sweetness}/10</span></div>
          <input type="range" class="luxury-slider" min="1" max="10" value="${shot.sweetness}" data-shot-slider="sweetness" data-id="${esc(shot.id)}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;"><span>${t(ui.lang, 'bitterness')}</span><span class="tabular">${shot.bitterness}/10</span></div>
          <input type="range" class="luxury-slider" min="1" max="10" value="${shot.bitterness}" data-shot-slider="bitterness" data-id="${esc(shot.id)}" />
        </div>
      </div>

      <textarea id="shot-note-input" data-id="${esc(shot.id)}" class="note-input" placeholder="${t(ui.lang, 'notePlaceholder')}">${esc((ui.noteDraft?.id === shot.id ? ui.noteDraft.text : cfFixtureNote(shot)) || '')}</textarea>
      <button class="btn-sec-v13" style="width:100%;justify-content:center;border-color:var(--accent);color:var(--accent);" data-action="save-note" data-id="${esc(shot.id)}">${t(ui.lang, 'saveNote')}</button>
    </aside>
  </main>`;
}

function demoHint(state) {
  if (bridge.canSwitchDemo) return t(ui.lang, 'demoModeDesc');
  if (state.stopStatus || state.starting || bridge.busy || state.saving)
    return tr('正在确认机器操作，请稍候。', 'Waiting for the current command to finish.');
  if (state.mode === 'live' && (!state.connected || state.stale))
    return tr('机器状态未确认，请检查连接后再切换。', 'Check the machine connection before switching.');
  return tr('请先结束当前操作，再切换演示模式。', 'Finish the current operation before switching.');
}

function renderDecaidSettingsBlock() {
  if (ui.decaidSettingsError) {
    return `<div class="setting-row-desc" style="color:var(--danger, #c23b3b);">${esc(ui.decaidSettingsError)}</div>`;
  }
  const cur = ui.decaidSettings;
  if (!cur) {
    return `<div class="setting-row-desc">${tr('点击右上角「读取设置」从 Decaid 加载全局开关（保存后对所有皮肤生效）。', 'Click Load to fetch global Decaid settings (applies to all skins).')}</div>`;
  }
  const draft = ui.decaidSettingsDraft || cur;
  const dirty = Object.keys(draft).some((k) => draft[k] !== cur[k]);
  const modes = {
    tracking: tr('跟踪模式（推荐）', 'Tracking (Recommended)'),
    full: tr('完整模式', 'Full'),
    disabled: tr('关闭', 'Disabled'),
  };
  const scaleModes = {
    sleep: tr('休眠电子秤', 'Sleep scale'),
    disconnect: tr('断开电子秤', 'Disconnect scale'),
    stayConnected: tr('保持连接', 'Stay connected'),
    none: tr('无操作', 'Do nothing'),
  };
  const switches = [
    ['blockOnNoScale', tr('无秤时禁止启动', 'Block Start Without Scale'), tr('按重停机始终需要电子秤', 'Stop-at-weight requires a connected scale')],
    ['blockTareDuringShot', tr('萃取中禁止软件去皮', 'Block Software Tare During Shot'), tr('防止外部指令干扰当前称重', 'Prevents accidental tare mid-shot')],
    ['stopHotWaterAtWeight', tr('热水按重停止', 'Stop Hot Water at Weight'), tr('有秤时按目标毫升数对应克数停水', 'Use scale weight to stop hot water')],
    ['keepAwake', tr('保持屏幕常亮', 'Keep Screen Awake'), ''],
    ['lowBatteryBrightnessLimit', tr('低电量时限制亮度', 'Limit Brightness on Low Battery'), ''],
  ];
  let rows = '';
  if (typeof cur.gatewayMode === 'string') {
    rows += `<div class="setting-row">
      <div class="setting-row-title">${tr('网关模式', 'Gateway Mode')}</div>
      <select class="settings-select" data-decaid-field="gatewayMode">
        ${Object.entries(modes).map(([k, v]) => `<option value="${k}" ${draft.gatewayMode === k ? 'selected' : ''}>${v}</option>`).join('')}
      </select>
    </div>`;
  }
  if (typeof cur.scalePowerMode === 'string') {
    rows += `<div class="setting-row">
      <div class="setting-row-title">${tr('机器休眠时电子秤', 'Scale on Machine Sleep')}</div>
      <select class="settings-select" data-decaid-field="scalePowerMode">
        ${Object.entries(scaleModes).map(([k, v]) => `<option value="${k}" ${draft.scalePowerMode === k ? 'selected' : ''}>${v}</option>`).join('')}
      </select>
    </div>`;
  }
  for (const [key, label, desc] of switches) {
    if (typeof cur[key] === 'boolean') {
      rows += `<div class="setting-row">
        <div>
          <div class="setting-row-title">${label}</div>
          ${desc ? `<div class="setting-row-desc">${desc}</div>` : ''}
        </div>
        <button class="toggle ${draft[key] ? 'on' : ''}" data-action="decaid-toggle" data-key="${key}"></button>
      </div>`;
    }
  }
  if (!rows) {
    return `<div class="setting-row-desc">${tr('当前 Decaid 版本未提供可编辑的全局开关。', 'No editable global switches reported by this Decaid version.')}</div>`;
  }
  return `${rows}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
      <button class="pill-btn sm" data-action="decaid-settings-discard" ${dirty && !ui.decaidSettingsSaving ? '' : 'disabled'}>${tr('放弃更改', 'Discard')}</button>
      <button class="btn-primary sm" data-action="decaid-settings-save" ${dirty && !ui.decaidSettingsSaving ? '' : 'disabled'}>${ui.decaidSettingsSaving ? tr('保存中…', 'Saving…') : tr('保存到 Decaid', 'Save to Decaid')}</button>
    </div>`;
}

async function loadDecaidSettings() {
  ui.decaidSettingsLoading = true;
  ui.decaidSettingsError = '';
  render();
  try {
    const data = await bridge.fetchDecaidSettings();
    ui.decaidSettings = data && typeof data === 'object' ? data : null;
    ui.decaidSettingsDraft = ui.decaidSettings ? { ...ui.decaidSettings } : null;
  } catch (err) {
    ui.decaidSettingsError = err?.message || tr('读取 Decaid 设置失败', 'Failed to load Decaid settings');
  } finally {
    ui.decaidSettingsLoading = false;
    render();
  }
}

function parseShotDateMs(shot) {
  if (Number.isFinite(shot?.epochMs)) return shot.epochMs;
  if (Number.isFinite(shot?.createdAt)) return shot.createdAt;
  const parsed = Date.parse(shot?.timestamp || '');
  return Number.isFinite(parsed) ? parsed : null;
}

async function runHistoryAutoClean() {
  if (!ui.historyAutoCleanDays || !bridge.idle) return;
  const cutoff = Date.now() - ui.historyAutoCleanDays * 86400000;
  const expired = bridge.state.history.filter((s) => {
    const ms = parseShotDateMs(s);
    return ms != null && ms < cutoff;
  });
  if (!expired.length) return;
  let removed = 0;
  for (const s of expired) {
    if (await bridge.deleteShot(s.id)) removed++;
  }
  if (removed > 0) showToast(tr(`已自动清理 ${removed} 条过期记录`, `Auto-cleaned ${removed} expired shots`));
}

function renderSettingsPage(state) {
  return `
  <main class="settings-layout">
    <nav class="settings-nav settings-nav-v13">
      <div class="settings-nav-list">
      ${[
        ['appearance', t(ui.lang, 'navAppearance')],
        ['devices', t(ui.lang, 'navDevices')],
        ['machine', t(ui.lang, 'navMachine')],
        ['schedule', tr('定时与校准', 'Schedule & Cal')],
        ['about', t(ui.lang, 'navAbout')],
      ]
        .map(
          ([key, label]) => `
        <button class="settings-nav-item ${ui.settingsTab === key ? 'active' : ''}" data-action="settings-tab" data-tab="${key}">
          <span class="dot" style="background:${ui.settingsTab === key ? 'var(--accent)' : 'transparent'};"></span>
          ${label}
        </button>
      `,
        )
        .join('')}
      </div>
      <div class="settings-nav-foot">
        <button class="settings-bean-btn" data-beans="open"><span>☕ ${tr('咖啡豆管理', 'My beans')}</span><span>›</span></button>
        <div class="settings-ver-row"><span>CremaFlow</span><strong class="tabular">v${APP_VERSION}</strong></div>
      </div>
    </nav>

    <section class="settings-body settings-body-v13">
      <div class="settings-section" data-section="devices">
        <div class="eyebrow" style="margin-bottom:8px;">${tr('连接与硬件健康概览', 'HARDWARE STATUS OVERVIEW')}</div>
        <div class="hw-health-grid">
          <div class="hw-health-card">
            <span class="hw-dot ${state.connected || state.mode === 'demo' ? 'is-ok' : 'is-warn'}"></span>
            <div>
              <div class="hw-h-label">${tr('DE1 主机','DE1 Machine')}</div>
              <div class="hw-h-val">${state.mode === 'demo' ? tr('演示模式', 'Demo') : state.connected ? esc(state.machineName) : tr('未连接', 'Offline')}</div>
            </div>
          </div>
          <div class="hw-health-card">
            <span class="hw-dot ${state.scaleConnected ? 'is-ok' : 'is-warn'}"></span>
            <div>
              <div class="hw-h-label">${tr('蓝牙电子秤', 'Scale')}</div>
              <div class="hw-h-val">${state.scaleConnected ? esc(state.scaleName || 'Lunar') : tr('未连接', 'Disconnected')}</div>
            </div>
          </div>
          <div class="hw-health-card">
            <span class="hw-dot ${state.ghcRequired === false ? 'is-ok' : 'is-info'}"></span>
            <div>
              <div class="hw-h-label">${tr('启动模式', 'Start Mode')}</div>
              <div class="hw-h-val">${isGhcUnknown(state) ? tr('正在确认启动方式', 'Checking start mode') : state.ghcRequired === true ? tr('GHC 机身按键', 'GHC Physical') : tr('App 直启', 'App Direct')}</div>
            </div>
          </div>
          <div class="hw-health-card">
            <span class="hw-dot ${state.autoRefill ? 'is-ok' : isLowWater(state) ? 'is-warn' : 'is-info'}"></span>
            <div>
              <div class="hw-h-label">${tr('水箱与补水', 'Water')}</div>
              <div class="hw-h-val">${state.autoRefill ? tr('自动补水开', 'Auto-refill') : `${Number.isFinite(state.waterLevel) ? Math.round(state.waterLevel) + ' mm' : '—'}`}</div>
            </div>
          </div>
        </div>
      </div>
      <div class="settings-section" data-section="appearance">
        <div class="eyebrow">${t(ui.lang, 'themeLabel')}</div>
        <div class="theme-cards">
          <button class="theme-card ${ui.theme === 'crema' ? 'active' : ''}" data-action="set-theme" data-theme="crema">
            <div class="theme-preview-box crema">
              <span style="font-family:Georgia,serif;font-size:15px;font-weight:700;">${tr('映杯','Crema')}</span>
              <span style="width:14px;height:14px;border-radius:50%;background:#c2593b;"></span>
            </div>
            <div style="font-size:14px;font-weight:600;color:var(--ink);">${t(ui.lang, 'themeCremaName')}</div>
            <div style="font-size:12px;color:var(--ink-muted);margin-top:3px;">${t(ui.lang, 'themeCremaDesc')}</div>
          </button>

          <button class="theme-card ${ui.theme === 'naked' ? 'active' : ''}" data-action="set-theme" data-theme="naked">
            <div class="theme-preview-box naked">
              <span style="font-size:15px;font-weight:700;letter-spacing:0.08em;">${tr('鎏金','Naked')}</span>
              <span style="width:14px;height:14px;border-radius:50%;background:#d8b982;"></span>
            </div>
            <div style="font-size:14px;font-weight:600;color:var(--ink);">${t(ui.lang, 'themeNakedName')}</div>
            <div style="font-size:12px;color:var(--ink-muted);margin-top:3px;">${t(ui.lang, 'themeNakedDesc')}</div>
          </button>
        </div>
      </div>

      <div class="settings-section" data-section="appearance">
        <div class="setting-row">
          <div>
            <div class="eyebrow">${t(ui.lang, 'languageLabel')}</div>
            <div class="setting-row-title" style="margin-top:4px;">简体中文 / 繁體中文 / English</div>
          </div>
          <div class="segmented">
            <button class="${ui.lang === 'zh' ? 'active' : ''}" data-action="set-lang" data-lang="zh">简体</button>
            <button class="${ui.lang === 'zh-TW' ? 'active' : ''}" data-action="set-lang" data-lang="zh-TW">繁體</button>
            <button class="${ui.lang === 'en' ? 'active' : ''}" data-action="set-lang" data-lang="en">English</button>
          </div>
        </div>
        ${renderBrightnessRow(ui, tr)}
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('萃取结束提示音', 'Shot Completion Chime')}</div>
            <div class="setting-row-desc">${tr('萃取完成返回待机时轻响提醒', 'Play a gentle chime when extraction finishes')}</div>
          </div>
          <button class="toggle ${ui.chimeEnabled ? 'on' : ''}" data-action="toggle-chime"></button>
        </div>
        ${
          ui.chimeEnabled
            ? `<div class="setting-row">
                <div class="setting-row-title">${tr('提示音效', 'Chime Tone')}</div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <select class="settings-select" data-setting-select="chimeTone">
                    ${CHIME_TONES.map((item) => `<option value="${item.id}" ${ui.chimeTone === item.id ? 'selected' : ''}>${tr(item.zh, item.en)}</option>`).join('')}
                  </select>
                  <button class="pill-btn sm" data-action="test-chime">${tr('试听', 'Preview')}</button>
                </div>
              </div>`
            : ''
        }
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('吧台氛围屏保', 'Ambient Bar Clock')}</div>
            <div class="setting-row-desc">${tr('机器休眠或空闲超时后切入极简大字时钟，轻触返回', 'Show a minimalist bar clock when idle or sleeping; tap to exit')}</div>
          </div>
          <button class="toggle ${ui.screensaverEnabled ? 'on' : ''}" data-action="v120-toggle-screensaver"></button>
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${tr('屏保壁纸', 'Screensaver Wallpaper')}</div>
          <select class="settings-select" data-setting-select="screensaverTheme">
            <option value="auto" ${ui.screensaverTheme === 'auto' ? 'selected' : ''}>${tr('自动轮播（5 款精选）', 'Auto Rotate (5 Styles)')}</option>
            ${AMBIENT_WALLPAPERS.map((w) => `<option value="${w.id}" ${ui.screensaverTheme === w.id ? 'selected' : ''}>${tr(w.zh, w.en)}</option>`).join('')}
          </select>
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${tr('屏保触发时机', 'Screensaver Trigger')}</div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select class="settings-select" data-setting-select="screensaverMinutes">
              ${[
                [0, tr('仅机器休眠时', 'Sleep only')],
                [1, tr('无操作 1 分钟', '1 min idle')],
                [3, tr('无操作 3 分钟', '3 min idle')],
                [5, tr('无操作 5 分钟', '5 min idle')],
                [10, tr('无操作 10 分钟', '10 min idle')],
                [15, tr('无操作 15 分钟', '15 min idle')],
                [30, tr('无操作 30 分钟', '30 min idle')],
                [60, tr('无操作 60 分钟', '60 min idle')],
              ]
                .map(([m, label]) => `<option value="${m}" ${ui.screensaverMinutes === m ? 'selected' : ''}>${label}</option>`)
                .join('')}
            </select>
            <button class="pill-btn sm" data-action="v120-preview-screensaver">${tr('立即预览', 'Preview')}</button>
          </div>
        </div>
      </div>

      <div class="settings-section" data-section="machine">
        <div class="eyebrow" style="margin-bottom:6px;">${t(ui.lang, 'extractionDisplay')}</div>
        <div class="setting-row">
          <div class="setting-row-title">${t(ui.lang, 'ghostToggle')}</div>
          <button class="toggle ${ui.showGhost ? 'on' : ''}" data-action="toggle-ghost"></button>
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${t(ui.lang, 'ghcToggle')}</div>
          <button class="toggle ${ui.showGhc ? 'on' : ''}" data-action="toggle-ghc"></button>
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${t(ui.lang, 'autoRefillToggle')}</div>
          <button class="toggle ${ui.showAutoRefill ? 'on' : ''}" data-action="toggle-refill"></button>
        </div>
      </div>

      <div class="settings-section" data-section="machine">
        <div class="eyebrow" style="margin-bottom:6px;">${tr('水箱与水位显示', 'WATER TANK & LEVEL')}</div>
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('水位显示单位', 'Water Level Unit')}</div>
            <div class="setting-row-desc">${tr('DE1 传感器上报高度 (mm)；mL 与 % 按满水标定估算，不影响自动上水套件。', 'DE1 reports height in mm; mL and % are estimated from calibration and do not affect auto-refill.')}</div>
          </div>
          <div class="segmented">
            <button class="${ui.waterUnit === 'mm' ? 'active' : ''}" data-action="set-water-unit" data-unit="mm">mm</button>
            <button class="${ui.waterUnit === 'ml' ? 'active' : ''}" data-action="set-water-unit" data-unit="ml">≈mL</button>
            <button class="${ui.waterUnit === 'pct' ? 'active' : ''}" data-action="set-water-unit" data-unit="pct">%</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('满水标定', 'Full-Tank Calibration')}</div>
            <div class="setting-row-desc">${
              ui.waterFullMm > 0
                ? tr(`已标定满水高度 ${ui.waterFullMm.toFixed(1)} mm（当前 ${Number.isFinite(state.waterLevel) ? state.waterLevel.toFixed(1) + ' mm' : '—'}）`, `Calibrated full level: ${ui.waterFullMm.toFixed(1)} mm (now ${Number.isFinite(state.waterLevel) ? state.waterLevel.toFixed(1) + ' mm' : '—'})`)
                : tr(`未标定，默认按 80 mm 估算（当前 ${Number.isFinite(state.waterLevel) ? state.waterLevel.toFixed(1) + ' mm' : '—'}）`, `Default 80 mm estimate (now ${Number.isFinite(state.waterLevel) ? state.waterLevel.toFixed(1) + ' mm' : '—'})`)
            }</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button class="pill-btn sm" data-action="calibrate-water-full" ${Number.isFinite(state.waterLevel) && state.waterLevel > 0 ? '' : 'disabled'}>${tr('标为满水', 'Mark Full')}</button>
            ${ui.waterFullMm > 0 ? `<button class="pill-btn sm" data-action="reset-water-cal">${tr('重置', 'Reset')}</button>` : ''}
          </div>
        </div>
        ${
          ui.waterUnit === 'ml'
            ? `<div class="setting-row">
                <div>
                  <div class="setting-row-title">${tr('满水容量估算 (mL)', 'Full Tank Volume Estimate (mL)')}</div>
                  <div class="setting-row-desc">${tr('仅用于前端把水位高度 (mm) 换算为 ≈mL 显示，不控制自动补水套件的补水上限。', 'Display conversion only (mm → ≈mL); does not set refill kit stop volume.')}</div>
                </div>
                <input type="number" class="settings-num" min="500" max="4000" step="100" value="${ui.waterFullMl}" data-setting-num="waterFullMl" />
              </div>`
            : ''
        }
        ${renderWaterRefillRow(state, tr)}
      </div>

      <div class="settings-section" data-section="machine">
        <div class="eyebrow" style="margin-bottom:6px;">${tr('咖啡豆默认设置', 'COFFEE BEAN DEFAULTS')}</div>
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('萃取完成后自动扣减库存', 'Auto-Deduct Stock After Shot')}</div>
            <div class="setting-row-desc">${tr('仅在完整完成咖啡萃取且余量充足时扣减，手动中止不扣减', 'Deducts dose only on completed coffee shots with sufficient stock')}</div>
          </div>
          <button class="toggle ${ui.beanAutoDeduct ? 'on' : ''}" data-action="toggle-bean-deduct"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('切换豆子时同步默认粉量 / 液重', 'Sync Bean Default Dose / Yield')}</div>
            <div class="setting-row-desc">${tr('若豆子设置了默认粉量或液重，切换选中时自动套用', 'Apply bean default dose and yield when selecting a coffee')}</div>
          </div>
          <button class="toggle ${ui.beanSyncDefaults ? 'on' : ''}" data-action="toggle-bean-sync"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('低库存提醒阈值 (g)', 'Low-Stock Reminder (g)')}</div>
            <div class="setting-row-desc">${tr('设为 0 关闭低库存提前提醒（不足一杯仍会提示）', 'Set 0 to disable early reminder')}</div>
          </div>
          <input type="number" class="settings-num" min="0" max="500" step="1" value="${ui.beanLowStock}" data-setting-num="beanLowStock" />
        </div>
      </div>

      <div class="settings-section" data-section="machine">
        <div class="eyebrow" style="margin-bottom:6px;">${tr('休眠与机器维护', 'SLEEP & MAINTENANCE')}</div>
        <div class="setting-row" style="flex-wrap:wrap;gap:8px;">
          <button class="pill-btn sm" data-action="machine-sleep-toggle" data-power="${state.machineState==='sleeping'?'wake':'sleep'}" >${state.machineState === 'sleeping' ? tr('唤醒机器', 'Wake Machine') : tr('长按 0.8 秒休眠','Hold 0.8s to sleep')}</button>
          <button class="pill-btn sm" data-action="machine-maint" data-maint="cleaning">${tr('清洁', 'Clean')}</button>
          <button class="pill-btn sm" data-action="machine-maint" data-maint="descaling">${tr('除垢', 'Descale')}</button>
          <button class="pill-btn sm" data-action="machine-maint" data-maint="steamRinse">${tr('蒸汽冲洗', 'Steam Rinse')}</button>
          <button class="pill-btn sm" data-action="machine-maint" data-maint="airPurge">${tr('空气排放', 'Air Purge')}</button>
        </div>
        <div class="setting-row-desc" style="margin-top:6px;">${tr('提示：系统软件 / 固件更新与底层流量校准由 Decaid 原生界面管理，请返回 Decaid 主界面操作。', 'Note: Firmware/app updates and low-level flow calibration are managed in the native Decaid home screen.')}</div>
      </div>

      <div class="settings-section" data-section="machine">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
          <div class="eyebrow">${tr('DECAID 全局设置', 'DECAID GLOBAL SETTINGS')}</div>
          <button class="pill-btn sm" data-action="decaid-settings-refresh" ${ui.decaidSettingsLoading ? 'disabled' : ''}>${ui.decaidSettingsLoading ? tr('读取中…', 'Loading…') : tr('↻ 读取设置', '↻ Load')}</button>
        </div>
        ${renderDecaidSettingsBlock()}
      </div>

      <div class="settings-section" data-section="devices">
        <div class="eyebrow" style="margin-bottom:6px;">${t(ui.lang, 'connectedDevices')}</div>
        <div class="setting-row">
          <div style="display:flex;align-items:center;gap:18px;font-size:14px;">
            <span><strong>${esc(state.machineName)}</strong> · ${state.connected && !state.stale ? t(ui.lang, 'connected') : '—'} <span class="dot"></span></span>
            <span><strong>${esc(state.scaleName)}</strong> · ${!state.scaleConnected ? '—' : state.scaleBattery == null ? '—' : state.scaleBattery + '%'} <span class="dot"></span></span>
          </div>
          <button class="pill-btn" data-action="scan-scale">${ui.scanningScale ? t(ui.lang, 'scanning') : t(ui.lang, 'scanScale')}</button>
        </div>
      </div>
      ${renderDevicesManagerBlock(ui, esc, tr)}
      ${renderScheduleAndCalSections(ui, esc, tr)}
      ${renderUpdatesAndSyncBlock(ui, bridge, esc, tr)}
      <div class="settings-section" data-section="about">
        <div class="eyebrow">${tr('DECENT 官方云端曲线同步（decentespresso.com）', 'DECENT OFFICIAL CLOUD SHOT UPLOAD')}</div>
        ${
          ui.decentCloud.token
            ? `<div class="setting-row">
                <div>
                  <div class="setting-row-title">${tr('已连接 Decent 账号', 'Connected to Decent Cloud')} · ${esc(ui.decentCloud.email || ui.decentCloud.name || 'Decent')}</div>
                  <div class="setting-row-desc">${tr('复盘页与历史页可一键上传萃取曲线至 Decent 云端归档与分享。', 'Upload shots from Shot Recap or History directly to your Decent account.')}</div>
                </div>
                <button class="pill-btn sm" data-action="decent-cloud-logout" ${ui.decentCloudBusy ? 'disabled' : ''}>${tr('退出登录', 'Sign Out')}</button>
              </div>
              <div class="setting-row">
                <div>
                  <div class="setting-row-title">${tr('真机萃取完成自动上传', 'Auto-upload Live Shots')}</div>
                  <div class="setting-row-desc">${tr('仅在 Live 真机模式正常完成萃取后自动上传至 Decent 云端。', 'Automatically upload completed live shots to Decent Cloud.')}</div>
                </div>
                <button class="toggle ${ui.decentCloud.autoUpload ? 'on' : ''}" data-action="decent-cloud-toggle-auto"></button>
              </div>`
            : `<div class="setting-row" style="flex-direction:column;align-items:stretch;gap:10px;">
                <div class="setting-row-desc">${tr('在 Decent 官网页面安全登录后，即可一键上传萃取曲线至 decentespresso.com。密码只在 decentespresso.com 输入，CremaFlow 不接触密码，本机保存访问令牌和刷新令牌。', 'Sign in on Decent\'s own website to upload shots to decentespresso.com. Your password is only ever typed on decentespresso.com; CremaFlow never sees it. Access and refresh tokens are stored on this device.')}</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <button class="pill-btn sm active" data-action="decent-cloud-login" ${ui.decentCloudBusy ? 'disabled' : ''}>${ui.decentCloudBusy ? tr('等待 Decent 登录…', 'Waiting for Decent sign-in…') : tr('使用 Decent 账号登录', 'Sign in with Decent')}</button>
                </div>
                ${ui.decentCloudError ? `<div style="font-size:12px;color:var(--temp);">${esc(ui.decentCloudError)}</div>` : ''}
              </div>`
        }
      </div>

      <div class="settings-section" data-section="about">
        <div class="eyebrow">${tr('工作台数据快照备份与恢复', 'WORKSPACE SNAPSHOT BACKUP')}</div>
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${tr('一键全量导出 / 导入', 'Export / Restore Workspace')}</div>
            <div class="setting-row-desc">${tr('包含豆仓库存、豆子专属配方、快捷收藏槽、参考线与个人偏好，换平板 3 秒无损还原。', 'Includes beans pantry, bound bean recipes, pinned slots, ghost curve & preferences.')}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="pill-btn sm" data-action="export-workspace">↓ ${tr('导出快照', 'Export')}</button>
            <button class="pill-btn sm" data-action="import-workspace">↑ ${tr('导入恢复', 'Restore')}</button>
            <input id="workspace-import-input" type="file" accept=".json,application/json" style="display:none" />
          </div>
        </div>
      </div>

      <div class="settings-section" data-section="about">
        <div class="eyebrow">${t(ui.lang, 'navAbout')}</div>
        <label class="setting-row demo-switch">
          <div>
            <div class="setting-row-title">${t(ui.lang, 'demoModeLabel')}</div>
            <div class="setting-row-desc">${demoHint(state)}</div>
          </div>
          <button class="toggle ${state.mode === 'demo' ? 'on' : ''}" data-action="toggle-demo" role="switch" aria-label="${t(ui.lang, 'demoModeLabel')}" aria-checked="${state.mode === 'demo'}"></button>
        </label>
        <div class="setting-row" style="font-size:12.5px;color:var(--ink-muted);">
          <span>${t(ui.lang, 'versionLabel')}: v${APP_VERSION} (${t(ui.lang, 'brandFull')}) · ${AUTHOR} · GPL-3.0</span>
          <span>${t(ui.lang, 'decaidEndpoint')}: ${esc(bridge.baseUrl)}</span>
        </div>
      </div>
    </section>
  </main>`;
}

function qpIcon(name) {
  const icons = {
    sliders: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="5.5" cy="4" r="1.5" fill="var(--bg-elevated)"/><circle cx="10.5" cy="8" r="1.5" fill="var(--bg-elevated)"/><circle cx="6.5" cy="12" r="1.5" fill="var(--bg-elevated)"/></svg>',
    curve: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12.5c2.2 0 2.6-7.5 5.2-7.5 2.4 0 2.8 4 6.8 4"/><path d="M2 13.5h12" opacity="0.45"/></svg>',
    palette: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11M8 8l4.5 2.6" opacity="0.55"/></svg>',
    bell: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5a3.5 3.5 0 0 1 7 0c0 3 1.2 4 1.5 4.5H3c.3-.5 1.5-1.5 1.5-4.5z"/><path d="M6.6 13a1.6 1.6 0 0 0 2.8 0"/></svg>',
    machine: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 6h6M8 6v3M6 11.5h4"/></svg>',
    water: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2S4 6.8 4 9.7a4 4 0 0 0 8 0C12 6.8 8 2.2 8 2.2z"/></svg>',
    eye: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 8s2.3-3.8 6.2-3.8S14.2 8 14.2 8s-2.3 3.8-6.2 3.8S1.8 8 1.8 8z"/><circle cx="8" cy="8" r="1.8"/></svg>',
    spark: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v2.2M8 11.8V14M2 8h2.2M11.8 8H14M3.8 3.8l1.6 1.6M10.6 10.6l1.6 1.6M12.2 3.8l-1.6 1.6M5.4 10.6l-1.6 1.6"/></svg>',
    grid: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/></svg>',
  };
  return `<span class="qp-sec-icon" aria-hidden="true">${icons[name] || ''}</span>`;
}

function renderQuickControlPanel(state) {
  if (!ui.quickPanelOpen || !canOpenQuickPanel(state)) return '';
  const isOfflineDemo = state.mode === 'demo';
  const offlineTag = isOfflineDemo ? `<span class="qp-offline-tag">${tr('离线演示', 'Demo')}</span>` : '';
  const tab = ['common', 'devices', 'more'].includes(ui.quickPanelTab) ? ui.quickPanelTab : 'common';
  const focus = ui.quickPanelFocus;
  const tempVal = Number.isFinite(state.targetTemp) ? state.targetTemp.toFixed(1) : '92.0';
  const doseVal = Number.isFinite(state.dose) ? state.dose.toFixed(1) : '18.0';
  const yieldVal = Number.isFinite(state.targetYield) ? state.targetYield.toFixed(1) : '36.0';
  const ratioVal = Number.isFinite(state.dose) && state.dose > 0 && Number.isFinite(state.targetYield)
    ? `1 : ${(state.targetYield / state.dose).toFixed(1)}`
    : '1 : 2.0';
  const liveTempVal = reading(state, state.live.temp);
  const scaleWeight = state.scaleConnected ? reading(state, state.scaleWeight, true) : '—';
  const scaleBatt = state.scaleConnected && state.scaleBattery != null ? `${state.scaleBattery}%` : '—';
  const waterStr = tank(state);
  const ssMins = ui.screensaverMinutes;

  let body = '';
  if (tab === 'common') {
    body = `
      <div class="qp-cols-2">
        <div class="qp-col">
          <section class="qp-section ${focus === 'temp' ? 'is-focused' : ''}">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('sliders')}<span>${tr('冲煮配方微调', 'Brew Parameters')}</span></div>
              <span class="qp-sec-meta tabular">${ratioVal}${ui.recipeLocked ? ` · ${tr('已锁定', 'Locked')}` : ''}</span>
            </div>
            <div class="qp-list">
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('目标冲煮水温', 'Target Temp')}</div>
                  <div class="qp-item-sub tabular">${tr('实时', 'Live')} ${esc(liveTempVal)}°C</div>
                </div>
                <div class="qp-stepper tabular">
                  <button type="button" class="step-btn" data-action="step" data-key="targetTemp" data-delta="-0.5" ${ui.recipeLocked ? 'disabled' : ''} aria-label="${tr('降温 0.5°C', 'Temp -0.5°C')}">−</button>
                  <strong class="qp-num-val">${tempVal}<small>°C</small></strong>
                  <button type="button" class="step-btn" data-action="step" data-key="targetTemp" data-delta="0.5" ${ui.recipeLocked ? 'disabled' : ''} aria-label="${tr('升温 0.5°C', 'Temp +0.5°C')}">+</button>
                </div>
              </div>
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('咖啡粉量', 'Dose')}</div>
                </div>
                <div class="qp-stepper tabular">
                  <button type="button" class="step-btn" data-action="step" data-key="dose" data-delta="-0.1" ${ui.recipeLocked ? 'disabled' : ''} aria-label="${tr('减粉 0.1g', 'Dose -0.1g')}">−</button>
                  <strong class="qp-num-val">${doseVal}<small>g</small></strong>
                  <button type="button" class="step-btn" data-action="step" data-key="dose" data-delta="0.1" ${ui.recipeLocked ? 'disabled' : ''} aria-label="${tr('加粉 0.1g', 'Dose +0.1g')}">+</button>
                </div>
              </div>
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('目标出液', 'Target Yield')}</div>
                </div>
                <div class="qp-stepper tabular">
                  <button type="button" class="step-btn" data-action="step" data-key="targetYield" data-delta="-1" ${ui.recipeLocked ? 'disabled' : ''} aria-label="${tr('减液 1g', 'Yield -1g')}">−</button>
                  <strong class="qp-num-val">${yieldVal}<small>g</small></strong>
                  <button type="button" class="step-btn" data-action="step" data-key="targetYield" data-delta="1" ${ui.recipeLocked ? 'disabled' : ''} aria-label="${tr('加液 1g', 'Yield +1g')}">+</button>
                </div>
              </div>
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('配方防误触锁', 'Recipe Lock')}</div>
                </div>
                <button type="button" class="toggle ${ui.recipeLocked ? 'on' : ''}" data-action="toggle-recipe-lock" role="switch" aria-checked="${ui.recipeLocked}" aria-label="${tr('配方防误触锁', 'Recipe Lock')}"></button>
              </div>
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('机身冲洗时长','Flush duration')}</div>
                  <div class="qp-item-desc">${tr('下次冲洗时确认变更','Confirm changes on next flush')}</div>
                </div>
                <div class="segmented flush-choices">
                  ${[3, 5, 7].map(n => `<button type="button" data-action="set-flush-time" data-seconds="${n}" aria-pressed="${ui.flushSeconds === n}" class="${ui.flushSeconds === n ? 'active' : ''}">${n}s</button>`).join('')}
                </div>
              </div>
            </div>
          </section>

          <section class="qp-section">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('curve')}<span>${tr('曲线与豆仓', 'Curves & Beans')}</span></div>
            </div>
            <div class="qp-list">
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('萃取参考线', 'Reference curve')}</div></div>
                <button type="button" class="toggle ${ui.showGhost ? 'on' : ''}" data-action="toggle-ghost" role="switch" aria-checked="${ui.showGhost}" aria-label="${tr('萃取参考线', 'Reference curve')}"></button>
              </div>
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('粉饼阻力曲线', 'Resistance Curve')}</div></div>
                <button type="button" class="toggle ${ui.showResistance ? 'on' : ''}" data-action="toggle-resistance" role="switch" aria-checked="${ui.showResistance}" aria-label="${tr('粉饼阻力曲线', 'Resistance Curve')}"></button>
              </div>
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('豆仓自动扣减', 'Auto-Deduct Stock')}</div></div>
                <button type="button" class="toggle ${ui.beanAutoDeduct ? 'on' : ''}" data-action="toggle-bean-deduct" role="switch" aria-checked="${ui.beanAutoDeduct}" aria-label="${tr('豆仓自动扣减', 'Auto-Deduct Stock')}"></button>
              </div>
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('换豆同步默认配方', 'Sync Bean Defaults')}</div></div>
                <button type="button" class="toggle ${ui.beanSyncDefaults ? 'on' : ''}" data-action="toggle-bean-sync" role="switch" aria-checked="${ui.beanSyncDefaults}" aria-label="${tr('换豆同步默认配方', 'Sync Bean Defaults')}"></button>
              </div>
            </div>
          </section>
        </div>

        <div class="qp-col">
          <section class="qp-section">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('palette')}<span>${tr('外观与语言', 'Appearance & Language')}</span></div>
            </div>
            <div class="qp-list">
              <div class="qp-item">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('日夜主题', 'Theme')}</div></div>
                <div class="segmented qp-seg">
                  <button type="button" class="${ui.theme === 'crema' ? 'active' : ''}" data-action="set-theme" data-theme="crema">${tr('映杯 · 日间', 'Day')}</button>
                  <button type="button" class="${ui.theme === 'naked' ? 'active' : ''}" data-action="set-theme" data-theme="naked">${tr('鎏金 · 夜间', 'Night')}</button>
                </div>
              </div>
              <div class="qp-item">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('界面语言', 'Language')}</div></div>
                <div class="segmented qp-seg">
                  <button type="button" class="${ui.lang === 'zh' ? 'active' : ''}" data-action="set-lang" data-lang="zh">简体</button>
                  <button type="button" class="${ui.lang === 'zh-TW' ? 'active' : ''}" data-action="set-lang" data-lang="zh-TW">繁體</button>
                  <button type="button" class="${ui.lang === 'en' ? 'active' : ''}" data-action="set-lang" data-lang="en">EN</button>
                </div>
              </div>
            </div>
          </section>

          <section class="qp-section">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('bell')}<span>${tr('提示音与屏保', 'Sound & Screensaver')}</span></div>
            </div>
            <div class="qp-list">
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('完成提示音', 'Finish Chime')}</div></div>
                <button type="button" class="toggle ${ui.chimeEnabled ? 'on' : ''}" data-action="toggle-chime" role="switch" aria-checked="${ui.chimeEnabled}" aria-label="${tr('完成提示音', 'Finish Chime')}"></button>
              </div>
              <div class="qp-item">
                <div class="qp-item-meta"><div class="qp-item-title">${tr('提示音色', 'Chime Tone')}</div></div>
                <div class="qp-inline-actions">
                  <select class="qp-select" data-setting-select="chimeTone" aria-label="${tr('提示音色', 'Chime Tone')}" ${ui.chimeEnabled ? '' : 'disabled'}>
                    ${CHIME_TONES.map((item) => `<option value="${item.id}" ${ui.chimeTone === item.id ? 'selected' : ''}>${tr(item.zh, item.en)}</option>`).join('')}
                  </select>
                  <button type="button" class="qp-btn-ghost" data-action="test-chime" ${ui.chimeEnabled ? '' : 'disabled'}>${tr('试听', 'Test')}</button>
                </div>
              </div>
              <div class="qp-item qp-item-stack">
                <div class="qp-item-top">
                  <div class="qp-item-title">${tr('氛围屏保时长', 'Screensaver Delay')}</div>
                  <button type="button" class="qp-btn-ghost" data-action="v120-preview-screensaver">${tr('立即预览', 'Preview')}</button>
                </div>
                <div class="segmented qp-seg qp-seg-full">
                  ${[
                    [0, tr('休眠后', 'Sleep')],
                    [5, '5m'],
                    [10, '10m'],
                    [30, '30m'],
                  ]
                    .map(
                      ([m, lbl]) =>
                        `<button type="button" class="${ui.screensaverEnabled && ssMins === m ? 'active' : ''}" data-action="quick-set-screensaver-min" data-min="${m}">${lbl}</button>`,
                    )
                    .join('')}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>`;
  } else if (tab === 'devices') {
    body = `
      <div class="qp-cols-2">
        <div class="qp-col">
          <section class="qp-section ${focus === 'machine' ? 'is-focused' : ''}">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('machine')}<span>${esc(state.machineName)}</span></div>
              ${offlineTag}
            </div>
            <div class="qp-list">
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${isOfflineDemo ? tr('离线演示模式', 'Offline Demo') : state.connected ? tr('主机已连接', 'Connected') : tr('未连接', 'Offline')}</div>
                  <div class="qp-item-sub tabular">${tr('实时水温', 'Live Temp')} ${esc(liveTempVal)}°C · ${isGhcUnknown(state) ? tr('正在确认启动方式', 'Checking start mode') : state.ghcRequired === true ? tr('GHC 按键启动', 'GHC Start') : tr('App 直启', 'App Direct')}</div>
                </div>
                <button type="button" class="qp-btn-ghost" data-action="machine-sleep-toggle" data-power="${state.machineState==='sleeping'?'wake':'sleep'}" >${state.machineState === 'sleeping' ? tr('唤醒机器', 'Wake') : tr('休眠', 'Sleep')}</button>
              </div>
            </div>
          </section>

          <section class="qp-section ${focus === 'scale' ? 'is-focused' : ''}">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('sliders')}<span>${tr('蓝牙电子秤', 'Bluetooth Scale')}</span></div>
              <span class="qp-sec-meta tabular">${tr('电量', 'Batt')} ${scaleBatt}</span>
            </div>
            <div class="qp-list">
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${esc(shortScaleName(state.scaleName))}</div>
                  <div class="qp-item-sub tabular">${state.scaleConnected ? `${tr('当前读数', 'Weight')} ${esc(scaleWeight)} g` : tr('蓝牙秤未连接', 'Scale disconnected')}</div>
                </div>
                <div class="qp-inline-actions">
                  <button type="button" class="qp-btn-ghost" data-action="tare">${tr('去皮', 'Tare')}</button>
                  <button type="button" class="qp-btn-ghost" data-action="scan-scale">${ui.scanningScale ? tr('扫描中…', 'Scanning…') : tr('扫描', 'Scan')}</button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div class="qp-col">
          <section class="qp-section ${focus === 'water' ? 'is-focused' : ''}">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('water')}<span>${tr('水箱与水位', 'Water Tank & Level')}</span></div>
              <span class="qp-sec-meta tabular">${esc(waterStr)}</span>
            </div>
            <div class="qp-list">
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('水位显示单位', 'Water Unit')}</div>
                  <div class="qp-item-sub">${state.autoRefill ? tr('已检测自动补水状态', 'Auto-refill active') : tr('仅切换界面显示单位', 'Display unit only')}</div>
                </div>
                <div class="segmented qp-seg">
                  <button type="button" class="${ui.waterUnit === 'mm' ? 'active' : ''}" data-action="set-water-unit" data-unit="mm">mm</button>
                  <button type="button" class="${ui.waterUnit === 'pct' ? 'active' : ''}" data-action="set-water-unit" data-unit="pct">%</button>
                  <button type="button" class="${ui.waterUnit === 'ml' ? 'active' : ''}" data-action="set-water-unit" data-unit="ml">≈mL</button>
                </div>
              </div>
            </div>
          </section>

          <section class="qp-section">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('eye')}<span>${tr('顶栏与状态显示', 'Status Display Options')}</span></div>
            </div>
            <div class="qp-list">
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('显示 GHC 启动提示', 'Show GHC Hint')}</div>
                  <div class="qp-item-sub">${tr('仅控制界面提示显示，不改变机身硬件模式', 'Display hint only; does not change hardware')}</div>
                </div>
                <button type="button" class="toggle ${ui.showGhc ? 'on' : ''}" data-action="toggle-ghc" role="switch" aria-checked="${ui.showGhc}" aria-label="${tr('显示 GHC 启动提示', 'Show GHC Hint')}"></button>
              </div>
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('显示自动补水状态', 'Show Auto-Refill Badge')}</div>
                  <div class="qp-item-sub">${tr('仅控制界面水位与补水标签显示', 'Display badge only; does not toggle hardware')}</div>
                </div>
                <button type="button" class="toggle ${ui.showAutoRefill ? 'on' : ''}" data-action="toggle-refill" role="switch" aria-checked="${ui.showAutoRefill}" aria-label="${tr('显示自动补水状态', 'Show Auto-Refill Badge')}"></button>
              </div>
            </div>
          </section>
        </div>
      </div>`;
  } else {
    body = `
      <div class="qp-cols-2">
        <div class="qp-col">
          <section class="qp-section">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('spark')}<span>${tr('屏保与库存提醒', 'Screensaver & Stock Alerts')}</span></div>
            </div>
            <div class="qp-list">
              <div class="qp-item qp-switch-row">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('启用氛围屏保', 'Ambient Screensaver')}</div>
                  <div class="qp-item-sub">${tr('休眠或空闲超时后进入极简大字时钟', 'Minimalist bar clock when idle or sleeping')}</div>
                </div>
                <button type="button" class="toggle ${ui.screensaverEnabled ? 'on' : ''}" data-action="v120-toggle-screensaver" role="switch" aria-checked="${ui.screensaverEnabled}" aria-label="${tr('启用氛围屏保', 'Ambient Screensaver')}"></button>
              </div>
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('屏保壁纸', 'Screensaver Wallpaper')}</div>
                </div>
                <select class="qp-select" data-setting-select="screensaverTheme" aria-label="${tr('屏保壁纸', 'Screensaver Wallpaper')}">
                  <option value="auto" ${ui.screensaverTheme === 'auto' ? 'selected' : ''}>${tr('自动轮播（5 款）', 'Auto Rotate (5)')}</option>
                  ${AMBIENT_WALLPAPERS.map((w) => `<option value="${w.id}" ${ui.screensaverTheme === w.id ? 'selected' : ''}>${tr(w.zh, w.en)}</option>`).join('')}
                </select>
              </div>
              <div class="qp-item">
                <div class="qp-item-meta">
                  <div class="qp-item-title">${tr('低库存提醒阈值 (g)', 'Low-Stock Alert (g)')}</div>
                  <div class="qp-item-sub">${tr('设为 0 关闭提前提醒', 'Set 0 to disable')}</div>
                </div>
                <input type="number" class="qp-num-input tabular" min="0" max="500" step="1" value="${ui.beanLowStock}" data-setting-num="beanLowStock" aria-label="${tr('低库存提醒阈值', 'Low-Stock Alert')}" />
              </div>
            </div>
          </section>
        </div>

        <div class="qp-col">
          <section class="qp-section">
            <div class="qp-sec-head">
              <div class="qp-sec-title">${qpIcon('grid')}<span>${tr('完整设置直达', 'Full Settings Shortcuts')}</span></div>
            </div>
            <div class="qp-jump-grid">
              <button type="button" class="qp-jump-card" data-action="quick-goto-settings" data-tab="devices">
                <div class="qp-jump-head"><strong>${tr('设备管理', 'Devices')}</strong>${offlineTag}</div>
                <span>${tr('蓝牙秤 · WiFi 秤 · 重连', 'BLE & WiFi scales')}</span>
              </button>
              <button type="button" class="qp-jump-card" data-action="quick-goto-settings" data-tab="schedule">
                <div class="qp-jump-head"><strong>${tr('定时与校准', 'Schedule & Cal')}</strong>${offlineTag}</div>
                <span>${tr('自动休眠 · 定时唤醒 · 校准', 'Auto-sleep & wake')}</span>
              </button>
              <button type="button" class="qp-jump-card" data-action="quick-goto-settings" data-tab="machine">
                <div class="qp-jump-head"><strong>${tr('机器维护', 'Maintenance')}</strong>${offlineTag}</div>
                <span>${tr('清洁 · 除垢 · 蒸汽冲洗', 'Clean, descale, rinse')}</span>
              </button>
              <button type="button" class="qp-jump-card" data-action="quick-goto-settings" data-tab="about">
                <div class="qp-jump-head"><strong>${tr('云端同步', 'Cloud Sync')}</strong>${offlineTag}</div>
                <span>${tr('Decent 云端 · 工作台备份', 'Decent Cloud & backup')}</span>
              </button>
            </div>
          </section>
        </div>
      </div>`;
  }

  const dockedSafety = shouldDockSafetyInQuickPanel(state) ? getSafetyBarData(state) : null;

  return `
  <aside id="quick-control-panel" class="quick-panel" role="dialog" aria-label="${tr('快捷控制中心', 'Quick Control')}">
    <div class="qp-head">
      <div class="qp-title-wrap">
        <span class="qp-title">${tr('快捷控制中心', 'Quick Control')}</span>
        ${isOfflineDemo ? `<span class="qp-mode-label">${tr('离线预览', 'Offline Preview')}</span>` : ''}
      </div>
      <div class="qp-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="${tab === 'common'}" class="qp-tab ${tab === 'common' ? 'active' : ''}" data-action="quick-panel-tab" data-tab="common">${tr('常用', 'Common')}</button>
        <button type="button" role="tab" aria-selected="${tab === 'devices'}" class="qp-tab ${tab === 'devices' ? 'active' : ''}" data-action="quick-panel-tab" data-tab="devices">${tr('设备', 'Devices')}</button>
        <button type="button" role="tab" aria-selected="${tab === 'more'}" class="qp-tab ${tab === 'more' ? 'active' : ''}" data-action="quick-panel-tab" data-tab="more">${tr('更多', 'More')}</button>
      </div>
      <button type="button" class="qp-close-btn" data-action="close-quick-panel" aria-label="${tr('关闭', 'Close')}">×</button>
    </div>
    ${
      dockedSafety
        ? `<div class="qp-safety-row" role="status">
            <span class="qp-safety-text">${dockedSafety.text}</span>
            ${dockedSafety.retry ? `<button type="button" class="pill-btn qp-safety-sync" data-action="sync">${tr('重新同步', 'Resync')}</button>` : ''}
          </div>`
        : ''
    }
    <div class="qp-body">${body}</div>
    <div class="qp-foot">
      <span class="qp-foot-hint">${isOfflineDemo ? tr('离线预览中，所有本地偏好与完整设置实时同步；真机与云端仅作演示', 'Offline preview: preferences sync with Settings; hardware & cloud are simulated') : tr('点空白处或按 Esc 关闭', 'Tap outside or press Esc to close')}</span>
      <button type="button" class="qp-full-settings-btn" data-action="quick-goto-settings" data-tab="appearance">${tr('打开完整设置', 'Full Settings')} ›</button>
    </div>
  </aside>`;
}

const powerSelector = '[data-action="machine-sleep-toggle"]';
let wakePress = null;
let hold = null, powerBusy = false, lastPower = -Infinity;
function cancelHold() {
  if (!hold) return;
  clearTimeout(hold.timer);
  hold.el.classList.remove('holding');
  hold = null;
}
async function sendPower(wake) {
  if (powerBusy || bridge.busy || (!wake && performance.now()-lastPower < 1000) ||
      (wake ? bridge.state.machineState !== 'sleeping' : !bridge.idle)) return;
  powerBusy = true;
  lastPower = performance.now();
  try {
    if (await bridge.runMachineAction(wake ? 'wake' : 'sleeping'))
      showToast(wake ? tr('已发送唤醒指令','Wake command sent') : tr('已发送休眠指令','Sleep command sent'));
  } finally { powerBusy = false; }
}
function startHold(el,id) {
  if (!el || el.disabled || el.dataset.power !== 'sleep' || !bridge.idle || bridge.busy || powerBusy) return;
  el.classList.add('holding');
  hold = {el,id,timer:setTimeout(()=>{
    cancelHold();
    if (el.isConnected && !document.hidden && el.dataset.power === 'sleep' && bridge.idle)
      void sendPower(false);
  },800)};
}
document.addEventListener('pointerdown',e=>{
  cancelHold();
  wakePress = e.isPrimary && e.button===0 ? e.target.closest('[data-power=wake]') : null;
  if (e.isPrimary && e.button===0) startHold(e.target.closest(powerSelector),e.pointerId);
},true);
document.addEventListener('pointermove',e=>{
  if (hold?.id===e.pointerId && !hold.el.contains(document.elementFromPoint(e.clientX,e.clientY))) cancelHold();
},true);
for(const type of ['pointerup','pointercancel','visibilitychange']) document.addEventListener(type,cancelHold,true);
window.addEventListener('blur',cancelHold);
document.addEventListener('contextmenu',e=>{if(e.target.closest(powerSelector)) e.preventDefault();});
document.addEventListener('keydown',e=>{
  if (e.key==='Escape') cancelHold();
  if (e.repeat && e.target.closest(powerSelector)) { e.preventDefault(); return; }
  if (!e.repeat && ['Enter',' '].includes(e.key) && !hold) startHold(e.target.closest(powerSelector),'key');
},true);
document.addEventListener('keyup',()=>{if(hold?.id==='key') cancelHold()},true);
document.addEventListener('focusout',e=>{if(hold?.el===e.target) cancelHold()},true);

function render() {
  if (curveSession && (ui.page !== 'ready' || ui.recipeLocked ||
      curveSession.key !== curveKey(bridge.getActiveProfile()) || isActiveRunState(bridge.state.machineState))) endCurveEdit();
  cancelHold();
  if (pantry) syncBean();
  applyTheme();
  const state = bridge.state;
  if (ui.quickPanelOpen && !canOpenQuickPanel(state)) {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
  }
  if (ui.confirmModal && isConfirmBlocked(state)) closeConfirmModal(false);
  const root = document.getElementById('app');
  const searchEl = document.activeElement?.id === 'profile-search-input' ? document.activeElement : null;
  const searchSel = searchEl
    ? { start: searchEl.selectionStart, end: searchEl.selectionEnd, dir: searchEl.selectionDirection }
    : null;
  if (searchEl) ui.profileQuery = searchEl.value;
  const editor = root.querySelector('#shot-note-input');
  if (editor && editor.value !== editor.defaultValue)
    ui.noteDraft = { id: editor.dataset.id, text: editor.value };

  let bodyHtml = '';
  if (ui.page === 'ready') bodyHtml = renderReadyPage(state);
  else if (ui.page === 'extract') bodyHtml = renderExtractPage(displayFrame(state));
  else if (ui.page === 'steam') bodyHtml = renderSteamPage(state);
  else if (ui.page === 'profiles') bodyHtml = renderProfilesPage(state);
  else if (ui.page === 'history') bodyHtml = renderHistoryPage(state);
  else if (ui.page === 'settings') bodyHtml = renderSettingsPage(state);

  root.innerHTML = `
    ${renderTopBar(state)}
    ${renderSubBar(state)}
    ${renderQuickControlPanel(state)}
    ${safetyBar(state)}
    ${renderUpdateBanner(state)}
    ${bodyHtml}
    <span id="aj-credit" class="aj-credit">AJ</span>
    ${ui.toast ? `<div id="app-toast" style="position:fixed;bottom:24px;left:50%;transform:translateX(-50%);padding:10px 22px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-size:13px;font-weight:600;box-shadow:var(--accent-shadow);z-index:99;">${esc(ui.toast)}</div>` : ''}
    ${ui.profileEditorOpen ? renderProfileEditorModal(ui.profileEditorDraft, esc, tr) : ''}
    ${renderProfileDetailModal(ui.profileDetailId)}
    ${renderShareCardModal(ui.shareCardModal, esc, tr)}
    ${(() => {
      const bestRaw = state.history.find((h) => h.rating === 'like' && h.samples?.length > 2) || state.history.find((h) => h.samples?.length > 2) || null;
      const bestShot = bestRaw ? { ...bestRaw, title: localize(bestRaw.profileTitle) } : null;
      return renderScreensaverOverlay(state, ui, pantry ? currentBatch() : null, computeCoffeeInsights(state.history, pantry?.records || [], 1).todayShots, esc, tr, bestShot);
    })()}
    ${
      ui.confirmModal
        ? `<div class="confirm-overlay" role="dialog" aria-modal="true" style="position:fixed;inset:0;background:rgba(0,0,0,0.52);display:flex;align-items:center;justify-content:center;z-index:120;padding:20px;">
      <div style="width:min(440px,100%);background:var(--surface, #fff);color:var(--ink, #111);border:1px solid var(--line, rgba(0,0,0,0.12));border-radius:18px;padding:22px 24px;box-shadow:0 18px 48px rgba(0,0,0,0.28);">
        <div style="font-size:16px;font-weight:700;margin-bottom:10px;">${ui.confirmModal.title ? esc(ui.confirmModal.title) : tr('修改机器冲洗时间', 'Change Machine Flush Time')}</div>
        <div style="font-size:13.5px;line-height:1.6;color:var(--ink-soft, #444);margin-bottom:18px;">
          ${
            ui.confirmModal.body ??
            tr(
              `当前机器冲洗时间为 <strong>${esc(ui.confirmModal.currentTimeout)} 秒</strong>。确认后将持久修改机器冲洗时间为 <strong>${ui.confirmModal.seconds} 秒</strong>，不会自动启动冲洗。`,
              `Current machine flush time is <strong>${esc(ui.confirmModal.currentTimeout)}s</strong>. Confirm to permanently change it to <strong>${ui.confirmModal.seconds}s</strong>; this will not start flushing.`,
            )
          }
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button class="pill-btn" data-action="confirm-cancel">${esc(ui.confirmModal.cancelLabel || tr('取消', 'Cancel'))}</button>
          <button class="${ui.confirmModal.danger ? 'btn-stop' : 'btn-primary'}" data-action="confirm-ok">${esc(ui.confirmModal.okLabel || tr(`确认改为 ${ui.confirmModal.seconds} 秒`, `Set to ${ui.confirmModal.seconds}s`))}</button>
        </div>
      </div>
    </div>`
        : ''
    }
  `;

  arrangeReview(root, displayFrame(state));
  if (ui.analysisKey && root.querySelector('.shot-report')?.dataset.key !== ui.analysisKey) ui.analysisKey = null;
  if (searchSel && ui.page === 'profiles') {
    const nextSearch = document.getElementById('profile-search-input');
    if (nextSearch) {
      nextSearch.focus({ preventScroll: true });
      try {
        nextSearch.setSelectionRange(searchSel.start, searchSel.end, searchSel.dir || 'none');
      } catch {}
    }
  }

  if (state.stopped && ui.page === 'steam') {
    const dockEl = root.querySelector('.bottom-dock');
    if (dockEl) dockEl.outerHTML = stoppedDock(state);
    root.querySelectorAll('[data-slider]').forEach(el => el.disabled = true);
  }
  root
    .querySelectorAll(
      '[data-action=step],[data-action=tare],[data-action=toggle-demo],[data-slider],[data-action=purge],[data-action=start-espresso],[data-action=start-steam],[data-action=flush],[data-action=hotwater-go]',
    )
    .forEach((el) => {
      const act = el.dataset.action;
      if (act === 'toggle-demo') {
        if (!bridge.canSwitchDemo) el.disabled = true;
        return;
      }
      const starting = ['start-espresso', 'start-steam', 'flush', 'hotwater-go'].includes(act);
      const isFlush = act === 'flush';
      if (
        !bridge.idle ||
        state.starting ||
        state.stopStatus ||
        (state.mode === 'live' &&
          ((starting && (state.ghcRequired === null || state.saving || bridge.command)) ||
            act === 'purge' ||
            (act === 'tare' && !state.scaleConnected) ||
            (!isFlush && !state.workflowReady)))
      )
        el.disabled = true;
      if (act === 'purge' && state.mode === 'live') el.hidden = true;
    });
  if (ui.page === 'settings') {
    root.querySelectorAll('.settings-section').forEach(section => {
      section.hidden = section.dataset.section !== ui.settingsTab;
    });
  }
  if (sceneAnimator) {
    sceneAnimator.destroy();
    sceneAnimator = null;
  }
  enhancePage(state);
  refreshProcess(state);
  mountLayout19();
  const sceneCanvas = document.getElementById('scene-canvas');
  if (sceneCanvas) {
    sceneAnimator = new SceneAnimator(
      sceneCanvas,
      () => {
        const s = displayFrame(bridge.state);
        if (ui.page === 'steam' && ui.steamTab === 'water') {
          return {
            scene: 'water',
            theme: ui.theme,
            active: !s.stale && s.machineState === 'hotwater',
            ml:s.live.waterUnknown || s.stale ? 0 : s.live.waterDispensed, dispensed:
              s.mode === 'live'
                ? s.live.waterUnknown || s.stale
                  ? '—'
                  : '≈' + Math.round(s.live.waterDispensed || 0)
                : Math.floor(s.live.waterDispensed || 0),
            volume: s.hotWaterVolume,
            progress: s.live.waterUnknown || s.stale ? 0 : (s.live.waterProgress ?? 0),
            temp: s.hotWaterTemp,
          };
        }
        if (ui.page === 'steam') {
          return {
            scene: 'steam',
            theme: ui.theme,
            active: !s.stale && s.machineState === 'steam',
            progress: s.live.steamProgress,
            elapsed: s.live.steamElapsed,
            duration: s.steamDuration,
            temp: s.steamTemp,
            flow: s.steamFlow,
            purging: s.live.purging,
          };
        }
        const isRecapHold = ui.page === 'extract' && Boolean(ui.recapShot) && s.machineState !== 'espresso' && !s.stopped;
        const replay = ui.extractScrub || (isRecapHold && ui.recapShot.samples?.at(-1));
        if ((isRecapHold || s.stopped?.kind==='espresso') && replay) {
          return {scene:'brew',held:true,active:false,theme:ui.theme,weight:Number.isFinite(replay.weight)?replay.weight:(ui.recapShot?.yield||0), scaleStale:!Number.isFinite(replay.weight),
            pressure:replay.pressure,temp:replay.temp,cupFlow:replay.cupFlow,elapsed:replay.t,
            targetYield:ui.recapShot?.targetYield||s.targetYield,dose:ui.recapShot?.dose||s.dose,
            scrubbing:Boolean(ui.extractScrub),first:cfFirst(s),track:cfTrack(s)};
        }
        const recapWeight = ui.extractScrub && Number.isFinite(ui.extractScrub.weight)
          ? ui.extractScrub.weight
          : Number.isFinite(ui.recapShot?.yield)
            ? ui.recapShot.yield
            : s.live.weight;
        return {
          scene: 'brew',
          held: s.stopped?.kind === 'espresso' || isRecapHold, first:cfFirst(s),track:cfTrack(s),
          theme: ui.theme,
          active: s.machineState === 'espresso',
          weight: isRecapHold ? recapWeight : s.live.weight,
          stale: isRecapHold ? false : s.stale,
          scaleStale: isRecapHold ? false : s.scaleStale,
          targetYield: isRecapHold && Number.isFinite(ui.recapShot?.targetYield) ? ui.recapShot.targetYield : s.targetYield,
          cupFlow: isRecapHold ? 0 : s.scaleStale || s.stale ? 0 : s.live.cupFlow,
          pressure: isRecapHold ? (ui.extractScrub?.pressure ?? 0) : s.live.pressure,
          temp: s.mode === 'demo' && s.machineState !== 'espresso' && !s.stopped && !isRecapHold ? s.targetTemp : (isRecapHold && Number.isFinite(ui.extractScrub?.temp) ? ui.extractScrub.temp : s.live.temp),
          dose: isRecapHold && Number.isFinite(ui.recapShot?.dose) ? ui.recapShot.dose : s.dose,
          elapsed: isRecapHold ? (ui.extractScrub?.t ?? ui.recapShot?.duration ?? s.live.elapsed) : s.live.elapsed,
          stageIndex: s.stageIndex,
        };
      },
      sceneMotion,
    );
  }

  if (ui.page === 'ready' && ui.curveEditMode && !ui.recipeLocked) {
    bindPlanCurveDrag();
  }
  if (ui.page === 'ready' || ui.page === 'extract') {
    bindVisualGestures();
    const activeStageCard = root.querySelector('.stage-cards-grid .stage-card-v13.is-active');
    if (activeStageCard) {
      // Center the active stage horizontally without scrolling telemetry off screen.
      const strip = activeStageCard.parentElement;
      if (strip.scrollWidth > strip.clientWidth) {
        const card = activeStageCard.getBoundingClientRect();
        strip.scrollBy({ left: card.left - strip.getBoundingClientRect().left +
          (card.width - strip.clientWidth) / 2, behavior: strip.closest('.review14') ? 'instant' : 'smooth' });
      }
    }
  }
  // Mount Canvas Charts
  if (ui.page === 'extract') {
    const canvas = document.getElementById('extract-chart');
    if (canvas) {
      const profile = bridge.getActiveProfile();
      const isStopped = Boolean(state.stopped && state.stopped.kind === 'espresso');
      const isRecap = Boolean(ui.recapShot) && state.machineState !== 'espresso' && !isStopped;
      const chartSamples = isRecap ? ui.recapShot.samples || [] : state.samples || [];
      const chartTargetYield = isRecap && Number.isFinite(ui.recapShot.targetYield) ? ui.recapShot.targetYield : state.targetYield;
      const milestones = computeShotMilestones(chartSamples, profile);
      const stageDeltas = computeStageDeltas(chartSamples, profile);
      let activeStageIdx = Math.max(0, (state.stageIndex || 1) - 1);
      if (isRecap || isStopped) {
        const tRef = ui.extractScrub ? Number(ui.extractScrub.t) : Number(milestones.totalT) || 0;
        const matched = stageDeltas.find((d) => tRef >= d.start && tRef < d.end);
        activeStageIdx = matched ? matched.index : (stageDeltas.findLast(d=>d.reached)?.index ?? 0);
      }

      const canScrub = (isRecap || isStopped) && chartSamples.length > 1;
      extractChart = new TelemetryChart(
        canvas,
        canScrub
          ? {
              onScrub: (tSec) => {
                const nearest = chartSamples.reduce(
                  (best, cur) => (Math.abs(cur.t - tSec) < Math.abs(best.t - tSec) ? cur : best),
                  chartSamples[0],
                );
                if (!nearest) return;
                ui.extractScrub = nearest;
                const doseVal = isRecap && Number.isFinite(ui.recapShot.dose) ? ui.recapShot.dose : state.dose;
                const wVal = Number.isFinite(nearest.weight) ? nearest.weight : 0;
                const pctVal = chartTargetYield > 0 ? Math.min(100, Math.round((wVal / chartTargetYield) * 100)) : 0;
                const rVal = (wVal / Math.max(1, doseVal)).toFixed(2);
                const matched = stageDeltas[nearest.stage] ?? stageDeltas.find(d=>nearest.t>=d.start && nearest.t<d.end) ?? stageDeltas.findLast(d=>d.reached);
                const tInfo = getStageTargetInfo(profile, (matched ? matched.index : activeStageIdx) + 1, nearest);
                const setHtml = (id, html) => { const node = document.getElementById(id); if (node) node.innerHTML = html; };
                const setText = (id, text) => { const node = document.getElementById(id); if (node) node.textContent = text; };
                setHtml('m-pressure', `${(Number(nearest.pressure) || 0).toFixed(2)}<small>bar</small>`);
                setHtml('m-target', `${tInfo.val}<small>${tInfo.unit}</small>`);
                setText('m-target-label', tInfo.label);
                const dEl = document.getElementById('m-delta');
                if (dEl) { dEl.innerHTML = `${tInfo.deltaVal}<small>${tInfo.deltaUnit}</small>`; dEl.className = `tele-val ${tInfo.deltaClass}`; }
                setText('m-delta-label', tInfo.deltaLabel);
                setHtml('m-flow', `${(Number(nearest.flow) || 0).toFixed(2)}<small>mL/s</small>`);
                setHtml('m-cupflow', `${cfCupRate(nearest.cupFlow)}<small>g/s</small>`);
                setHtml('m-temp', `${(Number(nearest.temp) || 0).toFixed(1)}<small>°C</small>`);
                setHtml('m-time', `${(Number(nearest.t) || 0).toFixed(1)}<span>s</span>`);
                setHtml('m-weight', `${wVal.toFixed(1)}<span>g</span>`);
                setText('m-ratio-line', `${pctVal}% · ${tr('粉液比', 'Ratio')} 1 : ${rVal}`);
                setText('m-footer-weight', `${Math.max(0,chartTargetYield-wVal).toFixed(1)}g`);
                setText('m-footer-ratio', `${tr('粉液比', 'Ratio')} 1 : ${rVal}`);
                const barEl = document.getElementById('m-weight-bar');
                if (barEl) barEl.style.width = `${pctVal}%`;
                const pillEl = document.getElementById('extract-scrub-pill');
                const pillT = document.getElementById('extract-scrub-t');
                if (pillEl) pillEl.style.display = 'inline-flex';
                document.querySelectorAll('.stage-tl-item').forEach((e,i)=>e.classList.toggle('is-active',i===matched?.index));
                cfFollowStage(matched?.index);
                refreshReview(nearest);
                if (pillT) pillT.textContent = `${(Number(nearest.t) || 0).toFixed(1)}s`;
              },
            }
          : {},
      );
      if (ui.extractScrub && canScrub) extractChart.scrubT = ui.extractScrub.t;
      extractChart.draw({
        samples: chartSamples,
        ghostSamples: ui.pinnedGhost?.samples?.length ? ui.pinnedGhost.samples : state.ghostSamples,
        showGhost: ui.showGhost,
        preinfusionEnd: profile.preinfusionEnd || 6,
        targetYield: chartTargetYield,
        theme: ui.theme,
        preinfusionLabel: t(ui.lang, 'preinfusionMark', profile.preinfusionEnd || 6),
        profileSteps: profile.steps,
        activeStageIndex: activeStageIdx,
        firstDropT: milestones.firstDropT,
        firstDropLabel: milestones.firstDropT !== null ? `${tr('初滴', 'First drop')} ${milestones.firstDropT.toFixed(1)}s` : '',
        localizeStep: stage15,
        showResistance: ui.showResistance,
      });
    }
  } else if (ui.page === 'history' && ui.historyMode === 'espresso') {
    const canvas = document.getElementById('history-chart');
    const {shot} = currentHistoryShot(state);
    const compareShot = ui.compareShotId && ui.compareShotId !== shot?.id
      ? historyWithTrace(state.history.find((s) => s.id === ui.compareShotId))
      : null;
    if (canvas && shot?.samples.length) {
      historyChart = new TelemetryChart(canvas, {
        onScrub: (tSec) => {
          const nearest = shot.samples.reduce(
            (best, cur) => (Math.abs(cur.t - tSec) < Math.abs(best.t - tSec) ? cur : best),
            shot.samples[0],
          );
          ui.scrubSample = nearest;
          const bar = document.getElementById('scrub-bar');
          if (bar && nearest) {
            bar.innerHTML = historyReadout(nearest);
          }
        },
      });
      const hMilestones = computeShotMilestones(shot.samples || [], null);
      if (shot.samples.includes(ui.scrubSample)) historyChart.scrubT = ui.scrubSample.t;
      historyChart.draw({
        samples: shot.samples,
        ghostSamples: compareShot?.samples?.length ? compareShot.samples : [],
        showGhost: Boolean(compareShot?.samples?.length),
        preinfusionEnd: 0,
        targetYield: shot.yield,
        theme: ui.theme,
        preinfusionLabel: t(ui.lang, 'preinfusionMark', 6),
        firstDropT: hMilestones.firstDropT,
        firstDropLabel: hMilestones.firstDropT !== null ? `${tr('初滴', 'First drop')} ${hMilestones.firstDropT.toFixed(1)}s` : '',
        showResistance: ui.showResistance,
      });
    }
  }
}

// Event Delegation
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (
    ui.quickPanelOpen &&
    !ev.target?.closest?.('#quick-control-panel') &&
    !ev.target?.closest?.('[data-action="toggle-quick-panel"]') &&
    !ev.target?.closest?.('[data-action="open-quick-panel"]')
  ) {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    if (!el) {
      render();
      return;
    }
  }
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'show-profile-name') {
    const panel = document.getElementById('profile-full');
    if (panel) {
      panel.hidden = !panel.hidden;
      el.setAttribute('aria-expanded', String(!panel.hidden));
    }
    return;
  }
  if (reviewAction(action, el)) return;
  if (action === 'shot-analysis' || action === 'analysis-jump') return analysisAction(el);
  if (action === 'confirm-ok' || action === 'confirm-cancel') {
    const modal = ui.confirmModal;
    ui.confirmModal = null;
    render();
    modal?.resolve(action === 'confirm-ok');
    return;
  }
  if (action === 'sync') {
    const canSyncSleeping =
      bridge.mode === 'live' &&
      bridge.state.machineState === 'sleeping' &&
      bridge.state.connected &&
      !bridge.state.stale &&
      Date.now() - bridge.lastMachine < 3000;
    if ((bridge.idle || canSyncSleeping) && !bridge.busy) {
      await bridge.syncMachine();
      render();
    } else {
      showToast(tr('当前离线或机器忙碌，暂无法同步', 'Offline or machine busy'));
    }
    return;
  }
  if (
    ['pick-slot', 'select-profile', 'brew-again'].includes(action) &&
    (!bridge.idle ||
      bridge.state.stopStatus ||
      bridge.state.starting ||
      (bridge.mode === 'live' && !bridge.state.workflowReady))
  ) {
    showToast(tr('机器空闲且配方已同步后才能切换', 'Wait for idle and workflow sync'));
    return;
  }
  if (el.closest('.footer-unified-row') && el.dataset.mode) {
    if (isActiveRunState(bridge.state.machineState) || bridge.state.starting || bridge.state.stopStatus) return;
    if (el.getAttribute('aria-pressed') === 'true' && ui.page !== 'extract' && !bridge.state.stopped) return;
  }
  if (action === 'go' || action === 'open-water') {
    ui.favMenuOpen = false;
    ui.queueMenuOpen = false;
    bridge.state.stopped = null;
    ui.recapShot = null;
    ui.extractScrub = null;
  }
  if (action === 'apply-skin-update') {
    if (ui.updatingSkin) return;
    ui.updatingSkin = true;
    render();
    try {
      const outcome = await bridge.installSkinUpdate();
      if (outcome?.ok) {
        ui.updateApplied = true;
        try { localStorage.removeItem(UPDATE_CHECK_KEY); } catch {}
        showToast(tr('皮肤更新完成，请点击刷新生效', 'Skin updated. Tap Reload to apply.'));
      } else if (outcome?.status === 'not_updated') {
        showToast(
          tr(
            '未检测到可自动更新的皮肤源，请在 Decaid 皮肤页手动更新',
            'No auto-updatable skin source found. Update manually in Decaid Skins.',
          ),
        );
      } else {
        const detail = outcome?.error ? ` (${outcome.error})` : '';
        showToast(
          tr(
            `自动更新失败${detail}，请前往 Decaid 皮肤页点 Check for updates`,
            `Auto-update failed${detail}. Use Check for updates in Decaid.`,
          ),
        );
      }
    } catch {
      showToast(tr('自动更新失败，请前往 Decaid 皮肤页点 Check for updates', 'Auto-update failed. Use Check for updates in Decaid.'));
    } finally {
      ui.updatingSkin = false;
      render();
    }
    return;
  }
  if (action === 'reload-page') {
    try { localStorage.removeItem(UPDATE_CHECK_KEY); } catch {}
    location.reload();
    return;
  }
  if (action === 'dismiss-update') {
    try {
      localStorage.setItem(UPDATE_DISMISS_KEY, JSON.stringify({ version: ui.availableUpdate?.version, date: localDateKey() }));
    } catch {}
    ui.availableUpdate = null;
    render();
    return;
  }
  if (action === 'toggle-extract-fullscreen') {
    if (ui.page === 'extract') {
      ui.extractFullscreen = !ui.extractFullscreen;
      render();
    }
    return;
  }
  if (action === 'start-espresso' && curveSession?.undo.length) {
    showToast(tr('请先另存并选择方案，或放弃草稿','Save and select the profile or discard the draft first'));
    return;
  }
  if (action === 'pe-open') {
    ev.stopPropagation();
    ui.profileDetailId = null;
    cfSelectedStage = el.hasAttribute('data-stage-idx') ? Number(el.dataset.stageIdx) : null;
    const fromStage = el.hasAttribute('data-stage-idx') && ui.page === 'ready';
    const p = curveSession?.draft || (fromStage ? bridge.getActiveProfile()
      : bridge.profiles.find((item) => item.id === el.dataset.id));
    if (!p) return;
    if (isActiveRunState(bridge.state.machineState)) return;
    if (!curveSession && ui.profileEditorDraft?.sourceId === p.id) {
      ui.profileEditorOpen = true;
      render();
      return;
    }
    ui.profileEditorOpen = true;
    const raw = p.raw ? JSON.parse(JSON.stringify(p.raw)) : {
      title: p.title.en || p.title.zh,
      target_weight: p.yield || 36,
      beverage_type: 'espresso',
      steps: p.steps.map((s) => ({
        name: s.name?.en || s.name?.zh || 'Step',
        pump: s.pump || 'pressure',
        pressure: s.pressure ?? 6,
        flow: s.flow ?? 2,
        temperature: p.temp || 92,
        seconds: s.duration ?? 10,
      })),
    };
    ui.profileEditorDraft = {
      sourceId: p.id,
      raw,
      title: (typeof raw.title === 'string' && raw.title || localize(p.title)) + ' (Custom)',
      target_weight: Number(raw.target_weight) > 0 ? Number(raw.target_weight) : p.yield || 36,
      steps: (raw.steps || []).map((s) => ({
        ...s,
        name: typeof s.name === 'string' ? s.name : s.name?.en || s.name?.zh || 'Step',
        pump: s.pump === 'flow' ? 'flow' : 'pressure',
        pressure: Number(s.pressure) || 0,
        flow: Number(s.flow) || 0,
        temperature: Number(s.temperature) || p.temp || 92,
        seconds: Math.max(0, Number(s.seconds ?? 10)),
      })),
    };
    render();
    return;
  }
  if (action === 'pe-close') {
    ui.profileEditorOpen = false;
    ui.profileEditorDraft = null;
    render();
    return;
  }
  if (action === 'pe-add-step' && ui.profileEditorDraft) {
    const last = ui.profileEditorDraft.steps[ui.profileEditorDraft.steps.length - 1] || {};
    cfSelectedStage=ui.profileEditorDraft.steps.length;
    ui.profileEditorDraft.steps.push({
      name: `Step ${ui.profileEditorDraft.steps.length + 1}`,
      pump: last.pump || 'pressure',
      pressure: last.pressure ?? 6,
      flow: last.flow ?? 2,
      temperature: last.temperature ?? 92,
      seconds: 15,
    });
    render();
    return;
  }
  if (action === 'pe-del-step' && ui.profileEditorDraft) {
    const idx = Number(el.dataset.idx);
    if (ui.profileEditorDraft.steps.length > 1 && idx >= 0) {
      ui.profileEditorDraft.steps.splice(idx, 1);
      cfSelectedStage=Math.min(idx,ui.profileEditorDraft.steps.length-1);
      render();
    }
    return;
  }
  if (['pe-save','pe-export-json'].includes(action) && ui.profileEditorDraft) {
    if (!ui.profileEditorDraft.steps.some(step => step.seconds>0)) {
      showToast(tr('至少保留一个有时长的阶段','Include at least one timed stage'));return;
    }
    const target = Number(ui.profileEditorDraft.target_weight);
    if (!(target >= 10 && target <= 500)) {
      showToast(tr('目标液重应为 10–500 g','Target weight must be 10–500 g'));
      return;
    }
  }
  if (action === 'pe-export-json' && ui.profileEditorDraft) {
    const d = ui.profileEditorDraft;
    const out = profileCopy(d);
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${d.title.replace(/[^\w\u4e00-\u9fff-]+/g, '_')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(tr('已导出方案 JSON', 'Profile JSON exported'));
    return;
  }
  if (action === 'pe-save' && ui.profileEditorDraft) {
    const d = ui.profileEditorDraft;
    for (let i = 0; i < d.steps.length; i++) {
      const s = d.steps[i];
      if (!String(s.name || '').trim()) {
        showToast(tr(`第 ${i + 1} 阶段名称不能为空`, `Step ${i + 1} name is required`));
        return;
      }
      if (!(s.pressure >= 0 && s.pressure <= 12) || !(s.flow >= 0 && s.flow <= 8) || !(s.temperature >= 70 && s.temperature <= 100) || !((s.seconds >= .1 || (s.seconds===0 && +d.raw?.steps?.[i]?.seconds===0)) && s.seconds <= 180)) {
        showToast(tr(`第 ${i + 1} 阶段参数超出合理范围`, `Step ${i + 1} values out of range`));
        return;
      }
    }
    const payload = profileCopy(d);
    try {
      if (ui.savingProfile) return;
      ui.savingProfile = true;
      const key = savedProfilesKey();
      const saved = await bridge.saveProfileCopy(payload, d.sourceId || null);
      const savedId = saved?.id == null ? null : String(saved.id);
      if (key !== savedProfilesKey()) return;
      if (savedId) {
        try { localStorage.setItem(key, JSON.stringify([...new Set([savedId, ...savedProfileIds()])])); } catch {}
      }
      if (ui.profileEditorDraft !== d || !ui.profileEditorOpen) return;
      endCurveEdit();
      ui.profileEditorOpen = false;
      ui.profileEditorDraft = null;
      if (!isActiveRunState(bridge.state.machineState)) {
        ui.assigningSlotIndex = null;
        ui.profileGroup = savedProfileIds().includes(savedId) && bridge.profiles.some(p => p.id === savedId) ? 'mine' : 'all';
        ui.profileQuery = '';
        ui.page = 'profiles';
      }
      showToast(tr('已另存，点方案卡片应用', 'Saved. Tap a profile to apply'));
      render();
    } catch (err) {
      showToast(err?.message || tr('保存方案失败', 'Failed to save profile'));
    } finally { ui.savingProfile = false; }
    return;
  }
  if (action === 'history-mode') {
    ui.historyMode = ['steam', 'insights'].includes(el.dataset.mode) ? el.dataset.mode : 'espresso';
    if (ui.historyMode === 'steam') {
      bridge.fetchSteams().then((rows) => {
        ui.steamHistory = rows;
        render();
      }).catch(() => {});
    }
    render();
    return;
  }
  if (action === 'v120-insights-range') {
    const d = Number(el.dataset.days);
    ui.insightsRange = [7, 30, 0].includes(d) ? d : 30;
    render();
    return;
  }
  if (action === 'v120-set-compare') {
    const id = el.dataset.id;
    const target = bridge.state.history.find((s) => s.id === id);
    if (!target?.samples?.length) {
      showToast(tr('该记录暂无曲线样本，无法对比', 'No telemetry samples in this shot'));
      return;
    }
    ui.compareShotId = ui.compareShotId === id ? null : id;
    showToast(
      ui.compareShotId
        ? tr('已设为对比杯，点击其他记录即可叠加曲线', 'Compare base set. Tap another shot to overlay.')
        : tr('已取消对比杯', 'Comparison cleared'),
    );
    return;
  }
  if (action === 'v120-clear-compare') {
    ui.compareShotId = null;
    render();
    return;
  }
  if (action === 'v120-pin-ghost') {
    const id = el.dataset.id;
    if (ui.pinnedGhost?.shotId === id) {
      ui.pinnedGhost = null;
      try { localStorage.removeItem(PINNED_GHOST_KEY); } catch {}
      showToast(tr('已恢复默认萃取参考线', 'Restored default live ghost curve'));
      return;
    }
    const target = bridge.state.history.find((s) => s.id === id);
    if (!target?.samples?.length) {
      showToast(tr('该记录暂无曲线样本', 'No telemetry samples in this shot'));
      return;
    }
    const pinned = {
      shotId: target.id,
      title: localize(target.profileTitle),
      samples: target.samples.slice(0, 400),
    };
    ui.pinnedGhost = pinned;
    try { localStorage.setItem(PINNED_GHOST_KEY, JSON.stringify(pinned)); } catch {}
    showToast(tr('已设为下次萃取参考线', 'Pinned as live extraction ghost curve'));
    return;
  }
  if (action === 'v120-open-share') {
    const shot = bridge.state.history.find((s) => s.id === el.dataset.id);
    if (!shot) return;
    const title = localize(shot.profileTitle);
    const beanLabel = shot.beanZh || shot.beanEn || '';
    const diag = analyzeShotDialIn(shot, tr);
    const dataUrl = renderShareCardToDataUrl(shot, { theme: ui.theme, title, beanLabel, diag, tr });
    if (!dataUrl) {
      showToast(tr('当前环境暂不支持生成图片', 'Image export unavailable'));
      return;
    }
    ui.shareCardModal = { dataUrl, title };
    render();
    return;
  }
  if (action === 'v120-close-share') {
    ui.shareCardModal = null;
    render();
    return;
  }
  if (action === 'v120-download-share' && ui.shareCardModal?.dataUrl) {
    const a = document.createElement('a');
    a.href = ui.shareCardModal.dataUrl;
    a.download = `cremaflow-shot-${localDateKey()}.png`;
    a.click();
    showToast(tr('已开始保存品鉴分享卡 PNG', 'Downloading share card PNG'));
    return;
  }
  if (action === 'v120-import-profile') {
    document.getElementById('v120-profile-file-input')?.click();
    return;
  }
  if (action === 'v120-toggle-screensaver') {
    ui.screensaverEnabled = !ui.screensaverEnabled;
    savePrefs();
    render();
    return;
  }
  if (action === 'set-flush-time') {
    const seconds = Number(el.dataset.seconds);
    if (![3, 5, 7].includes(seconds) || bridge.busy) return;
    ui.flushSeconds = seconds;
    savePrefs();
    render();
    return;
  }
  if (action === 'toggle-quick-panel') {
    if (!canOpenQuickPanel()) return;
    ui.quickPanelOpen = !ui.quickPanelOpen;
    if (ui.quickPanelOpen) {
      ui.favMenuOpen = false;
      ui.queueMenuOpen = false;
      ui.quickPanelFocus = null;
    }
    render();
    return;
  }
  if (action === 'open-quick-panel') {
    if (!canOpenQuickPanel()) return;
    ui.quickPanelOpen = true;
    ui.quickPanelTab = ['common', 'devices', 'more'].includes(el.dataset.tab) ? el.dataset.tab : 'common';
    ui.quickPanelFocus = el.dataset.focus || null;
    ui.favMenuOpen = false;
    ui.queueMenuOpen = false;
    render();
    return;
  }
  if (action === 'close-quick-panel') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    render();
    return;
  }
  if (action === 'quick-panel-tab') {
    ui.quickPanelTab = ['common', 'devices', 'more'].includes(el.dataset.tab) ? el.dataset.tab : 'common';
    ui.quickPanelFocus = null;
    render();
    return;
  }
  if (action === 'quick-set-screensaver-min') {
    const mins = Number(el.dataset.min);
    if ([0, 1, 3, 5, 10, 15, 30, 60].includes(mins)) {
      ui.screensaverMinutes = mins;
      ui.screensaverEnabled = true;
      savePrefs();
      render();
    }
    return;
  }
  if (action === 'quick-goto-settings') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    ui.settingsTab = ['appearance', 'devices', 'machine', 'schedule', 'about'].includes(el.dataset.tab)
      ? el.dataset.tab
      : 'appearance';
    autoLoadSettingsTab(ui.settingsTab);
    ui.page = 'settings';
    render();
    return;
  }
  if (action === 'v120-preview-screensaver') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    ui.screensaverActive = true;
    render();
    return;
  }
  if (action === 'v120-next-wallpaper') {
    ev.stopPropagation();
    const curIdx = ui.screensaverTheme === 'auto'
      ? ui.screensaverIndex
      : Math.max(0, AMBIENT_WALLPAPERS.findIndex((w) => w.id === ui.screensaverTheme));
    const nextIdx = (curIdx + 1) % AMBIENT_WALLPAPERS.length;
    ui.screensaverIndex = nextIdx;
    if (ui.screensaverTheme !== 'auto') {
      ui.screensaverTheme = AMBIENT_WALLPAPERS[nextIdx].id;
      savePrefs();
    }
    render();
    return;
  }
  if (action === 'v120-ambient-wake') {
    ev.stopPropagation();
    ui.screensaverActive = false;
    render();
    const ok = await bridge.runMachineAction('wake').catch(() => false);
    if (ok) showToast(tr('已发送唤醒指令', 'Wake command sent'));
    else showToast(tr('唤醒指令发送失败', 'Failed to send wake command'));
    return;
  }
  if (action === 'v120-exit-screensaver') {
    lastUserActivityAt = Date.now();
    ui.screensaverActive = false;
    render();
    return;
  }
  if (action === 'save-water-refill') {
    const inp = document.getElementById('water-refill-input');
    if (inp) {
      try {
        await bridge.setWaterRefillLevel(Number(inp.value));
        showToast(tr('已写入缺水报警阈值', 'Refill threshold updated'));
      } catch {
        showToast(tr('写入缺水阈值失败', 'Failed to update threshold'));
      }
    }
    return;
  }
  if (action === 'v110-load-devices') {
    try {
      const res = await bridge.fetchDevicesList();
      ui.devicesList = res.devices;
      ui.wifiScales = res.wifiEndpoints;
      render();
    } catch {
      showToast(tr('读取设备列表失败，请检查 Decaid 连接', 'Failed to load devices'));
    }
    return;
  }
  if (action === 'v110-dev-connect') {
    const devId = el.dataset.id;
    try {
      const ok = await bridge.connectDevice(devId);
      const res = await bridge.fetchDevicesList();
      ui.devicesList = res.devices;
      ui.wifiScales = res.wifiEndpoints;
      if (ok === false) {
        showToast(tr('未找到该设备', 'Device not found'));
      } else {
        showToast(tr('已发送连接请求', 'Connect requested'));
      }
    } catch {
      showToast(tr('连接请求失败，请检查 Decaid 连接', 'Failed to request connect'));
    }
    return;
  }
  if (action === 'v110-dev-disconnect') {
    const devId = el.dataset.id;
    try {
      const ok = await bridge.disconnectDevice(devId);
      const res = await bridge.fetchDevicesList();
      ui.devicesList = res.devices;
      ui.wifiScales = res.wifiEndpoints;
      if (ok === false) {
        showToast(tr('未找到该设备', 'Device not found'));
      } else {
        showToast(tr('已断开设备', 'Disconnected'));
      }
    } catch {
      showToast(tr('断开设备失败，请检查 Decaid 连接', 'Failed to disconnect device'));
    }
    return;
  }
  if (action === 'v110-dev-forget') {
    const devId = el.dataset.id;
    const ok = await confirmDialog({
      title: tr('忘记该设备？', 'Forget Device?'),
      body: tr('忘记后下次需要重新扫描配对。', 'You will need to scan and pair again next time.'),
      okLabel: tr('确认忘记', 'Forget'),
      danger: true,
      allowAnyState: true,
    });
    if (ok) {
      try {
        const done = await bridge.forgetDevice(devId);
        const res = await bridge.fetchDevicesList();
        ui.devicesList = res.devices;
        ui.wifiScales = res.wifiEndpoints;
        if (done === false) {
          showToast(tr('未找到该设备', 'Device not found'));
        } else {
          showToast(tr('已忘记设备', 'Device forgotten'));
        }
      } catch {
        showToast(tr('忘记设备失败，请检查 Decaid 连接', 'Failed to forget device'));
      }
    }
    return;
  }
  if (action === 'v110-add-wifi-scale') {
    const host = document.getElementById('wifi-scale-host')?.value?.trim();
    if (!host) {
      showToast(tr('请先输入 WiFi 秤地址', 'Enter a WiFi scale address first'));
      return;
    }
    try {
      await bridge.addWifiScale(host);
      const res = await bridge.fetchDevicesList();
      ui.wifiScales = res.wifiEndpoints;
      showToast(tr('已添加 WiFi 电子秤', 'WiFi scale added'));
    } catch {
      showToast(tr('添加 WiFi 电子秤失败，请检查 Decaid 连接', 'Failed to add WiFi scale'));
    }
    return;
  }
  if (action === 'v110-rm-wifi-scale') {
    try {
      await bridge.removeWifiScale(el.dataset.host);
      const res = await bridge.fetchDevicesList();
      ui.wifiScales = res.wifiEndpoints;
      showToast(tr('已移除 WiFi 电子秤', 'WiFi scale removed'));
    } catch {
      showToast(tr('移除 WiFi 电子秤失败，请检查 Decaid 连接', 'Failed to remove WiFi scale'));
    }
    return;
  }
  if (action === 'v110-load-presence') {
    try {
      ui.presenceData = await bridge.fetchPresence();
      ui.hardwareExtras = await bridge.fetchHardwareExtras();
      render();
    } catch {
      showToast(tr('读取定时与外设状态失败', 'Failed to load presence settings'));
    }
    return;
  }
  if (action === 'v110-toggle-presence' && ui.presenceData) {
    const next = !ui.presenceData.userPresenceEnabled;
    try {
      await bridge.savePresence({ userPresenceEnabled: next });
      ui.presenceData.userPresenceEnabled = next;
      render();
    } catch {
      showToast(tr('保存自动休眠开关失败', 'Failed to save presence toggle'));
    }
    return;
  }
  if (action === 'v110-save-timeout' && ui.presenceData) {
    const mins = Math.max(5, Math.min(480, Math.round(Number(document.getElementById('presence-timeout-input')?.value) || 60)));
    try {
      await bridge.savePresence({ sleepTimeoutMinutes: mins });
      ui.presenceData.sleepTimeoutMinutes = mins;
      showToast(tr(`已设自动休眠 ${mins} 分钟`, `Auto-sleep set to ${mins} min`));
    } catch {
      showToast(tr('保存自动休眠时间失败', 'Failed to save sleep timeout'));
    }
    return;
  }
  if (action === 'v110-add-sched') {
    const time = document.getElementById('new-sched-time')?.value || '07:30';
    const mode = document.getElementById('new-sched-days')?.value || 'all';
    const daysOfWeek = mode === 'weekdays' ? [1, 2, 3, 4, 5] : mode === 'weekends' ? [6, 7] : [];
    try {
      await bridge.addWakeSchedule({ time, daysOfWeek, enabled: true });
      ui.presenceData = await bridge.fetchPresence();
      showToast(tr(`已添加 ${time} 定时唤醒`, `Wake schedule ${time} added`));
    } catch {
      showToast(tr('添加定时唤醒失败，请检查 Decaid 连接', 'Failed to add wake schedule'));
    }
    return;
  }
  if (action === 'v110-toggle-sched' && ui.presenceData) {
    const item = ui.presenceData.schedules.find((s) => s.id === el.dataset.id);
    if (item) {
      try {
        await bridge.updateWakeSchedule(item.id, { enabled: !item.enabled });
        ui.presenceData = await bridge.fetchPresence();
        render();
      } catch {
        showToast(tr('更新定时唤醒失败', 'Failed to update schedule'));
      }
    }
    return;
  }
  if (action === 'v110-del-sched') {
    try {
      await bridge.deleteWakeSchedule(el.dataset.id);
      ui.presenceData = await bridge.fetchPresence();
      showToast(tr('已删除定时唤醒', 'Schedule removed'));
    } catch {
      showToast(tr('删除定时唤醒失败', 'Failed to remove schedule'));
    }
    return;
  }
  if (action === 'v110-load-cal') {
    try {
      ui.calibrationData = await bridge.fetchCalibration();
    } catch {
      showToast(tr('读取校准系数失败，请确认机器已连接', 'Failed to read calibration'));
    }
    render();
    return;
  }
  if (action === 'v110-save-cal') {
    const val = Number(document.getElementById('cal-flow-input')?.value);
    const ok = await confirmDialog({
      title: tr('写入流量校准系数？', 'Write Flow Calibration?'),
      body: tr(`确认将流量估算系数写入为 <strong>${val.toFixed(3)}</strong>？`, `Write flow multiplier <strong>${val.toFixed(3)}</strong> to DE1?`),
      okLabel: tr('确认写入', 'Write'),
    });
    if (ok) {
      try {
        ui.calibrationData = await bridge.saveCalibration(val);
        showToast(tr('已写入流量校准系数', 'Flow calibration saved'));
      } catch (err) {
        showToast(err?.message || tr('写入校准失败', 'Calibration write failed'));
      }
    }
    return;
  }
  if (action === 'v110-toggle-cupwarmer' && ui.hardwareExtras?.cupWarmer) {
    const next = !ui.hardwareExtras.cupWarmer.enabled;
    try {
      await bridge.saveCupWarmer({ enabled: next });
      ui.hardwareExtras.cupWarmer.enabled = next;
      render();
    } catch {
      showToast(tr('保存温杯器开关失败', 'Failed to toggle cup warmer'));
    }
    return;
  }
  if (action === 'v110-sync-led-theme') {
    const awake = ui.theme === 'naked' ? 'D8B982000000' : 'C2593B000000';
    const sleeping = ui.theme === 'naked' ? '262018000000' : '241A16000000';
    const cur = ui.hardwareExtras?.ledStrip || {};
    const payload = {
      frontStrip: { ...(cur.frontStrip || {}), awake, sleeping },
      backStrip: { ...(cur.backStrip || {}), awake, sleeping },
    };
    try {
      await bridge.saveLedStrip(payload);
      showToast(tr('已同步机身 LED 主题色', 'LED strip synced with theme'));
    } catch {
      showToast(tr('同步机身 LED 失败', 'Failed to sync LED strip'));
    }
    return;
  }
  if (action === 'v110-check-updates') {
    ui.checkingUpdates = true;
    render();
    try {
      ui.updateStatus = await bridge.checkUpdates();
      showToast(tr('更新检查完成', 'Update check complete'));
    } catch {
      showToast(tr('更新检查失败，请检查网络连接', 'Update check failed'));
    } finally {
      ui.checkingUpdates = false;
      render();
    }
    return;
  }
  if (action === 'v110-sync-beans') {
    try {
      const remote = await bridge.fetchDecaidBeans();
      if (!remote) {
        showToast(tr('当前离线或 Decaid 未返回豆库数据', 'Offline or no Decaid beans available'));
        return;
      }
      let added = 0;
      const beanMap = new Map(remote.beans.map((b) => [b.id, b]));
      for (const batch of remote.batches) {
        if (pantry.records.some((r) => r.id === batch.id)) continue;
        const b = beanMap.get(batch.beanId) || {};
        const total = Number(batch.weight) > 0 ? Number(batch.weight) : 250;
        const left = Number.isFinite(batch.weightRemaining) ? Math.max(0, Number(batch.weightRemaining)) : total;
        pantry.records.push({
          id: batch.id,
          name: b.name || 'Decaid Bean',
          roaster: b.roaster || '',
          origin: b.origin || '',
          variety: b.varietal || '',
          process: b.processing || '',
          roast: 2,
          roasted: batch.roastDate ? String(batch.roastDate).slice(0, 10) : '',
          opened: '',
          total,
          left: Math.min(total, left),
          flavor: Array.isArray(b.notes) ? b.notes.join(', ') : '',
          note: '',
          archived: Boolean(batch.archived || !left),
        });
        added++;
      }
      savePantry();
      showToast(added ? tr(`已同步 ${added} 个 Decaid 豆批次`, `Synced ${added} Decaid bean batches`) : tr('豆库已是最新', 'Beans already up to date'));
    } catch {
      showToast(tr('同步豆库失败，请检查 Decaid 连接', 'Failed to sync beans'));
    }
    return;
  }
  if (action === 'v110-export-all-data') {
    if (bridge.mode !== 'live') {
      showToast(tr('演示模式下无法导出 Decaid 数据', 'Export unavailable in demo mode'));
      return;
    }
    window.open(bridge.baseUrl + '/data/export', '_blank');
    return;
  }
  if (action === 'go') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    ui.extractFullscreen = false;
    if (el.dataset.page === 'history') {
      ui.historyManaging = false;
      ui.historySelectedIds = [];
      if (bridge.mode === 'live') {
        ui.selectedShotId = null;
        ui.scrubSample = null;
        bridge.refreshHistory().then(() => runHistoryAutoClean());
      } else {
        runHistoryAutoClean();
      }
    }
    if (el.dataset.page === 'profiles') {
      ui.profileQuery = '';
      ui.profileGroup = 'all';
      bridge.refreshProfiles();
    }
    ui.assigningSlotIndex = null;
    if (el.dataset.page === 'steam') ui.steamTab = bridge.state.machineState === 'hotwater' ? 'water' : 'steam';
    if (el.dataset.page === 'settings') {
      autoLoadSettingsTab(ui.settingsTab);
    }
    ui.page = el.dataset.page;
    render();
  } else if (action === 'profile-group') {
    ui.profileGroup = el.dataset.group;
    updateProfilesPartialDOM(bridge.state);
    document.querySelector('.profiles-page').scrollTop = 0;
    document.querySelector('.profile-filters [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  } else if (action === 'refresh-profiles') {
    bridge.refreshProfiles(true);
    render();
  } else if (action === 'pick-slot') {
    ui.favMenuOpen = false;
    bridge.selectProfile(el.dataset.id);
    render();
  } else if (action === 'assign-slot') {
    ui.favMenuOpen = false;
    ui.assigningSlotIndex = parseInt(el.dataset.slot, 10);
    ui.profileQuery = '';
    ui.profileGroup = 'all';
    ui.page = 'profiles';
    bridge.refreshProfiles();
    render();
  } else if (action === 'clear-slot') {
    ev.stopPropagation();
    const idx = parseInt(el.dataset.slot, 10);
    ui.favoriteSlots[idx] = null;
    ui.slotsCustomized = true;
    savePrefs();
    render();
  } else if (action === 'open-water') {
    ui.extractFullscreen = false;
    ui.steamTab = 'water';
    ui.page = 'steam';
    render();

  } else if (action === 'settings-tab') {
    ui.settingsTab = el.dataset.tab;
    autoLoadSettingsTab(ui.settingsTab);
    render();
  } else if (action === 'toggle-theme') {
    ui.theme = ui.theme === 'crema' ? 'naked' : 'crema';
    savePrefs();
    render();
  } else if (action === 'set-theme') {
    ui.theme = el.dataset.theme;
    savePrefs();
    render();
  } else if (action === 'toggle-lang') {
    ui.lang = ui.lang === 'zh' ? 'zh-TW' : ui.lang === 'zh-TW' ? 'en' : 'zh';
    savePrefs();
    render();
  } else if (action === 'set-lang') {
    ui.lang = ['zh', 'zh-TW', 'en'].includes(el.dataset.lang) ? el.dataset.lang : 'zh';
    savePrefs();
    render();
  } else if (action === 'toggle-chime') {
    ui.chimeEnabled = !ui.chimeEnabled;
    savePrefs();
    render();
  } else if (action === 'test-chime') {
    playChime(ui.chimeTone);
  } else if (action === 'set-water-unit') {
    ui.waterUnit = ['mm', 'ml', 'pct'].includes(el.dataset.unit) ? el.dataset.unit : 'mm';
    savePrefs();
    render();
  } else if (action === 'calibrate-water-full') {
    const lv = bridge.state.waterLevel;
    if (Number.isFinite(lv) && lv > 0) {
      ui.waterFullMm = +lv.toFixed(1);
      savePrefs();
      showToast(tr(`已标定满水高度 ${ui.waterFullMm} mm`, `Full level set to ${ui.waterFullMm} mm`));
    } else {
      showToast(tr('未读取到有效水位，请连接咖啡机后再标定', 'No valid water level reading'));
    }
  } else if (action === 'reset-water-cal') {
    ui.waterFullMm = 0;
    savePrefs();
    showToast(tr('已重置满水标定', 'Calibration reset'));
  } else if (action === 'toggle-bean-deduct') {
    ui.beanAutoDeduct = !ui.beanAutoDeduct;
    savePrefs();
    render();
  } else if (action === 'toggle-bean-sync') {
    ui.beanSyncDefaults = !ui.beanSyncDefaults;
    savePrefs();
    render();
  } else if (action === 'revert-param') {
    const key = el.dataset.key;
    const base = ui.paramBaseline;
    if (base && key in base && bridge.idle) {
      bridge.updateParam(key, base[key]);
      showToast(tr('已还原该项参数', 'Parameter reverted'));
    }
  } else if (action === 'revert-all-params') {
    const base = ui.paramBaseline;
    if (base && bridge.idle) {
      bridge.updateParam('dose', base.dose);
      bridge.updateParam('targetYield', base.targetYield);
      bridge.updateParam('targetTemp', base.targetTemp);
      showToast(tr('已还原全部参数', 'All parameters reverted'));
    }
  } else if (action === 'machine-sleep-toggle') {
    if (el.dataset.power === 'wake') {
      const approved = wakePress === el || (ev.detail===0 && !ev.pointerType);
      wakePress = null;
      if (approved) await sendPower(true);
    }
    else if (bridge.idle && performance.now()-lastPower>1000) showToast(tr('长按 0.8 秒休眠','Hold 0.8s to sleep'));
  } else if (action === 'machine-maint') {
    const kind = el.dataset.maint;
    const names = {
      cleaning: [tr('清洁', 'Clean'), tr('请确认清洁盲碗与清洁药片已就位。', 'Ensure blind basket and cleaning tablet are ready.')],
      descaling: [tr('除垢', 'Descale'), tr('请确认水箱已加入除垢液且出水口下有足够容量的容器。', 'Ensure descaling solution and a large catch vessel are in place.')],
      steamRinse: [tr('蒸汽冲洗', 'Steam Rinse'), tr('请确认蒸汽棒下方已放置接水容器，注意防烫。', 'Place a container under the steam wand. Watch out for hot steam.')],
      airPurge: [tr('空气排放', 'Air Purge'), tr('用于运输前排空内部水路，请确认接水容器就位。', 'Purges internal water lines for transport. Ensure a catch vessel is ready.')],
    };
    const meta = names[kind];
    if (!meta) return;
    const ok = await confirmDialog({
      title: tr(`确认启动「${meta[0]}」？`, `Start ${meta[0]}?`),
      body: meta[1],
      okLabel: tr(`确认${meta[0]}`, `Start ${meta[0]}`),
    });
    if (ok && (await bridge.runMachineAction(kind))) {
      showToast(tr(`已发送${meta[0]}指令`, `${meta[0]} command sent`));
    }
  } else if (action === 'decaid-settings-refresh') {
    loadDecaidSettings();
  } else if (action === 'decaid-toggle') {
    const key = el.dataset.key;
    if (ui.decaidSettingsDraft && typeof ui.decaidSettingsDraft[key] === 'boolean') {
      ui.decaidSettingsDraft[key] = !ui.decaidSettingsDraft[key];
      render();
    }
  } else if (action === 'decaid-settings-discard') {
    if (ui.decaidSettings) ui.decaidSettingsDraft = { ...ui.decaidSettings };
    render();
  } else if (action === 'decaid-settings-save') {
    if (!ui.decaidSettings || !ui.decaidSettingsDraft) return;
    const patch = {};
    for (const [k, v] of Object.entries(ui.decaidSettingsDraft)) {
      if (ui.decaidSettings[k] !== v) patch[k] = v;
    }
    if (!Object.keys(patch).length) return;
    ui.decaidSettingsSaving = true;
    render();
    try {
      const updated = await bridge.saveDecaidSettings(patch);
      ui.decaidSettings = updated;
      ui.decaidSettingsDraft = { ...updated };
      showToast(tr('已保存到 Decaid', 'Saved to Decaid'));
    } catch (err) {
      showToast(err?.message || tr('保存失败，请确认机器空闲', 'Save failed. Check machine is idle.'));
    } finally {
      ui.decaidSettingsSaving = false;
      render();
    }
  } else if (action === 'history-toggle-manage') {
    ui.historyManaging = !ui.historyManaging;
    if (!ui.historyManaging) ui.historySelectedIds = [];
    render();
  } else if (action === 'history-toggle-select') {
    const id = el.dataset.id;
    const idx = ui.historySelectedIds.indexOf(id);
    if (idx >= 0) ui.historySelectedIds.splice(idx, 1);
    else ui.historySelectedIds.push(id);
    render();
  } else if (action === 'history-select-all') {
    const allIds = bridge.state.history.map((s) => s.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => ui.historySelectedIds.includes(id));
    ui.historySelectedIds = allSelected ? [] : allIds;
    render();
  } else if (action === 'history-export') {
    const picked = bridge.state.history.filter((s) => ui.historySelectedIds.includes(s.id));
    if (!picked.length) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), count: picked.length, shots: picked }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cremaflow-shots-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(tr(`已导出 ${picked.length} 条记录`, `Exported ${picked.length} shots`));
  } else if (action === 'history-delete-selected') {
    const ids = [...ui.historySelectedIds];
    if (!ids.length) return;
    const bestCount = bridge.state.history.filter((s) => ids.includes(s.id) && s.rating === 'like').length;
    const ok = await confirmDialog({
      title: tr(`确认删除 ${ids.length} 条历史记录？`, `Delete ${ids.length} Shots?`),
      body:
        tr('删除后将无法恢复，建议先导出 JSON 备份。', 'Deleted shots cannot be restored. Export JSON first if needed.') +
        (bestCount ? `<br/><strong>${tr(`注意：包含 ${bestCount} 条标为「喜欢 / 最佳」的记录。`, `Warning: includes ${bestCount} loved/best shot(s).`)}</strong>` : ''),
      okLabel: tr('确认删除', 'Delete'),
      danger: true,
      allowAnyState: true,
    });
    if (ok) {
      let removed = 0;
      for (const id of ids) {
        if (await bridge.deleteShot(id)) removed++;
      }
      ui.historySelectedIds = [];
      if (ids.includes(ui.selectedShotId)) ui.selectedShotId = bridge.state.history[0]?.id || null;
      showToast(tr(`已删除 ${removed} 条记录`, `Deleted ${removed} shots`));
    }
  } else if (action === 'toggle-ghost') {
    ui.showGhost = !ui.showGhost;
    savePrefs();
    render();
  } else if (action === 'toggle-ghc') {
    ui.showGhc = !ui.showGhc;
    savePrefs();
    render();
  } else if (action === 'toggle-refill') {
    ui.showAutoRefill = !ui.showAutoRefill;
    savePrefs();
    render();
  } else if (action === 'toggle-demo') {
    ui.noteDraft = null;
    ui.devicesList = [];
    ui.wifiScales = [];
    bridge.setDemoMode(bridge.state.mode !== 'demo');
    render();
  } else if (action === 'step') {
    const key = el.dataset.key;
    const delta = parseFloat(el.dataset.delta);
    const bounds = { dose: [12, 24], targetYield: [18, bridge.mode === 'demo' ? 500 : 90], targetTemp: [84, 98] }[key];
    const next = Number((bridge.desired(key) + delta).toFixed(1));
    if (next < bounds[0] || next > bounds[1]) {
      showToast(tr('可调范围：', 'Allowed range: ') + bounds.join('–'));
      return;
    }
    bridge.updateParam(key, next);
    render();
  } else if (action === 'start-espresso') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    bridge.startEspresso();
  } else if (action === 'start-steam') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    bridge.startSteam();
  } else if (action === 'purge') {
    bridge.purgeWand();
  } else if (action === 'stop') {
    bridge.stopMachine();
  } else if (action === 'tare') {
    if (await bridge.tareScale()) showToast(tr('去皮指令已受理', 'Tare accepted'));
  } else if (action === 'flush') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    await bridge.startFlush(confirmFlushTime, ui.flushSeconds);
  } else if (action === 'hotwater-go') {
    ui.quickPanelOpen = false;
    ui.quickPanelFocus = null;
    bridge.startHotWater();
  } else if (action === 'select-profile') {
    if (!bridge.selectProfile(el.dataset.id)) {
      showToast(bridge.mode === 'demo'
        ? tr('请检查演示方案，时长须大于 0 秒且不超过 1 小时','Check demo profile. Duration must be positive and at most one hour.')
        : tr('无法应用，请检查同步状态','Cannot apply. Check sync status'));
      return;
    }
    if (ui.assigningSlotIndex !== null) {
      const idx = ui.assigningSlotIndex;
      ui.favoriteSlots[idx] = el.dataset.id;
      ui.assigningSlotIndex = null;
      ui.slotsCustomized = true;
      savePrefs();
      showToast(t(ui.lang, 'slotAssigned', idx + 1));
    }
    ui.page = 'ready';
    render();
  } else if (action === 'select-shot') {
    ui.selectedShotId = el.dataset.id;
    bridge.loadShot(ui.selectedShotId);
    ui.scrubSample = null;
    render();
  } else if (action === 'apply-steam-preset') {
    const preset = STEAM_PRESETS.find((p) => p.id === el.dataset.preset);
    if (preset) {
      bridge.updateParam('steamTemp', preset.temp);
      bridge.updateParam('steamFlow', preset.flow);
      bridge.updateParam('steamDuration', preset.duration);
      render();
    }
  } else if (action === 'apply-water-preset') {
    const preset = WATER_PRESETS.find((p) => p.id === el.dataset.preset);
    if (preset) {
      bridge.updateParam('hotWaterTemp', preset.temp);
      bridge.updateParam('hotWaterVolume', preset.volume);
      render();
    }
  } else if (action === 'toggle-pin-profile') {
    ev.stopPropagation();
    const id = el.dataset.id;
    const existIdx = ui.favoriteSlots.indexOf(id);
    if (existIdx >= 0) {
      ui.favoriteSlots[existIdx] = null;
      showToast(tr('已从首页快捷槽取消收藏', 'Unpinned from Home slot'));
    } else {
      const emptyIdx = ui.favoriteSlots.indexOf(null);
      if (emptyIdx >= 0) {
        ui.favoriteSlots[emptyIdx] = id;
        showToast(tr(`已固定到首页第 ${emptyIdx + 1} 快捷槽`, `Pinned to Home slot ${emptyIdx + 1}`));
      } else {
        ui.favoriteSlots[ui.favoriteSlots.length - 1] = id;
        showToast(tr('已替换最后一个首页快捷槽', 'Replaced last Home slot'));
      }
    }
    ui.slotsCustomized = true;
    savePrefs();
    render();
  } else if (action === 'history-toggle-best') {
    ui.historyOnlyBest = !ui.historyOnlyBest;
    ui.scrubSample = null;
    render();
  } else if (action === 'reset-extract-scrub') {
    ui.extractScrub = null;
    render();
  } else if (action === 'copilot-taste') {
    if (bridge.state.mode === 'live' && (!el.dataset.id || el.dataset.id !== ui.recapShot?.id)) return;
    const taste = el.dataset.taste;
    ui.copilotTaste = ui.copilotTaste === taste ? null : taste;
    const shotId = el.dataset.id;
    const ratingMap = { balanced: 'like', sour: 'dislike', bitter: 'dislike', thin: 'ok' };
    if (shotId && ratingMap[taste]) {
      await bridge.saveShotNote(shotId, { rating: ratingMap[taste] });
      if (ui.recapShot && ui.recapShot.id === shotId) ui.recapShot.rating = ratingMap[taste];
    }
    if (taste === 'balanced' && pantry) {
      const curB = currentBatch();
      if (curB) saveBeanRecipeForBatch(curB, bridge.state);
      showToast(tr('已标记均衡，并同步保存为当前豆子最佳配方', 'Marked balanced & saved as bean recipe'));
    }
    render();
  } else if (action === 'apply-copilot') {
    const copilot = buildDialInCopilot(ui.copilotTaste, ui.recapShot, bridge.state);
    if (copilot?.patch) {
      for (const [k, v] of Object.entries(copilot.patch)) {
        bridge.updateParam(k, v);
      }
      ui.copilotTaste = null;
      ui.recapShot = null;
      ui.extractScrub = null;
      ui.page = 'ready';
      showToast(tr('已将调磨建议写入下一杯配方', 'Applied copilot recipe to next shot'));
      render();
    }
  } else if (action === 'apply-bean-recipe') {
    const rec = ui.beanRecipePrompt?.recipe;
    if (rec) {
      if (rec.profileId) bridge.selectProfile(rec.profileId);
      if (Number.isFinite(rec.dose)) bridge.updateParam('dose', rec.dose);
      if (Number.isFinite(rec.targetYield)) bridge.updateParam('targetYield', rec.targetYield);
      if (Number.isFinite(rec.targetTemp)) bridge.updateParam('targetTemp', rec.targetTemp);
      showToast(tr('已同步该豆专属配方', 'Synced bean recipe'));
    }
    ui.beanRecipePrompt = null;
    render();
  } else if (action === 'dismiss-bean-recipe') {
    ui.beanRecipePrompt = null;
    render();
  } else if (action === 'toggle-fav-menu') {
    ui.favMenuOpen = !ui.favMenuOpen;
    if (ui.favMenuOpen) ui.queueMenuOpen = false;
    render();
  } else if (action === 'toggle-queue-menu') {
    ui.queueMenuOpen = !ui.queueMenuOpen;
    if (ui.queueMenuOpen) ui.favMenuOpen = false;
    render();
  } else if (action === 'queue-add') {
    const tpl = DRINK_TEMPLATES.find((d) => d.id === el.dataset.drink);
    if (tpl) {
      ui.drinkQueue.push({ ...tpl });
      showToast(tr(`已加入出品单：${tpl.zh}`, `Added to queue: ${tpl.en}`));
      render();
    }
  } else if (action === 'queue-clear') {
    ui.drinkQueue = [];
    ui.queueMenuOpen = false;
    render();
  } else if (action === 'queue-next-step') {
    const drink = ui.drinkQueue.shift();
    if (drink) {
      if (drink.nextKind === 'steam') {
        const sp = STEAM_PRESETS.find((p) => p.id === drink.presetId);
        if (sp) {
          bridge.updateParam('steamTemp', sp.temp);
          bridge.updateParam('steamFlow', sp.flow);
          bridge.updateParam('steamDuration', sp.duration);
        }
        ui.steamTab = 'steam';
      } else {
        const wp = WATER_PRESETS.find((p) => p.id === drink.presetId);
        if (wp) {
          bridge.updateParam('hotWaterTemp', wp.temp);
          bridge.updateParam('hotWaterVolume', wp.volume);
        }
        ui.steamTab = 'water';
      }
      ui.recapShot = null;
      ui.extractScrub = null;
      ui.copilotTaste = null;
      ui.page = 'steam';
      showToast(tr(`已预填「${drink.zh}」下一步参数`, `Pre-filled next step for ${drink.en}`));
      render();
    }
  } else if (action === 'profile-detail') {
    ev.stopPropagation();
    ui.profileDetailId = el.dataset.id || null;
    render();
  } else if (action === 'profile-detail-close') {
    ui.profileDetailId = null;
    render();
  } else if (action === 'profile-detail-apply') {
    const id = el.dataset.id;
    ui.profileDetailId = null;
    if (id && bridge.selectProfile(id)) {
      ui.page = 'ready';
      showToast(tr('已切换冲煮方案', 'Profile selected'));
    }
    render();
  } else if (action === 'toggle-curve-edit') {
    if (ui.recipeLocked) {
      showToast(tr('配方已锁定，请先点击顶栏 🔒 解锁', 'Recipe is locked. Tap 🔒 to unlock.'));
      return;
    }
    if (curveSession) endCurveEdit();
    else {
      const source = bridge.getActiveProfile();
      curveSession = { key: curveKey(source), draft: source, undo: [] };
      ui.curveEditMode = true;
    }
    render();
  } else if (action === 'curve-undo' && curveSession?.undo.length) {
    curveSession.draft = curveSession.undo.pop();
    render();
  } else if (action === 'decent-cloud-login') {
    ui.decentCloudBusy = true;
    ui.decentCloudError = '';
    render();
    try {
      const auth = await decentOAuthLogin();
      ui.decentCloud = { ...ui.decentCloud, ...auth };
      if (!persistDecentGrant()) return;
      resumeDecentSession();
      showToast(tr('已连接 Decent 云端账号', 'Connected to Decent Cloud'));
    } catch (err) {
      const key = err instanceof OAuthError ? err.code : '';
      const messages = {
        CRYPTO_UNAVAILABLE: tr('请使用 HTTPS 或 localhost 打开 CremaFlow 后重新登录', 'Open CremaFlow over HTTPS or localhost and sign in again.'),
        POPUP_BLOCKED: tr('登录窗口被拦截，请允许 Decaid 打开弹出窗口后重试', 'The sign-in window was blocked. Allow pop-ups for Decaid and try again.'),
        CANCELLED: tr('已取消 Decent 登录', 'Decent sign-in was cancelled'),
        TIMEOUT: tr('Decent 登录超时，请重试', 'Decent sign-in timed out. Please try again.'),
        STATE_MISMATCH: tr('登录校验失败，请重新登录', 'Sign-in could not be verified. Please try again.'),
        ACCESS_DENIED: tr('Decent 登录未获授权', 'Decent sign-in was denied'),
      };
      if (err?.status === 401 || key === 'INVALID_EXPIRY') requireDecentLogin();
      else ui.decentCloudError = messages[key] || tr('登录失败，请重试', 'Sign-in failed. Please try again.');
    } finally {
      ui.decentCloudBusy = false;
      render();
    }
  } else if (action === 'decent-cloud-logout') {
    const token = ui.decentCloud.token;
    clearDecentSession();
    void decentLogout(token).catch(() => {});
    showToast(tr('已退出 Decent 云端账号', 'Signed out of Decent Cloud'));
    render();
  } else if (action === 'decent-cloud-toggle-auto') {
    if (!currentDecentSession(ui.decentCloud)) return;
    ui.decentCloud.autoUpload = !ui.decentCloud.autoUpload;
    saveDecentCloudPrefs(ui.decentCloud);
    render();
  } else if (action === 'decent-upload-shot') {
    const id = el.dataset.id;
    const shot = (ui.recapShot?.id === id ? ui.recapShot : null) || bridge.state.history.find((s) => s.id === id);
    if (!shot) return;
    if (!ui.decentCloud.token) {
      ui.page = 'settings';
      ui.settingsTab = 'about';
      showToast(tr('请先在设置页登录 Decent 账号后再上传曲线', 'Sign in to Decent Cloud in Settings first'));
      render();
      return;
    }
    await triggerDecentShotUpload(shot, false);
  } else if (action === 'toggle-resistance') {
    ui.showResistance = !ui.showResistance;
    showToast(ui.showResistance ? tr('已开启粉饼阻力曲线 (P/F²)', 'Puck resistance curve (P/F²) ON') : tr('已关闭粉饼阻力曲线', 'Puck resistance curve OFF'));
    render();
  } else if (action === 'toggle-recipe-lock') {
    ui.recipeLocked = !ui.recipeLocked;
    savePrefs();
    if (ui.recipeLocked) ui.curveEditMode = false;
    showToast(ui.recipeLocked ? tr('🔒 配方已防误触锁定', '🔒 Recipe locked') : tr('🔓 配方已解锁', '🔓 Recipe unlocked'));
    render();
  } else if (action === 'export-workspace') {
    const payload = {
      schema: 'cremaflow.workspace.v1',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      prefs: JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'),
      beans: JSON.parse(localStorage.getItem(beanKey) || 'null'),
      beanRecipes: loadBeanRecipes(),
      pinnedGhost: ui.pinnedGhost || null,
    };
    const blob = new Blob([JSON.stringify(payload, omitWorkspaceCredentials, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cremaflow-workspace-${localDateKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(tr('已导出工作台全量快照', 'Workspace snapshot exported'));
  } else if (action === 'import-workspace') {
    document.getElementById('workspace-import-input')?.click();
  } else if (action === 'rate-shot') {
    await bridge.saveShotNote(el.dataset.id, { rating: el.dataset.rating });
    if (ui.recapShot && ui.recapShot.id === el.dataset.id) {
      ui.recapShot.rating = el.dataset.rating;
    }
    if (el.dataset.rating === 'like' && pantry) {
      const curB = currentBatch();
      if (curB) saveBeanRecipeForBatch(curB, bridge.state);
    }
    showToast(tr('已记录本杯风味评价', 'Tasting rating saved'));
    render();
  } else if (action === 'save-note') {
    const note = document.getElementById('shot-note-input')?.value || '';
    if (await bridge.saveShotNote(el.dataset.id, { note })) {
      ui.noteDraft = null;
      const editor = document.querySelector('#shot-note-input');
      if (editor) editor.defaultValue = editor.value;
      showToast(t(ui.lang, 'savedToast'));
    }
  } else if (action === 'brew-again') {
    const shot = bridge.state.history.find((s) => s.id === el.dataset.id);
    if (shot) {
      if (!shot.profileId || !shot.dose || !shot.yield || !shot.temp || !bridge.selectProfile(shot.profileId)) {
        showToast(tr('缺少可复用的配方或参数', 'Profile or settings unavailable'));
        return;
      }
      bridge.updateParam('dose', shot.dose);
      bridge.updateParam('targetYield', shot.requestedYield ?? shot.yield);
      bridge.updateParam('targetTemp', shot.temp);
      ui.page = 'ready';
      render();
    }
  } else if (action === 'scan-scale') {
    ui.scanningScale = true;
    render();
    bridge.scanDevices().finally(() => {
      setTimeout(() => {
        ui.scanningScale = false;
        showToast(
          tr(`蓝牙秤状态：${bridge.state.scaleName}`, `Scale: ${bridge.state.scaleName}`),
        );
      }, 600);
    });
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.id === 'profile-search-input') {
    ui.profileQuery = ev.target.value;
    document.querySelector('.profiles-page').scrollTop = 0;
    const view = document.createElement('template');
    view.innerHTML = renderProfilesPage(bridge.state);
    for (const sel of ['.profile-grid', '#profile-count'])
      document.querySelector(sel)?.replaceWith(view.content.querySelector(sel));
    return;
  }
  if (ev.target.dataset?.shotSlider) {
    const value = ev.target.previousElementSibling?.querySelector('.tabular');
    if (value) value.textContent = ev.target.value + '/10';
  }
  if (ev.target.dataset?.v110Brightness) {
    ui.displayBrightness = Number(ev.target.value);
    const valSpan = ev.target.nextElementSibling;
    if (valSpan) valSpan.textContent = ui.displayBrightness + '%';
  }
  if (ev.target.dataset?.peMeta && ui.profileEditorDraft) {
    ui.profileEditorDraft[ev.target.dataset.peMeta] = ev.target.value;
  }
  if (ev.target.dataset?.peStep != null && ui.profileEditorDraft) {
    const step = ui.profileEditorDraft.steps[Number(ev.target.dataset.peStep)];
    const field = ev.target.dataset.peField;
    if (step && field) {
      step[field] = ['pressure', 'flow', 'temperature', 'seconds'].includes(field) ? Number(ev.target.value) : ev.target.value;
    }
  }
  if (ev.target.dataset?.slider) {
    const label = ev.target.closest('.slider-row')?.querySelector('.slider-val');
    if (label) label.firstChild.nodeValue = ev.target.value;
  }
});
document.addEventListener('change', async (ev) => {
  if (ev.target.id === 'workspace-import-input') {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const snap = JSON.parse(text);
      if (snap?.schema !== 'cremaflow.workspace.v1') throw new Error('Invalid snapshot');
      if (snap.prefs && typeof snap.prefs === 'object') localStorage.setItem(STORAGE_KEY, JSON.stringify(snap.prefs));
      if (snap.beans) localStorage.setItem(beanKey, JSON.stringify(snap.beans));
      if (snap.beanRecipes && typeof snap.beanRecipes === 'object') localStorage.setItem(BEAN_RECIPES_KEY, JSON.stringify(snap.beanRecipes));
      if (snap.pinnedGhost) {
        ui.pinnedGhost = snap.pinnedGhost;
        localStorage.setItem(PINNED_GHOST_KEY, JSON.stringify(snap.pinnedGhost));
      }
      showToast(tr('工作台快照已恢复，刷新即可完全生效', 'Workspace restored. Reloading…'));
      setTimeout(() => location.reload(), 650);
    } catch {
      showToast(tr('快照文件格式无效，未做修改', 'Invalid workspace snapshot file'));
    }
    ev.target.value = '';
    return;
  }
  if (ev.target.id === 'v120-profile-file-input') {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      ui.profileEditorDraft = parseImportedProfileJson(text);
      ui.profileEditorOpen = !isActiveRunState(bridge.state.machineState);
      showToast(tr('已载入配方，核对后点击保存即可导入', 'Profile loaded. Review and tap Save.'));
      render();
    } catch (err) {
      showToast(tr(`配方导入失败：${err?.message || '格式无效'}`, `Import failed: ${err?.message || 'Invalid JSON'}`));
    }
    return;
  }
  const { slider, shotSlider, id, settingSelect, settingNum, decaidField } = ev.target.dataset;
  if (slider) {
    bridge.updateParam(slider, Number(ev.target.value));
    render();
  }
  if (shotSlider) {
    await bridge.saveShotNote(id, { [shotSlider]: Number(ev.target.value) });
    render();
  }
  if (settingSelect === 'chimeTone') {
    ui.chimeTone = ev.target.value;
    savePrefs();
    playChime(ui.chimeTone);
    render();
  } else if (settingSelect === 'screensaverMinutes') {
    const m = Number(ev.target.value);
    ui.screensaverMinutes = [0, 1, 3, 5, 10, 15, 30, 60].includes(m) ? m : 10;
    lastUserActivityAt = Date.now();
    savePrefs();
    render();
  } else if (settingSelect === 'screensaverTheme') {
    const v = ev.target.value;
    ui.screensaverTheme = ['auto', ...AMBIENT_WALLPAPERS.map((w) => w.id)].includes(v) ? v : 'auto';
    savePrefs();
    render();
  } else if (settingSelect === 'historyAutoCleanDays') {
    const days = Number(ev.target.value);
    if (days === 0) {
      ui.historyAutoCleanDays = 0;
      savePrefs();
      showToast(tr('已关闭历史自动清理', 'History auto-cleanup disabled'));
      render();
    } else {
      const ok = await confirmDialog({
        title: tr(`开启自动清理（保留 ${days} 天）？`, `Enable Auto-Cleanup (Keep ${days} Days)?`),
        body: tr(
          `超过 ${days} 天的历史记录将在进入历史页且机器空闲时自动永久删除。建议先导出 JSON 备份。`,
          `Shots older than ${days} days will be permanently deleted when viewing History while idle. Export JSON first if needed.`,
        ),
        okLabel: tr('确认开启', 'Enable'),
        danger: true,
        allowAnyState: true,
      });
      if (ok) {
        ui.historyAutoCleanDays = days;
        savePrefs();
        await runHistoryAutoClean();
      }
      render();
    }
  }
  if (settingNum === 'waterFullMl') {
    const v = Math.min(4000, Math.max(500, Math.round(Number(ev.target.value) || 1800)));
    ui.waterFullMl = v;
    savePrefs();
    render();
  } else if (settingNum === 'beanLowStock') {
    const v = Math.min(500, Math.max(0, Math.round(Number(ev.target.value) || 0)));
    ui.beanLowStock = v;
    savePrefs();
    render();
  }
  if (ev.target.dataset?.v110Brightness) {
    await bridge.setDisplayBrightness(Number(ev.target.value)).catch(() => {});
  }
  if (decaidField && ui.decaidSettingsDraft) {
    ui.decaidSettingsDraft[decaidField] = ev.target.value;
    render();
  }
});

window.addEventListener('resize', () => {
  if (ui.page === 'extract' || ui.page === 'history') render();
});

function autoLoadSettingsTab(tab) {
  if (tab === 'appearance') {
    bridge.fetchDisplay().then((d) => {
      if (Number.isFinite(d?.brightness)) {
        ui.displayBrightness = d.brightness;
        if (ui.page === 'settings' && ui.settingsTab === 'appearance') render();
      }
    }).catch(() => {});
  } else if (tab === 'devices') {
    bridge.fetchDevicesList().then((res) => {
      ui.devicesList = res.devices;
      ui.wifiScales = res.wifiEndpoints;
      if (ui.page === 'settings' && ui.settingsTab === 'devices') render();
    }).catch(() => {});
  } else if (tab === 'machine' && !ui.decaidSettings && !ui.decaidSettingsLoading) {
    loadDecaidSettings();
  } else if (tab === 'schedule') {
    if (!ui.presenceData) {
      bridge.fetchPresence().then((p) => {
        ui.presenceData = p;
        if (ui.page === 'settings' && ui.settingsTab === 'schedule') render();
      }).catch(() => {});
    }
    if (!ui.calibrationData) {
      bridge.fetchCalibration().then((c) => {
        ui.calibrationData = c;
        if (ui.page === 'settings' && ui.settingsTab === 'schedule') render();
      }).catch(() => {});
    }
    if (!ui.hardwareExtras) {
      bridge.fetchHardwareExtras().then((hw) => {
        ui.hardwareExtras = hw;
        if (ui.page === 'settings' && ui.settingsTab === 'schedule') render();
      }).catch(() => {});
    }
  }
}

// Reuse the original controls, IDs and live update paths.
let lastSheet;

function mountGlass() {
  const glass = document.documentElement.dataset.glass;
  if (!glass) return;

  const live = document.querySelector('.live15');
  if (live) {
    const box = live.querySelector('#visual-summary-box');
    const zone = live.querySelector('.footer-scale-zone');
    if (box && zone && box.parentElement !== zone) {
      zone.prepend(box);
    }
  }
  syncGlassProgress();

  const sheet = document.querySelector('.quick-panel,.profile-editor-modal,.confirm-overlay > div,.bean-dialog[open]');
  const cls = sheet ? sheet.className : '';
  if (
    glass === 'C' &&
    sheet &&
    cls !== lastSheet &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    typeof sheet.animate === 'function'
  ) {
    sheet.animate(
      [
        { opacity: 0.55, scale: '.965' },
        { scale: '1.004', offset: 0.78 },
        { opacity: 1, scale: '1' }
      ],
      { duration: 225, easing: 'cubic-bezier(.2,.68,.22,1)' }
    );
  }
  lastSheet = cls;
}
document.addEventListener('pointerdown',ev=>{
  if(document.documentElement.dataset.glass!=='C'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const button=ev.target.closest('.footer-unified-row button:enabled,.step-btn:enabled,.qp-tab,.subbar-chip:enabled,.icon-btn:enabled');
  if(!button||button.dataset.action==='stop')return;
  const r=button.getBoundingClientRect();
  button.style.setProperty('--press-x',((ev.clientX-r.left)/r.width*100)+'%');
  button.style.setProperty('--press-y',((ev.clientY-r.top)/r.height*100)+'%');
  button.animate([{scale:'1'},{scale:'.967',offset:.29},{scale:'1.014',offset:.74},{scale:'1'}],{duration:255,easing:'ease-out'});
},{passive:true,capture:true});

function syncGlassProgress(){
  const bar=document.getElementById('m-weight-bar');
  const meta=bar?.closest('.live15 .footer-scale-zone')?.querySelector('.footer-progress-meta');
  if(meta&&document.documentElement.dataset.glass){
    const next=Math.round(parseFloat(bar.style.width))+'%';
    if(meta.dataset.progress!==next)meta.dataset.progress=next;
  }
}

const isChimeEnabled = () => ui.chimeEnabled;
scheduleAudioWarm(isChimeEnabled);
const handleAudioUnlock = () => {
  if (isChimeEnabled()) unlockAudio(isChimeEnabled);
};
window.addEventListener('pointerdown', handleAudioUnlock, { passive: true });
window.addEventListener('click', handleAudioUnlock, { passive: true });
window.addEventListener('keydown', handleAudioUnlock, { passive: true });

applyTheme();
setupBeans();
// Only the simulator has future samples. A live shot uses its own scale readings.
function cfTrack(s) {
  if (ui.recapShot?.samples) return ui.recapShot.samples;
  return s.mode==='demo' && s.machineState==='espresso' && s.ghostSamples?.length
    ? s.ghostSamples : s.samples;
}
function cfFirst(s) {
  return cfTrack(s)?.find(p=>!p.interpolated && cfArrived(p.weight,p.cupFlow))?.t ?? null;
}
function processReadout(s,water,amount,target,unknown) {
  const node=document.getElementById('cf-remaining');
  if(!node)return;
  const flow=document.getElementById('cf-live-flow');
  if(flow) flow.textContent=s.stale || !Number.isFinite(s.live.flow) ? '—' : s.live.flow.toFixed(1);
  node.textContent=unknown?'—':(water && s.mode==='live'?'≈':'')+Math.max(0,target-amount).toFixed(0);
  const progress=!unknown && target>0?Math.min(1,Math.max(0,(water?s.live.waterDispensed:s.live.steamElapsed)/target)):0;
  const ruler=document.getElementById('cf-ruler');
  if(ruler){
    ruler.style.setProperty('--progress',progress*100+'%');
    ruler.setAttribute('aria-valuenow',Math.floor(progress*100));
    const step=Math.floor(progress*60);
    if(ruler.dataset.step!==String(step)){
      ruler.dataset.step=String(step);
      ruler.querySelectorAll('i').forEach((tick,i)=>tick.classList.toggle('passed',i<=step));
    }
    document.getElementById('cf-percent').textContent=unknown?'—':Math.floor(progress*100)+'%';
  }

}
function enhancePage(s){
  refineWorkspace(s);
  mountGlass();
  const el=document.querySelector('.steam-col-v13');
  const busy=['steam','hotwater'].includes(s.machineState);
  document.body.classList.toggle('cf-process',!!el);
  document.body.classList.toggle('cf-busy',busy);
  document.body.classList.toggle('cf-running',s.machineState==='espresso');
  document.body.classList.toggle('cf-water',!!el && ui.steamTab==='water');
  if(!el)return;
  const water=ui.steamTab==='water';
  const unit=water?'mL':'s';
  const iconPaths=water?['M5 8h13l-2 11H7z M18 10q8 0 0 6 M6 22h11','M5 3h14l-2 18H7z M7 11h10','M3 8h16l-2 11H6z M19 10q7 1 0 6 M9 6V3m5 3V2']:['M3 9h16q0 11-8 11T3 9 M19 10q7 0 0 6 M6 22h10','M4 7h14l-2 13H6z M18 9q8 1 0 6 M8 4h6','M4 4h14l-1 16H7z M18 7q8 2 0 9 M7 8h10'];
  el.querySelectorAll('.preset-cards-grid button').forEach((b,i)=>b.insertAdjacentHTML('afterbegin','<svg class="cf-cup" viewBox="0 0 25 25" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+iconPaths[i]+'"/></svg>'));
  if(busy){
    const preset=el.querySelector('.preset-cards-grid .is-active .scard-name')?.textContent;
    el.querySelector('.steam-sub-v13').textContent=preset?.replace(/[✓›]/g,'').trim() ||
      (water?tr('按水量自动停止','Stops at target volume'):tr('按时长自动停止','Stops at the set time'));
    const icon=water?'M12 3C10 7 5 11 5 15a7 7 0 0 0 14 0c0-4-5-8-7-12ZM9 15q0 3 3 3':'M6 20C0 14 11 11 5 4M12 20C6 14 17 11 11 4M18 20C12 14 23 11 17 4';
    el.querySelector('.steam-head-v13').insertAdjacentHTML('beforeend','<div class="cf-operation">'+cfIcon(icon,29)+'</div>');
    let chart=document.createElement('div');chart.className='cf-monitor';
    chart.innerHTML='<div class="cf-readings"><div><div class="cf-label">'+tr(water?'剩余水量':'剩余时间',water?'Water remaining':'Time remaining')+'</div>'+
      '<div class="cf-reading"><strong id="cf-remaining"></strong> '+unit+'</div></div>'+
      '<div class="cf-progress-value"><div class="cf-label">'+tr('完成进度','Progress')+'</div><div class="cf-pct" id="cf-percent"></div></div></div>'+
      '<div id="cf-ruler" role="progressbar" aria-label="'+tr('完成进度','Progress')+'"><div class="cf-marks">'+
      Array.from({length:61},(_,i)=>'<i style="height:'+(i%15===0?23:i%3===0?14:7)+'px"></i>').join('')+'</div></div>'+
      '<div class="cf-ticks">'+[0,25,50,75,100].map(v=>'<span>'+v+'%</span>').join('')+'</div>';
    const fields=el.querySelector('.slider-card-v13');
    fields.before(chart);
    const last=fields.querySelector('.slider-row:last-child');
    if(water && s.mode==='live'){
      last.querySelector('.eyebrow').textContent=tr('实时流量','Flow');
      last.querySelector('.slider-val').innerHTML='<span id="cf-live-flow"></span><span class="param-unit">mL/s</span>';
    }else if(water){
      last.querySelector('.eyebrow').textContent=tr('模拟流量','Simulated flow');
      last.querySelector('.slider-val').innerHTML='14<span class="param-unit">mL/s</span>';
    }else last.hidden=true;
  } else {
    for(const inp of el.querySelectorAll('[data-slider]')){
      const row=inp.closest('.slider-row'),box=document.createElement('div');
      box.className='cf-range';inp.before(box);box.append(inp);
      const button=sign=>{let b=document.createElement('button');b.className='cf-step';b.textContent=sign===1?'+':'−';
        b.disabled=inp.disabled;b.setAttribute('aria-label',row.querySelector('.eyebrow').textContent+' '+b.textContent);
        b.onclick=()=>{sign===1?inp.stepUp():inp.stepDown();inp.dispatchEvent(new Event('change',{bubbles:true}))};return b};
      box.prepend(button(-1));box.append(button(1));
      let range=document.createElement('span');range.className='cf-minmax';range.innerHTML='<span>'+inp.min+'</span><span>'+inp.max+'</span>';box.append(range);
      const update=()=>{inp.style.setProperty('--percent',100*(+inp.value-inp.min)/(inp.max-inp.min)+'%')};update();inp.addEventListener('input',update);
      const field=row.querySelector('.slider-val');
      field.setAttribute('role','button');field.tabIndex=0;
      field.onclick=()=>{
        if(inp.disabled || field.querySelector('input'))return;
        const edit=document.createElement('input');edit.type='number';edit.className='cf-number';
        for(let k of ['min','max','step','value'])edit[k]=inp[k];
        let prev=field.firstChild;prev.replaceWith(edit);edit.focus();edit.select();
        edit.onblur=()=>{if(edit.value&&edit.checkValidity())inp.value=edit.value;edit.replaceWith(prev);inp.dispatchEvent(new Event('change',{bubbles:true}))};
        edit.onkeydown=e=>{if(e.key==='Escape')edit.value=inp.value;if(['Enter','Escape'].includes(e.key))edit.blur()};
      };field.onkeydown=e=>{if(e.key==='Enter'&&e.target===field)field.click()};
    }
  }
}
let cfSelectedStage=null;
const cfIcon=(d,size=20)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>';
const cfBean='M19 4C12-2-4 14 5 20S28 11 19 4ZM18 4c-11 2-3 14-13 16';
function cfBeanEmpty(count,query,filter){
  if(count||query.trim()||filter!=='all')return '<p>'+tr('没有匹配的咖啡豆','No matching beans')+'</p>';
  return '<div class="cf-pantry-empty">'+cfIcon(cfBean,38)+'<strong>'+tr('记录第一包咖啡豆','Your first bag')+'</strong><span>'+
    tr('记录烘焙日期、余量和常用配方，换豆时一并切换。','Keep roast dates, remaining stock and recipes together.')+
    '</span><button type="button" class="bean-primary" data-beans="add">＋ '+tr('添加咖啡豆','Add beans')+'</button></div>';
}
function cfThemeArt(theme){
  const dark=theme==='naked', fg=dark?'#f0cc8b':'#a54829',flow=dark?'#88bde0':'#4377a0',press=dark?'#8bccaf':'#51836e';
  return `<svg viewBox="0 0 330 100" aria-hidden="true" width="100%" height="100%">
   <defs><linearGradient id="cup-${theme}"><stop stop-color="${dark?'#454340':'#d6c9b8'}"/><stop offset=".4" stop-color="${dark?'#1c1c1e':'#fffcf7'}"/><stop offset="1" stop-color="${dark?'#393836':'#e6dfd3'}"/></linearGradient></defs>
   <g fill="none" stroke="currentColor" opacity=".18"><path d="M104 12v76 M121 36h195M121 61h195M121 85h195M175 15v70M234 15v70M288 15v70"/></g>
   <g transform="translate(10 4)"><ellipse cx="39" cy="81" rx="35" ry="4" fill="#160b0021"/>
   <path d="M64 53C88 43 78 72 59 70" stroke="${dark?'#716959':'#c7b9a4'}" stroke-width="5" fill="none"/>
   <path d="M9 51H68Q66 80 39 80T9 51Z" fill="url(#cup-${theme})" stroke="currentColor" stroke-opacity=".28"/>
   <ellipse cx="38" cy="51" rx="29" ry="6" fill="#cf8a47" stroke="${dark?'#656464':'#fff'}" stroke-width="3"/>
   <ellipse cx="38" cy="51" rx="21" ry="3.5" fill="#773916"/>
   <path d="M38 19v32" stroke="#a75a2d" stroke-width="2.5"/>
   <path d="M15 5v10Q16 21 38 21T61 15V5" fill="url(#cup-${theme})" stroke="currentColor" stroke-opacity=".45"/>
   <path d="M15 7Q38 12 61 7" fill="none" stroke="currentColor" stroke-opacity=".4"/></g>
   <g fill="none" stroke-width="2.35" stroke-linecap="round">
   <path stroke="${flow}" d="M121 85C130 83 124 34 140 34H165Q172 34 176 61T203 79Q252 74 310 68"/>
   <path stroke="${press}" d="M121 85Q132 51 148 51H165C178 51 175 19 196 19Q249 20 310 38"/>
   <path stroke="${fg}" d="M128 85C200 85 229 59 310 18" stroke-dasharray="3 5"/></g>
   <circle cx="310" cy="38" r="3.8" fill="${press}"/><circle cx="310" cy="68" r="3.8" fill="${flow}"/></svg>`;
}
function cfControls(){
  for(const button of document.querySelectorAll('.quick-rate-btn')){
    const title=button.title||button.getAttribute('aria-label');
    if(title){button.setAttribute('aria-label',title);button.textContent=title}
  }
  const $=s=>document.querySelector(s);
  const quick=$('#quick-control-panel');
  if(quick){
    const backdrop=document.createElement('div');
    backdrop.className='cf-quick-backdrop';
    backdrop.setAttribute('aria-hidden','true');
    quick.before(backdrop);
    quick.setAttribute('aria-modal','true');
    for(const e of document.querySelectorAll('#app > :is(header,.subbar-v13,main)'))e.inert=true;
  }
  const lock=$('.topbar [data-action=toggle-recipe-lock]');
  if(lock){
    lock.innerHTML=cfIcon('M5 10h14v11H5z M12 14v3 '+(ui.recipeLocked?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 8-1'));
    lock.setAttribute('aria-label',lock.title);lock.setAttribute('aria-pressed',String(ui.recipeLocked));
  }
  const back=$('.topbar-back');
  if(back){
    const name=({history:tr('历史记录','History'),profiles:tr('方案库','Profiles'),settings:tr('设置','Settings')})[ui.page];
    if(name)$('.brand-title').textContent=name;
  }
  const bean=$('.subbar-bean');
  if(bean)bean.insertAdjacentHTML('afterbegin',cfIcon(cfBean,19));
  const queue=$('[data-action=toggle-queue-menu]');
  if(queue){
    queue.setAttribute('aria-expanded',String(!!ui.queueMenuOpen));
    const drawer=$('.queue-drawer-v13');
    if(drawer){
      const box=queue.getBoundingClientRect();
      drawer.style.top=box.bottom+7+'px';drawer.style.left=Math.max(10,Math.min(box.left,innerWidth-drawer.offsetWidth-10))+'px';
    }
  }
  const history=$('.subbar-right [data-page=history]');
  if(history)history.insertAdjacentHTML('afterbegin',cfIcon('M3 10a9 9 0 1 1 1 7M3 5v5h5M12 7v5l4 2',18));
  for(const el of document.querySelectorAll('.settings-body button.toggle')){
    const title=el.closest('.setting-row')?.querySelector('.setting-row-title')?.textContent;
    if(title)el.setAttribute('aria-label',title);
    el.setAttribute('role','switch');el.setAttribute('aria-checked',String(el.classList.contains('on')));
  }
}
function refineWorkspace(s){
  const $=sel=>document.querySelector(sel);
  document.body.dataset.page=ui.page;
  document.documentElement.lang=ui.lang==='zh'?'zh-Hans':ui.lang==='zh-TW'?'zh-Hant':'en';
  cfControls();
  workspace15();
  cfStageNavigation();
  if(ui.page==='ready'){
    if(s.mode==='demo' && isServiceProfile(bridge.getActiveProfile())){
      const button=$('[data-action=start-espresso] span');
      if(button)button.textContent=tr('模拟运行方案','Simulate profile');
    }
    const summary=$('.subbar-status-meta');
    if(summary&&!summary.textContent.trim().includes(tr('余豆','Stock')))summary.remove();
    else if(summary)summary.replaceChildren(summary.lastElementChild);
  }
  if(ui.page==='settings'){
    const icons=['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3v18M12 7l4 5-4 5',
      'M4 9q8-7 16 0M7 13q5-5 10 0M10 17q2-2 4 0M12 20h.01',
      'M3 6h5m4 0h9M3 18h11m4 0h3M10 4a2 2 0 1 0 .01 4A2 2 0 0 0 10 4M16 16a2 2 0 1 0 .01 4A2 2 0 0 0 16 16',
      'M12 3a9 9 0 1 0 .01 18A9 9 0 0 0 12 3M12 7v5l4 2','M12 3a9 9 0 1 0 .01 18A9 9 0 0 0 12 3M12 11v5M12 8h.01'];
    document.querySelectorAll('.settings-nav-item').forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(b.classList.contains('active')));
      if(icons[i])b.insertAdjacentHTML('afterbegin',cfIcon(icons[i]));
    });
    for(const card of document.querySelectorAll('.theme-card')){
      card.querySelector('.theme-preview-box').innerHTML=cfThemeArt(card.dataset.theme);
      card.setAttribute('aria-pressed',String(card.classList.contains('active')));
    }
    const bean=$('.settings-bean-btn span');
    if(bean){bean.textContent=bean.textContent.replace('☕','').trim();bean.insertAdjacentHTML('afterbegin',cfIcon(cfBean))}
  }
  if(ui.profileEditorOpen&&cfSelectedStage!==null){
    const card=document.querySelectorAll('.pe-step-card')[cfSelectedStage];
    if(card){
      card.setAttribute('aria-current','true');
      const body=$('.profile-editor-body');
      if(card.getBoundingClientRect().bottom>body.getBoundingClientRect().bottom-8)
        body.scrollTop+=card.getBoundingClientRect().top-body.getBoundingClientRect().top-14;
    }
  }
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&ui.queueMenuOpen){ui.queueMenuOpen=false;render();return}
  if(e.target.matches?.('.profile-item')&&['Enter',' '].includes(e.key)){
    e.preventDefault();e.target.click();
  }
});
document.addEventListener('click',e=>{
  if(ui.queueMenuOpen&&!e.target.closest('.queue-drawer-v13,[data-action=toggle-queue-menu]')){
    ui.queueMenuOpen=false;document.querySelector('.queue-drawer-v13')?.remove();
    document.querySelector('[data-action=toggle-queue-menu]')?.setAttribute('aria-expanded','false');
  }
},true);

function cfFixtureNote(shot){
  // Only localize the untouched fixture text. Never translate or overwrite an edited tasting note.
  const rows={
    'shot-103':['白桃与茉莉香气清晰，尾韵干净甜感足。','White peach and jasmine with a clean, sweet finish.'],
    'shot-102':['柑橘酸质明亮，茶感丝滑。','Bright citrus acidity and a silky tea-like finish.'],
    'shot-101':['做拿铁很稳，黑巧坚果调性突出。','Dark chocolate and toasted nuts. Works well in a latte.']
  };
  const row=rows[shot.id];
  return row&&row[0]===shot.note ? tr(...row) : shot.note;
}

function cfStageNavigation(){
  const strip=document.querySelector('.stage-cards-grid.is-scrollable');
  if(!strip || strip.scrollWidth<=strip.clientWidth+1)return;
  const head=strip.closest('.stages-section-v13').querySelector('.stages-head-v13');
  const nav=document.createElement('span');nav.className='cf-stage-pager';
  const arrows=[-1,1].map(dir=>{
    const b=document.createElement('button');b.type='button';b.dataset.cfPage=dir;
    b.innerHTML=cfIcon(dir<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7');
    b.setAttribute('aria-label',dir<0?tr('上一组阶段','Previous stages'):tr('下一组阶段','Next stages'));
    b.onclick=()=>{
      const stride=strip.children[1].offsetLeft-strip.children[0].offsetLeft;
      strip.scrollLeft+=dir*Math.max(1,Math.floor(strip.clientWidth/stride))*stride;
      update();
    };
    nav.append(b);return b;
  });
  function update(){
    arrows[0].disabled=strip.scrollLeft<1;
    arrows[1].disabled=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-1;
  }
  strip.addEventListener('scroll',update,{passive:true});
  const status=head.lastElementChild;
  if(status&&status!==head.firstElementChild)nav.prepend(status);
  head.append(nav);update();
  strip.dataset.active=String([...strip.children].findIndex(el=>el.classList.contains('is-active')));
}
function cfFollowStage(idx){
  const strip=document.querySelector('.stage-cards-grid.is-scrollable');
  if(!strip||strip.dataset.active===String(idx)||!strip.children[idx])return;
  strip.dataset.active=String(idx);
  const card=strip.children[idx];
  const x=card.offsetLeft-strip.children[0].offsetLeft;
  if(x<strip.scrollLeft||x+card.offsetWidth>strip.scrollLeft+strip.clientWidth)
    strip.scrollLeft=x-(strip.clientWidth-card.offsetWidth)/2;
}

bridge.init(false).then(async () => {
  if (bridge.mode === 'live') {
    const kv = await bridge.loadKv('prefs');
    if (kv && typeof kv === 'object' && !Object.keys(saved).length) {
      Object.assign(ui, {
        recipeLocked: typeof kv.recipeLocked === 'boolean' ? kv.recipeLocked : ui.recipeLocked,
        theme: kv.theme === 'naked' ? 'naked' : ui.theme,
        lang: ['zh', 'zh-TW', 'en'].includes(kv.lang) ? kv.lang : ui.lang,
        waterUnit: ['mm', 'ml', 'pct'].includes(kv.waterUnit) ? kv.waterUnit : ui.waterUnit,
        waterFullMm: Number.isFinite(kv.waterFullMm) ? kv.waterFullMm : ui.waterFullMm,
        waterFullMl: Number.isFinite(kv.waterFullMl) ? kv.waterFullMl : ui.waterFullMl,
        flushSeconds: [3, 5, 7].includes(kv.flushSeconds) ? kv.flushSeconds : ui.flushSeconds,
        chimeEnabled: typeof kv.chimeEnabled === 'boolean' ? kv.chimeEnabled : ui.chimeEnabled,
        chimeTone: CHIME_TONES.some((x) => x.id === kv.chimeTone) ? kv.chimeTone : ui.chimeTone,
      });
    }
  }
  initDefaultFavoriteSlots();
  render();
  window.addEventListener('pageshow', resumeDecentSession);
  window.addEventListener('online', resumeDecentSession);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) resumeDecentSession();
  });
  window.addEventListener('storage', event => {
    if (event.key === CLOUD_STORAGE_KEY || event.key === null) currentDecentSession(ui.decentCloud);
  });
  void checkSavedDecentAccount();
  setTimeout(async () => {
    try {
      if (bridge.mode !== 'live') return;
      if (['espresso', 'steam', 'hotwater', 'flush', 'steamrinse'].includes(bridge.state.machineState)) return;
      const today = localDateKey();
      const dismissed = JSON.parse(localStorage.getItem(UPDATE_DISMISS_KEY) || 'null');
      const checked = JSON.parse(localStorage.getItem(UPDATE_CHECK_KEY) || 'null');
      let found = null;
      if (checked && checked.date === today && checked.appVersion === APP_VERSION) {
        found = checked.found || null;
      } else {
        const apiUrl = typeof window !== 'undefined' && window.__CREMAFLOW_UPDATE_URL__
          ? window.__CREMAFLOW_UPDATE_URL__
          : undefined;
        found = await bridge.checkLatestRelease(APP_VERSION, apiUrl ? { apiUrl } : {});
        try {
          localStorage.setItem(UPDATE_CHECK_KEY, JSON.stringify({ date: today, appVersion: APP_VERSION, found }));
        } catch {}
      }
      if (found && !(dismissed?.date === today && dismissed?.version === found.version)) {
        ui.availableUpdate = found;
        render();
      }
    } catch {}
  }, 2500);
});
render();

// Ambient Bar Screensaver idle tracker (strictly skips active brew/steam/modals)
let lastUserActivityAt = Date.now();
let lastWallpaperRotateAt = Date.now();
for (const evtName of ['pointerdown', 'touchstart', 'keydown', 'wheel']) {
  window.addEventListener(evtName, (ev) => {
    lastUserActivityAt = Date.now();
    if (evtName === 'keydown' && ev.key === 'Escape' && ui.quickPanelOpen) {
      ui.quickPanelOpen = false;
      ui.quickPanelFocus = null;
      render();
      return;
    }
    if (ui.favMenuOpen && !ev.target?.closest?.('.fav-dropdown-wrap')) {
      ui.favMenuOpen = false;
      render();
    }
  }, { passive: true });
}
setInterval(() => {
  const activeRun = ['espresso', 'steam', 'hotwater', 'flush', 'steamrinse'].includes(bridge.state.machineState);
  if (activeRun) {
    lastUserActivityAt = Date.now();
    if (ui.screensaverActive) {
      ui.screensaverActive = false;
      render();
    }
    return;
  }
  if (ui.screensaverActive) {
    if (ui.screensaverTheme === 'auto' && Date.now() - lastWallpaperRotateAt >= 600000) {
      ui.screensaverIndex = (ui.screensaverIndex + 1) % AMBIENT_WALLPAPERS.length;
      lastWallpaperRotateAt = Date.now();
    }
    render();
    return;
  }
  if (!ui.screensaverEnabled) return;
  const dialogOpen = Boolean(ui.confirmModal || ui.profileEditorOpen || ui.shareCardModal || beanDialog?.open);
  if (dialogOpen) return;
  const sleeping = bridge.state.machineState === 'sleeping';
  const idleMs = Date.now() - lastUserActivityAt;
  const shouldEnter =
    ui.screensaverMinutes === 0
      ? sleeping && idleMs >= 120000
      : idleMs >= ui.screensaverMinutes * 60000;
  if (shouldEnter) {
    if (ui.screensaverTheme === 'auto') {
      ui.screensaverIndex = (ui.screensaverIndex + 1) % AMBIENT_WALLPAPERS.length;
      lastWallpaperRotateAt = Date.now();
    }
    ui.screensaverActive = true;
    render();
  }
}, 15000);

function bindPlanCurveDrag() {
  const host = document.querySelector('.plan-curve-host');
  if (!host || host.dataset.boundDrag) return;
  host.dataset.boundDrag = '1';

  host.addEventListener('pointerdown', (ev) => {
    const svg = host.querySelector('#plan-curve-svg');
    if (!svg) return;
    const stepG = ev.target.closest('[data-drag-step]');
    const divG = ev.target.closest('[data-drag-divider]');
    if (!stepG && !divG) return;
    ev.preventDefault();
    const session = curveSession;
    if (!session || !ev.isPrimary || ev.button !== 0) return;
    const profile = JSON.parse(JSON.stringify(session.draft));
    if (!profile?.steps?.length) return;
    const rect = svg.getBoundingClientRect();
    const maxY = Number(svg.dataset.maxY) || 10;
    const totalDur = Number(svg.dataset.totalDur) || 30;
    const padL = (34 / 640) * rect.width;
    const padR = (38 / 640) * rect.width;
    const padT = (24 / 224) * rect.height;
    const padB = (22 / 224) * rect.height;
    const plotW = Math.max(10, rect.width - padL - padR);
    const plotH = Math.max(10, rect.height - padT - padB);

    const stepIdx = stepG ? Number(stepG.dataset.dragStep) : Number(divG.dataset.dragDivider);
    const step = profile.steps[stepIdx];
    if (!step) return;
    const isValueDrag = Boolean(stepG);
    const startX = ev.clientX;
    const startDur = step.duration;

    const onMove = (me) => {
      if (me.pointerId !== ev.pointerId || session !== curveSession) return;
      const tip = document.getElementById('plan-drag-tip');
      if (isValueDrag) {
        const relY = Math.max(0, Math.min(1, (me.clientY - rect.top - padT) / plotH));
        const rawVal = (1 - relY) * maxY;
        const snapped = Math.max(0.5, Math.min(step.pump === 'flow' ? 8 : 11, Math.round(rawVal * 2) / 2));
        if (step.pump === 'flow') step.flow = snapped;
        else step.pressure = snapped;
        if (tip) {
          tip.style.display = 'block';
          tip.style.left = `${Math.max(24, Math.min(rect.width - 110, me.clientX - rect.left - 44))}px`;
          tip.style.top = `${Math.max(4, me.clientY - rect.top - 34)}px`;
          tip.textContent = `${stage15(step.name)} · ${snapped.toFixed(1)} ${step.pump === 'flow' ? 'mL/s' : 'bar'}`;
        }
      } else {
        const dx = me.clientX - startX;
        const dSec = Math.round((dx / plotW) * totalDur);
        step.duration = Math.max(.5, Math.min(180, startDur + dSec));
        if (tip) {
          tip.style.display = 'block';
          tip.style.left = `${Math.max(24, Math.min(rect.width - 110, me.clientX - rect.left - 36))}px`;
          tip.style.top = `${Math.max(4, me.clientY - rect.top - 34)}px`;
          tip.textContent = `${stage15(step.name)} · ${step.duration}s`;
        }
      }
      const curSvg = host.querySelector('#plan-curve-svg');
      if (curSvg) {
        const labels = curSvg.nextElementSibling;
        if (labels?.matches('.plan-curve-labels')) labels.remove();
        curSvg.outerHTML = renderPlanProfileSVG(profile, ui.theme, ui.lang, bridge.state.targetYield, localize, true);
      }
    };

    const onUp = (event) => {
      if (event.type !== 'blur' && event.pointerId !== ev.pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
      if (session !== curveSession) return;
      const field = isValueDrag ? (step.pump === 'flow' ? 'flow' : 'pressure') : 'duration';
      if (event.type === 'pointerup' && step[field] !== session.draft.steps[stepIdx][field]) {
        const raw = profile.raw?.steps?.[stepIdx];
        if (raw) raw[isValueDrag ? field : 'seconds'] = step[field];
        session.undo.push(session.draft);
        if (session.undo.length > 30) session.undo.shift();
        session.draft = profile;
      }
      render();
    };

    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onUp);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
}

function bindVisualGestures() {
  const card = document.querySelector('.visual-card-v13');
  if (!card || card.dataset.boundGesture) return;
  card.dataset.boundGesture = '1';
  let startX = null;
  let startY = null;
  let lastTap = 0;

  card.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('button')) return;
    startX = ev.clientX;
    startY = ev.clientY;
  });

  card.addEventListener('pointerup', (ev) => {
    if (startX === null) return;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    startX = null;
    startY = null;

    // Horizontal swipe on Ready page cycles pinned favorite profiles
    if (ui.page === 'ready' && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4 && bridge.idle) {
      const pinned = ui.favoriteSlots.filter((id) => id && bridge.profiles.some((p) => p.id === id));
      if (pinned.length >= 2) {
        const curIdx = pinned.indexOf(bridge.state.profileId);
        const nextIdx = dx < 0 ? (curIdx + 1) % pinned.length : (curIdx - 1 + pinned.length) % pinned.length;
        const nextId = pinned[nextIdx];
        if (nextId && bridge.selectProfile(nextId)) {
          const p = bridge.getActiveProfile();
          showToast(tr(`已滑切方案：${localize(p.title)}`, `Switched: ${localize(p.title)}`));
          render();
        }
      }
      return;
    }

    // Double-tap on Extract page toggles fullscreen
    if (ui.page === 'extract' && Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const now = Date.now();
      if (now - lastTap < 320) {
        lastTap = 0;
        ui.extractFullscreen = !ui.extractFullscreen;
        render();
      } else {
        lastTap = now;
      }
    }
  });
}

function renderProfileDetailModal(profileId) {
  if (!profileId) return '';
  const p = bridge.profiles.find((item) => item.id === profileId);
  if (!p) return '';
  const author = p.raw?.author ? String(p.raw.author) : 'Decent / Decaid';
  const notesZh = p.notes?.zh || '';
  const notesEn = p.notes?.en || '';
  const notesPrimary = ui.lang === 'en' ? notesEn || notesZh : tr(notesZh || notesEn, notesEn || notesZh);
  const steps = Array.isArray(p.steps) ? p.steps : [];
  return `
  <div class="confirm-overlay" role="dialog" aria-modal="true" style="position:fixed;inset:0;background:rgba(0,0,0,0.62);display:flex;align-items:center;justify-content:center;z-index:125;padding:18px;">
    <div style="width:min(620px,100%);max-height:88vh;overflow:auto;background:var(--bg-elevated);color:var(--ink);border:1px solid var(--line-strong);border-radius:16px;padding:18px 20px;display:flex;flex-direction:column;gap:12px;box-shadow:0 20px 54px rgba(0,0,0,0.45);">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <div class="eyebrow">${esc(author)} · ${steps.length} ${tr('阶段', 'stages')}</div>
          <h3 style="font-family:var(--font-display);font-size:20px;margin:3px 0 0;overflow-wrap:anywhere;">${localize(p.title)}</h3>
        </div>
        <button class="pill-btn sm" data-action="profile-detail-close">${tr('关闭', 'Close')}</button>
      </div>
      <div style="font-size:13px;line-height:1.65;color:var(--ink-soft);padding:10px 12px;border-left:2px solid var(--accent);background:var(--bg-subtle);border-radius:0 8px 8px 0;">
        ${esc(notesPrimary || tr('暂无详细说明', 'No detailed notes available.'))}
      </div>
      <div style="display:flex;gap:14px;font-size:12.5px;color:var(--ink-soft);" class="tabular">
        <span>${tr('建议粉量', 'Dose')}: <strong style="color:var(--ink);">${p.dose.toFixed(1)}g</strong></span>
        <span>${tr('目标液重', 'Yield')}: <strong style="color:var(--accent);">${p.raw && !(Number(p.raw.target_weight) > 0) ? '—' : p.yield.toFixed(1) + 'g'}</strong></span>
        <span>${tr('初始水温', 'Temp')}: <strong style="color:var(--ink);">${p.temp.toFixed(1)}°C</strong></span>
        <span>${tr('峰值压力', 'Peak')}: <strong style="color:var(--ink);">${p.peakPressure.toFixed(1)} bar</strong></span>
      </div>
      <div class="cf-detail-plot" style="height:142px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:6px 0;">
        ${renderPlanProfileSVG(p, ui.theme, ui.lang, p.yield || 36, localize, false)}
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${steps
          .map(
            (s, i) => `
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:6px 10px;border-radius:8px;background:var(--bg-subtle);" class="tabular">
            <span><strong style="color:var(--accent);margin-right:6px;">${String(i + 1).padStart(2, '0')}</strong>${localize(s.name)}</span>
            <span style="color:var(--ink-soft);">${s.pump === 'flow' ? `${(Number(s.flow) || 0).toFixed(1)} mL/s` : `${(Number(s.pressure) || 0).toFixed(1)} bar`} · ${Math.round(Number(s.duration) || 0)}s</span>
          </div>`,
          )
          .join('')}
      </div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:4px;">
        <button class="btn-sec-v13" data-action="pe-open" data-id="${esc(p.id)}">${tr('编辑副本', 'Edit Copy')}</button>
        <button class="btn-primary btn-brew-v13" style="min-width:130px;" data-action="profile-detail-apply" data-id="${esc(p.id)}">${tr('选用此方案', 'Use Profile')}</button>
      </div>
    </div>
  </div>`;
}

// Display-only translations. Do not rename user profiles or change saved stage definitions.
function stage15(value){
  const original=localize(value);
  if(ui.lang==='en')return original;
  const labels={'compressing':'压实','dripping':'滴滤','extraction start':'开始萃取','soak':'浸润','ramp up':'升压','ramp down':'降压','bloom':'闷蒸','pause':'暂停','preheat':'预热','prewet':'预湿'};
  const word=labels[original.trim().toLowerCase()];
  return typeof word==='string'?tr(word,original):original;
}
function liveValues15(s){
  for(const k of ['pressure','flow','weight']){
    const output=document.getElementById('now-'+k);
    if(output)output.textContent=reading(s,s.live[k],k==='weight');
  }
}
function workspace15(){
  const $=s=>document.querySelector(s);
  const ready=$('.ready-col-v13'), running=$('.is-brewing-focus:not(.review14)');
  const strip=$('.stage-timeline-v14');
  if(ready){
    const ratio=ready.querySelectorAll('.param-cell')[2];
    const summary=$('.visual-big-pair');
    ratio.classList.add('ratio15');
    summary.firstElementChild.after(ratio);
    for(const key of ready.querySelectorAll('.step-btn')){
      key.setAttribute('aria-label',key.closest('.param-cell').querySelector('.param-label').firstChild.textContent+' '+key.textContent);
    }
    const title=ready.querySelector('.stages-head-v13 span');
    title.replaceChildren(title.querySelector('strong'));
  }
  if(!running && !$('.extract-fullscreen'))ui.liveDetails15=false;
  if(running){
    running.classList.add('live15');
    running.classList.toggle('details15',!!ui.liveDetails15);
    const head=document.createElement('div');
    head.className='legend14 live-key15';
    head.innerHTML=`<div class="keys14">${[['pressure',tr('压力','Pressure'),'bar'],['flow',tr('进水','Inlet'),'mL/s'],['weight',tr('液重','Weight'),'g']].map(([k,l,u])=>`<span style="--key:var(--${k})">${l}<b id="now-${k}"></b><small>${u}</small></span>`).join('')}</div>
      <button type="button" aria-pressed="${!!ui.liveDetails15}" data-detail15>${cfIcon('M3 6h18M3 12h18M3 18h18M9 4v4M15 10v4M7 16v4',17)}${ui.liveDetails15?tr('主要曲线','Main curves'):tr('全部曲线','All curves')}</button>`;
    head.querySelector('button').onclick=()=>{ui.liveDetails15=!ui.liveDetails15;render()};
    $('.tele-strip-6').before(head);
    if(ui.liveDetails15){
      head.querySelector('.keys14').replaceWith($('.tele-strip-6'));
    }
    liveValues15(bridge.state);
  }
  if((ready||running)&&strip){
    const limit=innerWidth<960?3:4,n=strip.children.length;
    strip.style.setProperty('--slots',Math.min(n,limit));
    strip.classList.toggle('is-scrollable',n>limit);
    for(const btn of strip.children){
      const dur=btn.querySelector('.scard-dur'),val=btn.querySelector('.scard-val');
      btn.classList.add('phase15');
      btn.title=btn.textContent.trim().replace(/\s+/g,' ')+' · '+btn.title;
      btn.querySelector('.scard-mid').prepend(dur);
      val.setAttribute('aria-label',val.textContent);
    }
  }
}

function mountLayout19() {
  const root = document.querySelector('.main-stage.extract-fullscreen');
  if (!root || root.dataset.l19 === '1') return;
  root.dataset.l19 = '1';

  const info = root.querySelector('.extract-fs-info');
  const visual = root.querySelector('.extract-fs-visual');
  if (!info || !visual) return;

  const head = document.createElement('header');
  head.className = 'l19-head';
  ['.extract-fs-eyebrow', '.extract-fs-title', '.extract-fs-sub'].forEach((sel) => {
    const el = info.querySelector(sel);
    if (el) head.appendChild(el);
  });

  const closeBtn = root.querySelector('.extract-fs-close');

  const topRow = document.createElement('div');
  topRow.className = 'l19-strip-top';
  const chips = info.querySelector('.extract-fs-chips');
  const cup = info.querySelector('#extract-cupflow');
  if (chips) topRow.appendChild(chips);
  if (cup) topRow.appendChild(cup);

  const mainRow = document.createElement('div');
  mainRow.className = 'l19-strip-main';
  ['.extract-fs-hero-metrics', '.extract-fs-sub-metrics', '.bottom-dock'].forEach((sel) => {
    const el = info.querySelector(sel);
    if (el) mainRow.appendChild(el);
  });

  info.classList.add('l19-bar');
  info.appendChild(topRow);
  info.appendChild(mainRow);

  root.appendChild(visual);
  root.appendChild(info);
  root.appendChild(head);
  if (closeBtn) root.appendChild(closeBtn);
}
