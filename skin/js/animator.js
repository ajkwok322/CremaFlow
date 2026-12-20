import { cfCupRate, cfRasterDensity } from './chart.js';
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

    const frame = motionFrame(this.motion,data,performance.now()/1000);
    this.frame = frame;

    const rect = this.size || this.canvas.getBoundingClientRect();
    let w = Math.max(220, rect.width);
    let h = Math.max(document.documentElement.dataset.glass?1:220,rect.height);
    const dpr=sceneDensity(w,h,data.scene);

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    w=this.canvas.width/dpr;
    h=this.canvas.height/dpr;
    // Wait for asset decoding before caching a stationary scene.
    const stable = frame.rest && Object.values(ASSETS).every((img) => img.complete);
    let key = null;
    if (stable) {
      // Only moving frames interpolate the track. Resting frames have scalar readings.
      const { track, ...view } = data;
      key = JSON.stringify([view, w, h, dpr]);
    }
    if (stable && key === this.idleKey) return;
    this.idleKey = key;
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const {ox,oy,scale}=centerView19(cupViewport(w,h,this.bleed,data),this.canvas,w,h);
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
    drawHead(ctx); wetPuck(ctx,d,this.frame);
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
    ctx.font = '650 15px -apple-system, system-ui, sans-serif';
    ctx.fillStyle = dark ? '#dcd3c4' : '#231f1c';
    ctx.textAlign = 'left';
    ctx.fillText(d.targetYield > 0 ? `${d.targetYield.toFixed(1)}g` : '—', rulerX - 2, dark ? 222 : 214);

    ctx.strokeStyle = dark ? '#ffffff40' : 'rgba(35,31,28,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rulerX, yForG(maxScale));
    ctx.lineTo(rulerX, yForG(0));
    ctx.stroke();

    ctx.font = '520 13px -apple-system, system-ui, sans-serif';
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
        ctx.fillStyle = dark ? '#cec4b3' : '#5f574f';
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
      ctx.font = '650 16px -apple-system, system-ui, sans-serif';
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

    drawHead(ctx); wetPuck(ctx,d,this.frame);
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
    ctx.lineWidth=1.10;
    for(const [x,y,knee,end,base] of [[201,84,264,290,40],[239,133,277,301,119]]){
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(knee,base);
      ctx.lineTo(end,base);
      ctx.stroke();
      oval(ctx,x,y,3.1,3.1,'#ead092');
    }
    ctx.restore();
    ctx.font = '620 17px -apple-system, system-ui, sans-serif';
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
      ctx.moveTo(streamX + 12, sy);
      ctx.lineTo(290, sy);
      ctx.stroke();
      ctx.fillStyle = dark ? '#d8b982' : '#c2593b';
      ctx.beginPath();
      ctx.arc(streamX + 12, sy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#dcd3c4' : '#231f1c';
      ctx.fillText(
        `${d.scaleStale || !Number.isFinite(d.cupFlow) ? '—' : cfCupRate(d.cupFlow)} g/s`,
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
    milk(ctx, this.frame, isNaked, d.flow);
    if (isLoaded(ASSETS.cremaPitcher)) steel(ctx, isNaked);
    rodLight(ctx,isNaked); milkContact(ctx,this.frame,isNaked,d.flow);
    vapor(ctx, this.frame, 196, isNaked ? 146 : 151, isNaked, 'milk');
    ctx.strokeStyle = track;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (d.progress > 0) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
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
    instrumentDial(ctx,cx,cy,ringR,accent,isNaked,d.progress);
  }

  // =========================================================================
  // SCENE 4: HOT WATER DISPENSER
  // =========================================================================
  drawHotWater(ctx, d) {
    const isNaked = d.theme === 'naked';
    const active = d.active;
    const fillPct = clamp(d.progress / 100, 0, 1);
    const cx = 198;
    const accent = isNaked ? '#87cbd2' : '#367384';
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
    drawRoundRect(182, -100, 32, 146, [0, 0, 8, 8]);
    ctx.fill();
    ctx.beginPath();
    drawRoundRect(188, 44, 20, 18, [0, 0, 6, 6]);
    ctx.fill();

    nozzle(ctx,isNaked);
    const ringR = 132;
    const ringY = 200;
    ctx.strokeStyle = track;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, ringY, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (d.progress > 0) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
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

    instrumentDial(ctx,cx,ringY,ringR,accent,isNaked,d.progress);
    const cupTop = 162;
    const cupBottom = 306;
    const waterH = glassHeight(d)*(this.frame.rest?1:smooth((this.frame.time-WATER_HIT)/.11));
    const waterTopY = cupBottom - 6 - waterH;

    ctx.strokeStyle = isNaked ? 'rgba(255,255,255,0.22)' : 'rgba(130,122,114,0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cupTop, 64, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    waterFX(ctx, {...this.frame, heat:d.temp}, waterTopY, isNaked);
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
    ctx.strokeStyle=grad(ctx.createLinearGradient(0,180,0,288),'#ffffff00','#ffffff8f','#ffffff1c','#ffffff77','#ffffff00');
    ctx.lineWidth=2.2;
    ctx.moveTo(143, 180);
    ctx.lineTo(151, 288);
    ctx.stroke();
    glassLight(ctx,this.frame,waterTopY,isNaked); vesselMark(ctx, isNaked, cx, 215, 76);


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
  if(!Number.isFinite(weight))return 0;
  if(weight<=100)return sat(weight/200);
  // Continuous slope at 100g. Keep headroom for the longest simulated drinks.
  const u=sat((weight-100)/150);
  return .5+.5*u*(1.5-.5*u);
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
  drawAsset(c,ASSETS.portafilter3d,0,0,490,300);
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

function porcelainPour(c, frame, p, dark) {
  const cup = dark ? ASSETS.noir : ASSETS.porcelain;
  if (isLoaded(cup)) drawAsset(c,cup,OUTLET_X-134,CUP_Y-55,320,200);
  const {level,rx,ry} = visibleSurface(frame,p);
  ceramicReflections(c,frame,dark,level,rx);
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
  if(frame.landed) vapor(c,{time:frame.time-frame.first+.89,stop:frame.stop-frame.first+.89},201,level-2,dark,'coffee');
  pourCoffee(c,frame,201,164.2,level);
  c.restore();
}
// Local milk surface in pitcher coordinates. Light is evaluated from the
// moving surface normal, then the near rim and steam wand occlude it.
const MILK_SIN_N = 32768,
  MILK_SIN_MASK = MILK_SIN_N - 1,
  MILK_SIN_Q = MILK_SIN_N >> 2,
  MILK_SIN_HALF = MILK_SIN_N >> 1,
  MILK_SIN_SCALE = MILK_SIN_N / tau;
const milkSin = new Float32Array(MILK_SIN_N);
for (let i = 0; i < MILK_SIN_N; i++) milkSin[i] = sin((i / MILK_SIN_N) * tau);
const MILK_EXP_N = 8192,
  MILK_EXP_SCALE = MILK_EXP_N / 8;
const milkExp = new Float32Array(MILK_EXP_N + 1);
for (let i = 0; i <= MILK_EXP_N; i++) milkExp[i] = exp(-i / MILK_EXP_SCALE);
const MILK_FLAT_SPEC =
  exp(-(0.32 * 0.32 + 0.46 * 0.46) * 9) * 30 + exp(-(0.62 * 0.62 + 0.24 * 0.24) * 15) * 20;
const MILK_BUBBLE_COUNT = 138;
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
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const scheduleIdle = typeof window.requestIdleCallback === 'function'
    ? (fn) => window.requestIdleCallback(fn, { timeout: 1500 })
    : (fn) => window.setTimeout(fn, 60);

  const warmPitcherPlate = (img, dark) => {
    let queued = false;
    const run = () => {
      if (queued || pitcherPlates[+dark]) return;
      if (!isLoaded(img) || !isLoaded(ASSETS.pitcherInk)) return;
      queued = true;
      scheduleIdle(() => {
        if (!pitcherPlates[+dark] && isLoaded(img) && isLoaded(ASSETS.pitcherInk)) {
          pitcherPlate(img, dark);
        }
      });
    };
    if (isLoaded(img) && isLoaded(ASSETS.pitcherInk)) {
      run();
    } else {
      if (img && !isLoaded(img) && typeof img.addEventListener === 'function') {
        img.addEventListener('load', run, { once: true });
      }
      if (ASSETS.pitcherInk && !isLoaded(ASSETS.pitcherInk) && typeof ASSETS.pitcherInk.addEventListener === 'function') {
        ASSETS.pitcherInk.addEventListener('load', run, { once: true });
      }
    }
  };

  const darkFirst = document.documentElement?.dataset?.theme === 'naked';
  const warmOrder = darkFirst
    ? [[ASSETS.nakedPitcher, true], [ASSETS.cremaPitcher, false]]
    : [[ASSETS.cremaPitcher, false], [ASSETS.nakedPitcher, true]];
  for (const [img, dark] of warmOrder) {
    warmPitcherPlate(img, dark);
  }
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

function milk(c, { time: t, stop }, dark, flow) {
  const {foam,fc,fw,pixels,heightMap,milkGrid,density}=milkSurface(c);
  const drive=clamp((flow||2.4)/2.4,.45,1.5);
  const x = 196,
    y = dark ? 147 : 152,
    dir = 1;
  const age = Math.max(0, t - 0.38),
    coast = Math.max(0, t - stop);
  const drift = 6.24 * (age - 0.46 * (1 - exp(-(age-coast) / 0.46)) - coast + 0.52 * (1-exp(-(age-coast)/.46))*(1-exp(-coast/.52)));
  const phase = drift * (2.92*drive);
  const k = smooth((age-coast)/1.25) * exp(-coast*1.9)*(1-smooth((coast-1.1)/1.22)),
    fine = smooth(Math.max(0,age-coast) * drive / 12);
  const cx = 0.09 + 0.046 * sin(drift * 1.23),
    cy = 0.085 + 0.054 * cos(drift * 0.97);
  const depth = 0.42 * drive + 0.05 * sin(drift * 1.87);
  const { count, idx, x: gx, y: gy, wall: gWall, stat: gStat, baseLum } = milkGrid;
  const buf = pixels.data;
  if (k > 1e-4) {
    const d73 = drift * 0.73,
      d61 = drift * 0.61,
      p039 = phase * 0.39,
      p078 = phase * 0.78,
      p2 = phase * 2;
    const vertices=milkGrid.vertices, samples=vertices?.length??count;
    for (let sample=0;sample<samples;sample++){
      const m=vertices?vertices[sample]:sample;
      const u = gx[m] - cx,
        v = gy[m] - cy,
        r2 = u * u + v * v,
        r = sqrt(r2),
        a = Math.atan2(v, u);
      const angle =
        a - phase + r * 3.08 + 0.64 * sin(.49 * phase - 5.3*r) +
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
        0.092 * wave +
        0.011 * folds +
        0.07 * milkSin[((a - p078 + r * 3) * MILK_SIN_SCALE + MILK_SIN_Q) & MILK_SIN_MASK];
      let sr = r * 4;
      sr = sr < 1 ? sr * sr * (3 - 2 * sr) : 1;
      const er = r2 * 13;
      const core = er < 8 ? -depth * milkExp[(er * MILK_EXP_SCALE + 0.5) | 0] : 0;
      heightMap[idx[m]] = k * gWall[m] * (core + roll*sr*(1.23-.48*fine) + gStat[m] + .095*sr*sin(3*a-r*8+.32*phase)*r
              + .036*sin(9*u-5*v-phase*.41)*sin(3*v+phase*.27));
    }
    if(vertices)completeHeights(heightMap,fw);
    for (let m = 0; m < count; m++) {
      const n = idx[m];
      const dx = (heightMap[n + 1] - heightMap[n - 1]) * (21.5*density),
        dy = (heightMap[n + fw] - heightMap[n - fw]) * (11.5*density);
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
        z * (dxD * 14 + dy * 19) +
        heightMap[n] * 92 +
        spec * 23 +
        shine * 15 + 10*spec*spec*spec -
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
  c.translate(x, y - 3.2 * fine);
  c.scale(dir, 1 + .055*fine);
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
  milkFilm(c,phase,k,fine,cx,cy);
  // Bubbles enter near the tip, orbit inward and disappear into the roll.
  if (k > 0.005) {
    const rScale = 1 - 0.65 * fine,
      kAlpha = k * 0.51;
    c.strokeStyle = '#aa9980';
    c.lineWidth = 0.23;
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
        0.065 * milkSin[((b.aSeed + phase) * MILK_SIN_SCALE) & MILK_SIN_MASK];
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
function vapor(c, { time: t, stop, heat = 94 }, x, y, dark, kind) {
  const brew = kind === 'coffee',
    milk = kind === 'milk';
  const onset = brew ? 0.89 : milk ? 0.62 : WATER_HIT;
  const power =
    smooth((t - onset) / (brew ? 2.8 : 1.65)) * (1-smooth((t-stop-.14)/2.15));
  if (!power) return;
  const high = brew ? (dark ? 89 : 82) : milk ? 95 : 112;
  const stride = milk ? 1.38 : brew ? 0.81 : 1.06;
  const ink = mistSprite(dark ? '237,241,246' : '255,255,255'),
    shade = mistSprite('144,137,124');
  const amp = (milk ? 0.064 : brew ? 0.037 : 0.052*sat((heat-52)/42)) * power;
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
        amp * puff * (1-smooth((t-stop-u*1.62)/.86)) * smooth(u / 0.16) * (1 - smooth((u - 0.33) / 0.67)) * smooth((age / stride - onset) * 2.6);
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
  const k = smooth((t - WATER_HIT) / 0.19) * (1 - smooth((t - stop - 0.1) / 0.47)),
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
      dark ? '#759ab299' : '#817e7659',
      '#d3e3ed26',
      dark ? '#3867868a' : '#bfd1db35',
      '#bad9e545',
      dark ? '#80adce8a' : '#8a948c67',
    );
    c.fillRect(130, y, 140, H + 12);
    c.fillStyle = grad(
      c.createLinearGradient(0, y, 0, 309),
      dark ? '#81c2d95c' : '#95bbc533',
      '#85cfe512',
      dark ? '#629dbd70' : '#6687954c',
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
        dark ? '#6494ac' : '#aabbba',
        dark ? '#b5dfec' : '#f4f6f3',
        dark ? '#82b1cc' : '#bdcecd',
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
      let u = (t*(.83+.09*sin(i*11))+i*.3819) % 1;
      c.globalAlpha = k * sin(PI * u) * 0.8;
      c.lineWidth = 1.02;
      c.beginPath();
      c.ellipse(2*sin(i+t*4),1.5*cos(i*9+t*5),4+u*rx,(4+u*rx)*(.93+.09*sin(i)),.08*sin(i),i*1.6+u*.5,i*1.6+2.6+u*.8);
      c.strokeStyle = i % 2 ? glint : blue;
      c.stroke();
    }
    c.restore();
    waterCrown(c,x,y,rx,t,k,dark);
    // Entrained air follows the plunging jet and floats back up on both sides.
    c.save();
    c.globalAlpha = k;
    const plume = Math.min(H + 1, 53);
    aeration(c,x,y,plume,k,t);
    for (let i = 0; i < 132; i++) {
      let u = (i * 0.618 + t * (0.68 + 0.32 * sin(i * 43))) % 1;
      let X = x + sin(i * 18.7) * (3 + u * 39) + 1.7 * sin(t * 13 + i + u * 6);
      let Y = y + Math.min(H + 1, 14 + ((i * 13.48) % 43)) * sin(PI * u**.61)**1.35;
      let r = (0.16 + 1.38 * ((i * 1.3618) % 1) ** 5) * (0.55 + u);
      c.globalAlpha = k * sin(u * PI) * 0.86;
      oval(c, X, Y, r, r * 1.04, dark ? '#5995b44d' : '#53747a33');
      oval(c, X, Y, r, r * 1.04, dark ? glint : '#637e85a8', 0.37);
      oval(c, X - 0.23 * r, Y - 0.38 * r, r * 0.45, r * 0.38, 'white');
    }
    c.restore();
  }
  c.restore();
  // Tapered clear jet with travelling refracted streaks.
  if (t > 0.65 && t < stop + 0.24) {
    let a = sat((t - stop) / 0.24) ** 2,
      b = sat((t - 0.65) / (WATER_HIT-.65)) ** 2;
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
      '#63727688',
      '#d9f4f694',
      '#ffffff90',
      '#7eb1c67a',
      '#588ca495',
      '#e5f7ffcd',
    );
    c.fill();
    c.strokeStyle = dark ? '#c6f5ffa6' : '#77828388';
    c.lineWidth = 0.75;
    c.stroke();
    c.clip();
    refractedJet(c,pt,t,dark);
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
  oval(c,x,y,5.3+sin(t*13)*.6,1.65,blue);
  oval(c,x,y,5.5,1.95,"#ffffffae",.73);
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
      waterBead(c,x,Y,u,dark);

    } else if (u >= 1 && u < 2) {
      c.save();
      c.globalAlpha = (2-u)**1.7;
      oval(c, x, y, 4 + 30 * (u - 1), 1 + 4 * (u - 1), glint, 1);
      c.restore();
    }
  }
  vapor(c, frame, 198, Math.min(y, 171), dark, 'water');
}

for (const image of [ASSETS.porcelain, ASSETS.noir, ASSETS.portafilter3d]) {
  image.decode?.().then(() => cacheHalfSize(image)).catch(() => {});
}

function sceneDensity(w,h,scene){
  return cfRasterDensity(w,h,scene==='brew');
}

// Filter the static models once. High-quality filtering of every draw,
// including the moving foam and vapor, can force the compositor to stall.
const halfSize=new WeakMap();
async function cacheHalfSize(image){
  if(![ASSETS.porcelain,ASSETS.noir,ASSETS.portafilter3d].includes(image))return;
  if(typeof createImageBitmap!=='function')return;
  try{
    const bitmap=await createImageBitmap(image,{resizeWidth:image.naturalWidth/2,
      resizeHeight:image.naturalHeight/2,resizeQuality:'high'});
    halfSize.set(image,bitmap);
  }catch{ /* Older embedded browsers draw the full-resolution asset. */ }
}
function drawAsset(c,image,x,y,w,h){
  const half=halfSize.get(image);
  const matrix=c.getTransform();
  const width=Math.hypot(matrix.a,matrix.b)*w;
  const useHalf=half && width<=half.width*.93;
  c.drawImage(useHalf?half:image,x,y,w,h);
}

// Heights, central differences, reflected light and local grain all use this lattice.
// Keep only the most recent grid, including precomputed wall falloff and the wand dent.
let lastMilkSurface;
function milkSurface(c){
  const density=Math.min(6,Math.max(2,Math.ceil(Math.abs(c.getTransform().a)-.002)));
  if(lastMilkSurface?.density===density)return lastMilkSurface;
  const foam=document.createElement('canvas');
  const fw=foam.width=112*density,fh=foam.height=60*density;
  const fc=foam.getContext('2d'),pixels=fc.createImageData(fw,fh);
  const length=fw*fh,plane=()=>new Float32Array(length);
  const idx=new Int32Array(length),x=plane(),y=plane(),wall=plane(),stat=plane(),baseLum=plane();
  // The roll is a smooth, low-frequency height field. At 6x sample it on
  // alternating vertices, then reconstruct before shading every output pixel.
  const vertices=density===6?new Int32Array(Math.ceil(length/4)):null;
  let count=0,vertexCount=0;
  for(let j=1;j<fh-1;j++){
    const Y=((j+.5)/density-30)/27;
    for(let i=1;i<fw-1;i++){
      const X=((i+.5)/density-56)/51.5,r2=X*X+Y*Y;
      if(r2>=1)continue;
      const m=count++,n=j*fw+i;
      if(vertices && !((i|j)&1))vertices[vertexCount++]=m;
      idx[m]=n;x[m]=X;y[m]=Y;
      wall[m]=1-smooth((r2-.64)/.36);
      const dip=exp(-((X+.21)**2+(Y-.055)**2)*46);
      stat[m]=-.11*dip+.05*r2;
      const grain=((Math.imul(n^n>>>6,0x9e3779b1)>>>24)/255-.5)*2.1;
      baseLum[m]=227-17*r2+6*Y+grain+4*X;
      pixels.data[n*4+3]=255*(1-smooth((r2-.66)/.34));
    }
  }
  lastMilkSurface={foam,fc,fw,pixels,density,heightMap:plane(),milkGrid:{count,idx,x,y,wall,stat,baseLum,
    vertices:vertices?.subarray(0,vertexCount)}};
  return lastMilkSurface;
}

function milkFilm(c,phase,k,fine,cx,cy){
  if(k<.001)return;
  c.save();
  c.lineCap='round';
  c.translate(cx*51,cy*26);c.scale(51,26);
  // The crest moves faster near the vortex. A broad shadow and the thin
  // reflected edge share a path to avoid detached, spinning highlights.
  for(let j=0;j<3;j++){
    const travel=phase*(.42-.048*j)+2.09*j;
    const depth=k*(1-.52*fine)*(.7+.3*cos(travel-.4));
    for(const edge of [-1,1]){
      c.beginPath();
      for(let i=0;i<=48;i++){
        const u=(i<=24?i:48-i)/24, angle=travel+1.92*u;
        const r=.87-.56*u+.051*cos(angle*3-phase*.79)+.031*sin(5*angle+phase*.15);
        const lift=sin(PI*u)**1.4*(edge<0?.132:.063);
        const rr=r+(i<=24?edge*lift:0);
        c.lineTo(rr*cos(angle),rr*sin(angle));
      }
      c.closePath();c.globalAlpha=depth*(edge<0?.17:.54);
      c.fillStyle=edge<0?'#937e66':'#fffef2';c.fill();
    }
  }
  // A stretched reflection rides the raised return fold near the wall.
  for(let side=0;side<2;side++){
    const drift=.32*phase+side*PI;
    for(let band=0;band<3;band++){
      c.beginPath();
      for(let m=0;m<=34;m++){
        const u=m/34,angle=drift+u*2.18,R=.72-.36*u+.068*sin(3*angle-phase*.62)+.06*band;
        c.lineTo(R*cos(angle),R*sin(angle));
      }
      c.lineWidth=band===0?.058:.026;
      c.globalAlpha=k*(.105+.07*cos(drift)**2)*(1-.28*fine);
      c.strokeStyle=band===0?'#bba88a':'#fffef4';c.stroke()
    }
  }
  for(let j=0;j<19;j++){
    const u=(j*.618+phase*.026)%1, r=.18+.64*u;
    const a=j*2.4+phase*.61-3.2*r+.18*sin(phase*.41-j);
    const len=.32+.37*cos(j*23)**2;
    c.beginPath();
    for(let i=0;i<=18;i++){
      const b=a+i*len/18,R=r-.115*i/18+.022*cos(b*4-phase*1.35);
      c.lineTo(R*cos(b),R*sin(b));
    }
    c.globalAlpha=k*(1-.4*fine)*(.055+.18*sin(j*4)**6)*sin(u*PI);
    c.strokeStyle=j%4?'#fffefa':'#958879';c.lineWidth=.006+.02*cos(j*13)**4;c.stroke();
  }
  c.restore();
}
function alloy(c,x,w){
  const g=c.createLinearGradient(x,0,x+w,0);
  for(const [u,v] of [[0,'#454647'],[.06,'#b2b2a9'],[.16,'#70716d'],[.27,'#b1ada5'],[.39,'#fffdf5'],[.44,'#efeee8'],[.59,'#b5b4ac'],[.8,'#676865'],[.89,'#474845'],[.97,'#cecec8'],[1,'#777874']])g.addColorStop(u,v);
  return g;
}
function rodLight(c,dark){
  c.save();c.translate(185,dark?148:153);c.rotate(-.344);
  // Preserve the taper and shadows of the existing photographic layer.
  const f=c.createLinearGradient(0,-100,0,-4);
  f.addColorStop(0,'#ffffff00');f.addColorStop(.38,'#ffffffb0');f.addColorStop(1,'#fffcecdf');
  c.strokeStyle=f;c.lineWidth=.46;
  for(const x of [-5.8,-2.7,5.76]){
    c.beginPath();c.moveTo(x-.85,-95);c.lineTo(x,-14);c.stroke();
  }
  c.beginPath();c.roundRect(-7.45,-14.7,14.9,14.9,2);
  c.globalAlpha=dark?.71:.62;c.fillStyle=alloy(c,-7.5,15);c.fill();
  c.globalAlpha=.86;
  for(const [y,col] of [[-14.2,'#272621'],[-13.65,'#edece7'],[-11.8,'#39373999'],[-11.2,'#faf9ecab']]){
    c.beginPath();c.moveTo(-7.2,y);c.quadraticCurveTo(.4,y+1.75,7.2,y);
    c.lineWidth=.45;c.strokeStyle=col;c.stroke();
  }
  c.restore();
}
function nozzle(c,dark){
  c.save();c.translate(198,0);
  for(const [w,y,h] of [[10,41,20.5],[16,-95,140]]){
    c.save();c.beginPath();c.roundRect(-w,y,w*2,h,[0,0,w*.32,w*.32]);c.clip();
    c.fillStyle=alloy(c,-w,2*w);c.fill();
    const edge=y+h;
    const shade=grad(c.createLinearGradient(0,edge-16,0,edge),'#20180600','#211a100c','#1f16136e');
    c.fillStyle=shade;c.fillRect(-w,edge-16,2*w,16);
    if(dark){c.fillStyle='#101c3239';c.fillRect(-w,y,2*w,h)}
    for(let j=0;j<30;j++){
      c.fillStyle=j%2?'#ffffff10':'#15140910';
      c.fillRect(-w,edge-1-((j*6.7)%27),2*w,.16);
    }
    for(const [dy,col] of [[-5,'#171719a6'],[-4.4,'#ffffffe0'],[-1.73,'#ffffff7d']]){
      c.beginPath();c.moveTo(-w,edge+dy-1);c.quadraticCurveTo(0,edge+dy+1,w,edge+dy-1);
      c.strokeStyle=col;c.lineWidth=.58;c.stroke();
    }
    c.restore();
  }
  oval(c,0,61,7.3,1.45,'#262828');
  oval(c,0,61,7.5,1.55,'#fffefb9a',.54);
  c.restore();
}
function waterCrown(c,x,y,rx,t,k,dark){
  c.save();c.translate(x,y);c.lineCap='round';
  for(let i=0;i<5;i++){
    const u=(i*.2+t*1.24)%1,r=5+.91*rx*u;
    const phase=i*2.4+.51*sin(t*5+i);
    c.globalAlpha=.78*k*sin(PI*u);
    for(const s of [-1,1]){
      c.beginPath();
      for(let j=0;j<=28;j++){
        const a=phase+j*.071,R=r+1.12*sin(3*a-t*8)+.42*sin(9*a+t*14);
        c.lineTo(R*cos(a),R*sin(a)*.145+s*.26);
      }
      c.lineWidth=.48+.29*(1-u);c.strokeStyle=s>0?'#faffff':dark?'#1b5876':'#5c797e';c.stroke();
    }
  }
  // Offset crescents refract at the far and near walls of the glass.
  for(let j=0;j<8;j++){
    const u=(t*.71+j*.38196)%1,r=rx*(.28+.68*u),a=2.4*j+.46*sin(4*t+j);
    c.beginPath();c.ellipse(1.8*sin(6*t+j),0,r,.148*r,.02,a,a+.77+.2*cos(5*t+j));
    c.globalAlpha=k*.54*sin(PI*u);c.lineWidth=.62+.57*(1-u);
    c.strokeStyle=j%2?'#faffff':dark?'#749baf':'#729299';c.stroke();
  }
  c.globalAlpha=.65;
  for(const s of [-1,1]){
    c.beginPath();c.ellipse(0,0,rx-.93,7.88,0,s*1.36-.88,s*1.36+.76);
    c.strokeStyle=s>0?'#ffffff':dark?'#b0d7e9':'#929f9f';c.lineWidth=.57;c.stroke();
  }
  c.restore();
}

// Individual openings in the basket develop a wet edge. The underside remains mostly steel.
function filterBeads(c,x,y,t,wet,joined,amber,connection){
  if(wet<.005)return;
  c.save();c.translate(x,y);c.lineCap='round';
  for(let j=1;j<=27;j++){
    const a=j*2.39996;
    const u=(j*.618+t*(.36+.21*sin(j*17)**2))%1;
    const dx=sin(a)*(9+17*cos(7*j)**2)*(1-.59*u*joined);
    const dy=-2.5-.0068*dx*dx-1.25*cos(a*3.4)**2;
    const r=(.25+.76*sin(2.84*j)**6)*sin(PI*u)*wet;
    if(r<.04)continue;
    c.globalAlpha=.47*wet;
    oval(c,dx,dy,1.67*r,.86*r,'#3c1304');
    c.globalAlpha=.83*wet;
    oval(c,dx,dy+.47*r,1.12*r,r,amber);
    oval(c,dx-.31*r,dy+.18*r,.39*r,.21*r,'#ffdd9a');
  }
  // A curved film wets the mesh. Its specular tips retract with the neck,
  // including the short interval before the last drop clears the basket.
  if(connection>.001){
    const span=6+connection*(4+1.6*sin(t*6.2));
    c.globalAlpha=connection*wet;
    c.beginPath();c.moveTo(-span,-2.25);
    c.bezierCurveTo(-5,-1.73,-3.2,.75,0,.85);
    c.bezierCurveTo(3.6,.89,5,-1.78,span,-2.25);
    c.closePath();
    c.fillStyle=grad(c.createLinearGradient(0,-2.25,0,.86),'#51200600','#552105bd',amber);c.fill();
    for(const dir of [-1,1]){
      c.beginPath();c.moveTo(dir*span*.74,-1.84);
      c.quadraticCurveTo(dir*4.26,-1.43,dir*2.17,.11);
      c.lineWidth=.29;c.strokeStyle='#fed491b3';c.stroke();
    }
  }
  c.restore();
}
// Cup coordinates share the camera and mass scale with the 1.5.11 shot.
// Reserve depth near the front lip so that the first splash is visible.
function visibleSurface(frame,p){
  const amount=frame.landed?p:0;
  const {h,rx:radius}=coffeeSurface(amount);
  const age=Math.max(0,frame.time-frame.first);
  const spread=.21+.79*(1-exp(-11*age));
  const film=.51+.25*smooth(h/9)+.24*smooth(h/39);
  const rx=radius*film*spread;
  const rise=.35*amount+.65*smooth(amount/.23);
  return {h,rx,ry:rx*VIEW_SIN,level:RIM_Y+CUP_RY*(1-rise)};
}
function ceramicReflections(c,f,dark,level,rx){
  c.save();c.translate(OUTLET_X,RIM_Y);
  const rim=grad(c.createLinearGradient(-87,0,87,0),'#fff0','#fff9','#fff1','#fff8','#fff0');
  c.beginPath();c.ellipse(0,-.23,88.65,44.86,0,0,tau);
  c.strokeStyle=rim;c.lineWidth=dark?.53:.98;c.globalAlpha=dark?.53:.94;c.stroke();
  if(f.landed&&rx>0){
    c.beginPath();c.ellipse(0,0,CUP_RX,CUP_RY,0,0,tau);c.clip();
    c.translate(0,level-RIM_Y);c.scale(rx,rx*VIEW_SIN);
    const reflected=c.createRadialGradient(0,0,.97,0,0,1.58);
    reflected.addColorStop(0,dark?'#371c09d9':'#4b1e08bd');
    reflected.addColorStop(.072,dark?'#ca83355c':'#a7551b66');
    reflected.addColorStop(.22,dark?'#a15b2437':'#d7944a43');
    reflected.addColorStop(1,'#ca7e3500');
    c.fillStyle=reflected;c.fillRect(-1.6,-1.6,3.2,3.2);
  }
  c.restore();
}

// A periodic, multi-scale dye field. Flow samples this in material coordinates.
// One seeded table per frame document keeps random access reproducible.
const dye=(()=>{
  const table=new Float32Array(256*256);
  let seed=1589;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1};
  for(let n=8;n<=256;n*=2){
    const field=Float32Array.from({length:n*n},rand),gain=(8/n)**.71;
    for(let j=0;j<256;j++)for(let i=0;i<256;i++){
      const u=i*n/256,v=j*n/256,x=u|0,y=v|0;
      const a=smooth(u-x),b=smooth(v-y),xx=(x+1)%n,yy=(y+1)%n;
      table[j*256+i]+=gain*((field[n*y+x]*(1-a)+field[n*y+xx]*a)*(1-b)
          +(field[n*yy+x]*(1-a)+field[n*yy+xx]*a)*b);
    }
  }
  // Duplicate the wrap border, including the corner. A bilinear lookup
  // then needs only one index even on a seam.
  const sheet=new Float32Array(257*257);
  for(let y=0;y<=256;y++)for(let x=0;x<=256;x++)sheet[257*y+x]=table[256*(y&255)+(x&255)];
  return sheet;
})();
function pigment(x,y){
  const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
  const k=(i&255)+257*(j&255);
  const lo=dye[k],hi=dye[k+257];
  return (lo+a*(dye[k+1]-lo))*(1-b)+(hi+a*(dye[k+258]-hi))*b;
}

// The grid is square in liquid space. Its projection onto the cup is elliptical.
// Distance in the material frame. Its slope increases with radius, so
// highlights and bubbles move quickly out of the hollow and pile up at the rim.
function transit(r){
  const q=r*r;
  return r+.45*q+.5*q*q*q;
}
let coffeeGrid;
function surfaceGrid(w){
  if(coffeeGrid?.w===w)return coffeeGrid;
  const canvas=document.createElement('canvas'),h=w/2;
  canvas.width=w;canvas.height=h;
  // Keep these small CPU-generated textures on one backing store even
  // when an inspector reads the canvas between two identical seeks.
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),pixels=ctx.createImageData(w,h);
  const map=new Float32Array(w*h*7),elevation=new Float32Array(w*h);
  const geom=new Float32Array(w*h*8);
  let jitter=0;
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=7){
    const x=2*(i+.5)/w-1,y=2*(j+.5)/h-1,r=sqrt(x*x+y*y);
    map[k]=x;map[k+1]=y;map[k+2]=r;
    map[k+3]=pigment(82*x+31,82*y+9);
    map[k+4]=pigment(93*y+55,93*x+34);
    jitter=Math.max(jitter,Math.abs(map[k+4]));
    map[k+5]=pigment(320*x+85,320*y+14);
    map[k+6]=smooth((r-.82)/.18);
    const az=Math.atan2(y,x);
    const z=(j*w+i)*8,a=map[k+3],b=map[k+4],slip=Math.max(0,1-r*r);
    geom[z]=az*256/tau+r*(10*b+8*x-6*y);
    geom[z+1]=transit(r)+r*(.061*sin(3*az+1.7*r)+.038*cos(5*az-2.4*r)+.048*a);
    geom[z+2]=1-smooth((r-.04)/.208);
    geom[z+3]=smooth((r-.49-.092*a+.06*b)/.37);
    geom[z+4]=1-smooth((r-.11)/.29);
    geom[z+5]=1-.29*map[k+6]-.33*smooth((r-.955)/.04)+.073*y-.05*r*r;
    geom[z+6]=x/(r+.04)*slip*slip;
    geom[z+7]=slip;
    pixels.data[4*(j*w+i)+3]=r<=1.02?255:0;
  }
  return coffeeGrid={canvas,w,h,pixels,map,ctx,elevation,geom,jitter:.025*jitter};
}

