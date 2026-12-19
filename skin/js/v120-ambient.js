// CremaFlow v1.2.0 — Bar Ambient Screensaver, Profile JSON Import & Share Card Modal

export function parseImportedProfileJson(rawText) {
  let obj;
  try {
    obj = JSON.parse(String(rawText || ''));
  } catch {
    throw new Error('Invalid JSON file');
  }
  if (!obj || typeof obj !== 'object') {
    throw new Error('JSON must be a profile object');
  }
  const src = obj.profile && typeof obj.profile === 'object' ? obj.profile : obj;
  const title = String(src.title || src.name || '').trim();
  const rawSteps = Array.isArray(src.steps) ? src.steps : [];
  if (!title) throw new Error('Profile title is missing');
  if (!rawSteps.length) throw new Error('Profile has no steps');

  const steps = rawSteps.slice(0, 20).map((s, idx) => {
    const pump = s?.pump === 'flow' ? 'flow' : 'pressure';
    const pressure = Math.min(12, Math.max(0, Number(s?.pressure) || 0));
    const flow = Math.min(8, Math.max(0, Number(s?.flow) || 0));
    const temperature = Math.min(100, Math.max(70, Number(s?.temperature) || 92));
    const seconds = Math.min(180, Math.max(1, Number(s?.seconds) || 10));
    return {
      ...s,
      name: String(s?.name || `Step ${idx + 1}`).trim() || `Step ${idx + 1}`,
      pump,
      pressure,
      flow,
      temperature,
      seconds,
    };
  });

  const targetWeight = Number(src.target_weight);
  return {
    sourceId: null,
    raw: {
      ...src,
      title,
      beverage_type: src.beverage_type || 'espresso',
      target_weight: Number.isFinite(targetWeight) && targetWeight > 0 ? targetWeight : 36,
      steps,
    },
    title,
    target_weight: Number.isFinite(targetWeight) && targetWeight > 0 ? targetWeight : 36,
    steps,
  };
}

export const AMBIENT_WALLPAPERS = [
  { id: 'crema', zh: '鎏金浓缩', en: 'Golden Crema', src: './assets/ambient_crema.jpg' },
  { id: 'porcelain', zh: '暖瓷吧台', en: 'Morning Porcelain', src: './assets/ambient_porcelain.jpg' },
  { id: 'portafilter', zh: '无底手柄', en: 'Naked Portafilter', src: './assets/ambient_portafilter.jpg' },
  { id: 'roastery', zh: '烘豆微光', en: 'Roastery Mist', src: './assets/ambient_roastery.jpg' },
  { id: 'minimal', zh: '极简暗调', en: 'Classic Minimal', src: '' },
];

export function resolveAmbientWallpaper(ui) {
  const mode = ui.screensaverTheme || 'auto';
  if (mode === 'auto') {
    const idx = Number.isInteger(ui.screensaverIndex) ? ui.screensaverIndex : 0;
    return AMBIENT_WALLPAPERS[((idx % AMBIENT_WALLPAPERS.length) + AMBIENT_WALLPAPERS.length) % AMBIENT_WALLPAPERS.length];
  }
  return AMBIENT_WALLPAPERS.find((w) => w.id === mode) || AMBIENT_WALLPAPERS[0];
}

function renderAmbientShotSilhouette(shot) {
  if (!shot || !Array.isArray(shot.samples) || shot.samples.length < 2) return '';
  const maxT = Math.max(10, Number(shot.samples[shot.samples.length - 1]?.t) || 30);
  const maxP = Math.max(10, ...shot.samples.map((s) => Number(s.pressure) || 0));
  const maxW = Math.max(40, Number(shot.yield) || 36);
  const W = 240;
  const H = 58;
  const pPts = shot.samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${((Number(s.t) / maxT) * W).toFixed(1)} ${(H - (Math.min(maxP, Number(s.pressure) || 0) / maxP) * (H - 8) - 4).toFixed(1)}`)
    .join(' ');
  const wPts = shot.samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${((Number(s.t) / maxT) * W).toFixed(1)} ${(H - (Math.min(maxW, Number(s.weight) || 0) / maxW) * (H - 8) - 4).toFixed(1)}`)
    .join(' ');
  return `
  <div class="ambient-shot-card">
    <div class="ambient-shot-meta">
      <span>${shot.title || ''}</span>
      <span class="tabular">${shot.dose || 18}g → ${shot.yield || 36}g · ${shot.duration || 28}s</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" class="ambient-shot-svg" preserveAspectRatio="none">
      <defs>
        <linearGradient id="ambGoldGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#dfc088" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#dfc088" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="${pPts} L ${W} ${H} L 0 ${H} Z" fill="url(#ambGoldGrad)" />
      <path d="${pPts}" fill="none" stroke="#dfc088" stroke-width="1.8" stroke-linecap="round" />
      <path d="${wPts}" fill="none" stroke="rgba(109,143,174,0.65)" stroke-width="1.3" stroke-dasharray="3 3" />
    </svg>
  </div>`;
}

