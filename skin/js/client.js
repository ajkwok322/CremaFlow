// Decaid 0.9 REST/WebSocket adapter + built-in physics Demo Simulator

import { defaultTitles, defaultNotes } from './profile-titles.js';

import defaults from './default-profiles.js';

function deepClone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function lastItem(list) {
  return list && list.length ? list[list.length - 1] : undefined;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function parseTimestampMs(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v > 1e12 ? v : v * 1000;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n > 1e12 ? n : n * 1000;
    const p = Date.parse(v);
    if (Number.isFinite(p)) return p;
  }
  return null;
}

export function demoTemperature(profile, elapsed, target = profile.temp) {
  const steps = profile.raw?.steps;
  if (!steps?.length || elapsed < 0) return target;
  let end = 0;
  let temperature = profile.temp;
  for (const step of steps) {
    const value = Number(step.temperature);
    if (Number.isFinite(value) && value > 0) temperature = value;
    end += Math.max(0, Number(step.seconds) || 0);
    if (elapsed < end) break;
  }
  return Number((temperature + (target - profile.temp)).toFixed(1));
}

function cfSimulatedGoal(profile, target) {
  return profile?.raw && !(Number(profile.raw.target_weight)>0) && target===profile.yield;
}
export function isServiceProfile(p) {
  return ['cleaning','calibrate','manual'].includes(p?.raw?.beverage_type) || p?.id==='Steam_only';
}
function validDemoDuration(seconds) {
  return seconds > 0 && seconds <= 3600;
}
function generateReferenceCurve(profile, duration, target = profile.temp, targetWeight = profile.yield) {
  const steps = profile.steps;
  const lengths = steps.map(step => Math.max(0, step.duration));
  // Pump flow during puck wetting is mostly retained upstream. Only apply
  // this model to a prefilling phase with an actual extraction following it.
  const wetting = steps.map((step,i) => {
    const raw = profile.raw?.steps?.[i];
    const prefill = /pre[ -]?(infus|fill)|^fill$|^wetting/i.test(step.name?.en || '') ||
      (step.pump === 'flow' && raw?.exit?.type === 'pressure' && raw.exit.condition === 'over');
    return prefill && steps.slice(i+1).some(next => next.duration>0 &&
      (next.pump==='flow' ? next.flow>0 : next.pressure>=4) &&
      !/pre[ -]?(infus|fill)|^fill$|^wetting/i.test(next.name?.en || ''));
  });
  const total = lengths.reduce((sum, seconds) => sum + seconds, 0);
  if (!validDemoDuration(total)) throw Error('Invalid simulation duration');
  const ticks = Math.max(1, Math.round(10 * (duration ?? total)));
  const samples = [];
  let previousFlow = 0, reservoir=0, discharge=0;
  let previousPressure = 0;
  let weight = 0;
  let index = 0;
  let start = 0;
  let sourceTime = 0;
  for (let tick = 0; tick <= ticks; tick++) {
    const position = Math.min(duration == null ? tick/10 : tick * total / ticks, Math.max(0, total - 0.00001));
    while (index < steps.length - 1 && position >= start + lengths[index]) {
      start += lengths[index];
      sourceTime += steps[index].duration;
      index++;
    }
    const step = steps[index];
    const flowControl = step.pump === 'flow';
    const flow = flowControl ? step.flow : Math.min(step.flow || 3, step.pressure * 0.32);
    const pressure = flowControl ? Math.min(profile.peakPressure, flow * 1.5) : step.pressure;
    previousFlow += (flow - previousFlow) * 0.22;
    previousPressure += (pressure - previousPressure) * 0.16;
    const delivered = wetting[index] ? Math.min(.52,previousFlow*.12) : previousFlow;
    // Model retention before the first drops, then a gradual rise in puck permeability.
    const age = tick/10, wet = Math.max(0, Math.min(1, (age - 1.65)/3.25))
    const permeation = .84 + .16 * Math.tanh((age-9)/6) + .025*Math.sin(age*1.7)
    // Two causal lags for the simulated puck and suspended film, before mass normalization.
    const input=delivered * wet * wet * (3 - 2*wet) * permeation;
    reservoir+=(input-reservoir)*.182;
    discharge+=(reservoir-discharge)*.157;
    const cupFlow=discharge;
    weight += cupFlow / 10;
    samples.push({
      t: tick / 10, stage: index,
      pressure: +previousPressure.toFixed(2), flow: +previousFlow.toFixed(2),
      temp: demoTemperature(profile, sourceTime, target), cupFlow, weight,
    });
  }
  const scale = weight > 0 && !isServiceProfile(profile) ? targetWeight / weight : 0;
  // Use the same mass samples for every interval, including the end of a pause.
  const end=samples.at(-1), finalWeight=scale>0?targetWeight:0;
  let prev=0;
  for(const sample of samples){
    sample.weight=sample===end?finalWeight:Math.min(finalWeight,sample.weight*scale);
    sample.cupFlow=(sample.weight-prev)*10;
    prev=sample.weight;
  }
  return samples;
}

function extractProfilesPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.profiles)) return payload.profiles;
  return null;
}

const profileTerms = new Map([
  ['default', '默认'], ['classic', '经典'], ['best overall', '综合推荐'],
  ['gentle and sweet', '柔和甜美'], ['gentle and sweet 2', '柔和甜美 2'],
  ['blooming espresso', '闷蒸浓缩'], ['turbo shot', '快速萃取'],
  ['traditional lever', '传统拉杆'], ['filter', '过滤咖啡'], ['espresso', '意式浓缩'],
  ['preinfusion', '预浸泡'], ['pre-infusion', '预浸泡'], ['bloom', '闷蒸'],
  ['hold', '保持'], ['decline', '降压'], ['extraction', '萃取'], ['finish', '收尾'],
  ['preinfusion temp boost', '预浸提温'], ['forced rise without limit', '无限制升压'],
  ['rise and hold', '升压保持'], ['preinfuse', '预浸泡'], ['fill', '注水填充'],
  ['prefill', '预填充'], ['blooming', '闷蒸'], ['infuse', '浸润'], ['infusion', '浸润'],
  ['pressurize', '加压'], ['ramp', '升压'], ['pour', '萃取注液'], ['extract', '主萃取'],
  ['flat', '恒定萃取'], ['pressure', '压力萃取'], ['flow', '流量萃取'],
]);

export const DEMO_PROFILES = defaults.map(normalizeLiveProfile);

const DEMO_PROFILES_STORAGE_KEY = 'cremaflow.demoProfiles.v1';
let demoProfileIdSeq = 0;

function getDemoProfileStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readStoredDemoProfileEntries({ strict = false } = {}) {
  const storage = getDemoProfileStorage();
  if (!storage) {
    if (strict) throw new Error('Local storage unavailable');
    return [];
  }
  let raw;
  try {
    raw = storage.getItem(DEMO_PROFILES_STORAGE_KEY);
  } catch (err) {
    if (strict) throw err;
    return [];
  }
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set();
  const valid = [];
  for (const item of parsed) {
    const id = typeof item?.id === 'string' ? item.id.trim() : '';
    const profile = item?.profile;
    if (!id || seen.has(id) || !profile || typeof profile !== 'object') continue;
    if (!normalizeLiveProfile({ id, profile })) continue;
    seen.add(id);
    valid.push({ id, profile });
  }
  return valid;
}

function writeStoredDemoProfileEntries(entries) {
  const storage = getDemoProfileStorage();
  if (!storage) throw new Error('Local storage unavailable');
  storage.setItem(DEMO_PROFILES_STORAGE_KEY, JSON.stringify(entries));
}

function buildDemoProfileId(existingIds, preferredId = null) {
  const preferred = preferredId != null ? String(preferredId).trim() : '';
  if (preferred && !existingIds.has(preferred)) return preferred;
  let id;
  do {
    demoProfileIdSeq += 1;
    const rand = Math.random().toString(36).slice(2, 6);
    id = `demo-custom-${Date.now()}-${demoProfileIdSeq}-${rand}`;
  } while (existingIds.has(id));
  return id;
}

function mergeDemoProfiles(baseProfiles = [], memoryEntries) {
  const stored = memoryEntries ?? readStoredDemoProfileEntries();
  const merged = [];
  const seen = new Set();
  for (const entry of stored) {
    const normalized = normalizeLiveProfile({ id: entry.id, profile: deepClone(entry.profile) });
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    merged.push(normalized);
  }
  for (const profile of baseProfiles) {
    if (!profile?.id || seen.has(profile.id)) continue;
    seen.add(profile.id);
    merged.push(profile);
  }
  return merged;
}

function profileText(record, field, fallback = '', titleKey = '') {
  const value = record?.[field];
  const text = candidate => typeof candidate === 'string' ? candidate.trim() : '';
  const translation = lang => text(value?.[lang]) || text(record?.[field + '_' + lang]) ||
    text(record?.translations?.[lang]?.[field]);
  const original = text(value);
  const english = translation('en') || original;
  const chinese = translation('zh') || text(value?.['zh-CN']) ||
    (field === 'title' && defaultTitles.get(english.toLowerCase())) ||
    (field === 'notes' && titleKey && defaultNotes.get(titleKey.toLowerCase())) ||
    profileTerms.get(english.toLowerCase()) || original || english;
  return { zh: chinese || fallback.zh || '', en: english || chinese || fallback.en || '' };
}

function matchProfile(profiles, profile) {
  if (!profile) return;
  const exact = profiles.find(item => item.id === profile.id);
  // A merged workflow can retain the previous ID after replacing the curve.
  // Never label the new stages with a different profile's name.
  if (exact && ![profile.title.en, profile.title.zh].some(name =>
    name && (name === exact.title.en || name === exact.title.zh))) return;
  if (exact || profile.hasProfileId) return exact;
  const matches = profiles.filter(item => item.title.en === profile.title.en);
  if (matches.length === 1) return matches[0];
}

function normalizeLiveProfile(entry) {
  const p = entry?.profile || entry;
  const title = profileText(p, 'title');
  if (!title.en || !Array.isArray(p?.steps) || !p.steps.length || p.steps.some(step => !step || typeof step !== 'object')) return null;
  const peakP = p.steps.reduce((m, s) => Math.max(m, Number(s.pressure) || 0), 6.0);
  const firstTemp = Number(p.steps[0]?.temperature) || 92.0;
  return {
    id: String(entry.id ?? p.id ?? title.en),
    hasProfileId: entry.id != null || p.id != null,
    source: 'decaid',
    raw: p,
    hasDose: Number(entry?.metadata?.thisCupContext?.targetDoseWeight) > 0,
    title,
    category: profileText(p, 'beverage_type', { zh: 'Decaid', en: 'Decaid' }),
    notes: profileText(p, 'notes', { zh: 'Decaid 本地方案', en: 'Decaid local profile' }, title.en),
    dose: Number(entry?.metadata?.thisCupContext?.targetDoseWeight) || 18.0,
    yield: Number(p.target_weight) > 0 ? Number(p.target_weight) : 36.0,
    temp: firstTemp,
    preinfusionEnd: Number(p.steps[0]?.seconds) || 6,
    peakPressure: peakP,
    steps: p.steps.map((s, idx) => ({
      name: profileText(s, 'name', { zh: `阶段 ${idx + 1}`, en: `Stage ${idx + 1}` }),
      duration: Math.max(0, Number(s.seconds) || 0),
      pump: s.pump,
      pressure: Number(s.pressure) || 0,
      flow: Number(s.flow) || 0,
    })),
  };
}