function liquidTexture(grid,state,weight,rx,dark){
  const {map,pixels,w,h,elevation,geom}=grid;
  const {ox,phase,age,energy,drift,rings}=state;
  const color=pixels.data;
  // Fresh espresso is translucent and dark. Foam forms irregular islands
  // which meet, fold and break up as the cup fills.
  const foam=(1-exp(-weight*.29))*smooth(age/.55);
  const blond=smooth(weight/38);
  const scale=1/Math.max(rx,12);
  const radius=(2.55+.27*sin(phase*4.1)+.98*state.innerPush)*scale;
  const lean=.088*sin(phase*1.75),sway=.072*cos(phase*2.41);
  const wallTurn=8.2*sin(.75*phase);
  const bend=sin(phase*.82+.61),heave=cos(.91*phase);
  const turn=12*heave;
  const returnFlow=sin(phase*2.61+.55*heave),crossFlow=cos(phase*2.17);
  const clear=1-smooth((state.tail-.21)/1.5);
  for(let k=0,j=0;k<map.length;k+=7,j++){
    const r=map[k+2];
    if(r>1.02)continue;
    const x=map[k],y=map[k+1],a=map[k+3],b=map[k+4],grain=map[k+5],edge=map[k+6];
    const z=j*8,slip=geom[z+7];
    // Backtrace each point to its arrival at the jet. The source repeats
    // across the angle seam, while the transport coordinate grows with mass.
    const distance=geom[z+1]-ox*energy*geom[z+6]+slip*(lean*x+sway*y);
    // Fold one flank back while its neighbor still rises. The shear
    // vanishes at the cup wall and never rotates the whole surface.
    const flank=slip*r*(returnFlow*(x+.57*a)+crossFlow*(y-.45*b));
    const t=distance-phase+.32*flank;
    const angle=geom[z]+wallTurn*r*r+19*flank;
    const eddy=pigment(angle+36,49*t+18);
    const along=angle+eddy*(4+8*r);
    const up=81*t+10*eddy+4*a;
    // Switch to Cartesian coordinates at the origin, avoiding a polar seam
    // as the hollow fills. Near the wall the older foam folds sideways into
    // slow patches. This interrupts the compressed bands of incoming foam.
    const center=geom[z+2],wall=geom[z+3];
    const curl=(bend*x+heave*y+.65*b)*wall;
    const u=117*x+12*b+turn*y+22*curl*y-16*center*heave;
    const v=122*y+11*a-turn*x-22*curl*x+13*center*bend;
    const patch=pigment(u+23,v);
    const body=pigment(along,up);
    const ahead=pigment(along,up+8.5);
    const streak=pigment(2*along+14,1.94*up+42);
    const fine=pigment(2.9*u+38,2.95*v+11);
    // Soft broken shoulders catch light where thicker crema overtakes
    // darker coffee. On the trailing side a little of the coffee shows through.
    const roll=(1-center)*(1-.88*wall)*(.62+.38*clear);
    const fold=body-ahead;
    const fresh=energy*geom[z+4];
    const lift=roll*smooth((fold+.07)/.76);
    const gap=roll*smooth((-fold+.03)/.65);
    const coverage=sat(.685+roll*(.235*body+.087*streak)+.16*lift-.287*gap
        +(.11+.135*wall+.046*center+.06*(1-clear))*patch+.048*fine+.016*grain+.045*edge-.205*fresh);
    const film=foam*coverage;
    const light=smooth((film-.04)/.99);
    const base=11+16*film+2.2*grain+2.8*fine;
    const freckles=smooth((fine+.34*grain-.91)/.45);
    const tint=base+(99+13*blond)*light+foam*(21+4*streak*roll-24*freckles);
    const wet=geom[z+5];
    // A depression under the jet is part of the liquid height field. With
    // no contact, its dark core and reflected shoulder both collapse.
    const xx=x-ox,yy=y;
    const q2=(xx*xx*(1+.19*a)+yy*yy*(1-.21*b)+.18*xx*yy);
    const relative=q2/(radius*radius);
    const cavity=energy/(1+relative);
    const depth=cavity*cavity;
    const collar=energy/(1+7*(relative-1.24)**2);
    const G=wet*tint*(1-.94*smooth(cavity*1.42))+13*collar;
    const bright=light*light;
    color[j*4]=G*(1.35-.22*bright)+wet*(23+17*foam+6*light-17*cavity);
    color[j*4+1]=G;
    color[j*4+2]=G*(.22+.25*bright)+1.8+4*bright;
    // Height is in cup units, so normals remain stable at different zooms.
    elevation[j]=.12*film+.014*grain+.009*fine
      +drift*slip*((.35+.29*fresh)*lift-.22*gap+roll*(.092*body+.04*streak)+.087*patch)
      -1.62*depth+.09*collar+.37*edge*edge;
  }
  if(state.rush>.001)foldCrema(grid,state,rx,foam);
  // Finite, decaying wave packets are launched by actual droplet impacts.
  for(const ring of rings){
    const {dt,x,power}=ring;
    const front=dt*66*scale,fade=power*(1-smooth(dt/.82));
    if(front>1.4)continue;
    const width=(2.3+3.1*dt)*scale;
    // Bound the exact support of the disturbed annulus. The margin
    // includes the largest texture displacement and a pixel for rounding.
    const band=2.6*width+grid.jitter,outer=front+band,inner=Math.max(0,front-band);
    const row=Math.max(0,Math.floor(.5*h*(1-outer))-1),center=.5*w*(1+x);
    for(let j=row;j<h-row;j++){
      const v=map[j*w*7+1],dy=v*v;
      if(dy>outer*outer)continue;
      const right=.5*w*sqrt(outer*outer-dy)+1;
      const hole=.5*w*sqrt(Math.max(0,inner*inner-dy))-1;
      const lo=Math.max(0,Math.floor(center-right)),hi=Math.min(w,Math.ceil(center+right));
      const skip=Math.ceil(center-hole),resume=Math.floor(center+hole);
      for(let col=lo;col<hi;col++){
        if(col===skip&&resume>skip){col=resume;if(col>=hi)break}
        const i=j*w+col,k=i*7;
        if(map[k+2]>1)continue;
        const u=map[k]-x,a=(sqrt(u*u+dy)-front+.025*map[k+4])/width;
        if(Math.abs(a)<2.6)elevation[i]+=.53*fade*a*exp(-a*a)*(1-map[k+6]);
      }
    }
  }
  // Soft reflections of the light source across the raised crema and meniscus.
  const nx=w*scale*.25,ny=h*scale*.25;
  for(let j=w+1;j<w*(h-1)-1;j++){
    const k=j*7,r=map[k+2];if(r>=.999)continue;
    const gx=(elevation[j-1]-elevation[j+1])*nx;
    const gy=(elevation[j-w]-elevation[j+w])*ny;
    const x=map[k],y=map[k+1];
    const sx=gx+.083*x+.068,sy=gy+.069*y+.034;
    const q=1+148*sx*sx+470*sy*sy;
    const gloss=(dark?23:28)/(q*q);
    const spec=1+1530*(gx+.089)**2+460*(gy-.052)**2;
    const light=gloss+85/(spec*spec)+clamp(-17*gx-29*gy,-23,21);
    const a=4*j;color[a]+=light*.92;color[a+1]+=light;color[a+2]+=light*1.03;
  }
}

