// Copyright (c) 2026 AJ. SPDX-License-Identifier: GPL-3.0-or-later
// Canvas scenes driven by Decaid telemetry and local animation time.

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function brewTemperature(scene) {
  if (scene.stale) return '— °C';
  return Number.isFinite(scene.temp) ? scene.temp.toFixed(1) + ' °C' : '— °C';
}

const ASSETS = {};
const HEAD_SCALE = 1.08;
const OUTLET_X = 201;
// Orthographic camera and inner profile from scripts/cup/render.cpp.
const CUP_Y = 260, VIEW_SIN = .5, VIEW_COS = Math.sqrt(1-VIEW_SIN**2);
const CUP_RX = 87, CUP_RY = CUP_RX*VIEW_SIN;
const RIM_Y = CUP_Y + 4*VIEW_COS;
function coffeeSurface(fraction) {
  // Integral of pi*(2Rh-h²) through the hemisphere, then a straight neck.
  const R = CUP_RX, hemisphere = 2*R**3/3;
  const volume = fraction*(hemisphere + 9*R*R);
  let h;
  if (volume >= hemisphere) h = R + (volume-hemisphere)/(R*R);
  else {
    let lo=0, hi=R;
    for(let i=0;i<20;i++){
      const mid=(lo+hi)/2;
      if(mid*mid*(R-mid/3)<volume) lo=mid;
      else hi=mid;
    }
    h=fraction>0?(lo+hi)/2:0;
  }
  const radius = Math.sqrt(R*R-Math.max(0,R-h)**2);
  return {h, level:CUP_Y+(R+13-h)*VIEW_COS, rx:radius, ry:radius*VIEW_SIN};
}
function placeBasket(c) {
  c.translate(4,14);
  c.scale(368/490,390/520);
}
// Anchor the filter outlet so the stream and cup stay registered.
function scaleHead(c,x=262.5,y=200.2) {
  c.translate(x,y);
  c.scale(HEAD_SCALE,HEAD_SCALE);
  c.translate(-x,-y);
}
const ASSET_PATHS = {
  resinGrip: './assets/resin_grip.png',
  porcelain: './assets/porcelain.png',
  noir: './assets/noir.png',
  pitcherInk: './assets/pitcher_ink.png',
  cremaSurface: './assets/crema_surface.jpg',
  markLight: './assets/mark_light.png',
  markDark: './assets/mark_dark.png',
  nakedExtract: './assets/naked_extract.jpg',
  cremaPitcher: './assets/crema_pitcher.jpg',
  nakedPitcher: './assets/naked_pitcher.jpg',
  portafilter3d: './assets/portafilter_3d.png',
};

for (const [key, src] of Object.entries(ASSET_PATHS)) {
  const img = new Image();
  img.src = src;
  ASSETS[key] = img;
}

function isLoaded(img) {
  return img && img.complete && img.naturalWidth > 0;
}