const fields = {
  dose: ['context', 'targetDoseWeight'],
  targetYield: ['context', 'targetYield'],
  steamTemp: ['steamSettings', 'targetTemperature'],
  steamDuration: ['steamSettings', 'duration'],
  steamFlow: ['steamSettings', 'flow'],
  hotWaterTemp: ['hotWaterData', 'targetTemperature'],
  hotWaterVolume: ['hotWaterData', 'volume'],
};
function matchesPatch(actual, expected) {
  if (Array.isArray(expected))
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((v, i) => matchesPatch(actual[i], v))
    );
  if (expected && typeof expected === 'object')
    return !!actual && Object.entries(expected).every(([k, v]) => matchesPatch(actual[k], v));
  return actual === expected;
}
export class DecaidBridge {
  constructor(onState, onNotice = null) {
    this.epoch = 0;
    this.runId = 0;
    this.historySeq = 0;
    this.shotSessionSeq = 0;
    this.activeShot = null;
    this.prevUnmatchedEndedAtMs = null;
    this.profilesSeq = 0;
    this.stopSeq = 0;
    this.pending = {};
    this.lastMachine = 0;
    this.lastScale = 0;
    this.lastStamp = 0;
    this.onState = onState;
    this.onNotice = onNotice;
    const loc = typeof window !== 'undefined' && window.location ? window.location : globalThis.location;
    this.baseUrl = `http://${loc?.hostname || '127.0.0.1'}:8080`;
    this.mode = 'demo'; // 'live' | 'demo'
    this.closed = true;
    this.sockets = new Map();
    this.reconnectTimers = new Set();
    this.simTimer = null;
    this.shotStartMs = null;
    this.steamStartMs = null;

    this.demoMemoryEntries = typeof window === 'undefined' && !getDemoProfileStorage() ? [] : null;
    const defaultProfiles = deepClone(DEMO_PROFILES);
    this.profiles = mergeDemoProfiles(defaultProfiles, this.demoMemoryEntries);
    const defaultProfile = defaultProfiles[0];
    const ghostSamples = generateReferenceCurve(defaultProfile);

    this.state = {
      revision: 0,
      profilesRevision: 0,
      mode: 'demo',
      connected: true,
      machineName: 'DE1PRO',
      machineState: 'idle',
      stageIndex: 0,
      stageName: { zh: '已就绪', en: 'READY' },
      waterLevel: 68.7,
      waterRefillLevel: 10,
      autoRefill: true,
      scaleConnected: true,
      scaleName: 'ACAIA LUNAR',
      scaleBattery: 94,
      scaleWeight: 0.0,
      ghcRequired: false,
      profileId: defaultProfile.id,
      profilesSource: 'demo',
      profilesLoading: false,
      profilesLoaded: false,
      profilesError: false,
      profilesCached: false,
      bean: {
        nameZh: '埃塞俄比亚 · 古吉花魁日晒',
        nameEn: 'Ethiopia Guji Natural',
        roastDays: 9,
        remainingG: 164,
      },
      dose: defaultProfile.dose,
      targetYield: defaultProfile.yield,
      targetTemp: defaultProfile.temp,
      steamTemp: 158,
      steamFlow: 2.4,
      steamDuration: 30,
      hotWaterTemp: 90,
      hotWaterVolume: 120,
      live: {
        elapsed: 0,
        pressure: 0,
        flow: 0,
        temp: defaultProfile.temp,
        weight: 0,
        cupFlow: 0,
        steamElapsed: 0,
        steamProgress: 0,
        purging: false,
        waterDispensed: 0,
        waterProgress: 0,
      },
      samples: [],
      ghostSamples,
      liveShotSync: null,
      history: [
        {
          id: 'shot-103',
          ...cfFixtureTime(0,8,42),
          profileId: defaultProfiles[0].id,
          profileTitle: defaultProfile.title,
          beanZh: '埃塞俄比亚 · 古吉花魁日晒',
          beanEn: 'Ethiopia Guji Natural',
          dose: 18.0,
          yield: 36.2,
          temp: 92.5,
          duration: 28.4,
          rating: 'like',
          acidity: 7,
          sweetness: 8,
          bitterness: 3,
          note: '白桃与茉莉香气清晰，尾韵干净甜感足。',
          samples: generateReferenceCurve(defaultProfile,28.4,92.5,36.2),
        },
        {
          id: 'shot-102',
          ...cfFixtureTime(1,14,15),
          profileId: defaultProfiles[1].id,
          profileTitle: defaultProfiles[1].title,
          beanZh: '巴拿马 · 波奎特水洗瑰夏',
          beanEn: 'Panama Boquete Washed Geisha',
          dose: 18.0,
          yield: 42.0,
          temp: 93.0,
          duration: 30.2,
          rating: 'like',
          acidity: 8,
          sweetness: 8,
          bitterness: 2,
          note: '柑橘酸质明亮，茶感丝滑。',
          samples: generateReferenceCurve(defaultProfiles[1], 30.2,93,42),
        },
        {
          id: 'shot-101',
          ...cfFixtureTime(1,9,5),
          profileId: defaultProfiles[2].id,
          profileTitle: defaultProfiles[2].title,
          beanZh: '哥伦比亚 · 粉红波旁拼配',
          beanEn: 'Colombia Pink Bourbon Blend',
          dose: 18.5,
          yield: 37.0,
          temp: 91.0,
          duration: 27.6,
          rating: 'ok',
          acidity: 4,
          sweetness: 7,
          bitterness: 5,
          note: '做拿铁很稳，黑巧坚果调性突出。',
          samples: generateReferenceCurve(defaultProfiles[2], 27.6,91,37),
        },
      ],
    };
    this.demoInitial = deepClone(this.state);
  }

  emit() {
    const s = this.state;
    // Freeze the last running frame. An idle frame can already contain zeroed readings.
    if (s.machineState !== 'idle') {
      s.stopped = null;
      if (this.stopFrame?.kind === s.machineState) this.captureStop();
    } else if (this.stopFrame && !s.stopStatus) {
      s.stopped = this.stopFrame;
      this.stopFrame = null;
    }
    this.onState?.(s);
  }

  captureStop() {
    const s = this.state;
    if (!['espresso', 'steam', 'hotwater'].includes(s.machineState)) return;
    this.stopFrame = {
      kind: s.machineState, live: { ...s.live }, stale: s.stale, scaleStale: s.scaleStale,
    };
  }

  notify(zh, en) {
    this.onNotice?.({ zh, en });
  }

  async init(preferDemo = false, reconnect = false) {
    if (this.probing) return;
    if (!preferDemo) {
      this.probing = true;
      this.emit();
      const liveOk = await this.probeDecaid();
      this.probing = false;
      if (liveOk) {
        this.mode = 'live';
        this.state.mode = 'live';
        this.state.connected = false;
        await this.loadLiveContext();

        this.emit();
        return;
      }
    }
    this.setDemoMode(true);
    if (reconnect) this.notify('无法连接 Decaid，已保留演示模式，可再次尝试', 'Decaid unavailable. Demo remains active. Try again.');
  }