let activeFilm;
function crema(c,x,y,rx,ry,f,dark){
  if(!f.landed||rx<.01)return;
  const state=liquidDrive(f,y,rx);
  const width=Math.abs(c.getTransform().a)*rx*2;
  const size=width<170?176:width<278?288:width<380?384:512;
  const grid=surfaceGrid(size);
  liquidTexture(grid,state,f.weight,rx,dark);
  grid.ctx.putImageData(grid.pixels,0,0);
  activeFilm={frame:f,grid,rx,ry,state};
  c.save();c.translate(x,y);c.scale(rx,ry);
  c.beginPath();c.ellipse(0,0,1,1,0,0,tau);c.clip();
  c.drawImage(grid.canvas,-1,-1,2,2);
  cremaDetails(c,state,rx,f.weight);
  c.restore();
}

function cremaDetails(c,state,rx,weight){
  const {phase,age}=state;
  const scale=1/Math.max(13,rx);
  c.save();
  // A few small groups are swept up over the rising shoulders. Invert
  // transit for each cluster so the motion is identical after a backward seek.
  const count=Math.min(95,Math.floor(rx*1.4));
  for(let j=1;j<=count;j++){
    const z=(j*.618034)%1;
    const raft=j%3!==0;
    const lane=j*2.4;
    const travel=(z*1.92+phase*(.92+.08*sin(lane)))%1.92;
    let d=.84+z*.125;
    if(!raft){
      d=Math.min(.99,travel);
      for(let k=0;k<4;k++)d-=(transit(d)-travel)/(1+.9*d+3*d**5);
    }
    const a=lane+.17*d*sin(3*lane+2*d)+.09*d*d*sin(.75*phase+lane);
    const X=cos(a)*d,Y=sin(a)*d;
    const n=2+Math.floor(6*sin(j*17.1)**4);
    const pulse=.61+.39*sin(a*3+.18*phase+j*1.57)**2;
    const visibility=raft?1:smooth((d-.10)/.12)*(1-smooth((d-.82)/.14));
    c.globalAlpha=smooth((age-.08)/.32)*pulse*sat(weight/.8)*visibility;
    for(let i=0;i<n;i++){
      const b=j*16+i*2.4,spread=sqrt(i)*1.28*scale;
      const x=X+cos(b)*spread,y=Y+sin(b)*spread;
      const r=(.105+.49*sin(j*3.25+i*4.77)**8+.29*(i===0))*scale;
      oval(c,x,y,r*1.09,r,'#42190dbf');
      if(r>.27*scale){
        oval(c,x,y+.14*r,.72*r,.62*r,'#d89950cc');
        oval(c,x-.25*r,y-.35*r,.42*r,.25*r,'#fff6d7');
      }
    }
  }
  c.globalAlpha=1;
  // Reflection is strongest under the window and fades on the shadow side.
  c.lineCap='round';
  for(let j=0;j<6;j++){
    const a=j*1.07+.11*sin(j+.18*phase),len=.18+.59*sin(j*7.7)**2;
    c.beginPath();
    for(let i=0;i<=26;i++){
      const u=i/26,b=a+u*len,r=1-scale*(.47+.34*sin(u*8+j+.17*phase));
      c.lineTo(r*cos(b),r*sin(b));
    }
    c.strokeStyle=j%2?'#ffebc493':'#bd79364a';c.lineWidth=.43*scale;c.stroke();
  }
  c.restore();
}