export class SceneAnimator {
  constructor(canvas, getSceneData, motion = {}) {
    this.canvas = canvas;
    this.bleed = parseFloat(getComputedStyle(canvas).getPropertyValue('--grip-bleed')) || 0;
    this.ctx = canvas.getContext('2d');
    this.getSceneData = getSceneData;
    this.rafId = null;
    this.motion = motion;
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver((entries) => {
        this.size = entries[0].contentRect;
      });
      this.observer.observe(canvas);
    }
    this.start();
  }

  start() {
    if (this.rafId) return;
    let lastDrawAt = 0;
    const loop = (ts) => {
      this.rafId = requestAnimationFrame(loop);
      if (typeof document !== 'undefined' && document.hidden) return;
      // Throttle polling to ~12fps when scene is stationary & idle to save tablet battery/heat
      if (this.idleKey && ts - lastDrawAt < 85) return;
      lastDrawAt = ts;
      this.drawFrame();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  destroy() {
    this.observer?.disconnect();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  drawFrame() {
    const data = this.getSceneData();
    if (!data || !this.canvas.isConnected) {
      this.destroy();
      return;
    }

    const frame = advanceMotion(this.motion, data, performance.now() / 1000);
    this.frame = frame;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.size || this.canvas.getBoundingClientRect();
    const w = Math.max(220, Math.floor(rect.width));
    const h = Math.max(220, Math.floor(rect.height));

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    // Wait for asset decoding before caching a stationary scene.
    const stable = frame.rest && Object.values(ASSETS).every((img) => img.complete);
    const key = stable ? JSON.stringify([data, w, h, dpr]) : null;
    if (stable && key === this.idleKey) return;
    this.idleKey = key;
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const vw = data.scene === 'brew' ? 440 : 400;
    const scale = Math.min((w - this.bleed) / vw, h / 420);
    const ox = (w + this.bleed - vw * scale) / 2;
    const oy = (h - 420 * scale) / 2;
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    if (data.scene === 'steam') {
      this.drawSteamPitcher(ctx, data);
    } else if (data.scene === 'water') {
      this.drawHotWater(ctx, data);
    } else if (data.theme === 'crema') {
      this.drawPorcelain(ctx, data);
    } else {
      this.drawNakedFlow(ctx, data);
    }

    ctx.restore();
  }

  featherRect(ctx, x, y, w, h, rgb, feather = 30) {
    const solid = `rgba(${rgb},1)`;
    const clear = `rgba(${rgb},0)`;
    const edges = [
      [x, y, x + feather, y, x, y, feather, h],
      [x + w, y, x + w - feather, y, x + w - feather, y, feather, h],
      [x, y, x, y + feather, x, y, w, feather],
      [x, y + h, x, y + h - feather, x, y + h - feather, w, feather],
    ];
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of edges) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, solid);
      g.addColorStop(1, clear);
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry, rw, rh);
    }
  }

  drawPorcelain(ctx, d) {
    const active = d.active || d.held;
    const fillPct = active ? cupFraction(d.weight) : 0;
    drawHead(ctx);
    porcelainPour(ctx, this.frame, fillPct, false);
    this.brewLabels(ctx,d,false);
    this.weightGauge(ctx, d, false);
  }
  weightGauge(ctx, d, dark) {
    // Both opaque cups use the same weight scale.
    const rulerX = 365;
    const accent = dark ? '#d8b982' : '#c2593b';
    const active = d.active || d.held;
    const maxScale = Math.max(50, Math.ceil(d.targetYield / 10) * 10 + 10);
    const yForG = (g) => 368 - clamp(g / maxScale, 0, 1) * 130;
    const targetY = yForG(d.targetYield),
      liveY = yForG(d.weight);
    ctx.font = '700 13px ui-monospace, monospace';
    ctx.fillStyle = dark ? '#dcd3c4' : '#231f1c';
    ctx.textAlign = 'left';
    ctx.fillText(d.targetYield > 0 ? `${d.targetYield.toFixed(1)}g` : '—', rulerX - 2, dark ? 222 : 214);

    ctx.strokeStyle = dark ? '#ffffff40' : 'rgba(35,31,28,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rulerX, yForG(maxScale));
    ctx.lineTo(rulerX, yForG(0));
    ctx.stroke();

    ctx.font = '11px ui-monospace, monospace';
    const majorStep = Math.ceil(maxScale / 50) * 10;
    const minorStep = majorStep / 5;
    let lastLabelY = Infinity;
    for (let grams = 0; grams <= maxScale; grams += minorStep) {
      const y = yForG(grams);
      const major = grams % majorStep === 0;
      ctx.strokeStyle = dark
        ? major
          ? '#ffffff80'
          : '#ffffff35'
        : major
          ? 'rgba(35,31,28,0.36)'
          : 'rgba(35,31,28,0.15)';
      ctx.beginPath();
      ctx.moveTo(rulerX, y);
      ctx.lineTo(major ? rulerX + 14 : rulerX + 7, y);
      ctx.stroke();
      if (major && lastLabelY - y >= 14) {
        ctx.fillStyle = dark ? '#bab4ab' : '#7c7268';
        ctx.fillText(`${grams}g`, rulerX + 19, y + 4);
        lastLabelY = y;
      }
    }

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (d.targetYield > 0) {
      ctx.moveTo(rulerX - 8, targetY);
      ctx.lineTo(rulerX + 16, targetY);
    }
    ctx.stroke();

    if (active && !d.scaleStale) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(rulerX - 6, liveY);
      ctx.lineTo(rulerX - 17, liveY - 5.5);
      ctx.lineTo(rulerX - 17, liveY + 5.5);
      ctx.closePath();
      ctx.fill();
    }

    if (active) {
      ctx.font = '700 15px ui-monospace, monospace';
      ctx.fillStyle = accent;
      ctx.fillText(
        (d.scaleStale || !Number.isFinite(d.weight) ? '—' : d.weight.toFixed(1)) + 'g',
        rulerX - 2,
        393,
      );
    }
  }
  // =========================================================================
  // SCENE 2: NAKED FLOW — Fixed Full 3D Portafilter + TRUE Empty -> Target Fill Animation!
  // =========================================================================
  drawNakedFlow(ctx, d) {
    const active = d.active || d.held;
    const fillPct = active ? cupFraction(d.weight) : 0;

    drawHead(ctx);
    porcelainPour(ctx, this.frame, fillPct, true);
    this.brewLabels(ctx,d,true);
    this.weightGauge(ctx, d, true);
  }

  brewLabels(ctx,d,dark) {
    const active = d.active || d.held;
    const streamX = OUTLET_X;
    // Draw leaders independently of the stainless shell profile.
    ctx.save();
    ctx.strokeStyle=dark?'#d8b982':'#a38448';
    ctx.lineWidth=.95;
    for(const [x,y,knee,end,base] of [[201,84,264,290,40],[239,133,277,301,119]]){
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(knee,base);
      ctx.lineTo(end,base);
      ctx.stroke();
      oval(ctx,x,y,3.1,3.1,'#ead092');
    }
    ctx.restore();
    ctx.font = '600 14px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = dark ? '#dcd3c4' : '#231f1c';
    ctx.fillText(
      active
        ? `${d.stale || !Number.isFinite(d.pressure) ? '—' : d.pressure.toFixed(1)} bar`
        : `${d.dose.toFixed(1)} g`,
      300,
      45,
    );
    ctx.fillText(brewTemperature(d), 306, 124);

    if (active) {
      const sy = 180;
      ctx.strokeStyle = dark ? 'rgba(216,185,130,0.85)' : 'rgba(194,89,59,0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(streamX + 6, sy);
      ctx.lineTo(290, sy);
      ctx.stroke();
      ctx.fillStyle = dark ? '#d8b982' : '#c2593b';
      ctx.beginPath();
      ctx.arc(streamX + 6, sy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#dcd3c4' : '#231f1c';
      ctx.fillText(
        `${d.scaleStale || !Number.isFinite(d.cupFlow) ? '—' : d.cupFlow.toFixed(1)} g/s`,
        298,
        sy + 4,
      );
    }

  }

  // =========================================================================
  // =========================================================================
  drawSteamPitcher(ctx, d) {
    const isNaked = d.theme === 'naked';
    const active = d.active;
    const purging = d.purging;
    const cx = 198;
    const cy = 186;
    const ringR = 136;
    const accent = isNaked ? '#d8b982' : '#c2593b';
    const track = isNaked ? 'rgba(216,185,130,0.16)' : 'rgba(35,31,28,0.12)';
    const bgRgb = isNaked ? '18,17,16' : '243,239,230';

    const pitcherImg = isNaked ? ASSETS.nakedPitcher : ASSETS.cremaPitcher;
    if (isLoaded(pitcherImg)) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ringR - 6, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(pitcherPlate(pitcherImg, isNaked), cx - 134, cy - 134, 268, 268);
      const radMask = ctx.createRadialGradient(cx, cy, ringR - 36, cx, cy, ringR - 5);
      radMask.addColorStop(0, `rgba(${bgRgb},0)`);
      radMask.addColorStop(1, `rgba(${bgRgb},1)`);
      ctx.fillStyle = radMask;
      ctx.fillRect(cx - ringR, cy - ringR, ringR * 2, ringR * 2);
      ctx.restore();
    }

    // The stamped mark is projected onto the pitcher wall in pitcherPlate().
    milk(ctx, this.frame, isNaked);
    if (isLoaded(ASSETS.cremaPitcher)) steel(ctx, isNaked);
    vapor(ctx, this.frame, 196, isNaked ? 146 : 151, isNaked, 'milk');
    ctx.strokeStyle = track;
    ctx.lineWidth = isNaked ? 3.5 : 5.5;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (d.progress > 0) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = isNaked ? 5.5 : 6.5;
      ctx.lineCap = 'round';
      if (isNaked) {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 14;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + (clamp(d.progress, 0, 100) / 100) * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = '700 34px ui-monospace, monospace';
    ctx.fillText(`${Math.floor(d.progress)}%`, cx, 362);

    ctx.fillStyle = isNaked ? '#9b9892' : '#7c7268';
    ctx.font = '14px ui-monospace, monospace';
    ctx.fillText(`${Math.floor(d.elapsed)} s / ${d.duration.toFixed(0)} s · ${d.temp}°C`, cx, 386);
  }

  // =========================================================================
  // SCENE 4: HOT WATER DISPENSER
  // =========================================================================
  drawHotWater(ctx, d) {
    const isNaked = d.theme === 'naked';
    const active = d.active;
    const fillPct = clamp(d.progress / 100, 0, 1);
    const cx = 198;
    const accent = isNaked ? '#4ca8f5' : '#4b759a';
    const track = isNaked ? 'rgba(76,168,245,0.16)' : 'rgba(75,117,154,0.15)';

    const spGrad = ctx.createLinearGradient(178, 0, 218, 0);
    spGrad.addColorStop(0, isNaked ? '#5a606b' : '#9c968e');
    spGrad.addColorStop(0.35, isNaked ? '#dce2eb' : '#f4f1eb');
    spGrad.addColorStop(0.75, isNaked ? '#858d99' : '#c0bab1');
    spGrad.addColorStop(1, isNaked ? '#494e58' : '#847e76');
    ctx.fillStyle = spGrad;
    const drawRoundRect = (x, y, w, h, radii) => {
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, radii);
        return;
      }
      const [tl, tr, br, bl] = Array.isArray(radii) ? radii : [radii, radii, radii, radii];
      ctx.moveTo(x + tl, y);
      ctx.lineTo(x + w - tr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
      ctx.lineTo(x + w, y + h - br);
      ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
      ctx.lineTo(x + bl, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
      ctx.lineTo(x, y + tl);
      ctx.quadraticCurveTo(x, y, x + tl, y);
      ctx.closePath();
    };
    ctx.beginPath();
    drawRoundRect(182, 0, 32, 46, [0, 0, 8, 8]);
    ctx.fill();
    ctx.beginPath();
    drawRoundRect(188, 44, 20, 18, [0, 0, 6, 6]);
    ctx.fill();

    const ringR = 132;
    const ringY = 200;
    ctx.strokeStyle = track;
    ctx.lineWidth = isNaked ? 3 : 5;
    ctx.beginPath();
    ctx.arc(cx, ringY, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (d.progress > 0) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = isNaked ? 4.5 : 6;
      ctx.lineCap = 'round';
      if (isNaked) {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.arc(cx, ringY, ringR, -Math.PI / 2, -Math.PI / 2 + fillPct * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const cupTop = 162;
    const cupBottom = 306;
    const waterH = fillPct * 124;
    const waterTopY = cupBottom - 6 - waterH;

    ctx.strokeStyle = isNaked ? 'rgba(255,255,255,0.22)' : 'rgba(130,122,114,0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cupTop, 64, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    waterFX(ctx, this.frame, waterTopY, isNaked);
    ctx.strokeStyle = isNaked ? 'rgba(255,255,255,0.34)' : 'rgba(130,122,114,0.45)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(134, cupTop);
    ctx.lineTo(145, 296);
    ctx.quadraticCurveTo(150, 314, cx, 314);
    ctx.quadraticCurveTo(246, 314, 251, 296);
    ctx.lineTo(262, cupTop);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(143, 180);
    ctx.lineTo(151, 288);
    ctx.stroke();
    vesselMark(ctx, isNaked, cx, 215, 76);

    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = '700 34px ui-monospace, monospace';
    ctx.fillText(`${d.dispensed} mL`, cx, 372);

    ctx.fillStyle = isNaked ? '#9b9892' : '#7c7268';
    ctx.font = '14px ui-monospace, monospace';
    ctx.fillText(`${d.dispensed === '—' ? '—' : Math.floor(d.progress) + '%'} · ${d.volume} mL · ${d.temp}°C`, cx, 397);
  }
}
// This state survives canvas remounts (theme, language, toast). It never
// changes bridge data. Only a new operation starts a new motion timeline.
function advanceMotion(state, d, now) {
  if (state.scene !== d.scene || (d.scene === 'brew' && !d.active && !d.held && !state.disposed)) {
    Object.assign(state, {
      scene: d.scene,
      on: false,
      start: now,
      stop: 0,
      flow: 0,
      seen: 0,
      prior: 0,
      formed: false,
      disposed: true,
      landed: false,
    });
  }
  const dt = clamp(now - (state.frame ?? now), 0, 0.1);
  state.frame = now;
  const brew = d.scene === 'brew';
  const flow = Math.max(0, Number(d.cupFlow) || 0);
  if (brew && d.active && !d.stale && !d.scaleStale && (flow > 0.04 || d.weight > state.prior + 0.01))
    state.seen = now + 0.3;
  if (!d.active && brew) state.seen = 0;
  state.prior = d.weight || 0;
  const on = brew ? d.active && state.seen > now : Boolean(d.active || d.purging);
  if (on && !state.on) {
    const resume = brew && (state.landed || (state.disposed && d.weight > 1));
    const offset = brew ? (resume ? 5.4 : 0.22) : d.scene === 'water' ? 0.65 : 0.38;
    state.formed = false;
    state.start = now - offset;
    state.stop = Infinity;
    state.flow = flow;
    state.disposed = false;
  } else if (!on && state.on) {
    state.stop = now - state.start;
    state.formed = state.stop > 3;
  }
  state.on = on;
  state.flow += (flow - state.flow) * (1 - exp(-dt * 9));
  const time = now - state.start;
  // A scale sample can precede the first visual drop, even during a flow gap.
  if (brew && !state.disposed && state.stop >= releases[0] && time >= firstArrival)
    state.landed = true;
  if (!on && time - state.stop > 3) state.disposed = true;
  return {
    time: state.disposed ? 0 : time,
    stop: state.disposed ? Infinity : state.stop,
    flow: state.flow,
    formed: state.formed,
    rest: state.disposed,
    landed: state.landed || Boolean(d.held && d.weight > 0 && state.disposed),
  };
}

const { sin, cos, PI, exp, sqrt } = Math,
  tau = 2 * PI;
const sat = (x) => clamp(x, 0, 1),
  smooth = (x) => sat(x) ** 2 * (3 - 2 * sat(x));
function oval(c, x, y, w, h, color, stroke = 0) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, tau);
  if (stroke) {
    c.strokeStyle = color;
    c.lineWidth = stroke;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}
function grad(g, ...colors) {
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
// A continuous profile down the falling stream. Each height sees an earlier
// emission time, so necks and bulges travel all the way to the cup.
const fall = 0.38,
  releases = [];
for (let at = 0.54; at < 5.6; ) {
  releases.push(at);
  at += (0.068 + 0.805 * exp(-0.86 * (at - 0.54))) * (1 + 0.058 * sin(at * 12.8));
}
function espresso(c, { time: t, stop, flow }, x, y, end) {
  const length = end - y,
    flight = fall * sqrt(length / 224);
  const packets = [];
  for (const at of releases) {
    const age = t - at,
      u = age / flight;
    if (at > stop || age < -0.37 || u > 1.24) continue;
    const gain = smooth((at - 1.35) / 3.45),
      size = 1 - smooth((at - 3.27) / 2.15);
    let i = releases.indexOf(at),
      accum = Math.min(0.37, i ? (at - releases[i - 1]) * 0.93 : 0.37);
    const growth = smooth(1 + age / accum);
    if (!growth || !size) continue;
    const z = 5 * growth + (length - 5) * (0.1 * sat(u * 0.8) * 1.25 + 0.9 * Math.max(u, 0) ** 2);
    const r = (4.4 + 0.28 * sin(13 * at)) * sqrt(growth) * (1 - 0.25 * sat(u)) * size;
    packets.push({
      z,
      r,
      h: r * (1.27 + 0.86 * sat(u) + gain * 1.25),
      tail: (6 + gain * gain * 121) * growth,
      gain,
    });
  }
  const left = [],
    right = [],
    light = [];
  function strokeBody() {
    if (left.length > 1) {
      const g = grad(
        c.createLinearGradient(x - 3.5, y, x + 3.5, y),
        '#431300',
        '#8e390a',
        '#d07824',
        '#9a410d',
        '#622100',
      );
      c.fillStyle = g;
      c.beginPath();
      for (const p of left) c.lineTo(...p);
      for (let i = right.length - 1; i >= 0; i--) c.lineTo(...right[i]);
      c.closePath();
      c.fill();
      c.strokeStyle = '#ffcf8078';
      c.lineWidth = 0.76;
      c.beginPath();
      for (const p of light) c.lineTo(...p);
      c.stroke();
    }
    left.length = right.length = light.length = 0;
  }
  for (let j = 0; j <= Math.ceil(length * 2); j++) {
    const d = Math.min(length, j * 0.5),
      v = d / length;
    const emit = t - (flight * (sqrt(0.0025 + 0.9 * v) - 0.05)) / 0.9;
    const connected = smooth((emit - 2.96) / 1.49) * (1 - smooth((emit - stop + 0.12) / 0.16));
    const core =
      connected *
      (0.87 + 2.95 * smooth((emit - 2.4) / 2.4) * clamp(flow / 1.9, 0.14, 1.25)) *
      (0.58 + 0.46 * exp(-v * 5)) *
      (1 + 0.043 * sin(emit * 19) + 0.034 * cos(emit * 31));
    let energy = core * core;
    for (const p of packets) {
      const dz = p.z - d,
        k = dz / p.h;
      const belly = p.r * sqrt(Math.max(0, 1 - k * k));
      const tail =
        dz > 0 ? p.r * (0.31 + 0.25 * p.gain) * exp(-dz / p.tail) * smooth((p.tail * 1.65 - dz) / 5) : 0;
      energy += belly * belly + tail * tail;
    }
    const r = sqrt(energy);
    if (r < 0.16) {
      strokeBody();
      continue;
    }
    const X = x + v * (0.46 * sin(emit * 6) + 0.35 * cos(emit * 9)),
      Y = y + d;
    left.push([X - r, Y]);
    right.push([X + r, Y]);
    light.push([X - 0.36 * r, Y]);
  }
  strokeBody();

}
function jet(c, frame, x, y, end) {
  const { time: t, stop } = frame;
  if (frame.rest) return;
  espresso(c, frame, x, y, end);
  for (let [s, r] of frame.formed
    ? [
        [stop + 0.18, 3.1],
        [stop + 0.76, 2.1],
      ]
    : []) {
    let p = (t - s) / 0.39;
    if (p > 0 && p < 1.56) {
      let h = sat(p - 1) / 0.56,
        Y = y + 3 + (end - y - 3) * h * h,
        R = r * sqrt(sat(p));
      oval(c, x, Y, R, R * (1.4 + h), '#91410f');
      oval(c, x - 0.32 * R, Y - 0.4 * R, R * 0.26, R * 0.58, '#ffedc7bd');
    }
  }
}
function vesselMark(c, dark, x, y, width) {
  const img = dark ? ASSETS.markLight : ASSETS.markDark;
  if (!isLoaded(img)) return;
  c.save();
  c.globalAlpha = dark ? .94 : .88;
  c.drawImage(img,x-width/2,y-width*.235,width,width*.47);
  c.restore();
}
// Approximate beverage volume from grams, independently of recipe completion.
function cupFraction(weight) {
  return Number.isFinite(weight) ? sat(weight / 200) : 0;
}
// Surface grain stays fixed to the cup. A small local disturbance follows
// the stream, with diffuse wall reflections at the far edge.
function crema(c,x,y,w,h,frame,dark) {
  c.save();
  c.translate(x,y);
  c.scale(w,h);
  oval(c,0,0,1,1,'#854519');
  c.clip();
  if(isLoaded(ASSETS.cremaSurface)) c.drawImage(ASSETS.cremaSurface,-1,-1,2,2);
  c.fillStyle=grad(c.createLinearGradient(0,-1,0,1),dark?'#28100488':'#4117026b','#41140111','#ffcc870a','#43100019');
  c.fillRect(-1,-1,2,2);
  c.fillStyle=grad(c.createRadialGradient(0,0,.84,0,0,1),'#44140000','#59280b0a','#321100b0');
  c.fillRect(-1,-1,2,2);
  // Local depression and changing glints fade after flow ceases.
  const t=frame.time;
  const energy=frame.rest ? 0 : smooth((t-1.05)/2.6)*sat(frame.flow/1.4)*exp(-Math.max(0,t-frame.stop)*4);
  if(energy>.01) {
    c.globalAlpha=energy;
    const a=.22+.018*sin(t*8)+.009*cos(t*5);
    const dx=.012*sin(t*4.3), dy=.018*cos(t*6.1);
    const dimple=c.createRadialGradient(dx,dy,.01,dx,dy,a);
    dimple.addColorStop(0,'#300f02e0');
    dimple.addColorStop(.27,'#572305a0');
    dimple.addColorStop(.65,'#ebaf6548');
    dimple.addColorStop(1,'#f4c87c00');
    oval(c,dx,dy,a,a,dimple);
    for(let i=0;i<9;i++){
      const f=(i*.618+t*.58)%1, b=i*2.4+.14*sin(t*3+i);
      const r=.06+f*.25;
      c.globalAlpha=energy*sin(PI*f)*.5;
      oval(c,r*cos(b),r*sin(b),.013,.008,'#ffdda3');
    }
  }
  c.restore();
}

const BASKET_CX = 262.5;
const BASKET_HALF_W = 59.5;
function basketFilterY(x) {
  const u = (x - BASKET_CX) / BASKET_HALF_W;
  return 200.2 - 11.4*u*u - 2.8*u*u*u*u;
}
function traceBasketCurve(c, fn, x0, x1, steps, move) {
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const y = fn(x);
    if (i === 0 && move) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
}
function drawHead(c) {
  if (!isLoaded(ASSETS.portafilter3d)) return;
  c.save();
  placeBasket(c);
  scaleHead(c);
  c.drawImage(ASSETS.portafilter3d,0,0,490,300);
  drawResinGrip(c);
  c.lineWidth=1.35;
  for(const radius of [15,28,41]){
    c.beginPath();
    c.ellipse(262.5,101,radius,radius*.40,0,0,Math.PI*2);
    c.strokeStyle='rgba(240,193,116,.45)';
    c.stroke();
  }
  c.restore();
}
// Local bottomless extraction root strictly below the filter screen bottom edge.
// Reuses the shared `releases`, `jet`, and `frame` timeline so early drops,
// steady convergence, and stop tail-off stay synchronized in both themes.
function drawBasketExtraction(ctx, frame, dark, sx, cx) {
  if (!frame || frame.rest) return;
  const { time: t, stop, flow, formed } = frame;
  const stopping = Number.isFinite(stop);
  const afterStop = stopping ? Math.max(0, t - stop) : 0;
  const wetDecay = stopping ? 1 - smooth((afterStop - (formed ? 0.55 : 0.12)) / (formed ? 1.55 : 0.85)) : 1;
  if (wetDecay <= 0.002) return;

  const y0 = basketFilterY(cx);
  const flowNorm = clamp(flow / 1.9, 0.14, 1.25);
  const connected = smooth((t - 2.96) / 1.49) * (1 - smooth((t - stop + 0.12) / 0.16));
  const breath = 1 + 0.035 * sin(t * 5.2) + 0.022 * cos(t * 8.7);
  const jetR =
    connected > 0.001
      ? (connected *
          (0.87 + 2.95 * smooth((t - 2.4) / 2.4) * flowNorm) *
          1.04 *
          (1 + 0.043 * sin(t * 19) + 0.034 * cos(t * 31))) /
        sx
      : 0;

  ctx.save();
  // Strictly clip to the region below the filter screen lower edge.
  ctx.beginPath();
  traceBasketCurve(ctx, (x) => basketFilterY(x) - 0.15, 224, 301, 24, true);
  ctx.lineTo(301, 236);
  ctx.lineTo(224, 236);
  ctx.closePath();
  ctx.clip();

  // 1. Early asymmetric beads on nearby holes, converging toward the center.
  const beadFade = (1 - smooth((t - 3.35) / 1.05)) * wetDecay;
  if (beadFade > 0.005) {
    const holeOffsets = [-5.4, 1.5, 6.2];
    for (let i = 0; i < releases.length; i++) {
      const at = releases[i];
      if (at > stop || at > 4.2) continue;
      const age = t - at;
      if (age < -0.44 || age > 0.34) continue;
      const accum = Math.min(0.37, i ? (at - releases[i - 1]) * 0.93 : 0.37);
      const grow = smooth(1 + age / accum);
      const detach = smooth(age / 0.24);
      const converge = smooth((at - 1.15) / 2.1);
      const xOff = holeOffsets[i % holeOffsets.length] * (1 - converge);
      const bx = cx + xOff;
      const by = basketFilterY(bx);
      const scaleVar = 0.88 + 0.18 * (i % 3 === 1 ? 1 : i % 3 === 0 ? 0.5 : 0);
      const r = (1.6 + 1.45 * grow) * scaleVar * (1 - 0.55 * detach);
      const dropY = by + 0.8 + 2.4 * grow + 5.2 * detach * detach;
      const alpha = beadFade * (1 - detach * 0.88) * smooth(grow / 0.2);
      if (alpha > 0.01 && r > 0.35) {
        ctx.save();
        ctx.globalAlpha = alpha;
        // Thin dark neck from filter pore to pendant bead
        ctx.strokeStyle = dark ? '#3a1405' : '#431806';
        ctx.lineWidth = Math.max(0.55, r * (0.65 - 0.45 * detach));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by - 0.2);
        ctx.quadraticCurveTo(bx + (cx - bx) * 0.25 * detach, (by + dropY) * 0.5, bx + (cx - bx) * 0.45 * detach, dropY);
        ctx.stroke();

        const bxDrop = bx + (cx - bx) * 0.45 * detach;
        const bg = ctx.createRadialGradient(bxDrop - r * 0.3, dropY - r * 0.25, 0.2, bxDrop, dropY, r * 1.35);
        bg.addColorStop(0, '#8d3c11');
        bg.addColorStop(0.55, '#4b1a06');
        bg.addColorStop(1, '#240b03');
        oval(ctx, bxDrop, dropY, r * 0.92, r * (1.12 + 0.45 * detach), bg);
        // Subtle narrow dark-gold left-side reflection
        oval(ctx, bxDrop - r * 0.34, dropY - r * 0.12, r * 0.2, r * 0.45, 'rgba(218,154,78,0.52)');
        ctx.restore();
      }
    }

    // 2 smaller companion beads swelling asynchronously at neighboring pores
    const compPores = [
      [-6.8, 0.48, 0.72],
      [4.9, 0.82, 0.64],
    ];
    for (let k = 0; k < compPores.length; k++) {
      const [ox, delay, sz] = compPores[k];
      const swell = smooth((t - delay) / 0.55) * (1 - smooth((t - 2.9 - k * 0.35) / 0.9)) * wetDecay;
      if (swell <= 0.01) continue;
      const pulse = 0.78 + 0.22 * sin(t * (3.4 + k * 1.1) + k * 2.1);
      const bx = cx + ox * (1 - 0.45 * smooth((t - 1.6) / 1.8));
      const by = basketFilterY(bx);
      const r = (1.15 + 0.95 * swell * pulse) * sz;
      ctx.save();
      ctx.globalAlpha = swell * 0.92;
      oval(ctx, bx, by + r * 0.85, r * 0.95, r * 1.08, '#3c1405');
      oval(ctx, bx - r * 0.3, by + r * 0.75, r * 0.18, r * 0.36, 'rgba(214,148,72,0.42)');
      ctx.restore();
    }
  }

  // 2. Steady convergence root: slender asymmetric strands meeting into the jet.
  if (connected > 0.008) {
    const shrink = stopping ? 1 - smooth(afterStop / 0.24) * 0.42 : 1;
    // Contact width ~15.6 units at 1.7 g/s (within 12..20), vertical convergence ~7.0 units (within 5..9).
    const halfW = (6.6 + 1.55 * flowNorm) * (0.72 + 0.28 * connected) * shrink * breath;
    const convH = (6.2 + 1.1 * flowNorm) * (0.8 + 0.2 * connected);
    const yBot = y0 + convH;
    const botR = Math.max(1.2, jetR);

    // Subtle dark wet contact shadow strictly at the bottom lip of the active pores
    ctx.save();
    ctx.globalAlpha = connected * 0.55 * shrink;
    oval(ctx, cx + 0.3, y0 + 0.45, halfW * 0.96, 1.05, '#260b03');
    ctx.restore();

    // Organic converging core envelope (slightly asymmetric, no wide bowl or triangle)
    const lTop = cx - halfW * (0.96 + 0.04 * sin(t * 3.7));
    const rTop = cx + halfW * (1.03 + 0.04 * cos(t * 4.3));
    const lY = basketFilterY(lTop);
    const rY = basketFilterY(rTop);

    const rootGrad = grad(
      ctx.createLinearGradient(cx - halfW, y0, cx + halfW, y0),
      '#2e0d03',
      '#6d2908',
      '#a85417',
      '#6a2808',
      '#351003',
    );
    ctx.save();
    ctx.globalAlpha = smooth(connected / 0.25);
    ctx.fillStyle = rootGrad;
    ctx.beginPath();
    ctx.moveTo(lTop, lY - 0.1);
    ctx.bezierCurveTo(
      lTop + (cx - botR - lTop) * 0.52,
      lY + convH * 0.32,
      cx - botR * 1.06,
      yBot - convH * 0.34,
      cx - botR,
      yBot,
    );
    ctx.lineTo(cx + botR, yBot);
    ctx.bezierCurveTo(
      cx + botR * 1.06,
      yBot - convH * 0.34,
      rTop + (cx + botR - rTop) * 0.52,
      rY + convH * 0.32,
      rTop,
      rY - 0.1,
    );
    ctx.closePath();
    ctx.fill();

    // 5 slender, unequal-width, slightly phase-offset strands converging along the lower edge
    const strands = [
      [-0.92, -0.78, 1.35, 0.0, '#441605'],
      [-0.44, -0.34, 1.65, 1.4, '#6b2908'],
      [0.06, 0.02, 1.85, 2.7, '#7d340c'],
      [0.52, 0.38, 1.5, 4.1, '#5d2107'],
      [0.95, 0.78, 1.25, 5.2, '#3d1304'],
    ];
    for (const [uTop, uBot, wBase, ph, col] of strands) {
      const sway = 0.28 * sin(t * 6.4 + ph);
      const x1 = cx + uTop * halfW + sway;
      const y1 = basketFilterY(x1);
      const x2 = cx + uBot * botR;
      const lw = wBase * (0.75 + 0.25 * flowNorm) * (0.9 + 0.1 * sin(t * 8.1 + ph));
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1 - 0.1);
      ctx.bezierCurveTo(x1 + (x2 - x1) * 0.42, y1 + convH * 0.38, x2, yBot - convH * 0.28, x2, yBot + 0.6);
      ctx.stroke();
    }

    // Narrow, short, dark-gold left-side highlight on the converging filaments (never across the filter)
    const hlAlpha = (dark ? 0.58 : 0.48) * connected * (0.88 + 0.12 * sin(t * 7.3));
    ctx.strokeStyle = `rgba(222,158,78,${hlAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.85;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - halfW * 0.52, basketFilterY(cx - halfW * 0.52) + 0.8);
    ctx.bezierCurveTo(
      cx - halfW * 0.38,
      y0 + convH * 0.44,
      cx - botR * 0.42,
      yBot - convH * 0.22,
      cx - botR * 0.36,
      yBot + 0.4,
    );
    ctx.stroke();

    ctx.strokeStyle = `rgba(212,142,66,${(hlAlpha * 0.55).toFixed(3)})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(cx - halfW * 0.16, y0 + 1.2);
    ctx.quadraticCurveTo(cx - botR * 0.2, y0 + convH * 0.55, cx - botR * 0.28, yBot - 0.8);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Stop tail-off: subtle residual beads on last drops and gradual drying of wet specks.
  if (stopping && wetDecay > 0.01) {
    if (formed) {
      for (const [s, rMax] of [
        [stop + 0.18, 2.3],
        [stop + 0.76, 1.6],
      ]) {
        const p = (t - s) / 0.39;
        if (p > -0.15 && p < 1.15) {
          const swell = smooth((p + 0.15) / 0.45) * (1 - smooth((p - 0.85) / 0.3));
          const r = rMax * swell;
          if (r > 0.25) {
            ctx.save();
            ctx.globalAlpha = 0.9 * swell;
            oval(ctx, cx, y0 + r * 0.85, r * 0.85, r * 1.15, '#4c1b07');
            oval(ctx, cx - r * 0.28, y0 + r * 0.75, r * 0.18, r * 0.35, 'rgba(216,152,76,0.45)');
            ctx.restore();
          }
        }
      }
    }
    const specks = [
      [-4.1, 1.05],
      [0.4, 1.25],
      [4.5, 0.95],
    ];
    ctx.save();
    for (let i = 0; i < specks.length; i++) {
      const [ox, rBase] = specks[i];
      const bx = cx + ox;
      const by = basketFilterY(bx);
      const r = rBase * wetDecay;
      if (r < 0.2) continue;
      ctx.globalAlpha = 0.58 * wetDecay;
      oval(ctx, bx, by + r * 0.55, r * 1.1, r * 0.72, '#3a1405');
    }
    ctx.restore();
  }

  ctx.restore();
}


// The photographed grip is aligned along its own axis with the screw removed.
function drawResinGrip(c) {
  if (!isLoaded(ASSETS.resinGrip)) return;
  c.save();
  // Work in shaft coordinates. Both sides of the joint share the same projected axis.
  c.translate(118,177.1);
  c.rotate(-0.405);
  const metal = c.createLinearGradient(0,-35,0,35);
  for (const [pos,tone] of [[0,'#615f5a'],[.07,'#aaa9a5'],[.16,'#888781'],
    [.24,'#efeee6'],[.36,'#fffef6'],[.45,'#5c5b54'],[.53,'#87867f'],
    [.67,'#d0cdc4'],[.78,'#8d8c84'],[.88,'#3b342e'],[.96,'#826044'],[1,'#302821']])
    metal.addColorStop(pos,tone);
  // Projected cylindrical sleeve and the shadow at the shoulder.
  c.beginPath();
  c.moveTo(-1,-35);
  c.lineTo(6,-35);
  c.bezierCurveTo(23,-35,23,35,6,35);
  c.lineTo(-1,35);
  c.closePath();
  c.fillStyle = metal;
  c.fill();
  c.strokeStyle = '#27232077';
  c.lineWidth = .7;
  c.stroke();
  c.save();
  c.clip();
  function shoulder(offset) {
    c.beginPath();
    c.moveTo(-10+offset,-39);
    c.bezierCurveTo(15+offset,-39,15+offset,39,-10+offset,39);
  }
  // A turned rim catches light along the shaft-facing edge.
  for(const [offset,shade] of [[-1.8,'#302d2866'],[-.9,'#fffaf0a0']]){
    c.beginPath();
    c.moveTo(6+offset,-35);
    c.bezierCurveTo(23+offset,-35,23+offset,35,6+offset,35);
    c.strokeStyle=shade;
    c.lineWidth=.95;
    c.stroke();
  }
  shoulder(.7);
  c.strokeStyle = '#14111a90';
  c.lineWidth = 1.8;
  c.stroke();
  c.restore();
  shoulder(0);
  c.lineTo(-440,67);
  c.lineTo(-440,-67);
  c.closePath();
  c.clip();
  c.save();
  c.scale(-0.296/HEAD_SCALE,0.334/HEAD_SCALE);
  c.drawImage(ASSETS.resinGrip,-43,-213);
  c.restore();
  // Roll the resin edge into the sleeve with a narrow reflected bevel.
  c.beginPath(); c.rect(-440,-35,470,70); c.clip();
  c.lineCap = "round";
  for (const [width,alpha] of [[12,.05],[8,.10],[5,.16],[2,.32]]) {
    shoulder(0);
    c.strokeStyle = 'rgba(9,8,22,'+alpha+')';
    c.lineWidth = width;
    c.stroke();
  }
  shoulder(-3);
  c.strokeStyle = grad(c.createLinearGradient(0,-39,0,39),'#ffffff00','#efeeff56','#aba5dc18','#12132233','#e0d9ff35');
  c.lineWidth = .85;
  c.stroke();
  c.restore();
}
// Compress the hidden depth below the near rim for the illustration only.
// A first drop can land before the scale registers a positive weight.
const firstArrival = releases[0] + fall * sqrt((RIM_Y + CUP_RY - 164.2)/224);
function visibleSurface(frame,p) {
  const floor = RIM_Y + CUP_RY;
  const arrival = firstArrival;
  const landed = !frame.rest && frame.stop >= releases[0] && frame.time >= arrival;
  const first = landed ? .00025*smooth((frame.time-arrival)/.14) : 0;
  const amount = (frame.landed ?? landed) ? Math.max(first,p) : 0;
  const surface = coffeeSurface(amount);
  const {h} = surface;
  // Reserve part of the visible depth for espresso-sized pours. Keep
  // a linear component throughout so longer shots continue to rise.
  const rise = .35*amount + .65*smooth(amount/.23);
  surface.level = floor - (floor-RIM_Y)*rise;
  const spread = .76+.24*smooth(h/39);
  surface.rx *= spread;
  surface.ry *= spread;
  return surface;
}
function porcelainPour(c, frame, p, dark) {
  const cup = dark ? ASSETS.noir : ASSETS.porcelain;
  if (isLoaded(cup)) c.drawImage(cup,OUTLET_X-134,CUP_Y-55,320,200);
  const {level,rx,ry} = visibleSurface(frame,p);
  c.save();
  c.beginPath();
  c.ellipse(OUTLET_X,RIM_Y,CUP_RX,CUP_RY,0,0,tau);
  c.clip();
  if (rx > 0) {
    crema(c, OUTLET_X, level, rx, ry, frame, dark);
  }
  c.restore();
  c.save();
  c.beginPath();
  c.moveTo(OUTLET_X-CUP_RX,155);
  c.lineTo(OUTLET_X+CUP_RX,155);
  c.lineTo(OUTLET_X+CUP_RX,RIM_Y);
  c.ellipse(OUTLET_X, RIM_Y, CUP_RX, CUP_RY, 0, 0, PI);
  c.closePath();
  c.clip();
  vapor(c, frame, 201, Math.min(level - 1,RIM_Y), dark, 'coffee');
  jet(c, frame, 201, 164.2, level);
  c.restore();
  if (isLoaded(ASSETS.portafilter3d)) {
    c.save();
    placeBasket(c);
    drawBasketExtraction(c, frame, true, 368 / 490, (OUTLET_X - 4) / (368 / 490));
    c.restore();
  }
}
// Local milk surface in pitcher coordinates. Light is evaluated from the
// moving surface normal, then the near rim and steam wand occlude it.
const foam = document.createElement('canvas'),
  fw = (foam.width = 112),
  fh = (foam.height = 60);
const fc = foam.getContext('2d'),
  pixels = fc.createImageData(fw, fh),
  heightMap = new Float32Array(fw * fh);
const MILK_SIN_N = 4096,
  MILK_SIN_MASK = MILK_SIN_N - 1,
  MILK_SIN_Q = MILK_SIN_N >> 2,
  MILK_SIN_HALF = MILK_SIN_N >> 1,
  MILK_SIN_SCALE = MILK_SIN_N / tau;
const milkSin = new Float32Array(MILK_SIN_N);
for (let i = 0; i < MILK_SIN_N; i++) milkSin[i] = sin((i / MILK_SIN_N) * tau);
const MILK_EXP_N = 1024,
  MILK_EXP_SCALE = MILK_EXP_N / 8;
const milkExp = new Float32Array(MILK_EXP_N + 1);
for (let i = 0; i <= MILK_EXP_N; i++) milkExp[i] = exp(-i / MILK_EXP_SCALE);
const milkGrid = (() => {
  const idx = [],
    xs = [],
    ys = [],
    walls = [],
    statics = [],
    baseLums = [];
  const buf = pixels.data;
  for (let j = 1; j < fh - 1; j++) {
    const Y = (j - 30) / 27,
      y2 = Y * Y;
    for (let i = 1; i < fw - 1; i++) {
      const X = (i - 56) / 51.5,
        r0 = X * X + y2;
      if (r0 >= 1) continue;
      const n = j * fw + i;
      const dip = exp(-((X + 0.21) ** 2 + (Y - 0.055) ** 2) * 46);
      idx.push(n);
      xs.push(X);
      ys.push(Y);
      walls.push(1 - smooth((r0 - 0.64) / 0.36));
      statics.push(-0.11 * dip + 0.05 * r0);
      baseLums.push(233 - 18 * r0 + 7 * Y);
      buf[n * 4 + 3] = 255 * (1 - smooth((r0 - 0.6) / 0.4));
    }
  }
  return {
    count: idx.length,
    idx: Int32Array.from(idx),
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    wall: Float32Array.from(walls),
    stat: Float32Array.from(statics),
    baseLum: Float32Array.from(baseLums),
  };
})();
const MILK_FLAT_SPEC =
  exp(-(0.32 * 0.32 + 0.46 * 0.46) * 9) * 30 + exp(-(0.62 * 0.62 + 0.24 * 0.24) * 15) * 20;
const MILK_BUBBLE_COUNT = 72;
const milkBubbles = Array.from({ length: MILK_BUBBLE_COUNT }, (_, i) => ({
  u0: i * 0.618034,
  speed: 0.07 + 0.023 * sin(i * 14),
  aRate: 5.8 + 2.3 * cos(i * 34),
  aSeed: i * 19,
  rBias: 0.092 * sin(i * 31),
  baseR: 0.28 + 0.94 * ((i * 13.83) % 1) ** 3,
}));
// Reuse the day wand geometry in both themes. Work in the 520-unit
// coordinate system of the original pitcher, keeping the handle fixed.
const pitcherPlates = [];
function pitcherPlate(img, dark) {
  const id = +dark;
  if (pitcherPlates[id]) return pitcherPlates[id];
  const plate = document.createElement('canvas');
  plate.width = plate.height = 520;
  const base = document.createElement('canvas');
  base.width = base.height = 520;
  const dest = base.getContext('2d');
  dest.drawImage(img, 0, 0, 520, 520);
  const c = plate.getContext('2d');
  c.save();
  c.beginPath();
  if (dark) {
    c.moveTo(355, 0);
    c.lineTo(304, 141);
    c.lineTo(275, 192);
    c.lineTo(282, 208);
    c.lineTo(325, 206);
    c.lineTo(347, 124);
    c.lineTo(436, 0);
  } else {
    c.moveTo(78, 0);
    c.lineTo(131, 42);
    c.lineTo(193, 212);
    c.lineTo(237, 216);
    c.lineTo(222, 158);
    c.lineTo(164, 0);
  }
  c.closePath();
  c.filter = 'blur(5px)';
  c.lineWidth = 10;
  c.stroke();
  c.fill();
  c.filter = 'none';
  c.globalCompositeOperation = 'source-in';
  c.translate(dark ? 516 : 518, 0);
  c.scale(-1, 1);
  c.drawImage(img, 0, 0, 520, 520);
  c.restore();
  dest.drawImage(plate, 0, 0);
  // Project the same flat master used to print the cup, once. The taper,
  // axis and viewpoint are measured separately for the two photographs.
  const mark=ASSETS.pitcherInk;
  if (!isLoaded(mark)) return base;
  const patch=dest.getImageData(160,244,190,140);
  const stamp=document.createElement('canvas');
  stamp.width=480;
  stamp.height=225;
  const sc=stamp.getContext('2d');
  sc.drawImage(mark,0,0);
  const ink=sc.getImageData(0,0,480,225).data;
  const pixels=patch.data;
  for(let y=0;y<140;y++) for(let x=0;x<190;x++){
    // Average each projected pixel footprint so the fine ESPRESSO strokes
    // survive the final reduction from the 520px plate to the steam dial.
    let coverage=0;
    for(let sy=0;sy<4;sy++) for(let sx=0;sx<4;sx++){
      const dy=y+(sy+.5)/4-(dark?99:101);
      const dx=x+(sx+.5)/4-(dark?94:95);
      const radius=(dark?116:114)+dy*.075;
      const angle=Math.asin(clamp(dx/radius,-1,1));
      const u=242.5+angle*365;
      const v=103.5+(dy+radius*.31*(1-cos(angle)))*3.82;
      if(u>=0 && u<480 && v>=0 && v<225)
        coverage+=ink[4*(Math.floor(v)*480+Math.floor(u))+3];
    }
    if(!coverage)continue;
    const i=4*(190*y+x);
    const light=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
    const pigment=dark?Math.min(241,185+light*.77):8+light*.135;
    const opacity=Math.pow(coverage/(16*255),.84)*.96;
    for(let k=0;k<3;k++)pixels[i+k]+=(pigment-pixels[i+k])*opacity;
  }
  dest.putImageData(patch,160,244);
  pitcherPlates[id] = base;
  return base;
}
const rodLayers = [];
function steel(out, dark) {
  const id = +dark;
  if (rodLayers[id]) {
    out.drawImage(rodLayers[id], 0, 0, 400, 220);
    return;
  }
  const layer = document.createElement('canvas');
  layer.width = 800;
  layer.height = 440;
  const c = layer.getContext('2d');
  c.scale(2, 2);
  c.save();
  // The surface centre is x=196 and the contact point is 11 units left.
  c.translate(185, dark ? 148 : 153);
  c.scale(268 / 520, 268 / 520);
  c.translate(-215, -205);
  c.beginPath();
  c.moveTo(92, 0);
  c.bezierCurveTo(144, 19, 143, 40, 156, 74);
  c.lineTo(195, 182);
  c.lineTo(198, 198);
  c.bezierCurveTo(203, 207, 222, 212, 229, 205);
  c.quadraticCurveTo(235, 201, 224, 182);
  c.lineTo(219, 173);
  c.lineTo(176, 50);
  c.quadraticCurveTo(165, 14, 142, 0);
  c.closePath();
  c.clip();
  c.drawImage(ASSETS.cremaPitcher, 0, 0, 520, 520);
  if (dark) {
    c.fillStyle = '#18202d33';
    c.fillRect(0, 0, 520, 520);
  }
  c.restore();
  c.globalCompositeOperation = 'destination-in';
  c.fillStyle = grad(c.createRadialGradient(198, 186, 98, 198, 186, 129), '#fff', '#ffffffad', '#ffffff00');
  c.fillRect(0, 0, 400, 220);
  rodLayers[id] = layer;
  out.drawImage(layer, 0, 0, 400, 220);
}

function milk(c, { time: t, stop }, dark) {
  const x = 196,
    y = dark ? 147 : 152,
    dir = 1;
  const age = Math.max(0, t - 0.38),
    coast = Math.max(0, t - stop);
  const drift = 6.24 * (age - 0.46 * (1 - exp(-age / 0.46)) - coast + 0.52 * (1 - exp(-coast / 0.52)));
  const phase = drift * 3.2;
  const k = smooth(age / 1.25) * exp(-coast * 1.9),
    fine = smooth(age / 7);
  const cx = 0.09 + 0.046 * sin(drift * 1.23),
    cy = 0.085 + 0.054 * cos(drift * 0.97);
  const depth = 0.32 + 0.04 * sin(drift * 1.87);
  const { count, idx, x: gx, y: gy, wall: gWall, stat: gStat, baseLum } = milkGrid;
  const buf = pixels.data;
  if (k > 1e-4) {
    const d73 = drift * 0.73,
      d61 = drift * 0.61,
      p039 = phase * 0.39,
      p078 = phase * 0.78,
      p2 = phase * 2;
    for (let m = 0; m < count; m++) {
      const u = gx[m] - cx,
        v = gy[m] - cy,
        r2 = u * u + v * v,
        r = sqrt(r2),
        a = Math.atan2(v, u);
      const angle =
        a -
        phase +
        r * 3.65 +
        0.26 * milkSin[((d73 + a * 2 - r * 4) * MILK_SIN_SCALE) & MILK_SIN_MASK] +
        0.12 * milkSin[((r * 9 + phase) * MILK_SIN_SCALE) & MILK_SIN_MASK];
      const wave =
        milkSin[
          ((angle * 2 + 0.64 * milkSin[((d61 + r * 7) * MILK_SIN_SCALE) & MILK_SIN_MASK]) * MILK_SIN_SCALE) &
            MILK_SIN_MASK
        ] +
        0.4 * milkSin[((3 * angle + r * 4 - p039) * MILK_SIN_SCALE + MILK_SIN_Q) & MILK_SIN_MASK];
      const folds = milkSin[((16 * r - p2 + 2 * a + 0.86 * wave) * MILK_SIN_SCALE) & MILK_SIN_MASK];
      const roll =
        0.078 * wave +
        0.011 * folds +
        0.07 * milkSin[((a - p078 + r * 3) * MILK_SIN_SCALE + MILK_SIN_Q) & MILK_SIN_MASK];
      let sr = r * 4;
      sr = sr < 1 ? sr * sr * (3 - 2 * sr) : 1;
      const er = r2 * 13;
      const core = er < 8 ? -depth * milkExp[(er * MILK_EXP_SCALE + 0.5) | 0] : 0;
      heightMap[idx[m]] = k * gWall[m] * (core + roll * sr + gStat[m]);
    }
    for (let m = 0; m < count; m++) {
      const n = idx[m];
      const dx = (heightMap[n + 1] - heightMap[n - 1]) * 21.5,
        dy = (heightMap[n + fw] - heightMap[n - fw]) * 11.5;
      const z = 1 / sqrt(1 + dx * dx + dy * dy);
      const dxD = dx * dir;
      const sx = dxD - 0.32,
        sy = dy - 0.46,
        s2 = (sx * sx + sy * sy) * 9;
      const spec = s2 < 8 ? milkExp[(s2 * MILK_EXP_SCALE + 0.5) | 0] : 0;
      const hx = dxD + 0.62,
        hy = dy + 0.24,
        h2 = (hx * hx + hy * hy) * 15;
      const shine = h2 < 8 ? milkExp[(h2 * MILK_EXP_SCALE + 0.5) | 0] : 0;
      const lum =
        baseLum[m] +
        z * (dxD * 12 + dy * 15) +
        heightMap[n] * 105 +
        spec * 30 +
        shine * 20 -
        13 * (1 - z);
      const p = n << 2;
      buf[p] = lum + 6;
      buf[p + 1] = lum + 3;
      buf[p + 2] = lum - 5;
    }
  } else {
    for (let m = 0; m < count; m++) {
      const lum = baseLum[m] + MILK_FLAT_SPEC;
      const p = idx[m] << 2;
      buf[p] = lum + 6;
      buf[p + 1] = lum + 3;
      buf[p + 2] = lum - 5;
    }
  }
  fc.putImageData(pixels, 0, 0);
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.beginPath();
  c.ellipse(0, 0, 52, 27, 0, 0, tau);
  c.clip();
  c.globalAlpha = 0.97;
  c.drawImage(foam, -56, -30, 112, 60);
  c.save();
  c.translate(-11, 1);
  c.scale(1, 0.54);
  c.globalAlpha = 0.46 + 0.25 * k;
  oval(c, 0, 0, 14, 14, grad(c.createRadialGradient(0, 0, 0, 0, 0, 14), '#594532c9', '#97867595', '#e2d5c300'));
  oval(c, 0, 0, 10 + sin(drift * 3), 7, '#ffffff7a', 0.7);
  c.restore();
  // Bubbles enter near the tip, orbit inward and disappear into the roll.
  if (k > 0.005) {
    const rScale = 1 - 0.55 * fine,
      kAlpha = k * 0.76;
    c.strokeStyle = '#aa9980';
    c.lineWidth = 0.36;
    c.fillStyle = 'white';
    for (let i = 0; i < MILK_BUBBLE_COUNT; i++) {
      const b = milkBubbles[i];
      const u = (b.u0 + phase * b.speed) % 1;
      const sinPu = milkSin[(u * MILK_SIN_HALF) | 0];
      const alpha = kAlpha * sinPu;
      if (alpha < 0.015) continue;
      const a =
        2.86 +
        u * b.aRate +
        u * u * 3.5 +
        0.21 * milkSin[((b.aSeed + phase) * MILK_SIN_SCALE) & MILK_SIN_MASK];
      const r = (0.32 + 0.48 * sinPu) * (1 - u * u * u) + b.rBias;
      const aIdx = (a * MILK_SIN_SCALE) & MILK_SIN_MASK;
      const X = 51 * (cx + r * milkSin[(aIdx + MILK_SIN_Q) & MILK_SIN_MASK]),
        Y = 26 * (cy + r * milkSin[aIdx]);
      const R = b.baseR * rScale;
      c.globalAlpha = alpha;
      c.beginPath();
      c.ellipse(X, Y, R, R * 0.83, 0, 0, tau);
      c.stroke();
      c.beginPath();
      c.ellipse(X - 0.15, Y - 0.17, R * 0.68, R * 0.44, 0, 0, tau);
      c.fill();
    }
  }
  c.restore();
}
// Airborne mist follows rising columns with a shared low-frequency drift.
// A soft core and broad halo keep edges translucent against both themes.
const mistSprites = new Map();
function mistSprite(tone) {
  if (mistSprites.has(tone)) return mistSprites.get(tone);
  const a = document.createElement('canvas');
  a.width = a.height = 96;
  const g = a.getContext('2d'),
    f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [u, v] of [
    [0, 1],
    [0.24, 0.78],
    [0.55, 0.31],
    [0.82, 0.053],
    [1, 0],
  ])
    f.addColorStop(u, 'rgba(' + tone + ',' + v + ')');
  g.fillStyle = f;
  g.fillRect(0, 0, 96, 96);
  mistSprites.set(tone, a);
  return a;
}
function vapor(c, { time: t, stop }, x, y, dark, kind) {
  const brew = kind === 'coffee',
    milk = kind === 'milk';
  const onset = brew ? 0.89 : milk ? 0.62 : 0.84;
  const power =
    smooth((t - onset) / (brew ? 2.8 : 1.65)) * (1 - (milk ? 0.85 : 0.52) * smooth((t - stop) / 1.6));
  if (!power) return;
  const high = brew ? (dark ? 89 : 82) : milk ? 95 : 112;
  const stride = milk ? 1.38 : brew ? 0.81 : 1.06;
  const ink = mistSprite(dark ? '237,241,246' : '255,255,255'),
    shade = mistSprite('144,137,124');
  const amp = (milk ? 0.064 : brew ? 0.037 : 0.052) * power;
  c.save();
  for (let j = 0; j < 4; j++) {
    const seed = 2.34 * j + 0.3,
      base = (j - 1.5) * (milk ? 16 : brew ? 13 : 17);
    for (let i = 0; i < 40; i++) {
      const u = (i + 0.5) / 40,
        age = t * stride - u * 1.86;
      const puff = 0.56 + 0.24 * sin(age * 3.9 + seed) + 0.18 * cos(age * 6.7 - seed);
      const swirl = sin(age * 2.58 + seed + u * 2.1) + 0.44 * sin(6.1 * age + seed * 0.67);
      const X =
        x + base * (1 - 0.26 * u) + u * (13 * sin(age * 1.86 + 0.6) + 14 * swirl) + 4 * sin(seed + age * 2.4);
      const Y = y - high * u + u * 4 * cos(age * 4 + seed);
      const radius = 5.8 + u * (14 + 6 * sin(seed + age * 2.2)) + 4 * puff;
      const alpha =
        amp * puff * smooth(u / 0.16) * (1 - smooth((u - 0.33) / 0.67)) * smooth((age / stride - onset) * 2.6);
      if (alpha < 0.0005) continue;
      if (!dark) {
        c.globalAlpha = alpha * 0.63;
        c.drawImage(shade, X - radius * 1.16 + 3, Y - radius * 1.52, radius * 2.32, radius * 3.04);
      }
      c.globalAlpha = alpha * (dark ? 0.84 : 2.55);
      c.drawImage(ink, X - radius, Y - radius * 1.38, radius * 2, radius * 2.76);
    }
  }
  c.restore();
}
function waterFX(c, frame, y, dark) {
  const { time: t, stop } = frame;
  const x = 198,
    L = y - 62,
    H = 300 - y;
  const k = smooth((t - 0.84) / 0.19) * (1 - smooth((t - stop - 0.1) / 0.47)),
    rx = 48 + H * 0.087;
  const glint = dark ? '#dcf7ff' : '#ffffff',
    blue = dark ? '#8ad6ff' : '#558dab';
  c.save();
  c.beginPath();
  c.moveTo(138, 162);
  c.lineTo(148, 294);
  c.bezierCurveTo(151, 310, 245, 310, 248, 294);
  c.lineTo(258, 162);
  c.closePath();
  c.clip();
  if (H > 0.01) {
    c.fillStyle = grad(
      c.createLinearGradient(x - rx, y, x + rx, y),
      dark ? '#759ab299' : '#7599ac88',
      '#c1e7ee24',
      dark ? '#3867868a' : '#60a2c241',
      '#c8ecff48',
      dark ? '#80adce8a' : '#7fabb988',
    );
    c.fillRect(130, y, 140, H + 12);
    c.fillStyle = grad(
      c.createLinearGradient(0, y, 0, 309),
      dark ? '#81c2d95c' : '#74abcf69',
      '#85cfe512',
      dark ? '#629dbd70' : '#90adbc55',
    );
    c.fillRect(130, y, 140, H + 12);
    // Thin moving refractions at the base.
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      for (let i = -44; i <= 44; i++) {
        c.lineTo(198 + i, 304 - j * 1.2 - i * i * 0.002 + k * 1.1 * sin(i * 0.18 + t * 5 + j));
      }
      c.strokeStyle = '#ffffff5c';
      c.lineWidth = 0.85;
      c.stroke();
    }
    oval(
      c,
      x,
      y,
      rx,
      8.5,
      grad(
        c.createLinearGradient(x - rx, y, x + rx, y),
        dark ? '#6494ac' : '#9fbdc9',
        dark ? '#b5dfec' : '#e6f4f6',
        dark ? '#82b1cc' : '#b4d6df',
      ),
    );
    oval(c, x, y, rx, 8.5, '#ffffffb8', 0.85);
    c.save();
    c.translate(x, y);
    c.scale(1, 0.17);
    c.beginPath();
    c.arc(0, 0, rx, 0, tau);
    c.clip();
    for (let i = 0; i < 6; i++) {
      let u = (t * 0.95 + i / 6) % 1;
      c.globalAlpha = k * sin(PI * u) * 0.8;
      c.lineWidth = 1.45;
      c.beginPath();
      c.arc(0, 0, 4 + u * rx, i * 1.3 + u * 0.3, i * 1.3 + 4.8 + u * 0.3);
      c.strokeStyle = i % 2 ? glint : blue;
      c.stroke();
    }
    c.restore();
    // Entrained air follows the plunging jet and floats back up on both sides.
    c.save();
    c.globalAlpha = k;
    const plume = Math.min(H + 1, 53);
    c.fillStyle = grad(c.createLinearGradient(0, y, 0, y + plume), '#ffffffbf', '#cef6ff48', '#d5f8ff00');
    c.beginPath();
    c.moveTo(x - 4, y);
    c.lineTo(x - 12, y + plume);
    c.lineTo(x + 12, y + plume);
    c.lineTo(x + 4, y);
    c.fill();
    for (let i = 0; i < 104; i++) {
      let u = (i * 0.618 + t * (0.68 + 0.32 * sin(i * 43))) % 1;
      let X = x + sin(i * 18.7) * (3 + u * 39) + 1.7 * sin(t * 13 + i + u * 6);
      let Y = y + Math.min(H + 1, 14 + ((i * 13.48) % 43)) * sin(PI * sqrt(u));
      let r = (0.4 + 1.35 * ((i * 1.36) % 1) ** 3) * (0.55 + u);
      c.globalAlpha = k * sin(u * PI) * 0.86;
      oval(c, X, Y, r, r * 1.04, dark ? '#5995b44d' : '#48779973');
      oval(c, X, Y, r, r * 1.04, dark ? glint : '#5083a6', 0.56);
      oval(c, X - 0.23 * r, Y - 0.38 * r, r * 0.45, r * 0.38, 'white');
    }
    c.restore();
  }
  c.restore();
  // Tapered clear jet with travelling refracted streaks.
  if (t > 0.65 && t < stop + 0.24) {
    let a = sat((t - stop) / 0.24) ** 2,
      b = sat((t - 0.65) / 0.23) ** 2;
    function pt(u, s) {
      const age = t - 0.23 * sqrt(u),
        w = (5.5 - 2.65 * sqrt(u)) * (1 + 0.066 * sin(45 * age) + u * 0.095 * sin(73 * age));
      return [x + u * (0.72 * sin(18 * age) + 0.45 * cos(31 * age)) + s * w, 62 + u * L];
    }
    c.save();
    c.beginPath();
    for (let s of [-1, 1])
      for (let i = 0; i <= 85; i++) c.lineTo(...pt(a + ((b - a) * (s < 0 ? i : 85 - i)) / 85, s));
    c.closePath();
    c.fillStyle = grad(
      c.createLinearGradient(x - 4, 0, x + 4, 0),
      '#477e999c',
      '#c9f3ffc9',
      '#ffffff90',
      '#7eb1c67a',
      '#588ca495',
      '#e5f7ffcd',
    );
    c.fill();
    c.strokeStyle = dark ? '#c6f5ffa6' : '#6a9ab99c';
    c.lineWidth = 0.75;
    c.stroke();
    c.clip();
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      for (let i = 0; i <= 80; i++) {
        const u = i / 80,
          age = t - 0.23 * sqrt(u);
        c.lineTo(...pt(u, -0.76 + 0.48 * j + 0.15 * sin(34 * age + j * 4) + 0.09 * cos(57 * age)));
      }
      c.strokeStyle = ['#ffffffdc', '#70a2b584', '#f8ffffcb', '#ffffff9b'][j];
      c.lineWidth = j === 0 ? 1.5 : 0.88;
      c.stroke();
    }
    c.restore();
  }
  c.save();
  c.globalAlpha = k;
  oval(c, x, y, 6.4, 2.1, blue);
  oval(c, x, y, 5.5, 2, 'white', 1);
  for (let j = 0; j < 14; j++) {
    let u = (j * 0.618 + t * 3.4) % 1,
      s = j % 2 ? -1 : 1;
    c.globalAlpha = k * (1 - u) * 0.92;
    oval(
      c,
      x + s * (3 + u * (7 + (j % 8))),
      y - sin(PI * u) * (1.5 + (j % 5)),
      0.5 + (j % 3) * 0.19,
      0.94,
      glint,
    );
  }
  c.restore();
  for (let at of [stop + 0.19, stop + 0.53]) {
    let u = (t - at) / 0.32;
    if (u >= 0 && u < 1) {
      const Y = 63 + (y - 63) * sat((u - 0.32) / 0.68) ** 2;
      oval(c, x, Y, 2, 3.2, blue);
      oval(c, x - 0.52, Y, 1, 2.4, glint);
    } else if (u >= 1 && u < 2) {
      c.save();
      c.globalAlpha = 2 - u;
      oval(c, x, y, 4 + 30 * (u - 1), 1 + 4 * (u - 1), glint, 1);
      c.restore();
    }
  }
  vapor(c, frame, 198, Math.min(y, 171), dark, 'water');
}