  async probeDecaid() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/info`, { signal: controller.signal, cache: 'no-store' });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  get canSwitchDemo() {
    const s = this.state;
    const offline = this.mode === 'live' && s.noMachineAtStartup && !s.connected && s.machineState === 'unknown';
    // Switching only changes the local UI. It must never authorize a machine command.
    const passive = this.mode === 'live' && s.connected && !s.stale &&
      Date.now() - this.lastMachine < 3000 &&
      ['sleeping', 'heating', 'preheating'].includes(s.machineState);
    return !this.busy && !this.probing && !s.saving && (this.idle || !!offline || passive);
  }

  setDemoMode(enabled) {
    if (!this.canSwitchDemo) return;
    this.epoch++;
    this.historySeq++;
    this.activeShot = null;
    this.prevUnmatchedEndedAtMs = null;
    this.profilesSeq++;
    this.stopFrame = this.state.stopped = null;
    this.stopSeq++;
    this.currentProfile = null;
    if (enabled && this.mode === 'live') {
      this.state = deepClone(this.demoInitial);
      this.demoDevices = null;
    }
    this.stopSimulation();
    this.closeSockets();
    this.mode = enabled ? 'demo' : 'live';
    this.state.mode = this.mode;
    this.state.connected = enabled;
    if (!enabled) {
      this.mode = this.state.mode = 'demo';
      this.init(false, true);
      return;
    }
    this.profiles = mergeDemoProfiles(deepClone(DEMO_PROFILES), this.demoMemoryEntries);
    Object.assign(this.state, {
      profilesSource: 'demo',
      profilesLoading: false,
      profilesLoaded: false,
      profilesError: false,
      profilesCached: false,
    });
    this.state.machineState = 'idle';
    this.state.live.temp = this.state.targetTemp;
    this.emit();
  }

  async api(method, path, body, timeout = 10000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(`${this.baseUrl}/api/v1${path}`, {
        method,
        signal: controller.signal,
        cache: 'no-store',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  }

  get busy() {
    return this.writing || this.command || this.state.starting || this.state.stopStatus || this.timer;
  }
  get idle() {
    return (
      this.state.machineState === 'idle' &&
      (this.mode === 'demo' ||
        (this.state.connected && !this.state.stale && Date.now() - this.lastMachine < 3000))
    );
  }
  async requireIdle(epoch) {
    if (!this.idle || epoch !== this.epoch) throw Error('offline');
    const snap = await this.api('GET', '/machine/state', undefined, 2200);
    if (epoch !== this.epoch || !this.idle || snap?.state?.state !== 'idle') throw Error('not idle');
  }
  async loadLiveContext() {
    const s = this.state;
    Object.assign(s, {
      machineState: 'unknown',
      noMachineAtStartup: false,
      connected: false,
      stale: true,
      scaleConnected: false,
      scaleStale: true,
      ghcRequired: null,
      machineName: '—',
      waterLevel: null,
      waterRefillLevel: null,
      scaleName: '—',
      scaleBattery: null,
      history: [],
      liveShotSync: null,
      ghostSamples: [],
      samples: [],
      profileId: '',
      profilesSource: 'none',
      profilesLoading: false,
      profilesLoaded: false,
      profilesError: false,
      profilesCached: false,
      workflowReady: false,
      bean: { nameZh: '—', nameEn: '—', roastDays: '—', remainingG: '—' },
    });
    this.profiles = [];
    this.currentProfile = null;
    this.activeShot = null;
    this.prevUnmatchedEndedAtMs = null;
    Object.assign(s, {
      dose: 0,
      targetYield: 0,
      targetTemp: 0,
      steamTemp: 0,
      steamDuration: 0,
      steamFlow: 0,
      hotWaterTemp: 0,
      hotWaterVolume: 0,
    });
    Object.assign(s.live, {
      weight: 0,
      cupFlow: 0,
      waterDispensed: 0,
      waterProgress: 0,
      steamElapsed: 0,
      steamProgress: 0,
    });
    this.workflow = null;
    this.emit();
    this.connectWebSockets();
    const epoch = this.epoch;
    this.refreshProfiles();
    this.refreshHistory();
    const devices = await this.api('GET', '/devices', undefined, 3500).catch(() => null);
    if (this.mode !== 'live' || epoch !== this.epoch) return;
    const inventory = Array.isArray(devices) ? devices : devices?.devices;
    if (Array.isArray(inventory)) this.applyDevices(inventory);
    this.emit();
  }
  async refreshProfiles(manual = false) {
    const seq = ++this.profilesSeq;
    const mode = this.mode;
    this.state.profilesLoading = true;
    this.state.profilesRevision++;
    this.emit();
    try {
      const payload = await this.api('GET', '/profiles?visibility=visible', undefined, 3500);
      if (seq !== this.profilesSeq || mode !== this.mode) return false;
      const rawList = extractProfilesPayload(payload);
      if (!rawList) throw new Error('Invalid profiles payload');
      const normalized = rawList.map(normalizeLiveProfile).filter(Boolean);
      this.profiles = mode === 'demo' ? mergeDemoProfiles(normalized, this.demoMemoryEntries) : normalized;
      this.state.profilesSource = 'decaid';
      this.state.profilesLoaded = true;
      this.state.profilesError = false;
      this.state.profilesCached = false;
      if (mode === 'live' && this.workflow && this.state.workflowReady && !this.writing) {
        const match = matchProfile(this.profiles, this.currentProfile);
        if (match && this.currentProfile) {
          this.currentProfile = { ...this.currentProfile, id: match.id, title: match.title, notes: match.notes };
          this.state.profileId = match.id;
        }
      }
      return true;
    } catch {
      if (seq !== this.profilesSeq || mode !== this.mode) return false;
      this.state.profilesError = true;
      if (this.state.profilesSource === 'decaid' && this.profiles.length > 0) {
        if (mode === 'demo') this.profiles = mergeDemoProfiles(this.profiles, this.demoMemoryEntries);
        this.state.profilesCached = true;
      } else if (mode === 'demo') {
        this.profiles = mergeDemoProfiles(deepClone(DEMO_PROFILES), this.demoMemoryEntries);
        this.state.profilesSource = 'demo';
        this.state.profilesCached = false;
      } else {
        this.state.profilesSource = 'none';
        this.state.profilesCached = false;
      }
      if (manual) {
        this.notify(
          this.state.profilesCached ? '刷新失败，当前显示缓存方案' : '方案加载失败，请检查 Decaid 连接',
          this.state.profilesCached ? 'Refresh failed. Showing cached profiles.' : 'Failed to load profiles. Check Decaid.',
        );
      }
      return false;
    } finally {
      if (seq === this.profilesSeq && mode === this.mode) {
        this.state.profilesLoading = false;
        this.state.profilesRevision++;
        this.emit();
      }
    }
  }
  async syncMachine() {
    // History and recipe updates share the UI revision. Only a newer sync,
    // a recipe edit, or a machine change should invalidate this read.
    const epoch = this.epoch;
    const request = {};
    this.machineRead = this.workflowRead = request;
    const [info, wf, water] = await Promise.all(
      ['/machine/info', '/workflow', '/machine/waterLevels'].map((path) =>
        this.api('GET', path, undefined, 4000).catch(() => null),
      ),
    );
    if (this.mode !== 'live' || epoch !== this.epoch || this.machineRead !== request) return;
    const s = this.state;
    if (!info) s.ghcRequired = null;
    if (info) {
      s.machineName = String(info.model || '—');
      s.ghcRequired = typeof info.GHC === 'boolean' ? info.GHC : null;
      s.autoRefill = info.extra?.refillKit === true;
    }
    if (Number.isFinite(water?.currentLevel)) s.waterLevel = water.currentLevel;
    if (Number.isFinite(water?.refillLevel)) s.waterRefillLevel = water.refillLevel;
    if (wf && !this.writing && !this.timer && this.workflowRead === request) this.applyWorkflow(wf);
    this.emit();
  }
  applyWorkflow(wf) {
    this.workflowRead = null;
    const profile = normalizeLiveProfile(wf.profile);
    const s = this.state;
    if (!profile) {
      s.workflowReady = false;
      return;
    }
    this.workflow = wf;
    const match = matchProfile(this.profiles, profile);
    this.currentProfile = match ? { ...profile, id: match.id, title: match.title, notes: match.notes } : profile;
    s.profileId = this.currentProfile.id;
    s.bean.nameZh = s.bean.nameEn = String(wf.context?.coffeeName || '—');
    s.targetTemp = Number.isFinite(wf.profile.steps[0].temperature) ? wf.profile.steps[0].temperature : 0;
    for (const [key, [section, field]] of Object.entries(fields)) {
      const v = wf[section]?.[field];
      s[key] = Number.isFinite(v) ? v : 0;
    }
    s.workflowReady = true;
    s.revision++;
  }
  applyDevices(devices, confirmed = true) {
    const s = this.state;
    const machine = devices.find((d) => d.type === 'machine' && d.state === 'connected');
    // Remembered and discovered machines do not imply a live connection.
    if (machine) this.seenMachine = true;
    s.noMachineAtStartup = confirmed && !this.seenMachine && devices.every(d =>
      d.type !== 'machine' || ['disconnected', 'discovered'].includes(d.state));
    const id = machine?.id ?? (machine ? 'machine' : null);
    if (id !== this.machineId || !!machine !== s.connected) {
      this.epoch++;
      this.machineId = id;
      this.currentProfile = null;
      this.activeShot = null;
      this.prevUnmatchedEndedAtMs = null;
      s.liveShotSync = null;
      this.state.saving = false;
      this.runId++;
      s.connected = !!machine;
      s.stale = true;
      this.lastMachine = 0;
      this.lastStamp = 0;
      this.waterStamp = null;
      s.ghcRequired = null;
      s.workflowReady = false;
      s.waterLevel = null;
      s.waterRefillLevel = null;
      this.workflow = null;
      this.pending = {};
      clearTimeout(this.timer);
      this.timer = null;
      if (machine) this.syncMachine();
    }
    const scale = devices.find(
      (d) => d.type === 'scale' && d.state === 'connected' && d.connectionRole !== 'auxiliary',
    );
    if (!scale || this.scaleId !== scale.id) {
      this.lastScale = 0;
      s.scaleStale = true;
      s.scaleBattery = null;
      s.live.cupFlow = 0;
    }
    this.scaleId = scale?.id;
    s.scaleConnected = !!scale;
    s.scaleName = String(scale?.name || '—');
  }
  watch() {
    const s = this.state,
      now = Date.now();
    if (!this.lastScale || now - this.lastScale > 2500) {
      s.scaleStale = true;
      s.live.cupFlow = 0;
    }
    if (!this.lastMachine || now - this.lastMachine > 3000) s.stale = true;
    if (s.starting && now - this.startAt > 5000) s.starting = 'uncertain';
    if (s.stopStatus === 'pending' && now - this.stopAt > 4000) s.stopStatus = 'failed';
    this.emit();
  }
  machineFrame(data) {
    const st = data?.state?.state?.toLowerCase?.();
    if (!st || !this.state.connected) return;
    const stamp = Date.parse(data.timestamp);
    if (Number.isFinite(stamp) && stamp <= this.lastStamp) return;
    if (Number.isFinite(stamp)) this.lastStamp = stamp;
    this.lastMachine = Date.now();
    const s = this.state,
      prev = s.machineState,
      l = s.live;
    s.stale = false;
    s.machineState = st;
    if (st !== 'idle') s.starting = null;
    if (st === 'idle' && s.stopStatus && (this.stopAccepted || s.stopStatus === 'failed')) {
      s.stopStatus = null;
      s.starting = null;
      this.stopAccepted = false;
    }
    if (st !== 'idle' && prev === 'idle') {
      this.runId++;
      // A debounced change must not run after a short operation ends.
      clearTimeout(this.timer);
      this.timer = null;
      this.pending = {};
      s.saving = Boolean(this.writing);
    }
    l.pressure = Number.isFinite(data.pressure) ? data.pressure : NaN;
    l.flow = Number.isFinite(data.flow) ? data.flow : NaN;
    l.temp = Number.isFinite(data.groupTemperature)
      ? data.groupTemperature
      : Number.isFinite(data.mixTemperature)
        ? data.mixTemperature
        : NaN;
    const sub = data?.state?.substate?.toLowerCase?.() || '';
    const isPrepSub = ['preparingforshot', 'heating', 'stabilising', 'stabilizing', 'finalheating', 'idle'].includes(sub);
    s.machineSubstate = sub;
    const ms = Number.isFinite(stamp) ? stamp : Date.now();
    if (st === 'espresso') {
      if (prev !== st) {
        s.samples = [];
        this.shotStartMs = null;
        l.elapsed = 0;
        this.historySeq++;
        if (this.activeShot && this.activeShot.status !== 'matched' && Number.isFinite(this.activeShot.endedAtMs)) {
          this.prevUnmatchedEndedAtMs = this.activeShot.endedAtMs;
        }
        const beforeIds = new Set(s.history.map((item) => item.id).filter(Boolean));
        const beforeTopId = s.history[0]?.id ?? null;
        const beforeTopTs = Number.isFinite(s.history[0]?.timestampMs) ? s.history[0].timestampMs : null;
        this.beforeShot = beforeTopId;
        this.activeShot = {
          sessionId: ++this.shotSessionSeq,
          startedAtMs: ms,
          startedWallMs: Date.now(),
          beforeIds,
          beforeTopId,
          beforeTopTs,
          prevUnmatchedEndedAtMs: this.prevUnmatchedEndedAtMs,
          endedAtMs: null,
          status: 'running',
          matchedShotId: null,
          matchedShot: null,
        };
        s.liveShotSync = {
          sessionId: this.activeShot.sessionId,
          status: 'running',
          shotId: null,
          shot: null,
          detailLoaded: false,
        };
        this.beanRun = prev === 'idle' && this.selectedBatch?.() ? {
          batchId:this.selectedBatch(), dose:s.dose, profile:this.getActiveProfile(),
          started:ms, stopped:false,
        } : null;
      }
      if (isPrepSub && this.shotStartMs === null) {
        s.stageIndex = 0;
        s.stageName = { zh: '冲煮头预热准备中', en: 'Preparing for shot' };
        l.elapsed = 0;
      } else {
        if (this.shotStartMs === null) this.shotStartMs = ms;
        s.stageIndex = Number.isInteger(data.profileFrame) ? data.profileFrame + 1 : 1;
        s.stageName = this.currentProfile?.steps[s.stageIndex - 1]?.name || { zh: '—', en: '—' };
        l.elapsed = Math.max(0, (ms - this.shotStartMs) / 1000);
        s.samples.push({
          t: l.elapsed,
          stage: Number.isInteger(data.profileFrame) ? data.profileFrame : undefined,
          pressure: l.pressure,
          flow: l.flow,
          temp: l.temp,
          cupFlow: s.scaleStale ? NaN : l.cupFlow,
          weight: s.scaleStale ? NaN : l.weight,
        });
      }
    } else if (st === 'steam') {
      if (prev !== st) this.steamStartMs = ms;
      l.steamElapsed = Math.max(0, (ms - this.steamStartMs) / 1000);
      l.steamProgress = Math.min(100, Math.floor((100 * l.steamElapsed) / Math.max(1, s.steamDuration)));
    } else if (st === 'hotwater') {
      if (prev !== st) {
        this.waterStamp = null;
        this.waterMl = 0;
        l.waterUnknown = false;
      }
      if (!Number.isFinite(stamp) || !Number.isFinite(l.flow)) l.waterUnknown = true;
      if (this.waterStamp != null) {
        const dt = (stamp - this.waterStamp) / 1000;
        if (dt > 0 && dt <= 1) this.waterMl += Math.max(0, l.flow) * dt;
        else l.waterUnknown = true;
      }
      this.waterStamp = stamp;
      l.waterDispensed = Math.round(this.waterMl);
      l.waterProgress = Math.min(100, Math.floor((100 * this.waterMl) / Math.max(1, s.hotWaterVolume)));
    }
    if (prev === 'espresso' && st !== 'espresso') {
      const shotCtx = this.activeShot;
      if (shotCtx && shotCtx.status === 'running') {
        shotCtx.endedAtMs = ms;
        shotCtx.status = 'syncing';
        s.liveShotSync = {
          sessionId: shotCtx.sessionId,
          status: 'syncing',
          shotId: null,
          shot: null,
          detailLoaded: false,
        };
      }
      this.refreshHistory(true, shotCtx);
    }
    this.emit();
  }
  matchLiveShot(list, shotCtx) {
    if (!Array.isArray(list) || !list.length || !shotCtx) return null;
    const timeFloor = shotCtx.startedAtMs - 2000;
    const timeCeiling = (shotCtx.endedAtMs ?? Date.now()) + 2000;
    for (const shot of list) {
      if (!shot?.id || shot.id === 'undefined' || shot.id === 'null') continue;
      if (shotCtx.beforeIds?.has(shot.id) || shot.id === shotCtx.beforeTopId) continue;
      if (!Number.isFinite(shot.timestampMs)) continue;
      if (shot.timestampMs < timeFloor || shot.timestampMs > timeCeiling) continue;
      if (Number.isFinite(shotCtx.prevUnmatchedEndedAtMs) && shot.timestampMs <= shotCtx.prevUnmatchedEndedAtMs) continue;
      if (Number.isFinite(shotCtx.beforeTopTs) && shot.timestampMs <= shotCtx.beforeTopTs) continue;
      return shot;
    }
    return null;
  }
  async refreshHistory(after = false, shotCtx = null) {
    const run = after ? this.beanRun : null;
    if (after) this.beanRun = null;
    const seq = ++this.historySeq;
    const delays = after ? [250, 350, 500, 900, 1500] : [0];
    try {
      for (const wait of delays) {
        if (wait) await new Promise((r) => setTimeout(r, wait));
        if (this.mode !== 'live' || seq !== this.historySeq) return;
        const result = await this.api('GET', '/shots?limit=20&offset=0&orderBy=timestamp&order=desc');
        if (this.mode !== 'live' || seq !== this.historySeq) return;
        const list = (result.items || result).map((row) => this.shot(row));
        if (after) {
          const matched = shotCtx
            ? this.matchLiveShot(list, shotCtx)
            : list.length && list[0].id !== this.beforeShot
              ? list[0]
              : null;
          if (!matched) continue;
          for (const shot of list) this.restoreBean?.(shot);
          this.state.history = list;
          if (shotCtx) {
            shotCtx.status = 'matched';
            shotCtx.matchedShotId = matched.id;
            shotCtx.matchedShot = matched;
            this.prevUnmatchedEndedAtMs = null;
            this.state.liveShotSync = {
              sessionId: shotCtx.sessionId,
              status: 'matched',
              shotId: matched.id,
              shot: matched,
              detailLoaded: false,
            };
          }
          this.state.revision++;
          this.emit();
          await this.loadShot(matched.id, run, shotCtx);
          return;
        }
        for (const shot of list) this.restoreBean?.(shot);
        this.state.history = list;
        this.state.revision++;
        this.emit();
        if (list[0]) await this.loadShot(list[0].id, run);
        return;
      }
      if (after && shotCtx && this.mode === 'live' && seq === this.historySeq && shotCtx.status === 'syncing') {
        shotCtx.status = 'unconfirmed';
        this.state.liveShotSync = {
          sessionId: shotCtx.sessionId,
          status: 'unconfirmed',
          shotId: null,
          shot: null,
          detailLoaded: false,
        };
        this.state.revision++;
        this.emit();
      }
    } catch {
      if (after && shotCtx && this.mode === 'live' && seq === this.historySeq && shotCtx.status === 'syncing') {
        shotCtx.status = 'unconfirmed';
        this.state.liveShotSync = {
          sessionId: shotCtx.sessionId,
          status: 'unconfirmed',
          shotId: null,
          shot: null,
          detailLoaded: false,
        };
        this.state.revision++;
        this.emit();
      }
      this.notify('历史记录读取失败', 'History unavailable');
    }
  }
  shot(row) {
    const wf = row.workflow || {},
      a = row.annotations || {},
      meta = a.extras || {};
    const title = profileText(wf.profile, 'title', { zh: '—', en: '—' }),
      bean = String(wf.context?.coffeeName || '—');
    const match = matchProfile(this.profiles, { id: String(wf.profile?.id ?? title.en), hasProfileId: wf.profile?.id != null, title });
    const data = row.measurements || [],
      first = Date.parse(data[0]?.machine?.timestamp);
    const samples = data
      .map(({ machine: m = {}, scale: q }) => ({
        t: (Date.parse(m.timestamp) - first) / 1000,
        stage: Number.isInteger(m.profileFrame) ? m.profileFrame : undefined,
        pressure: Number(m.pressure),
        flow: Number(m.flow),
        temp: Number(m.groupTemperature ?? m.mixTemperature),
        weight: Number(q?.weight),
        cupFlow: Number(q?.weightFlow),
      }))
      .filter((p) => Number.isFinite(p.t));
    return {
      id: String(row.id),
      timestamp: new Date(row.timestamp).toLocaleString(),
      timestampMs: parseTimestampMs(row.timestamp),
      profileTitle: match?.title || title,
      profileId: match?.id,
      beanZh: bean,
      beanEn: bean,
      requestedYield: Number(wf.context?.targetYield)>0 ? Number(wf.context.targetYield) : undefined,
      dose: Number(a.actualDoseWeight ?? wf.context?.targetDoseWeight) || 0,
      yield: Number(a.actualYield ?? lastItem(samples)?.weight) || 0,
      duration: samples.length ? +lastItem(samples).t.toFixed(1) : '—',
      temp: Number(wf.profile?.steps?.[0]?.temperature) || 0,
      rating: meta.cremaRating,
      acidity: Number(meta.cremaAcidity) || 5,
      sweetness: Number(meta.cremaSweetness) || 5,
      bitterness: Number(meta.cremaBitterness) || 5,
      note: String(a.espressoNotes || ''),
      uploadedToDecent: Boolean(meta.uploaded_to_decent),
      samples,
    };
  }
  async loadShot(id, run = null, shotCtx = null) {
    if (this.mode !== 'live' || !id) return;
    const seq = this.historySeq;
    try {
      const row = await this.api('GET', '/shots/' + encodeURIComponent(id));
      if (this.mode !== 'live' || seq !== this.historySeq || String(row.id) !== id) return;
      const shot = this.shot(row);
      this.restoreBean?.(shot);
      if (run && Date.parse(row.timestamp) >= run.started - 2000) {
        run.stopped ||= !!(row.interrupted || row.annotations?.interrupted);
        this.recordBean?.(shot, run);
      }
      this.state.history = this.state.history.map((s) => (s.id === id ? shot : s));
      if (shotCtx && this.state.liveShotSync?.sessionId === shotCtx.sessionId && this.state.liveShotSync?.shotId === id) {
        shotCtx.matchedShot = shot;
        this.state.liveShotSync = { ...this.state.liveShotSync, shot, detailLoaded: true };
      }
      this.state.revision++;
      this.emit();
    } catch {
      this.notify('记录详情不可用', 'Shot unavailable');
    }
  }
  connectWebSockets() {
    this.closeSockets();
    this.closed = false;
    this.monitor = setInterval(() => this.watch(), 500);
    const wsBase = this.baseUrl.replace(/^http/, 'ws');

    const attach = (path, onMsg) => {
      if (this.closed) return;
      try {
        const ws = new WebSocket(`${wsBase}/ws/v1${path}`);
        this.sockets.set(path, ws);
        ws.onmessage = (ev) => {
          if (this.closed || this.sockets.get(path) !== ws) return;
          try {
            onMsg(JSON.parse(ev.data));
          } catch {}
        };
        ws.onclose = () => {
          if (this.closed || this.sockets.get(path) !== ws) return;
          this.sockets.delete(path);
          if (path === '/devices') this.applyDevices([], false);
          if (path === '/machine/snapshot') {
            this.state.stale = true;
            this.lastMachine = 0;
          }
          if (path === '/scale/snapshot') {
            this.state.scaleStale = true;
            this.lastScale = 0;
            this.state.live.cupFlow = 0;
          }
          this.emit();
          const timer = setTimeout(() => {
            this.reconnectTimers.delete(timer);
            attach(path, onMsg);
          }, 2000);
          this.reconnectTimers.add(timer);
        };
      } catch {}
    };

    attach('/machine/snapshot', (data) => this.machineFrame(data));
    attach('/scale/snapshot', (data) => {
      const s = this.state;
      if (data.status) {
        s.scaleConnected = data.status === 'connected';
        s.scaleStale = true;
        this.lastScale = 0;
        s.live.cupFlow = 0;
      } else if (s.scaleConnected && Number.isFinite(data.weight)) {
        this.lastScale = Date.now();
        s.scaleStale = false;
        s.scaleWeight = +data.weight.toFixed(1);
        s.live.weight = Math.max(0, s.scaleWeight);
        s.live.cupFlow = Number.isFinite(data.weightFlow) ? Math.max(0, data.weightFlow) : NaN;
        s.scaleBattery = Number.isFinite(data.battery) ? data.battery : null;
      }
      this.emit();
    });
    attach('/machine/waterLevels', (data) => {
      if (this.state.connected && Number.isFinite(data.currentLevel)) {
        this.state.waterLevel = data.currentLevel;
        if (Number.isFinite(data.refillLevel)) this.state.waterRefillLevel = data.refillLevel;
        this.emit();
      }
    });
    attach('/devices', (data) => {
      const devices = Array.isArray(data) ? data : data.devices;
      if (Array.isArray(devices)) {
        this.applyDevices(devices);
        this.emit();
      }
    });
  }
  closeSockets() {
    clearInterval(this.monitor);
    this.closed = true;
    for (const timer of this.reconnectTimers) clearTimeout(timer);
    this.reconnectTimers.clear();
    for (const ws of this.sockets.values()) {
      ws.onclose = null;
      try {
        ws.close();
      } catch {}
    }
    this.sockets.clear();
  }

  getActiveProfile() {
    if (this.mode === 'live') {
      return (
        this.currentProfile || {
          title: { zh: '同步中', en: 'Syncing' },
          notes: '',
          steps: [],
          preinfusionEnd: 0,
        }
      );
    }
    return (
      this.profiles.find((p) => p.id === this.state.profileId) ||
      (this.currentProfile?.id === this.state.profileId ? this.currentProfile : null) ||
      DEMO_PROFILES.find((p) => p.id === this.state.profileId) ||
      this.profiles[0] ||
      DEMO_PROFILES[0]
    );
  }
  desired(key) {
    return this.pending[key] ?? this.inflight?.[key] ?? this.state[key];
  }
  selectProfile(id) {
    const p = this.profiles.find((item) => item.id === id);
    if (!p || !this.idle) return false;
    if (this.mode === 'live') {
      if (!p.raw || p.source !== 'decaid') return false;
      const settings = { profile: p };
      if (p.hasDose) settings.dose = p.dose;
      if (Number(p.raw.target_weight) > 0) settings.targetYield = p.yield;
      return this.queue(settings, true);
    }
    const seconds = p.steps.reduce((t, step) => t + Math.max(0, step.duration), 0);
    if (!validDemoDuration(seconds)) return false;
    const ghostSamples = generateReferenceCurve(p);
    this.currentProfile = p;
    Object.assign(this.state, {
      profileId: id,
      dose: p.dose,
      targetYield: p.yield,
      targetTemp: p.temp,
      ghostSamples,
    });
    this.state.live.temp = p.temp;
    this.emit();
    return true;
  }
  updateParam(key, value) {
    if (!this.idle || !Number.isFinite(value) || (!hasOwn(fields, key) && key !== 'targetTemp'))
      return false;
    if (this.mode === 'live') return this.queue({ [key]: value });
    this.state[key] = value;
    if (key === 'targetTemp') this.state.live.temp = value;
    if (key === 'targetTemp' || key === 'targetYield') {
      this.state.ghostSamples = generateReferenceCurve(this.getActiveProfile(), undefined, this.state.targetTemp, this.state.targetYield);
    }
    this.emit();
    return true;
  }
  queue(values, replace = false) {
    if (!this.idle || !this.state.workflowReady || this.command || this.state.stopStatus || this.state.starting)
      return false;
    this.workflowRead = null;
    this.pending = { ...(replace ? {} : this.pending), ...values };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.commit();
    }, 220);
    this.state.saving = true;
    this.emit();
    return true;
  }
  async commit() {
    if (this.writing || !Object.keys(this.pending).length) return;
    const epoch = this.epoch,
      run = this.runId,
      job = this.pending;
    this.pending = {};
    this.inflight = job;
    this.workflowRead = null;
    this.writing = true;

    try {
      const current = await this.api('GET', '/workflow');
      if (!job.profile && !matchesPatch(current.profile, this.workflow?.profile)) throw Error('changed');
      const patch = {};
      for (const [key, [section, name]] of Object.entries(fields)) {
        if (job[key] !== undefined && job[key] !== current[section]?.[name]) {
          (patch[section] ??= {})[name] = job[key];
        }
      }
      if (job.profile) {
        if (!job.profile.raw || job.profile.source !== 'decaid') throw Error('invalid profile');
        patch.profile = deepClone(job.profile.raw);
      }
      if (job.targetTemp !== undefined) {
        const p = patch.profile ?? deepClone(current.profile);

        const delta = job.targetTemp - p.steps[0].temperature;
        for (const step of p.steps) {
          if (!Number.isFinite(step.temperature)) throw Error('missing temperature');
          step.temperature = +(step.temperature + delta).toFixed(2);
          if (step.temperature < 0 || step.temperature > 100) throw Error('range');
        }
        patch.profile = p;
      }
      await this.requireIdle(epoch);
      if (run !== this.runId || this.state.stopStatus) throw Error('interrupted');
      if (Object.keys(patch).length) {
        await this.api('PUT', '/workflow', patch, 36000);
      }
      const wf = await this.api('GET', '/workflow');
      if (epoch !== this.epoch || run !== this.runId) throw Error('interrupted');
      if (!matchesPatch(wf, patch)) throw Error('unconfirmed');
      this.applyWorkflow(wf);
    } catch {
      this.pending = {};
      clearTimeout(this.timer);
      this.timer = null;
      if (epoch === this.epoch) {
        this.state.workflowReady = false;
        this.notify('未确认配方，请重新同步并核对机器设置', 'Settings unconfirmed. Resync and check machine.');
      }
    } finally {
      this.inflight = null;
      this.workflowRead = null;
      this.writing = false;
      this.state.saving = !!Object.keys(this.pending).length;
      this.state.revision++;
      this.emit();
      if (!this.timer && this.state.saving) this.commit();
    }
  }
  async tareScale() {
    if (!this.idle || this.busy || !this.state.scaleConnected) return false;
    if (this.mode === 'live') {
      this.command = true;
      try {
        await this.requireIdle(this.epoch);
        await this.api('PUT', '/scale/tare');
      } catch {
        this.notify('去皮失败', 'Tare failed');
        return false;
      } finally {
        this.command = false;
      }
    } else this.state.scaleWeight = this.state.live.weight = 0;
    this.emit();
    return true;
  }
  ghcGuide(target) {
    const guides = {
      espresso: ['请按冲煮头（GHC）萃取键启动萃取', 'Press the Espresso button on the group head (GHC) to start.'],
      steam: ['请按冲煮头（GHC）蒸汽键启动蒸汽', 'Press the Steam button on the group head (GHC) to start.'],
      hotWater: ['请按冲煮头（GHC）热水键启动热水', 'Press the Hot Water button on the group head (GHC) to start.'],
      flush: ['请按冲煮头（GHC）冲洗键启动冲洗', 'Press the Flush button on the group head (GHC) to start.'],
    };
    return guides[target] || ['请使用冲煮头（GHC）实体按键启动', 'Use the physical group head (GHC) controls to start.'];
  }
  async triggerLiveState(target) {
    const s = this.state;
    if (!this.idle || this.busy) return false;
    if (s.ghcRequired === null) {
      this.notify('未读到 GHC 状态，请重新同步后再操作', 'GHC status unavailable. Resync before starting.');
      return false;
    }
    if (s.ghcRequired === true) {
      this.notify(...this.ghcGuide(target));
      return false;
    }
    if (!s.workflowReady) {
      this.notify('配方未确认，请重新同步并核对机器设置', 'Workflow not ready. Resync and check machine.');
      return false;
    }
    const epoch = this.epoch,
      run = this.runId;
    this.command = true;
    this.emit();
    try {
      const info = await this.api('GET', '/machine/info', undefined, 2500);
      if (epoch !== this.epoch || run !== this.runId || !this.idle || s.stopStatus) throw Error('interrupted');
      if (info?.GHC === true) {
        s.ghcRequired = true;
        this.notify(...this.ghcGuide(target));
        return false;
      }
      if (info?.GHC !== false) {
        s.ghcRequired = null;
        this.notify('未读到 GHC 状态，请重新同步后再操作', 'GHC status unavailable. Resync before starting.');
        return false;
      }
      const wf = await this.api('GET', '/workflow');
      if (!matchesPatch(wf, this.workflow)) {
        this.applyWorkflow(wf);
        throw Error('changed');
      }
      await this.requireIdle(epoch);
      if (this.runId !== run || s.stopStatus) throw Error('interrupted');
      s.starting = target;
      this.startAt = Date.now();
      this.emit();
      await this.api('PUT', '/machine/state/' + target, undefined, 3500);
      return true;
    } catch {
      if (s.starting) s.starting = 'uncertain';
      this.notify('启动未确认，请核对机器状态', 'Start not confirmed. Check machine.');
      return false;
    } finally {
      this.command = false;
      this.emit();
    }
  }
  async requestStop() {
    const s = this.state;
    if (s.stopStatus === 'pending') return;
    const ticket = ++this.stopSeq;
    this.runId++;
    clearTimeout(this.timer);
    this.timer = null;
    this.pending = {};
    s.saving = Boolean(this.writing);
    this.stopAt = Date.now();
    this.stopAccepted = false;
    if (this.beanRun) this.beanRun.stopped = true;
    s.stopStatus = 'pending';
    this.emit();
    try {
      await this.api('PUT', '/machine/state/idle', undefined, 2500);
      if (ticket !== this.stopSeq) return;
      this.stopAccepted = true;
      const seen = this.lastMachine;
      const check = await this.api('GET', '/machine/state', undefined, 1500);
      if (ticket !== this.stopSeq || !s.stopStatus) return;
      if (
        s.connected &&
        check?.state?.state === 'idle' &&
        seen === this.lastMachine &&
        (!Number.isFinite(Date.parse(check.timestamp)) || Date.parse(check.timestamp) >= this.lastStamp)
      ) {
        if (s.machineState === 'espresso') {
          const shotCtx = this.activeShot;
          if (shotCtx && shotCtx.status === 'running') {
            shotCtx.endedAtMs = Date.now();
            shotCtx.status = 'syncing';
            s.liveShotSync = {
              sessionId: shotCtx.sessionId,
              status: 'syncing',
              shotId: null,
              shot: null,
              detailLoaded: false,
            };
          }
          this.refreshHistory(true, shotCtx);
        }
        s.stopStatus = null;
        s.starting = null;
        s.machineState = 'idle';
        this.stopAccepted = false;
      }
    } catch {
      if (ticket === this.stopSeq && s.stopStatus) s.stopStatus = 'failed';
    }
    this.emit();
  }
  async scanDevices() {
    if (this.mode === 'live') {
      await this.api('GET', '/devices/scan?connect=false', undefined, 20000).catch(() => {});
      const devices = await this.api('GET', '/devices').catch(() => null);
      if (Array.isArray(devices)) this.applyDevices(devices);
      this.emit();
    }
  }

  async startEspresso() {
    if (this.probing || !this.idle || this.busy) return false;
    if (this.mode === 'live') {
      await this.triggerLiveState('espresso');
      return;
    }
    this.stopSimulation();
    const profile = this.getActiveProfile();
    this.state.machineState = 'espresso';
    this.state.scaleWeight = 0;
    this.state.samples = [];
    this.state.live = {
      elapsed: 0,
      pressure: 0,
      flow: 0,
      temp: this.state.targetTemp,
      weight: 0,
      cupFlow: 0,
      steamElapsed: 0,
      steamProgress: 0,
      purging: false,
    };
    this.state.stageIndex = 1;
    this.state.stageName = profile.steps[0]?.name || { zh: '预浸泡', en: 'Preinfusion' };
    this.emit();

    const curve = generateReferenceCurve(profile, undefined, this.state.targetTemp, this.state.targetYield);
    this.state.samples.push(curve[0]);
    let tick = 0;
    this.simTimer = setInterval(() => {
      const sample = curve[++tick];
      this.state.stageIndex = sample.stage + 1;
      this.state.stageName = profile.steps[sample.stage].name;
      Object.assign(this.state.live, sample, { elapsed: sample.t });
      this.state.scaleWeight = sample.weight;
      this.state.samples.push(sample);
      if (tick === curve.length - 1) {
        this.finishDemoShot();
        return;
      }
      this.emit();
    }, 100);
  }

  finishDemoShot(interrupted = false) {
    this.stopSimulation();
    const profile = this.getActiveProfile();
    const live = this.state.live;
    if (interrupted && lastItem(this.state.samples)?.t !== live.elapsed) {
      const { elapsed, stage, pressure, flow, temp, cupFlow, weight } = live;
      this.state.samples.push({ t: elapsed, stage, pressure, flow, temp, cupFlow, weight });
    }
    if(isServiceProfile(profile)){
      Object.assign(this.state.live,{cupFlow:0,pressure:0,flow:0,weight:0});
      Object.assign(this.state,{machineState:'idle',stageIndex:0,scaleWeight:0});
      this.emit();
      return;
    }
    const finished = {
      id: `shot-${Date.now()}`,
      interrupted,
      timestamp: '刚刚',
      profileId: profile.id,
      profileTitle: profile.title,
      beanZh: this.state.bean.nameZh,
      beanEn: this.state.bean.nameEn,
      dose: this.state.dose,
      yield: +this.state.live.weight.toFixed(1),
      temp: this.state.targetTemp,
      duration: this.state.live.elapsed,
      rating: 'like',
      acidity: 6,
      sweetness: 8,
      bitterness: 3,
      note: '',
      samples: deepClone(this.state.samples),
    };
    this.state.history.unshift(finished);
    this.state.live.cupFlow = 0;
    this.state.live.pressure = 0;
    this.state.live.flow = 0;
    if (!interrupted) this.state.ghostSamples = deepClone(this.state.samples);
    finished.requestedYield = this.state.targetYield;
    finished.simulatedGoal = cfSimulatedGoal(profile, this.state.targetYield);
    this.onDose?.(finished,profile);
    this.state.machineState = 'idle';
    this.state.stageIndex = 0;
    this.state.stageName = { zh: '出杯完成', en: 'COMPLETE' };
    this.emit();
  }

  async startSteam() {
    if (this.probing || !this.idle || this.busy) return false;
    if (this.mode === 'live') {
      await this.triggerLiveState('steam');
      return;
    }
    this.stopSimulation();
    this.state.machineState = 'steam';
    this.state.live.steamElapsed = 0;
    this.state.live.steamProgress = 0;
    this.state.live.purging = false;
    this.emit();

    const dt = 0.1;
    this.simTimer = setInterval(() => {
      const next = Number((this.state.live.steamElapsed + dt).toFixed(1));
      const pct = Math.min(100, Math.floor((next / this.state.steamDuration) * 100));
      this.state.live.steamElapsed = next;
      this.state.live.steamProgress = pct;
      if (next >= this.state.steamDuration) {
        this.stopMachine(false);
        return;
      }
      this.emit();
    }, 100);
  }

  async startFlush(confirmFlush = null, seconds = 3) {
    if (![3, 5, 7].includes(seconds)) return false;
    if (this.probing || !this.idle || this.busy) return false;
    if (this.mode !== 'live') {
      this.notify(`冲煮头短冲洗 ${seconds} 秒…`, `Group head flush ${seconds}s…`);
      this.state.machineState = 'flush';
      this.emit();
      let ticks = 0;
      this.simTimer = setInterval(() => {
        if (++ticks >= seconds * 10) this.stopMachine(false);
      }, 100);
      return true;
    }
    const s = this.state;
    if (s.ghcRequired === null) {
      this.notify('未读到 GHC 状态，请重新同步后再操作', 'GHC status unavailable. Resync before starting.');
      return false;
    }
    const epoch = this.epoch,
      run = this.runId;
    this.command = true;
    this.emit();
    try {
      const info = await this.api('GET', '/machine/info', undefined, 2500);
      if (epoch !== this.epoch || run !== this.runId || !this.idle || s.stopStatus) throw Error('interrupted');
      if (typeof info?.GHC !== 'boolean') {
        s.ghcRequired = null;
        this.notify('未读到 GHC 状态，请重新同步后再操作', 'GHC status unavailable. Resync before starting.');
        return false;
      }
      s.ghcRequired = info.GHC;
      const settings = await this.api('GET', '/machine/settings', undefined, 3500);
      if (epoch !== this.epoch || run !== this.runId || !this.idle || s.stopStatus) throw Error('interrupted');
      const currentTimeout = settings?.flushTimeout;
      if (!Number.isFinite(currentTimeout)) throw Error('invalid settings');
      if (currentTimeout !== seconds) {
        const ok = typeof confirmFlush === 'function' ? await confirmFlush(currentTimeout, seconds) : false;
        if (!ok) return false;
        if (epoch !== this.epoch || run !== this.runId || !this.idle || s.stopStatus) throw Error('interrupted');
        const reInfo = await this.api('GET', '/machine/info', undefined, 2500);
        if (epoch !== this.epoch || run !== this.runId || !this.idle || s.stopStatus) throw Error('interrupted');
        if (typeof reInfo?.GHC !== 'boolean') {
          s.ghcRequired = null;
          this.notify('未读到 GHC 状态，请重新同步后再操作', 'GHC status unavailable. Resync before starting.');
          return false;
        }
        s.ghcRequired = reInfo.GHC;
        await this.requireIdle(epoch);
        if (this.runId !== run || s.stopStatus) throw Error('interrupted');
        await this.api('POST', '/machine/settings', { flushTimeout: seconds }, 4000);
        const verify = await this.api('GET', '/machine/settings', undefined, 3500);
        if (epoch !== this.epoch || run !== this.runId || verify?.flushTimeout !== seconds) throw Error('unconfirmed');
        if (s.ghcRequired === true) {
          this.notify(
            `冲洗时间已改为 ${seconds} 秒，请按冲煮头（GHC）冲洗键开始`,
            `Flush time set to ${seconds}s. Press the Flush button on the group head (GHC).`,
          );
        } else {
          this.notify(
            `冲洗时间已改为 ${seconds} 秒，请再次点击冲洗启动`,
            `Flush time set to ${seconds}s. Tap Flush again to start.`,
          );
        }
        return true;
      }
      if (s.ghcRequired === true) {
        this.notify(
          `冲洗时间已为 ${seconds} 秒，请按冲煮头（GHC）冲洗键开始`,
          `Flush time is ${seconds}s. Press the Flush button on the group head (GHC).`,
        );
        return true;
      }
      await this.requireIdle(epoch);
      if (this.runId !== run || s.stopStatus) throw Error('interrupted');
      s.starting = 'flush';
      this.startAt = Date.now();
      this.emit();
      await this.api('PUT', '/machine/state/flush', undefined, 3500);
      return true;
    } catch {
      if (s.starting) {
        s.starting = 'uncertain';
        this.notify('启动未确认，请核对机器状态', 'Start not confirmed. Check machine.');
      } else {
        this.notify('冲洗设置未确认，请核对机器后重试', 'Flush setting unconfirmed. Check machine and retry.');
      }
      return false;
    } finally {
      this.command = false;
      this.emit();
    }
  }

  async startHotWater() {
    if (this.probing || !this.idle || this.busy) return false;
    if (this.mode === 'live') {
      await this.triggerLiveState('hotWater');
      return;
    }
    this.stopSimulation();
    this.state.machineState = 'hotwater';
    this.state.live.waterDispensed = 0;
    this.state.live.waterProgress = 0;
    this.emit();

    const targetVol = Math.max(20, this.state.hotWaterVolume);
    const rateMlPerSec = 14; // Smooth realistic DE1 hot water flow (~14 mL/s)
    const dt = 0.1;
    this.simTimer = setInterval(() => {
      const nextVol = Math.min(targetVol, +(this.state.live.waterDispensed + rateMlPerSec * dt).toFixed(1));
      this.state.live.waterDispensed = nextVol;
      this.state.live.waterProgress = Math.min(100, Math.floor((nextVol / targetVol) * 100));
      if (nextVol >= targetVol) {
        this.stopMachine(false);
        return;
      }
      this.emit();
    }, 100);
  }

  purgeWand() {
    if (this.mode === 'live' || !this.idle) return;
    if (this.state.live.purging) return;
    this.state.live.purging = true;
    this.emit();
    setTimeout(() => {
      this.state.live.purging = false;
      this.emit();
    }, 1800);
  }

  async stopMachine(manual = true) {
    if (manual) this.captureStop();
    const wasBrewing = this.state.machineState === 'espresso' && this.state.samples.length > 4;
    if (this.mode === 'live') {
      return this.requestStop();
    }
    if (wasBrewing && this.mode === 'demo') {
      this.finishDemoShot(manual);
      return;
    }
    this.stopSimulation();
    this.state.machineState = 'idle';
    this.state.live.pressure = 0;
    this.state.live.flow = 0;
    this.state.live.cupFlow = 0;
    this.state.stageIndex = 0;
    this.state.stageName = { zh: '已就绪', en: 'READY' };
    this.emit();
  }

  stopSimulation() {
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }

  async saveShotNote(shotId, patch) {
    if (this.mode !== 'live') return this.persistShot(shotId, patch);
    const epoch = this.epoch;
    const run = () => (this.mode === 'live' && this.epoch === epoch ? this.persistShot(shotId, patch) : false);
    this.noteQueue = (this.noteQueue || Promise.resolve()).then(run, run);
    return this.noteQueue;
  }
  async persistShot(shotId, patch) {
    if (this.mode === 'live') {
      const url = '/shots/' + encodeURIComponent(shotId);
      try {
        const row = await this.api('GET', url);
        const extras = { ...row.annotations?.extras };
        for (const key of ['uploaded_to_decent', 'decent_upload_rejected', 'visualizerId']) delete extras[key];
        for (const key of ['rating', 'acidity', 'sweetness', 'bitterness'])
          if (key in patch) extras['crema' + key[0].toUpperCase() + key.slice(1)] = patch[key];
        await this.api('PUT', url, {
          annotations: { extras, ...('note' in patch ? { espressoNotes: patch.note } : {}) },
        });
      } catch {
        this.notify('记录未保存', 'Save failed');
        return false;
      }
    }
    const target = this.state.history.find((s) => s.id === shotId);
    if (target) {
      Object.assign(target, patch);
      this.emit();
      return true;
    }
  }

  async fetchDecaidSettings() {
    if (this.mode !== 'live') {
      if (!this.demoDecaidSettings) {
        this.demoDecaidSettings = {
          gatewayMode: 'tracking',
          scalePowerMode: 'sleep',
          blockOnNoScale: false,
          blockTareDuringShot: true,
          stopHotWaterAtWeight: false,
          keepAwake: true,
          lowBatteryBrightnessLimit: false,
        };
      }
      return { ...this.demoDecaidSettings };
    }
    return this.api('GET', '/settings', undefined, 5000);
  }

  async saveDecaidSettings(patch) {
    if (!patch || !Object.keys(patch).length) return null;
    if (this.mode !== 'live') {
      this.demoDecaidSettings = { ...(await this.fetchDecaidSettings()), ...patch };
      return { ...this.demoDecaidSettings };
    }
    if (!this.idle || this.busy) {
      throw new Error('Machine must be connected and idle to save settings');
    }
    this.command = true;
    this.emit();
    try {
      await this.api('POST', '/settings', patch, 5000);
      const readback = await this.api('GET', '/settings', undefined, 5000);
      for (const [k, v] of Object.entries(patch)) {
        if (readback?.[k] !== v) {
          throw new Error(`Setting "${k}" did not match readback`);
        }
      }
      return readback;
    } finally {
      this.command = false;
      this.emit();
    }
  }

  async runMachineAction(kind) {
    const allowed = ['sleeping', 'wake', 'cleaning', 'descaling', 'steamRinse', 'airPurge'];
    if (!allowed.includes(kind)) return false;
    const isWake = kind === 'wake';
    const targetState = isWake ? 'idle' : kind;
    if (this.mode !== 'live') {
      if (isWake) {
        this.state.machineState = 'idle';
        this.state.stageName = { zh: '已就绪', en: 'READY' };
      } else if (kind === 'sleeping') {
        if (!this.idle) return false;
        this.state.machineState = 'sleeping';
        this.state.stageName = { zh: '休眠中', en: 'SLEEPING' };
      } else {
        if (!this.idle) return false;
        this.notify('演示模式已模拟维护指令', 'Demo maintenance command simulated');
      }
      this.emit();
      return true;
    }
    if (this.busy || !this.state.connected || this.state.stale) {
      this.notify('机器未就绪，请检查连接', 'Machine not ready');
      return false;
    }
    if (isWake ? this.state.machineState !== 'sleeping' : !this.idle) {
      this.notify('当前状态不可执行该操作', 'Action unavailable in current state');
      return false;
    }
    this.command = true;
    this.emit();
    try {
      await this.api('PUT', '/machine/state/' + targetState, undefined, 4000);
      return true;
    } catch {
      this.notify('指令发送失败，请核对机器', 'Command failed. Check machine.');
      return false;
    } finally {
      this.command = false;
      this.emit();
    }
  }

  async deleteShot(shotId) {
    if (!shotId) return false;
    if (this.mode === 'live') {
      try {
        await this.api('DELETE', '/shots/' + encodeURIComponent(shotId), undefined, 5000);
      } catch {
        this.notify('删除记录失败', 'Delete failed');
        return false;
      }
    }
    const before = this.state.history.length;
    this.state.history = this.state.history.filter((s) => s.id !== shotId);
    if (this.state.history.length !== before) {
      this.emit();
      return true;
    }
    return false;
  }

  // === Decaid v0.9.5 Extended APIs (KV, Presence, Water Threshold, Display, Devices, Calibration, Updates, Hardware, Beans, Profiles, Steams) ===

  async loadKv(key) {
    if (this.mode !== 'live') return null;
    try {
      return await this.api('GET', '/store/cremaflow/' + encodeURIComponent(key), undefined, 3000);
    } catch {
      return null;
    }
  }

  async saveKv(key, value) {
    if (this.mode !== 'live') return false;
    try {
      await this.api('PUT', '/store/cremaflow/' + encodeURIComponent(key), value, 3000);
      return true;
    } catch {
      return false;
    }
  }

  async fetchPresence() {
    if (this.mode !== 'live') {
      if (!this.demoPresence) {
        this.demoPresence = {
          userPresenceEnabled: true,
          sleepTimeoutMinutes: 60,
          schedules: [
            { id: 'demo-sched-1', time: '07:30', daysOfWeek: [1, 2, 3, 4, 5], enabled: true },
          ],
        };
      }
      return JSON.parse(JSON.stringify(this.demoPresence));
    }
    const [settings, schedules] = await Promise.all([
      this.api('GET', '/presence/settings', undefined, 4000).catch(() => ({})),
      this.api('GET', '/presence/schedules', undefined, 4000).catch(() => []),
    ]);
    return {
      userPresenceEnabled: Boolean(settings?.userPresenceEnabled),
      sleepTimeoutMinutes: Number.isFinite(settings?.sleepTimeoutMinutes) ? settings.sleepTimeoutMinutes : 60,
      schedules: Array.isArray(schedules) ? schedules : Array.isArray(settings?.schedules) ? settings.schedules : [],
    };
  }

  async savePresence(patch) {
    if (this.mode !== 'live') {
      const cur = await this.fetchPresence();
      this.demoPresence = { ...cur, ...patch };
      return JSON.parse(JSON.stringify(this.demoPresence));
    }
    return this.api('POST', '/presence/settings', patch, 4000);
  }

  async addWakeSchedule(sched) {
    if (this.mode !== 'live') {
      const cur = await this.fetchPresence();
      const item = { id: 'demo-sched-' + Date.now(), enabled: true, daysOfWeek: [], ...sched };
      this.demoPresence = { ...cur, schedules: [...cur.schedules, item] };
      return item;
    }
    return this.api('POST', '/presence/schedules', sched, 4000);
  }

  async updateWakeSchedule(id, patch) {
    if (this.mode !== 'live') {
      const cur = await this.fetchPresence();
      this.demoPresence = {
        ...cur,
        schedules: cur.schedules.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      };
      return true;
    }
    return this.api('PUT', '/presence/schedules/' + encodeURIComponent(id), patch, 4000);
  }

  async deleteWakeSchedule(id) {
    if (this.mode !== 'live') {
      const cur = await this.fetchPresence();
      this.demoPresence = { ...cur, schedules: cur.schedules.filter((s) => s.id !== id) };
      return true;
    }
    return this.api('DELETE', '/presence/schedules/' + encodeURIComponent(id), undefined, 4000);
  }

  async setWaterRefillLevel(mm) {
    const val = Math.max(5, Math.min(60, Math.round(Number(mm))));
    if (this.mode !== 'live') {
      this.state.waterRefillLevel = val;
      this.emit();
      return { refillLevel: val };
    }
    const res = await this.api('POST', '/machine/waterLevels', { refillLevel: val }, 4000);
    this.state.waterRefillLevel = val;
    this.emit();
    return res;
  }

  async fetchDisplay() {
    if (this.mode !== 'live') {
      return { brightness: this.demoBrightness ?? 80, wakeLock: true };
    }
    try {
      return await this.api('GET', '/display', undefined, 3000);
    } catch {
      return null;
    }
  }

  async setDisplayBrightness(brightness) {
    const val = Math.max(5, Math.min(100, Math.round(Number(brightness))));
    if (this.mode !== 'live') {
      this.demoBrightness = val;
      return { brightness: val };
    }
    return this.api('PUT', '/display/brightness', { brightness: val }, 3000);
  }

  ensureDemoDevices() {
    if (!Array.isArray(this.demoDevices)) {
      this.demoDevices = [
        { id: 'demo-de1', name: 'DE1PRO', type: 'machine', state: 'connected' },
        {
          id: 'demo-scale',
          name: this.state.scaleName && this.state.scaleName !== '—' ? this.state.scaleName : 'ACAIA LUNAR',
          type: 'scale',
          state: this.state.scaleConnected ? 'connected' : 'disconnected',
        },
      ];
    }
    return this.demoDevices;
  }

  syncDemoDeviceState() {
    if (this.mode === 'live') return;
    const devices = this.ensureDemoDevices();
    const scale = devices.find(
      (d) => d.type === 'scale' && d.state === 'connected' && d.connectionRole !== 'auxiliary',
    );
    if (scale) {
      this.state.scaleConnected = true;
      this.state.scaleName = String(scale.name || 'ACAIA LUNAR');
      this.state.scaleStale = false;
      if (!Number.isFinite(this.state.scaleBattery)) this.state.scaleBattery = 94;
      if (!Number.isFinite(this.state.scaleWeight)) this.state.scaleWeight = 0.0;
    } else {
      this.state.scaleConnected = false;
      this.state.scaleName = '—';
      this.state.scaleStale = true;
      this.state.scaleBattery = null;
      this.state.live.cupFlow = 0;
    }
  }

  async fetchDevicesList() {
    if (this.mode !== 'live') {
      const devices = this.ensureDemoDevices();
      return { devices: deepClone(devices), wifiEndpoints: [...(this.demoWifiScales || [])] };
    }
    const [devs, wifi] = await Promise.all([
      this.api('GET', '/devices', undefined, 4000).catch(() => []),
      this.api('GET', '/devices/wifi', undefined, 4000).catch(() => ({ endpoints: [] })),
    ]);
    const list = Array.isArray(devs) ? devs : Array.isArray(devs?.devices) ? devs.devices : [];
    const endpoints = Array.isArray(wifi?.endpoints) ? wifi.endpoints : [];
    return { devices: list, wifiEndpoints: endpoints };
  }

  async connectDevice(deviceId) {
    if (this.mode !== 'live') {
      const devices = this.ensureDemoDevices();
      const target = devices.find((d) => d.id === deviceId);
      if (!target) return false;
      target.state = 'connected';
      this.syncDemoDeviceState();
      this.emit();
      return true;
    }
    return this.api('PUT', '/devices/connect', { deviceId }, 6000);
  }

  async disconnectDevice(deviceId) {
    if (this.mode !== 'live') {
      const devices = this.ensureDemoDevices();
      const target = devices.find((d) => d.id === deviceId);
      if (!target) return false;
      target.state = 'disconnected';
      this.syncDemoDeviceState();
      this.emit();
      return true;
    }
    return this.api('PUT', '/devices/disconnect', { deviceId }, 4000);
  }

  async forgetDevice(deviceId) {
    if (this.mode !== 'live') {
      const devices = this.ensureDemoDevices();
      const before = devices.length;
      this.demoDevices = devices.filter((d) => d.id !== deviceId);
      if (this.demoDevices.length === before) return false;
      this.syncDemoDeviceState();
      this.emit();
      return true;
    }
    return this.api('PUT', '/devices/forget', { deviceId }, 4000);
  }

  async addWifiScale(host) {
    if (this.mode !== 'live') {
      this.demoWifiScales = [...new Set([...(this.demoWifiScales || []), host])];
      return { endpoints: this.demoWifiScales };
    }
    return this.api('POST', '/devices/wifi', { host }, 4000);
  }

  async removeWifiScale(host) {
    if (this.mode !== 'live') {
      this.demoWifiScales = (this.demoWifiScales || []).filter((h) => h !== host);
      return { endpoints: this.demoWifiScales };
    }
    return this.api('DELETE', '/devices/wifi', { host }, 4000);
  }

  async fetchCalibration() {
    if (this.mode !== 'live') {
      return { flowMultiplier: this.demoFlowMultiplier ?? 1.0 };
    }
    return this.api('GET', '/machine/calibration', undefined, 4000);
  }

  async saveCalibration(flowMultiplier) {
    const val = Number(Number(flowMultiplier).toFixed(3));
    if (!Number.isFinite(val) || val < 0.5 || val > 2.0) throw new Error('Invalid flow multiplier (0.5–2.0)');
    if (this.mode !== 'live') {
      this.demoFlowMultiplier = val;
      return { flowMultiplier: val };
    }
    if (!this.idle || this.busy) throw new Error('Machine must be connected and idle');
    return this.api('POST', '/machine/calibration', { flowMultiplier: val }, 4000);
  }

  async checkUpdates() {
    if (this.mode !== 'live') {
      return {
        skin: { checked: true, upToDate: true },
        app: { updateAvailable: false, currentVersion: 'Demo' },
        firmware: { updateAvailable: false, currentVersion: 'DE1PRO' },
      };
    }
    const [skin, app, firmware] = await Promise.all([
      this.api('POST', '/webui/skins/update', undefined, 8000).catch(() => null),
      this.api('GET', '/update', undefined, 5000).catch(() => null),
      this.api('GET', '/machine/firmware', undefined, 5000).catch(() => null),
    ]);
    return { skin, app, firmware };
  }

  async installSkinUpdate() {
    if (this.mode !== 'live') {
      return { ok: false, status: 'demo', error: 'Demo mode does not support in-place skin updates', results: [] };
    }
    const res = await this.api('POST', '/webui/skins/update', undefined, 25000);
    return DecaidBridge.evaluateSkinUpdateResponse(res);
  }

  static evaluateSkinUpdateResponse(res) {
    const results = Array.isArray(res?.results) ? res.results : [];
    const own = results.find((r) => /cremaflow|yingbei|ajkwok322/i.test(String(r?.item || '')));
    if (own) {
      if (own.status === 'updated') return { ok: true, status: 'updated', results };
      if (own.status === 'failed') {
        return { ok: false, status: 'failed', error: String(own.error || 'Skin update failed'), results };
      }
      return { ok: false, status: 'not_updated', reason: String(own.status || 'alreadyCurrent'), results };
    }
    if (results.some((r) => r?.status === 'updated')) {
      return { ok: true, status: 'updated', results };
    }
    const failed = results.find((r) => r?.status === 'failed');
    if (failed) {
      return { ok: false, status: 'failed', error: String(failed.error || 'Skin update failed'), results };
    }
    return { ok: false, status: 'not_updated', reason: 'not_tracked_or_current', results };
  }

  async checkLatestRelease(currentVersion, opts = {}) {
    let timer = null;
    try {
      const ctrl = new AbortController();
      timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 4500);
      const apiUrl = opts.apiUrl || 'https://api.github.com/repos/ajkwok322/CremaFlow/releases/latest';
      const res = await fetch(apiUrl, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      timer = null;
      if (!res.ok) return null;
      const data = await res.json();
      const remoteTag = String(data?.tag_name || '').replace(/^v/i, '').split('-')[0];
      const localTag = String(currentVersion || '').replace(/^v/i, '').split('-')[0];
      if (!remoteTag || !localTag) return null;
      const rParts = remoteTag.split('.').map((n) => parseInt(n, 10) || 0);
      const lParts = localTag.split('.').map((n) => parseInt(n, 10) || 0);
      let newer = false;
      for (let i = 0; i < Math.max(rParts.length, lParts.length); i++) {
        const r = rParts[i] || 0;
        const l = lParts[i] || 0;
        if (r > l) { newer = true; break; }
        if (r < l) break;
      }
      if (!newer) return null;
      return { version: 'v' + remoteTag, url: data.html_url || 'https://github.com/ajkwok322/CremaFlow/releases/latest' };
    } catch {
      if (timer) clearTimeout(timer);
      return null;
    }
  }

  async fetchHardwareExtras() {
    if (this.mode !== 'live') {
      return { cupWarmer: null, ledStrip: null, grinders: [] };
    }
    const [cupWarmer, ledStrip, grinders] = await Promise.all([
      this.api('GET', '/machine/cupWarmer', undefined, 3000).catch(() => null),
      this.api('GET', '/machine/ledStrip', undefined, 3000).catch(() => null),
      this.api('GET', '/grinders', undefined, 3000).catch(() => []),
    ]);
    return {
      cupWarmer,
      ledStrip,
      grinders: Array.isArray(grinders) ? grinders : [],
    };
  }

  async saveCupWarmer(patch) {
    if (this.mode !== 'live') return patch;
    return this.api('PUT', '/machine/cupWarmer', patch, 4000);
  }

  async saveLedStrip(patch) {
    if (this.mode !== 'live') return patch;
    return this.api('PUT', '/machine/ledStrip', patch, 4000);
  }

  async fetchDecaidBeans() {
    if (this.mode !== 'live') return null;
    try {
      const [beans, batches] = await Promise.all([
        this.api('GET', '/beans', undefined, 4000),
        this.api('GET', '/bean-batches', undefined, 4000),
      ]);
      if (!Array.isArray(beans) || !Array.isArray(batches)) return null;
      return { beans, batches };
    } catch {
      return null;
    }
  }

  async saveProfileCopy(rawProfile, parentId = null) {
    if (!rawProfile || typeof rawProfile !== 'object') throw new Error('Invalid profile structure');
    if (this.mode !== 'live') {
      const check = normalizeLiveProfile({ profile: rawProfile, id: '__validate__' });
      if (!check) throw new Error('Invalid profile structure');
      const stored = this.demoMemoryEntries ?? readStoredDemoProfileEntries({ strict: true });
      const existingIds = new Set([
        ...DEMO_PROFILES.map((p) => p.id),
        ...this.profiles.map((p) => p.id),
        ...stored.map((item) => item.id),
      ]);
      const stableId = buildDemoProfileId(existingIds, rawProfile.id);
      const rawCopy = deepClone(rawProfile);
      delete rawCopy.id;
      const normalized = normalizeLiveProfile({ id: stableId, profile: deepClone(rawCopy) });
      if (!normalized) throw new Error('Invalid profile structure');
      const nextStored = [{ id: stableId, profile: rawCopy }, ...stored.filter((item) => item.id !== stableId)];
      if (this.demoMemoryEntries) this.demoMemoryEntries = nextStored;
      else writeStoredDemoProfileEntries(nextStored);
      this.profiles = [normalized, ...this.profiles.filter((p) => p.id !== normalized.id)];
      this.state.profilesRevision++;
      this.emit();
      return normalized;
    }
    const normalized = normalizeLiveProfile({ profile: rawProfile, id: rawProfile.id || `custom-${Date.now()}` });
    if (!normalized) throw new Error('Invalid profile structure');
    const body = { profile: rawProfile, ...(parentId ? { parentId } : {}) };
    const created = await this.api('POST', '/profiles', body, 6000);
    await this.refreshProfiles();
    return created;
  }

  async fetchSteams() {
    if (this.mode !== 'live') {
      return [
        {
          id: 'steam-demo-1',
          ...cfFixtureTime(0,8,48),
          temp: 158,
          flow: 2.4,
          duration: 28,
          note: '丝滑拿铁微奶泡',
        },
        {
          id: 'steam-demo-2',
          ...cfFixtureTime(1,14,22),
          temp: 155,
          flow: 2.2,
          duration: 24,
          note: '澳白薄奶泡',
        },
      ];
    }
    try {
      const rows = await this.api('GET', '/steams', undefined, 5000);
      if (!Array.isArray(rows)) return [];
      return rows.map((r) => ({
        id: String(r.id),
        timestamp: r.timestamp ? new Date(r.timestamp).toLocaleString() : '—',
        temp: r.workflow?.steamSettings?.targetTemperature ?? r.targetTemperature ?? '—',
        flow: r.workflow?.steamSettings?.flow ?? r.flow ?? '—',
        duration: r.workflow?.steamSettings?.duration ?? r.duration ?? '—',
        note: r.annotations?.notes || r.annotations?.note || '',
      }));
    } catch {
      return [];
    }
  }
}


function cfFixtureTime(days,hour,minute){
  const d=new Date();d.setDate(d.getDate()-days);d.setHours(hour,minute,0,0);
  return {epochMs:d.getTime(), timestamp:[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')+' '+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')};
}