// All measurements here are in cup coordinates. The last segment of the
// jet and the front of the liquid share the same moving footprint.
function entryShape(f,flight){
  const t=Math.min(f.time-flight,f.stop);
  const origin=jetOffset(t,1),{state,rx}=activeFilm;
  const offset=origin+(state.ox*Math.max(12,rx)-origin)*smooth((.62-f.flow)/.29);
  return {offset,lean:offset-jetOffset(t-.085,1),depth:5+1.3*sqrt(Math.min(4,f.flow)),
          radius:0,bead:false};
}

// Project a small patch of the near surface over the submerged jet.
// A bilinear lookup in the already shaded film supplies both pigment and
// height. No screen readback, blurred sprites, or flat cut across the jet.
let lipBuffer;
function contactEdge(c,film,entry,x,level){
  const {grid,rx,ry,state}=film;
  if(rx<3||ry<1)return;
  const {pixels,elevation,w,h}=grid,src=pixels.data;
  const {offset,lean,bead}=entry;
  const radius=Math.max(.28,entry.radius),power=bead ? .44 : Math.min(1.45,state.innerPush);
  const scale=8,W=160,H=80;
  if(!lipBuffer){
    const canvas=document.createElement('canvas');
    canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    lipBuffer={canvas,ctx,img:ctx.createImageData(W,H)};
  }
  const {canvas,ctx,img}=lipBuffer,rgba=img.data;
  rgba.fill(0);
  const fx=w/(2*rx),fy=h/(2*ry);
  const width=Math.min(9.8,radius+2.2+power);
  const tilt=.19*lean+.14*sin(state.phase*3.7);
  const follow=smooth(film.frame.weight/3);
  const fade=bead ? .44 : smooth(radius/.8);
  for(let i=0;i<W;i++){
    const u=(i+.5-W*.5)/scale;
    if(Math.abs(u)>width)continue;
    const sx=(w-1)*.5+fx*(offset+u);
    if(sx<0||sx>=w-1)continue;
    const col=Math.floor(sx),dx=sx-col;
    const a=clamp(u/(radius+.48),-1,1);
    // The front crest overtakes the jet unevenly. Follow the raised
    // film in front, rather than painting a circular highlight.
    const front=(1.60+.41*radius)*(1-.48*a*a);
    const py=Math.min(h-1.01,(h-1)*.5+fy*front);
    const row=Math.floor(py),frac=py-row,j=row*w+col;
    const z0=elevation[j]+dx*(elevation[j+1]-elevation[j]);
    const z1=elevation[j+w]+dx*(elevation[j+w+1]-elevation[j+w]);
    const rise=smooth((z0+frac*(z1-z0)+.2)/.65);
    const wave=.08*sin(u*1.6+state.phase*2.9)+.06*sin(u*2.4-state.phase*3.3);
    const line=Math.min(.23,.05+.08*power-1.17*a*a+tilt*a+wave-.84*rise);
    const shoulder=1-smooth((Math.abs(u)-radius-.4)/(width-radius-.4));
    const side=smooth((Math.abs(u)-radius*.54)/1.48);
    const carry=follow*fade*(.28+.67*rise)*(.6+.4*side);
    const sheen=1-smooth(Math.abs(a+.23+.22*lean)/.71);
    // The nearer flank of the compressed film turns up and partly hides
    // the jet. Sample its moving crest outside the shadow of the throat.
    const flank=clamp(u/(radius+2.4),-1,1);
    const bank=front+.47+.34*sin(state.phase*4.6+flank*3.5);
    const crestRow=Math.min(h-1.01,(h-1)*.5+fy*bank);
    const p0=Math.floor(crestRow),t0=crestRow-p0,l0=(p0*w+col)*4+1;
    const g0=src[l0]+dx*(src[l0+4]-src[l0]);
    const g1=src[l0+4*w]+dx*(src[l0+4*w+4]-src[l0+4*w]);
    const pigment=g0+t0*(g1-g0);
    const current=sin(state.phase*5.3+flank*3.8+lean);
    const turn=follow*fade*sat(power)*(.52+.48*current)*(.29+.71*rise);
    const lip=bank-.76-.5*rise+tilt*flank-1.62*flank*flank+.16*current;
    const thickness=.37+.39*turn+.11*rise;
    for(let l=0;l<H;l++){
      const y=(l+.5)/scale-4,rel=y-line;
      if(rel< -1.96)continue;
      const cover=smooth((rel+1.62)/2.35);
      const ridge=1-smooth(Math.abs(y-lip)/thickness);
      const curl=ridge*turn;
      const veil=shoulder*Math.max(cover*(1-smooth((y-(bead?3.5:1.65))/(bead?2.4:2.55))),curl);
      if(veil<.001)continue;
      // Draw pigment back up the steep near face. Behind the crest
      // the submerged portion darkens and refracts into the flanks.
      const fold=1-smooth(Math.abs(rel-.28)/1.64);
      const sy=(h-1)*.5+fy*(y+carry*fold*1.05+.58*curl);
      if(sy<0||sy>=h-1)continue;
      const jj=Math.floor(sy),dy=sy-jj;
      const k=4*(jj*w+col),out=4*(l*W+i);
      const dark=1-.24*fold*(1-.58*side);
      const gleam=carry*fold*(.18+.82*side);
      // Amber light refracts under the contact line before fading into
      // the dark cup. It breaks at raised patches of crema.
      const tint=fade*fold*(.21+.54*sheen+.26*side)*(1-.74*rise);
      for(let ch=0;ch<3;ch++){
        const m=k+ch,n=m+4*w;
        const lo=src[m]+dx*(src[m+4]-src[m]);
        const hi=src[n]+dx*(src[n+4]-src[n]);
        const v=lo+dy*(hi-lo);
        const reflected=ch===0?152:ch===1?68:17;
        const body=dark*v+gleam*(ch===0?55:ch===1?33:11)+tint*(reflected-v);
        const light=ch===0?pigment*1.34+30:ch===1?pigment+8:pigment*.44;
        rgba[out+ch]=body+curl*(light-body);
      }
      rgba[out+3]=255*veil;
    }
  }
  ctx.putImageData(img,0,0);
  c.save();c.translate(x+offset,level);
  c.drawImage(canvas,-W/(2*scale),-4,W/scale,H/scale);
  c.restore();
}