export function renderScreensaverOverlay(state, ui, currentBean, todayShots, esc, tr, bestShot = null) {
  if (!ui.screensaverActive) return '';
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const shiftX = ((now.getMinutes() % 5) - 2) * 3;
  const shiftY = ((now.getMinutes() % 3) - 1) * 3;
  const wp = resolveAmbientWallpaper(ui);

  const sleeping = state.machineState === 'sleeping';
  const statusText = sleeping
    ? tr('咖啡机休眠中', 'Machine Sleeping')
    : state.mode === 'demo'
      ? tr('演示模式 · 就绪', 'Demo · Ready')
      : state.connected && !state.stale
        ? tr(`就绪 · ${Number(state.live?.temp || state.targetTemp || 93).toFixed(1)}°C`, `Ready · ${Number(state.live?.temp || state.targetTemp || 93).toFixed(1)}°C`)
        : tr('等待机器连接', 'Waiting for Machine');
  const restDays = currentBean?.roastDate
    ? Math.max(0, Math.floor((Date.now() - new Date(currentBean.roastDate).getTime()) / 86400000))
    : null;

  return `
  <div class="ambient-overlay ${wp.src ? 'has-photo' : ''}" data-action="v120-exit-screensaver" role="dialog" aria-modal="true" aria-label="${tr('吧台氛围屏保', 'Ambient Screensaver')}">
    ${wp.src ? `<div class="ambient-bg" style="background-image:url('${wp.src}');"></div><div class="ambient-scrim"></div>` : ''}
    <div class="ambient-inner" style="transform:translate(${shiftX}px, ${shiftY}px);">
      <div class="ambient-brand">映杯 · 鎏金 &nbsp;·&nbsp; CREMAFLOW ATELIER</div>
      <div class="ambient-clock tabular">${hh}<span class="ambient-colon">:</span>${mm}</div>
      <div class="ambient-date tabular">${dateStr}</div>
      ${bestShot ? renderAmbientShotSilhouette(bestShot) : ''}
      <div class="ambient-pills">
        <span class="ambient-pill">${statusText}</span>
        <span class="ambient-pill tabular">${tr(`今日 ${todayShots} 杯`, `${todayShots} shots today`)}</span>
        ${
          currentBean
            ? `<span class="ambient-pill">${esc(currentBean.name)}${restDays !== null ? ` · ${tr(`养豆第 ${restDays} 天`, `Day ${restDays}`)}` : ''} · ${currentBean.left}g${currentBean.grind ? ` · ${tr('研磨', 'Grind')} ${esc(currentBean.grind)}` : ''}</span>`
            : ''
        }
      </div>
      ${
        sleeping
          ? `<button class="btn-primary ambient-wake-btn" data-action="v120-ambient-wake">${tr('唤醒咖啡机', 'Wake Machine')}</button>`
          : ''
      }
      <div class="ambient-hint">${tr('轻触任意处返回控制界面', 'Tap anywhere to return')}</div>
    </div>
    <button type="button" class="ambient-switcher" data-action="v120-next-wallpaper" title="${tr('切换屏保壁纸', 'Next Wallpaper')}">
      <span>${tr(wp.zh, wp.en)}</span>
      <span aria-hidden="true">↻</span>
    </button>
  </div>`;
}

export function renderShareCardModal(shareCard, esc, tr) {
  if (!shareCard?.dataUrl) return '';
  return `
  <div class="confirm-overlay" role="dialog" aria-modal="true" style="position:fixed;inset:0;background:rgba(0,0,0,0.68);display:flex;align-items:center;justify-content:center;z-index:130;padding:18px;">
    <div class="share-modal-box">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong>${tr('品鉴分享卡', 'Tasting Share Card')}</strong>
        <button class="pill-btn sm" data-action="v120-close-share">${tr('关闭', 'Close')}</button>
      </div>
      <div class="share-preview-wrap">
        <img src="${shareCard.dataUrl}" alt="${esc(shareCard.title || 'Share Card')}" class="share-preview-img" />
      </div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
        <button class="pill-btn" data-action="v120-close-share">${tr('取消', 'Cancel')}</button>
        <button class="btn-primary" data-action="v120-download-share">${tr('保存 PNG 图片', 'Save PNG')}</button>
      </div>
    </div>
  </div>`;
}