// Solve only the contact patch in cup units. Each moving crest has a
// short dark wake on its jet-facing side and a broader face that gathers
// crema before the top rolls over. This modifies the surface before
// normals and reflections are evaluated, not a second layer of ripples.
function foldCrema(grid,state,rx,foam){
  const {map,pixels,w,h,elevation}=grid;
  const {origin,wake,innerPush,outerPush,spread,phase}=state;
  const data=pixels.data;
  // Near the jet the film responds immediately. Crema already on the
  // outer flank carries the momentum of an earlier arrival.
  const extent=Math.min(10.4+6.6*outerPush,.52*rx);
  const lo=Math.max(0,Math.floor(.5*w*(1+(origin-extent)/rx)));
  const hi=Math.min(w,Math.ceil(.5*w*(1+(origin+extent)/rx)));
  const top=Math.floor(.5*h*(1-extent/rx));
  const skew=sin(phase*3.15),curl=cos(phase*4.31),lean=sin(phase*5.11+.7*curl);
  for(let j=top;j<h-top;j++)for(let i=lo;i<hi;i++){
    const p=j*w+i,k=p*7;
    const x=rx*map[k]-origin,y=rx*map[k+1];
    const d2=x*x+y*y;
    if(d2<4||d2>extent*extent)continue;
    const d=sqrt(d2),u=x/d,v=y/d;
    const drive=innerPush+(outerPush-innerPush)*smooth((d-5.2)/9.5);
    const local=drive*smooth((d-2.1)/2.2)*(1-smooth((d/extent-.51)/.49));
    const a=map[k+3],b=map[k+4],grain=map[k+5];
    // Time of flight varies between flanks. Angle and depth are continuous
    // through the back seam. The front slows and curls into the older film.
    const lane=u*v*2;
    const travel=d*(1+.019*d)-spread-wake*u*.29-.96*(drive-1);
    const bend=(1.67*skew+.69)*u+1.44*curl*v+.96*lean*lane+.39*a;
    // Let faster, thicker sectors pass their neighbours at high flow.
    const shear=Math.max(0,drive-1)*(.88*a+.79*b+1.09*lane*(u*skew-v*lean));
    const s=travel+bend+shear+.086*d*(lane*curl+.6*b);
    const az=Math.atan2(y,x)*256/tau;
    const lead=az+4*a+3*v*lean+.91*d*(skew+lane);
    const pocket=pigment(lead+36,3.05*s+16);
    const along=lead+6*pocket;
    const t=6.36*s+11*pocket+3*grain;
    const face=pigment(along,t);
    const crest=pigment(along+1,t+12);
    const curlOver=face-.72*crest;
    const ridge=smooth((curlOver+.07)/.84);
    const trough=smooth((.05-curlOver)/.74);
    // Split broad high-flow crests into lighter shoulders and dark gaps.
    const wave=(ridge-.69*trough)*(.73+.22*pocket)*(.9+.16*b+.12*a);
    const strength=local*foam;
    const mixing=Math.min(.64,strength*.44);
    const gold=96+28*wave+14*face+7*grain;
    const delta=mixing*(gold-data[4*p+1])+strength*(51*wave+6*a);
    data[4*p]+=delta*1.12;
    data[4*p+1]+=delta;
    data[4*p+2]+=delta*.46;
    elevation[p]+=local*(.53*wave+.10*face+.024*grain);
  }
}

function instrumentDial(c,x,y,r,accent,dark,pct){
  c.save();c.translate(x,y);c.lineCap='round';
  const u=sat(pct/100);
  for(let i=0;i<100;i++){
    const a=i*tau/100-PI/2;
    const length=i%25===0?6.3:i%5===0?4.1:1.35;
    const color=i/100<u?accent:dark?'#e7d4b4':'#65523c';
    c.globalAlpha=(i%5===0?.66:.3)*(i/100<u?1:.65);
    c.strokeStyle=color;c.lineWidth=i%5===0?1.05:.63;
    c.beginPath();c.moveTo((r+7)*cos(a),(r+7)*sin(a));c.lineTo((r+7+length)*cos(a),(r+7+length)*sin(a));c.stroke();
  }
  if(u>0&&u<1){
    const a=u*tau-PI/2;c.globalAlpha=1;
    oval(c,r*cos(a),r*sin(a),3.42,3.42,accent);
    oval(c,r*cos(a),r*sin(a),1.68,1.68,dark?'#27221b':'#fffcf5');
  }
  c.restore();
}

function aeration(c,x,y,d,k,t){
  if(d<.4||k<=0)return;
  c.save();c.translate(x,y);
  for(let j=0;j<9;j++){
    const u=(j*.618+t*(.67+.13*cos(j)))%1;
    const X=sin(2.4*j+u)*u*8;
    const r=2.4+5*u;
    const glow=c.createRadialGradient(X,u*d,0,X,u*d,r);
    glow.addColorStop(0,'#edffff');glow.addColorStop(1,'#b4edf600');
    c.globalAlpha=k*(1-u)*.54;
    oval(c,X,u*d,r,r,glow);
  }
  c.restore();
}


// Midpoint Catmull–Rom in two passes. The active ellipse has a zero-height
// border wider than three samples. Surface normals, lighting and grain remain
// per-pixel, so no finished texture is magnified.
function completeHeights(z,w){
  for(let row=w*2;row<z.length-3*w;row+=2*w)
    for(let i=row+3;i<row+w-3;i+=2)
      z[i]=(9*(z[i-1]+z[i+1])-z[i-3]-z[i+3])/16;
  for(let row=w*3;row<z.length-3*w;row+=2*w)
    for(let i=row;i<row+w;i++)
      z[i]=(9*(z[i-w]+z[i+w])-z[i-3*w]-z[i+3*w])/16;
}


function waterBead(c,x,y,life,dark){
  const fall=sat((life-.32)/.68),r=2.18*smooth((life+.02)/.3)*(1-.16*fall);
  if(r<.05)return;
  const h=r*(1.12+.49*sin(PI*fall));
  c.save();c.translate(x,y);
  oval(c,0,0,r,h,grad(c.createLinearGradient(-r,0,r,0),dark?'#6b9dae':'#6499aa','#e3fbff','#a2c3cd','#688d95'));
  oval(c,-.36*r,-.23*h,.25*r,.4*h,'#ffffffeb');
  oval(c,0,.63*h,.52*r,.14*h,'#f1fdffae');
  c.restore();
}

// The lower arc tightens as the neck stretches. Both reflections fade at release.
function pendantLight(c,x,y,r,pull,k){
  if(r<.4||k<=0)return;
  c.save();c.translate(x,y);c.scale(r,r*(1.07+.48*pull));
  c.lineCap='round';c.globalAlpha=k;
  c.beginPath();c.arc(0,-.05,.79,.64,1.85);
  c.strokeStyle='#ffb44c9c';c.lineWidth=.105;c.stroke();
  c.beginPath();c.moveTo(-.61,.14);c.quadraticCurveTo(-.7,-.22,-.46,-.6);
  c.strokeStyle='#fff0c99d';c.lineWidth=.095;c.stroke();
  c.restore();
}

// Slivers of refracted light accelerate along the jet as it narrows.
function refractedJet(c,point,t,dark){
  c.save();c.lineCap='round';
  for(let i=0;i<7;i++){
    const phase=t/.23+i*.381966;
    const u=phase-Math.floor(phase);
    const side=.59*sin(i*23+.74*u);
    const span=.045+.087*sin(i*1.47)**2;
    const alpha=sin(PI*u)**2;
    for(let j=0;j<2;j++){
      c.beginPath();
      for(let l=0;l<=10;l++){
        const f=l/10,a=clamp(u+span*(f-.5),0,1);
        const [x,y]=point(a*a,side+.12*sin(PI*f)+.14*j);
        c.lineTo(x,y);
      }
      c.lineWidth=j?.42:.95;c.globalAlpha=(j?.74:.28)*alpha;
      c.strokeStyle=j?'#ffffff':dark?'#326580':'#678692';c.stroke();
    }
  }
  c.restore();
}

// Shade the stream in coordinates attached to the local edges, not to the
// page. A dark espresso core is interrupted by traveling patches of crema.
function colorJet(c,path,tone){
  c.save();
  const top=path[0],end=path[path.length-1];
  const tint=(a,b)=>Math.round(a+(b-a)*tone);
  const color=(r,g,b,R,G,B)=>'rgb('+[tint(r,R),tint(g,G),tint(b,B)]+')';
  function ribbon(edgeA,edgeB,paint){
    c.beginPath();
    for(const p of path)c.lineTo(p.x+p.radius*edgeA(p),p.y);
    for(let i=path.length-1;i>=0;i--){
      const p=path[i];c.lineTo(p.x+p.radius*edgeB(p),p.y)
    }
    c.closePath();c.fillStyle=paint;c.fill();
  }
  const core=color(78,27,7,152,71,15);
  ribbon(()=>-1,()=>1,core);
  c.clip();
  const axis=p=>.18*p.fleck+.11*p.wave;
  const dark=color(47,13,4,101,41,10);
  const honey=color(126,47,9,205,121,44);
  ribbon(p=>-.94+.04*p.wave,p=>-.49+axis(p),dark);
  ribbon(p=>-.58+axis(p),p=>.77+.11*p.fleck,honey);
  ribbon(p=>.15+axis(p),p=>.88+.05*p.fleck,'#53160275');
  ribbon(p=>-.11+.27*p.wave,p=>.51+.28*p.fleck,'#61220067');
  ribbon(p=>.58+.17*p.fleck,p=>.72+.12*p.fleck,'#ffb74e49');
  const streamLight=c.createLinearGradient(0,top.y,0,end.y);
  for(let i=0;i<=32;i++){
    const p=path[Math.round((path.length-1)*i/32)];
    const u=.5+.5*sin(52*p.release+1.17*p.fleck+.3*p.vein);
    const tint=u*u*(.46+.19*p.fleck);
    streamLight.addColorStop(i/32,'rgba(249,164,64,'+tint+')');
  }
  ribbon(p=>-.78+.12*p.wave,p=>.5+.36*p.vein,streamLight);
  ribbon(p=>.22+.33*p.vein,p=>.5+.34*p.vein,'#69260051');
  const light=c.createLinearGradient(0,top.y,0,end.y);
  for(let i=0;i<=8;i++){
    const p=path[Math.round((path.length-1)*i/8)];
    const strength=.025+.77*(.5+.5*sin(p.release*45+.92*cos(19*p.release)))**3;
    light.addColorStop(i/8,'rgba(255,218,145,'+strength+')');
  }
  ribbon(p=>-.71+axis(p),p=>-.36+axis(p)+.135*p.wave,light);
  ribbon(p=>-.56+axis(p),p=>-.497+axis(p),'#ffdeb359');
  ribbon(p=>-.78+.06*p.wave,p=>-.68+.08*p.wave,'#f8bd7544');
  // Lighter veins emerge from the neck and travel down with the fluid.
  ribbon(p=>-.31+.18*p.fleck,p=>-.3+.37*(.5+.5*p.wave)+.18*p.fleck,'#ffb85863');
  c.restore();
}

// Runs inside the v1.5 animator closure. Motion is reproducible when seeking backwards.
const WATER_HIT=.65+.23;
function glassHeight(d) {
  // Integral of the circular section of a tapered 250 mL tumbler.
  const f=sat((d.ml ?? parseFloat(String(d.dispensed).replace('≈','')))/250 || 0);
  return 124*(Math.cbrt(48**3+(59**3-48**3)*f)-48)/11;
}
function motionFrame(state,d,now) {
  if(d.scene!=='brew'){
    const frame=advanceMotion(state,d,now);
    // advanceMotion resets the idle clock to zero. Keep the level reached at shutoff.
    if(d.scene==='steam' && frame.rest && d.elapsed>0){
      frame.stop=d.elapsed+.38;
      frame.time=frame.stop+2.4;
    }
    return frame;
  }
  if(!d.active&&!d.held) {state.finish=null;state.surfaceMass=null;return {time:0,stop:Infinity,rest:true,landed:false,flow:0}}
  if(d.active || d.scrubbing) state.finish=null;
  if(!state.finish && !d.active) state.finish=now;
  if(d.active && (state.tick!==d.elapsed || state.at==null)){state.tick=d.elapsed;state.at=now}
  const elapsed=d.elapsed+(d.active?clamp(now-state.at,0,.099):0);
  const first=d.first, end=d.elapsed;
  const tail=!d.active&&!d.scrubbing?now-state.finish:0;
  const time=elapsed+tail;
  const flow=Math.max(0,d.cupFlow||0);
  const stop=d.active||d.scrubbing?Infinity:end;
  const landed=first!=null && time>=first && d.weight>0;
  // Only the home simulator uses discrete sample ticks. Interpolate its
  // known trajectory for the moving film, leaving scale, fill and history
  // untouched. A manual stop can fall between two ticks.
  let surfaceMass=d.weight;
  if(!d.scrubbing && !d.stale && !d.scaleStale && flow>0){
    if(d.active && d.track?.length && Math.abs(sampleAt(d.track,d.elapsed,'weight')-d.weight)<1e-5){
      surfaceMass=Math.max(d.weight,sampleAt(d.track,elapsed,'weight'));
    }else if(!d.active && state.tick===d.elapsed && state.surfaceMass!=null){
      surfaceMass=Math.max(d.weight,state.surfaceMass);
    }
  }
  state.surfaceMass=surfaceMass;
  return {time,first,stop,rest:tail>=2.39,landed,flow,tail,elapsed,weight:d.weight,surfaceMass,
          track:d.track,pressure:d.pressure,stale:d.stale||d.scaleStale};
}
function wetPuck(c,d,f) {
  if(f.time<=0)return;
  c.save();placeBasket(c);scaleHead(c);
  const wet=smooth(f.time/4)*(.52+.48*sat((d.pressure||0)/6));
  c.globalAlpha=.47*wet;
  c.beginPath();c.moveTo(179,100);c.quadraticCurveTo(266,68,345,100);
  c.lineTo(345,172);c.lineTo(262,148);c.lineTo(181,172);c.closePath();c.clip();
  const g=c.createLinearGradient(0,88,0,180);
  g.addColorStop(0,'#110301');g.addColorStop(.18+.65*wet,'#210b04');g.addColorStop(1,'#17090200');
  c.fillStyle=g;c.fillRect(176,83,171,94);
  // Scattered glints follow the wet front in the cutaway. Keep the metal lip clear.
  for(let i=0;i<77;i++){
    let u=sin(i*25.43)*69, v=cos(i*9.41)*10;
    c.globalAlpha=.24*wet*(.5+.5*sin(i*16+Math.min(f.time,f.stop)*1.73));
    oval(c,262+u,103+v+.003*u*u,.56+.25*sin(i),.37,'#ffc27c');
  }
  c.restore();
}
// Use the recorded mass milestones, so a seek produces the same pendant drop and impact.
function locate(points,key,x){
  let lo=0,hi=points.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(points[mid][key]<x)lo=mid+1;else hi=mid}
  return lo;
}
function sampleAt(a,t,key){
  if(!a?.length)return 0;
  const i=locate(a,'t',t),b=a[i],p=a[i-1]||b;
  // Scale readings may be unavailable for part of a live trace.
  const start=Number.isFinite(p[key])?p[key]:0;
  const end=Number.isFinite(b[key])?b[key]:start;
  return start+(end-start)*sat((t-p.t)/(b.t-p.t||1));
}
function beadTime(f,j){
  if(!j)return f.first;
  const a=f.track, mass=.05+j*.065+.008*sin(j*3.79);
  if(!a?.length || mass>a[a.length-1].weight)return Infinity;
  const i=locate(a,'weight',mass),b=a[i],p=a[i-1]||b;
  return p.t+(b.t-p.t)*sat((mass-p.weight)/(b.weight-p.weight||1));
}
function dropShape(c,X,Y,r,stretch,neck,tone,free=0){
  if(r<.055)return;
  // A hanging bead has a pointed neck. Once detached, the shoulder rounds
  // and the oscillation settles during the fall.
  const h=r*stretch*(1-.12*free),top=Y-h-neck;
  const shoulder=Y-h*(.63+.37*free)-neck*.2;
  c.beginPath();
  c.moveTo(X-r,Y);
  c.bezierCurveTo(X-r,Y-h*(.86-.31*free),X-r*(.19+.36*free),shoulder,X,top);
  c.bezierCurveTo(X+r*(.23+.32*free),shoulder,X+r,Y-h*(.78-.23*free),X+r,Y);
  c.bezierCurveTo(X+r,Y+h*1.23,X-r,Y+h*1.23,X-r,Y);
  // The caustic lies inside the globule. Its reflection arcs around the left shoulder.
  c.save();c.clip();
  const body=c.createRadialGradient(X+.16*r,Y+.41*h,.1*r,X,Y,1.24*r);
  body.addColorStop(0,tone);body.addColorStop(.5,'#73300c');
  body.addColorStop(.84,'#391306');body.addColorStop(1,'#471706');
  c.fillStyle=body;c.fill();
  const lens=c.createLinearGradient(X,Y+.24*h,X,Y+.95*h);
  lens.addColorStop(0,'#e99a3e00');lens.addColorStop(.68,'#f498389c');lens.addColorStop(1,'#b6631900');
  oval(c,X+.19*r,Y+.54*h,.73*r,.38*h,lens);
  c.beginPath();c.ellipse(X-.56*r,Y-.2*h,.21*r,.39*h,.27,0,tau);
  c.fillStyle='rgba(255,237,192,'+(.32+.31*free)+')';c.fill();
  c.beginPath();c.ellipse(X-.12*r,Y,.73*r,.82*h,-.22,.68,1.84);
  c.lineWidth=.09*r;c.strokeStyle='#ffe2a3b0';c.stroke();c.restore();
}
// Apparent diameter only. Drop timing and shot mass still come from the same samples.
const MAIN_DROP=1.30, STREAM=1.40;
// Keep residual droplets and the surface on the same ballistic clock, even after a seek.
function fallTime(distance){return .244*sqrt(Math.max(0,distance)/141)}
function eachResidual(f,flight,draw){
  if(f.flow<=.035||f.time<=f.stop||f.rest)return;
  const delays=[.34,.94,1.49];
  for(let j=0;j<Math.min(delays.length,Math.ceil(f.flow*1.54));j++)
    draw(f.stop+flight+delays[j],31+j,2.64-j*.56);
}
// Streams lean with the slow drift of the wet contact and oscillate less at the rim.
function jetOffset(t,v){
  const axis=1.41*sin(2.47*t+.37*sin(4*t))+.79*sin(4.76*t+.42);
  const wander=.36*sin(12.8*t+.57*cos(8.5*t))+.22*sin(22.4*t);
  const bend=sin(v*PI)*(.58*sin(6.3*t+.65)+.33*cos(13.1*t));
  return (.36+.64*v)*axis+(.27+.53*v)*wander+bend;
}
// The same parcel drives the silhouette and the depression on arrival.
// Use release time, never the render clock, so ridges stretch as they fall.
function jetPulse(t){
  const root=25.4*t+.86*sin(5.73*t)+.41*cos(10.61*t);
  return .64*sin(root)+.31*sin(43.2*t+.84*cos(7.1*t))+.16*cos(2*root+.39);
}
function jetGain(q,wave){
  return 1+(.13+.126/(1+q))*wave;
}
function bond(f,t,q){
  return smooth((q-.31)/.4)*smooth((t-f.first-.29)/.45);
}
// Refract the fine longitudinal streaks through the thicker, advecting
// film. Gradient stops are spaced by distance, not by the sample number.
function glazeColumn(c,path,tone){
  const first=path[0],span=path.at(-1).y-first.y;
  if(span<10)return;
  const film=c.createLinearGradient(0,first.y,0,first.y+span);
  for(let j=0;j<=20;j++){
    const p=path[Math.round(j*(path.length-1)/20)];
    const lens=.5+.5*sin(49*p.release+.86*p.vein+.7*p.wave);
    const light=sat(.65*lens+.35*(.5+.5*p.wave));
    const red=Math.round(76+119*light+32*tone);
    const green=Math.round(23+82*light+29*tone);
    const blue=Math.round(5+24*light+9*tone);
    film.addColorStop((p.y-first.y)/span,'rgba('+red+','+green+','+blue+',.44)');
  }
  c.beginPath();
  for(const p of path)c.lineTo(p.x-p.radius*(.77+.12*p.vein),p.y);
  for(let j=path.length-1;j>=0;j--){
    const p=path[j];
    c.lineTo(p.x+p.radius*(.75+.14*p.fleck),p.y);
  }
  c.closePath();c.fillStyle=film;c.fill();
}
// Follow parcels from release to impact. For each parcel the gap between
// neighboring drops closes into a neck, then a column with a single silhouette.
function drawColumn(c,f,x,y,L,flight,tone,entry){
  const t=f.time;
  const start=Math.max(f.first,t-.06),end=Math.min(f.stop+flight+.03,t+flight+.06);
  if(start>end)return;
  const near=[];
  const first=Math.max(0,Math.floor((sampleAt(f.track,start,'weight')-.05)/.065)-2);
  for(let j=first;j<first+30;j++){
    const impact=beadTime(f,j);
    if(impact>end+.15)break;
    if(impact<start-.15)continue;
    const q=sampleAt(f.track,impact,'cupFlow');
    const merged=bond(f,impact,q);
    if(!merged||merged>=1)continue;
    const u=1+(t-impact)/flight;
    if(u<-.27||u>1.12)continue;
    near.push({y:L*u*(.12+.88*Math.max(0,u)),r:3.98-.75*sat(u),merged});
  }
  const path=[];
  const finish=()=>{
    if(path.length>1){colorJet(c,path,tone);glazeColumn(c,path,tone)}
    path.length=0;
  };
  // The same ballistic map is used for free drops, breakup and the last parcel.
  const count=near.length?512:144;
  // Resolve the last few units more finely than the straight free fall.
  const extra=entry&&!near.length?18:0,slices=count+extra;
  for(let j=0;j<=slices;j++){
    const u=j<=count-6?j/count:1-(slices-j)*6/((extra+6)*count);
    const v=u*(.12+.88*u),release=t-flight*u,arrival=release+flight;
    if(release>f.stop+.026||arrival<=f.first){finish();continue}
    const q=sampleAt(f.track,Math.min(arrival,f.stop),'cupFlow');
    const merged=bond(f,arrival,q);
    const sink=entry?smooth(1-L*(1-v)/entry.depth):0;
    let cap=0;
    // Round the leading face in distance units. An accelerating drop must
    // not grow in length just because it travels farther per unit of time.
    for(const event of near){
      const dy=v*L-event.y;
      const z=dy/(event.r*(dy<0?1.43+1.2*event.merged:1.11));
      if(Math.abs(z)<1){
        // Once the drop centre enters the cup the trailing neck is all
        // that remains above water. Preserve the free head of the bead.
        const submerged=smooth((event.y-L+event.r*1.35)/(1.5*event.r));
        const visible=1-.97*submerged*sink;
        cap=Math.max(cap,event.r*sqrt(1-z*z)*(1-.89*event.merged)*visible);
      }
    }
    const neck=smooth((merged-.26)/.71);
    if(!cap&&!neck){finish();continue}
    const wave=jetPulse(release);
    // A thicker film drains at the start of confluence, thinning as the puck clears.
    const coating=1+.032*exp(-f.weight*.24);
    // Area falls with increasing velocity. Retain an entrance speed so
    // the neck stays finite beneath the metal filter.
    const flux=q<=3?q:3+(q-3)/(q-2);
    const core=1.675*Math.pow(.46/(v+.055),.245)*sqrt(flux)*coating;
    const gain=jetGain(q,wave);
    const diameter=1+(STREAM-1)*smooth(v/.092);
    // Bend into the moving depression without widening a broken filament.
    const flowRadius=diameter*core*gain+3.85*exp(-54*v);
    let axis=x+jetOffset(release,v)+.41*sin(v*PI)*sin(26.2*release+1.5+.54*wave);
    if(sink)axis+=(x+entry.offset-axis)*sink+.46*entry.lean*sink*(1-sink)+
      .39*sink*neck*(.48*entry.lean+.52*wave);
    const taper=1-smooth((release-f.stop+.037)/.063);
    const radius=taper*Math.hypot(cap,sqrt(neck)*flowRadius*(1+.63*(1-neck)*neck*wave))*
      (1+sink*((.28+.41*neck)*sink-.31));
    if(radius<.072){finish();continue}
    if(j===slices&&entry)entry.radius=radius;
    const fleck=sin(37*release+sin(12.4*release)+2.6*v+.41*wave+sink*2.6);
    const vein=sin(71*release+sin(43*release)*.73+v*3.5-.67*wave-sink*3.3);
    path.push({x:axis,y:y-.83+v*(L+1.38)+sink*.66,radius,wave,fleck,vein,release,v});
  }
  finish();
}
function pourCoffee(c,f,x,y,level){
  if(f.rest||f.stale||f.first==null||f.time<f.first-.82)return;
  const t=f.time,L=level-y,flight=fallTime(L),after=t-f.stop;
  const tone=.1+.81*smooth(f.weight/42);
  const amber='rgb('+Math.round(153+tone*63)+','+Math.round(57+tone*62)+','+Math.round(12+tone*37)+')';
  const onset=f.first-flight, join=bond(f,t+flight,sampleAt(f.track,t+flight,'cupFlow'));
  c.save();
  // A handful of separate pores wet, move inwards and leave a slim, reflective meniscus.
  const damp=smooth((t-onset+.56)/.46)*(1-smooth(after/.83));
  const wet=damp*(.4+.6*sat(f.flow/.18));
  const connection=smooth((join-.26)/.71)*(1-smooth((after+.037)/.063));
  filterBeads(c,x,y,t,wet,join,amber,connection);
  for(let k=0;k<9;k++){
    const seed=sin(47.1*k+1.7), dx=seed*(4+12*Math.abs(cos(6.47*k)))*(1-.8*join);
    const phase=(t*(.39+.14*seed)+k*.618)%1;
    const r=(.36+1.34*sin(PI*phase)**2)*wet*(1-join*.66)*smooth((t-onset+.51-k*.052)/.19);
    const X=x+dx*(1-.5*phase), Y=y-.011*dx*dx-1.7+.54*cos(17.2*k);
    if(r>.08){
      oval(c,X,Y,r*1.2,r*.6,'#5b2105b0');
      dropShape(c,X,Y+r*.7,r,.9+.54*phase,.4,amber);
    }
  }
  // Use the actual terminal radius, including breakup and stop taper.
  const entry=f.landed&&activeFilm?.frame===f?entryShape(f,flight):null;
  if(after<flight+.05&&t>onset-.05)drawColumn(c,f,x,y,L,flight,tone,entry);
  // The filter hides the upper part of the hanging drop. Individual pores
  // were drawn above this boundary and remain visible.
  c.beginPath();c.rect(x-26,y-1.17,52,L+14);c.clip();
  function bead(impact,seed,size,volume=null){
    const release=impact-flight,age=t-release;
    if((volume==null&&age<-.55)||age>flight+.001)return;
    const gain=volume??smooth((age+.5)/.48),u=sat(age/flight);
    if(gain<=0)return;
    // The radius of a growing pendant tracks volume; stretch occurs near breakaway.
    const r=MAIN_DROP*size*(volume==null?sqrt(gain):Math.cbrt(gain))*(1-.22*u);
    const shift=sin(seed*17.09)*(2.8+.65*cos(seed*5.73))*(1-.6*join);
    const X=x+shift*(1-.34*gain+.065*u)+.33*u*sin(seed*2.2);
    const pendant=3.2*MAIN_DROP;
    const dy=pendant*gain+(L-pendant)*u*(.12+.88*u);
    const filament=(1-smooth((age-.006)/.054))*(volume==null?smooth((age+.48)/.18):smooth(gain*5));
    if(age<.068 && r>.2){
      c.beginPath();c.moveTo(X-1.11*r,y-.89);
      c.quadraticCurveTo(X-.33*r*filament,y+.11*dy,X-.56*r*filament,y+dy);
      c.lineTo(X+.56*r*filament,y+dy);
      c.quadraticCurveTo(X+.33*r*filament,y+.11*dy,X+1.11*r,y-.89);
      c.closePath();c.fillStyle='rgba(95,34,4,'+filament+')';c.fill();
    }
    const pull=volume==null?gain:gain*gain;
    const stretch=1.04+.59*pull*(1-smooth(u/.55))+.22*sin(PI*u)+.112*sin(15*u)*u;
    dropShape(c,X,y+dy,r,stretch,r*(.38+smooth((age+.018)/.03))*filament,amber,smooth((age-.022)/.097));
    if(entry&&age>0&&y+dy+r*stretch>level-.3){
      entry.offset=X-x;entry.radius=r;entry.bead=true;
    }
    if(volume!=null&&age<.06)pendantLight(c,X,y+dy,r,pull,filament);
  }
  if(after<flight){
    const n=Math.max(0,Math.floor((f.weight-.05)/.065)-2);
    for(let j=n;j<=n+16;j++){
      const impact=beadTime(f,j);
      if(!Number.isFinite(impact)||impact-flight>f.stop)break;
      if(impact<t)continue;
      // This arrival belongs to either a separate bead or the moving column.
      if(bond(f,impact,sampleAt(f.track,impact,'cupFlow'))>0)continue;
      // A single attached drop accumulates while earlier ones are in free fall.
      // Use mass at arrival time, so pausing and rewinding give identical shapes.
      let volume=null;
      if(j>0){
        const prev=beadTime(f,j-1);
        if(prev>t+flight)break;
        const start=sampleAt(f.track,prev,'weight');
        const end=sampleAt(f.track,impact,'weight');
        volume=end>start?sat((sampleAt(f.track,t+flight,'weight')-start)/(end-start)):0;
      }
      bead(impact,j+9,3.16+.39*sin(4.3*j),volume);
      if(impact>t+flight)break;
    }
  }
  eachResidual(f,flight,bead);
  c.restore();
  if(entry?.radius>0)contactEdge(c,activeFilm,entry,x,level);
}
// All impulses are keyed to actual arrival times. Momentum decays after
// cut-off and a residual drop can disturb a still surface again.
function liquidDrive(f,y,rx){
  const travel=fallTime(y-164.2),t=f.time,tail=Math.min(2.39,Math.max(0,t-f.stop));
  const q=Math.max(0,f.flow),run=smooth((q-.21)/.65);
  const after=Math.max(0,tail-travel+.025);
  const force=run*(1-smooth(after/.21));
  const speed=Math.min(3,q),age=Math.max(0,Math.min(t,f.stop+2.39)-f.first);
  // Arrival mass integrates the measured cup flow. Keep moving while the
  // last parcel is airborne, then let the surface coast to a finite stop.
  const coast=Math.max(0,tail-travel);
  const phase=.58*Math.max(f.surfaceMass,f.weight+speed*(Math.min(tail,travel)+.41*(1-exp(-coast/.41))));
  const impactTime=t-travel;
  // Sample recent arrivals in cup time. The first sample is already at
  // the cup, so only its parcel phase needs the flight-time correction.
  // Frozen history on release makes reverse seeks and manual stops agree.
  function momentum(lag){
    const rate=lag?Math.max(0,sampleAt(f.track,Math.min(t-lag,f.stop),'cupFlow')):q;
    const wet=smooth((rate-.21)/.65);
    const strength=Math.pow(2*rate/(1+rate),1.26);
    return wet*strength*jetGain(rate,jetPulse(Math.min(impactTime-lag,f.stop)))*
      (1-smooth((after-lag)/.36));
  }
  const now=momentum(0),mid=momentum(.09),outer=momentum(.22);
  const innerPush=.86*now+.14*mid,outerPush=.33*mid+.67*outer;
  let strike=0,dx=0;
  const rings=[];
  const visit=(at,id,r)=>{
    const dt=t-at;
    if(dt<0||dt>.82)return;
    const power=Math.min(1,r/3.1);
    const x=(1.5*sin(id*17.09)+.33*sin(id*2.2))/Math.max(12,rx);
    const impulse=power*(1-smooth(dt/.21));
    if(impulse>strike){strike=impulse;dx=x}
    rings.push({x,dt,power});
  };
  if(q<.67&&t<=f.stop+travel){
    const n=Math.max(0,Math.floor((f.weight-.05)/.065)-6);
    for(let j=n;j<=n+10;j++){
      const at=beadTime(f,j);
      if(at>t)break;
      if(at<=f.stop)visit(at,j+9,3.05*(1-run));
    }
  }
  eachResidual(f,travel,visit);
  // Momentum already in the cup keeps travelling after the last parcel.
  // The hollow follows the falling jet. The departing foam retains some
  // of its previous lateral position instead of sticking to the stream.
  const hit=Math.min(impactTime,f.stop);
  const ox=force>strike?jetOffset(hit,1)/Math.max(18,rx):dx;
  const energy=(1.87*innerPush/(.98+innerPush)*(1-smooth(after/.21))+.81*strike)*
    (1-smooth((tail-2.18)/.21));
  const rush=Math.max(innerPush,outerPush);
  const origin=jetOffset(hit,1);
  const wake=sat(rush)*(jetOffset(hit-.14,1)-origin);
  const speedBias=.64*sin(phase*6.2)+.38*cos(phase*11.7);
  const spread=phase*48+speedBias;
  return {age,phase,force,energy,ox,rings,tail,rush,innerPush,outerPush,origin,wake,spread,
          drift:run*exp(-2.12*after)*(1-smooth((tail-1.8)/.59))};
}
// A changing line of contact masks the wand tip behind the raised near edge of the foam.
function milkContact(c,f,dark,flow){
  const t=Math.max(0,f.time-.38),coast=Math.max(0,f.time-f.stop);
  const drive=(flow||2.4)/2.4,active=Math.max(0,t-coast),a=(active+.56*(1-exp(-coast/.56)))*drive;
  const k=smooth(active/.92)*exp(-1.8*coast)*(1-smooth((coast-1.2)/1.15)),fine=smooth(active*drive/12);
  c.save();c.translate(185,dark?148:153);
  const h=2.2-3.4*fine+k*(.45*sin(a*8)+.42*cos(a*13));
  c.beginPath();c.moveTo(-9,1+h);
  c.bezierCurveTo(-5,4+h,4,4+h,9,h-.8);
  c.bezierCurveTo(13,h-1,15,h+5,8,h+7);
  c.bezierCurveTo(-1,h+9,-10,h+6,-9,1+h);
  const blend=c.createRadialGradient(0,h+1,.6,0,h+1,10);
  blend.addColorStop(0,'#d7d1c5');blend.addColorStop(.54,'#fbf7ece3');blend.addColorStop(1,'#fff9ef00');
  c.fillStyle=blend;c.fill();
  c.globalAlpha=.34+k*.43;
  c.beginPath();c.ellipse(0,h-1,8.5+.4*k*sin(a*9),3.9,-.05,.22+.16*k*sin(11*a),2.65);
  c.strokeStyle='#fffdf3';c.lineWidth=.56;c.stroke();
  for(let i=0;i<3;i++){
    const u=(i/3+a*1.82)%1;
    c.globalAlpha=k*.49*sin(PI*u);
    c.beginPath();c.ellipse(.85,h-2,7+u*9,3.2+u*5,-.1,.09+.42*u,1.72+.42*u);
    c.strokeStyle=i%2?'#ab9f8b':'#fffefb';c.lineWidth=.36;c.stroke();
  }
  for(let i=1;i<26;i++){
    const u=(i*.618+a*.79)%1,r=.27+.35*sin(i*32)**2;
    c.globalAlpha=k*(1-.67*fine)*sin(u*PI)*.58;
    const b=1.1+u*3.6+.4*cos(i*.3),R=8+u*(8+6*cos(i*6));
    const x=R*cos(b),y=h+R*.52*sin(b);
    oval(c,x,y,r*1.15,r*.91,'#b9aa9369');
    oval(c,x-.08,y-.2,r,r*.79,'#fffff2');
  }
  c.restore();
}
function glassLight(c,f,y,dark){
  const k=smooth((f.time-WATER_HIT)/.35)*(1-smooth((f.time-f.stop)/.7));
  c.save();c.lineCap='round';
  // The two highlights follow the slightly tapered wall and are interrupted by the waterline.
  for(const d of [-1,1]){
    c.save();c.translate(198,0);c.scale(d,1);
    const edge=c.createLinearGradient(0,163,0,306);
    edge.addColorStop(0,'#fafdfdb8');edge.addColorStop(.54,'#ffffff08');edge.addColorStop(1,'#f6fffe99');
    c.strokeStyle=edge;c.lineWidth=1.2;
    c.beginPath();c.moveTo(61,166);c.lineTo(50,292);c.stroke();
    if(y<299.8){
      const w=48+(300-y)*.087;
      c.beginPath();c.moveTo(w-1,y-.86);c.lineTo(48,293);
      c.quadraticCurveTo(47,300,24,303);c.strokeStyle=dark?'#bdedff6b':'#5b76794a';c.stroke();
      const gleam=grad(c.createLinearGradient(0,y,0,300),'#fbffff65','#faffff09','#ffffff86');
      c.fillStyle=gleam;c.beginPath();c.moveTo(w-3,y);c.lineTo(44,296);c.lineTo(40,295);
      c.quadraticCurveTo(42,(295+y)*.5,w-7,y);c.fill();
      c.beginPath();
      for(let i=0;i<=52;i++){
        const x=46*i/52;const h=307.6-.0045*x*x;
        c.lineTo(x,h+.55*k*sin(f.time*7+x*.25+d));
      }
      c.strokeStyle='#ffffff9d';c.lineWidth=1.65;c.stroke();
    }
    c.restore();
  }
  if(k>0&&y<291){
    // Short broken highlights travel across the base, damped as the stream stops.
    c.globalAlpha=k*.45;
    for(let j=0;j<3;j++){
      const a=f.time*(3.5+j*.8)+2.1*j;
      c.beginPath();
      c.ellipse(198+sin(a)*5,297,22+4*j+3*cos(a),3+j*.8,.04,a,a+1.65);
      c.strokeStyle=dark?'#dffbff':'#fff';c.lineWidth=.9;c.stroke();
    }
    c.globalAlpha=1;
  }
  c.beginPath();c.ellipse(198,162,62,12,0,.04,3.1);
  c.strokeStyle=dark?'#c3f1ff77':'#ffffffb3';c.lineWidth=1.15;c.stroke();
  c.restore();
}

// Match the drawable surface to the available space, including small landscape screens.
// The model, stream, labels and ruler all use the same transform.
function cupViewport(w,h,bleed,data){
  const espresso = data.scene==='brew', glass=!!document.documentElement.dataset.glass;
  const vw=espresso?440:400;
  // Retain clearance for the gauge at y=393 and the top leader at y=40.
  const vh=espresso?(glass?398:420):355;
  const scale=Math.min((w-bleed)/vw,h/vh);
  return {scale,ox:(w+bleed-vw*scale)/2,oy:(h-vh*scale)/2-(glass&&espresso?12*scale:0)};
}

function centerView19(view, canvas, w, h) {
  if (!canvas || !canvas.closest || !canvas.closest('.extract-fullscreen')) return view;
  const scale = Math.min(w / 440, h / 398);
  return {
    scale,
    ox: w / 2 - 201 * scale,
    oy: (h - 398 * scale) / 2 - 12 * scale
  };
}
