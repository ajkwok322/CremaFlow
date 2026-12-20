export function cfArrived(w,f){return w>=.045 || f>=.115}
function cfAxisTime(t,total){
  if(total<180)return t+'s';
  const tenths=Math.round(t*10);
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+(tenths%10?'.'+tenths%10:'');
}
export function cfCupRate(v){
  if(!Number.isFinite(v))return '—';
  if(v>0&&v<.01)return '<0.01';
  return v.toFixed(v>0&&v<.1?2:1);
}

export function cfRasterDensity(w,h,photo=false) {
  const scale = Math.max(2, window.devicePixelRatio || 1);
  return Math.min(photo ? 7 : 4, Math.sqrt((photo ? 10600000 : 4980000)/(w*h)), Math.ceil(scale*32)/32);
}

// High-DPI dual-axis 5-curve live telemetry, plan curve & history scrubbing chart

export function computeShotMilestones(samples = [], profile = null) {
  if (!Array.isArray(samples) || !samples.length) {
    return { firstDropT: null, brewStartT: null, peakT: null, peakP: 0, totalT: 0, flowT: 0 };
  }
  const totalT = Number(samples[samples.length - 1]?.t) || 0;
  let firstDropT = null;
  let peakP = -1;
  let peakT = null;
  for (const s of samples) {
    const t = Number(s.t) || 0;
    const w = Number(s.weight) || 0;
    const cf = Number(s.cupFlow) || 0;
    const p = Number(s.pressure) || 0;
    if (firstDropT === null && !s.interpolated && cfArrived(w,cf)) {
      firstDropT = +t.toFixed(1);
    }
    if (p > peakP) {
      peakP = p;
      peakT = +t.toFixed(1);
    }
  }
  const from = Number(profile?.raw?.target_volume_count_start);
  const brewStartT = Number.isInteger(from) && from>=0 ? samples.find(x=>x.stage>=from)?.t ?? null : null;
  const flowT = firstDropT !== null && totalT > firstDropT ? +(totalT - firstDropT).toFixed(1) : 0;
  return { firstDropT, brewStartT, peakT, peakP: peakP > 0 ? +peakP.toFixed(2) : 0, totalT: +totalT.toFixed(1), flowT };
}

export function computeStageDeltas(samples = [], profile = null) {
  const steps = Array.isArray(profile?.steps) ? profile.steps : [];
  if (!steps.length) return [];
  let cursor = 0;
  return steps.map((step, idx) => {
    const dur = Math.max(0, Number(step.duration) || 0);
    const start = cursor;
    const end = cursor + dur;
    cursor = end;
    const seg = samples.filter(s => dur > 0 && Number(s.t) >= start && (Number(s.t) < end || (idx === steps.length - 1 && Number(s.t) === end)));
    const isFlow = step.pump === 'flow';
    const target = isFlow ? Number(step.flow) || 0 : Number(step.pressure) || 0;
    let avgDelta = null;
    if (seg.length >= 2) {
      const sum = seg.reduce((acc, pt) => {
        const actual = isFlow ? Number(pt.flow) || 0 : Number(pt.pressure) || 0;
        return acc + Math.abs(actual - target);
      }, 0);
      avgDelta = +(sum / seg.length).toFixed(2);
    }
    return {
      index: idx,
      start,
      end,
      duration: dur,
      isFlow,
      target,
      unit: isFlow ? 'mL/s' : 'bar',
      avgDelta,
      reached: seg.length > 0,
    };
  });
}

export class TelemetryChart {
  constructor(canvas, { onScrub = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onScrub = onScrub;
    this.scrubT = null;
    this.lastDrawArgs = null;

    if (onScrub) {
      const handlePointer = (ev) => {
        if (!this.lastDrawArgs) return;
        const rect = this.canvas.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const padL = this.bounds?.left ?? 62;
        const padR = this.bounds?.right ?? 40;
        const plotW = Math.max(10, rect.width - padL - padR);
        const ratio = Math.max(0, Math.min(1, (x - padL) / plotW));
        const maxT = this.lastDrawArgs.maxT || 30;
        const t = ratio * maxT, points = this.lastDrawArgs.samples;
        const selected = points?.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a,points[0]);
        this.scrubT = selected?.t ?? t;
        if (this.lastDrawArgs.profileSteps?.[selected?.stage])
          this.lastDrawArgs.activeStageIndex = selected.stage;
        this.draw(this.lastDrawArgs);
        this.onScrub(this.scrubT);
      };
      this.canvas.addEventListener('pointerdown', handlePointer);
      this.canvas.addEventListener('pointermove', (ev) => {
        if (ev.buttons === 1) handlePointer(ev);
      });
    }
  }

  draw(args) {
    this.lastDrawArgs = args;
    if (this.canvas.closest('.review14')) return drawReview.call(this, args);
    const {
      samples = [],
      ghostSamples = [],
      showGhost = true,
      preinfusionEnd = 6,
      targetYield = 36,
      theme = 'crema',
      preinfusionLabel = '6s PREINFUSION',
      profileSteps = null,
      activeStageIndex = -1,
      firstDropT = null,
      firstDropLabel = '',
      localizeStep = null,
      showResistance = false,
    } = args;


    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(200, rect.width);
    const h = Math.max(130, rect.height);
    const dpr = cfRasterDensity(w,h);

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const styles = getComputedStyle(document.documentElement);
    const colLine = styles.getPropertyValue('--line').trim();
    const colMuted = styles.getPropertyValue('--ink-soft').trim();
    const colPressure = styles.getPropertyValue('--pressure').trim();
    const colFlow = styles.getPropertyValue('--flow').trim();
    const colTemp = styles.getPropertyValue('--temp').trim();
    const colCupFlow = styles.getPropertyValue('--cup-flow').trim();
    const colWeight = styles.getPropertyValue('--weight').trim();
    const colGhost = styles.getPropertyValue('--ghost').trim();
    const colAccent = styles.getPropertyValue('--accent').trim();

    const hasStageBands = Array.isArray(profileSteps) && profileSteps.length > 0;
    const padL = 62;
    const padR = 40;
    const padT = hasStageBands ? 24 : 20;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const maxSampleT = samples.length ? samples[samples.length - 1].t : 0;
    const maxGhostT = showGhost && ghostSamples.length ? ghostSamples[ghostSamples.length - 1].t : 0;
    const maxPlanT = hasStageBands
      ? profileSteps.reduce((acc, s) => acc + Math.max(0, Number(s.duration) || 0), 0)
      : 0;
    const maxT = Math.max(20, Math.ceil(Math.max(maxSampleT, maxGhostT, maxPlanT ? maxPlanT : 30) / 5) * 5);
    this.lastDrawArgs.maxT = maxT;

    let maxLeft = 10;
    for (const point of samples) {
      for (const value of [point.pressure, point.flow, point.cupFlow]) {
        if (Number.isFinite(value)) maxLeft = Math.max(maxLeft, Math.ceil(value / 5) * 5);
      }
    }
    let topWeight=Number(targetYield)||0;
    for(const pt of samples)if(Number.isFinite(pt.weight))topWeight=Math.max(topWeight,pt.weight);
    if(showGhost)for(const pt of ghostSamples) {
      if(Number.isFinite(pt.weight))topWeight=Math.max(topWeight,pt.weight);
      if(Number.isFinite(pt.pressure))maxLeft=Math.max(maxLeft,Math.ceil(pt.pressure/5)*5);
    }
    const maxRight=Math.max(40,Math.ceil(topWeight/10)*10+10);

    const xOf = (t) => padL + (Math.max(0, Math.min(maxT, t)) / maxT) * plotW;
    const yLeft = (v) => padT + plotH - (Math.max(0, Math.min(maxLeft, v)) / maxLeft) * plotH;
    const yRight = (v) => padT + plotH - (Math.max(0, Math.min(maxRight, v)) / maxRight) * plotH;

    let minTemp = 70;
    let maxTemp = 100;
    for (const point of samples) {
      if (!Number.isFinite(point.temp)) continue;
      minTemp = Math.min(minTemp, Math.floor(point.temp / 10) * 10);
      maxTemp = Math.max(maxTemp, Math.ceil(point.temp / 10) * 10);
    }
    const tempStep = Math.max(10, Math.ceil((maxTemp - minTemp) / 30) * 10);
    const yTemp = (deg) => yLeft(maxLeft * (0.35 + ((deg - minTemp) / (tempStep * 3)) * 0.6));

    // Stage top header bands & active stage highlight (Atelier warm accent)
    if (hasStageBands) {
      let tCursor = 0;
      let lastLabelRight = padL - 6;
      const stageFont = '500 13px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      const visibleSteps = profileSteps;
      visibleSteps.forEach((step, idx) => {
        const dur = Math.max(0, Number(step.duration) || 0);
        const sStart = tCursor;
        const sEnd = Math.min(maxT, tCursor + dur);
        tCursor += dur;
        if (sStart >= maxT) return;
        const x1 = xOf(sStart);
        const x2 = xOf(sEnd);
        const segW = x2 - x1;
        if (segW < 12) return;
        const isActive = idx === activeStageIndex;
        ctx.save();
        if (isActive) {
          ctx.fillStyle = theme === 'naked' ? 'rgba(226, 195, 138, 0.075)' : 'rgba(192, 84, 54, 0.065)';
          ctx.fillRect(x1, padT, segW, plotH);
          ctx.fillStyle = colAccent;
          ctx.fillRect(x1 + 1, padT - 2, Math.max(2, segW - 2), 2.2);
        } else {
          ctx.fillStyle = idx % 2 === 0
            ? (theme === 'naked' ? 'rgba(255, 255, 255, 0.016)' : 'rgba(31, 28, 25, 0.018)')
            : (theme === 'naked' ? 'rgba(226, 195, 138, 0.028)' : 'rgba(192, 84, 54, 0.026)');
          ctx.fillRect(x1, padT, segW, plotH);
        }
        if (idx > 0) {
          ctx.strokeStyle = colLine;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, padT);
          ctx.lineTo(x1, padT + plotH);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
        ctx.save();
        ctx.font = stageFont;
        ctx.fillStyle = isActive ? colAccent : colMuted;
        ctx.textAlign = 'center';
        const rawLabel = localizeStep ? localizeStep(step.name) : (step.name?.zh || step.name?.en || `Step ${idx + 1}`);
        const numPrefix = String(idx + 1).padStart(2, '0') + ' ';
        // Never pass maxWidth to fillText (which squishes glyphs into a fake condensed font).
        // Truncate cleanly with ellipsis when a stage segment is narrow, and skip if overlapping.
        const availW = segW - 6;
        if (availW >= 17) {
          let label = numPrefix + String(rawLabel || '').trim();
          if(ctx.measureText(label).width > availW) label=numPrefix.trim();
          if (label) {
            const drawW = ctx.measureText(label).width;
            const cx = x1 + segW / 2;
            const leftEdge = cx - drawW / 2;
            const rightEdge = cx + drawW / 2;
            if (leftEdge >= lastLabelRight + 6 && rightEdge <= w - padR + 2) {
              ctx.fillText(label, cx, padT - 7);
              lastLabelRight = rightEdge;
            }
          }
        }
        ctx.restore();
      });
    }

    // Minimalist 3 hairline horizontal gridlines (0%, 50%, 100%)
    ctx.font = '530 13.5px -apple-system, system-ui, sans-serif, SFMono-Regular, monospace';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
      const valL = (i * maxLeft) / 2;
      const valR = Math.round((maxRight / 2) * i);
      const y = yLeft(valL);
      ctx.strokeStyle = colLine;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      ctx.fillStyle = colMuted;
      ctx.textAlign = 'right';
      ctx.fillText(String(valL), padL - 7, y + 3.5);
      ctx.textAlign = 'left';
      ctx.fillText(`${valR}g`, w - padR + 7, y + 3.5);
    }

    ctx.fillStyle = colTemp;
    ctx.textAlign = 'left';
    for (let index = 0; index <= 3; index++) {
      const temp = minTemp + index * tempStep;
      ctx.fillText(temp + '°', 3, yTemp(temp) + 3.5);
    }

    // X-axis ticks
    ctx.textAlign = 'center';
    const tickSeconds = Math.max(5, Math.ceil(maxT / Math.max(1, Math.floor(plotW / (maxT>=180?64:46))) / 5) * 5);
    for (let t = 0; t <= maxT; t += tickSeconds) {
      const x = xOf(t);
      ctx.fillStyle = colMuted;
      ctx.fillText(cfAxisTime(t,maxT), x, h - 7);
    }

    // Planned target dashed overlay from profile steps
    if (hasStageBands) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      let tc = 0;
      for (const step of profileSteps) {
        const dur = Math.max(0, Number(step.duration) || 0);
        const sStart = tc;
        const sEnd = Math.min(maxT, tc + dur);
        tc += dur;
        if (sStart >= maxT) break;
        const isFlow = step.pump === 'flow';
        const val = isFlow ? Number(step.flow) || 0 : Number(step.pressure) || 0;
        const y = yLeft(val);
        ctx.strokeStyle = isFlow
          ? (theme === 'naked' ? 'rgba(76,168,245,0.45)' : 'rgba(75,117,154,0.38)')
          : (theme === 'naked' ? 'rgba(255,255,255,0.38)' : 'rgba(35,31,28,0.28)');
        ctx.beginPath();
        ctx.moveTo(xOf(sStart), y);
        ctx.lineTo(xOf(sEnd), y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Preinfusion vertical dashed line (only when stage bands not shown to reduce clutter, or subtle)
    if (!hasStageBands && preinfusionEnd > 0 && preinfusionEnd < maxT) {
      const px = xOf(preinfusionEnd);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = theme === 'naked' ? 'rgba(216,185,130,0.42)' : 'rgba(35,31,28,0.28)';
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, padT + plotH);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = colMuted;
      ctx.textAlign = 'left';
      ctx.font = '13px ui-monospace, monospace';
      const labelWidth = ctx.measureText(preinfusionLabel).width;
      ctx.fillText(preinfusionLabel, Math.max(padL, Math.min(px + 6, w - padR - labelWidth)), padT + 10, plotW);
    }

    // First Drop refined vertical marker + champagne dot
    if (Number.isFinite(firstDropT) && firstDropT > 0 && firstDropT <= maxT) {
      const fx = xOf(firstDropT);
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = theme === 'naked' ? 'rgba(223,192,136,0.42)' : 'rgba(184,82,54,0.38)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx, padT);
      ctx.lineTo(fx, padT + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = colAccent;
      ctx.beginPath();
      ctx.arc(fx, padT + plotH, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const text = firstDropLabel || `First drop ${firstDropT.toFixed(1)}s`;
      ctx.save();
      ctx.font = '13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillStyle = colAccent;
      const tw = ctx.measureText(text).width;
      const placeLeft = fx - padL > tw + 12;
      ctx.textAlign = placeLeft ? 'right' : 'left';
      const yOffset = !hasStageBands && preinfusionEnd > 0 && Math.abs(xOf(preinfusionEnd) - fx) < 76 ? padT + 26 : padT + 13;
      ctx.fillText(text, placeLeft ? fx - 6 : fx + 6, yOffset);
      ctx.restore();
    }

    const drawSeries = (arr, getY, color, width = 2.0, dashed = false, fillGrad = false, alpha = 1, glowDot = false) => {
      if (!arr || arr.length < 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (dashed) ctx.setLineDash([4, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let gap = true;
      let lastValid = null;
      arr.forEach((pt) => {
        const x = xOf(pt.t);
        const y = getY(pt);
        if (!Number.isFinite(y)) {
          gap = true;
          return;
        }
        if (gap) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        gap = false;
        lastValid = { x, y };
      });
      ctx.stroke();

      if (fillGrad && arr.every((pt) => Number.isFinite(getY(pt)))) {
        const last = arr[arr.length - 1];
        ctx.lineTo(xOf(last.t), padT + plotH);
        ctx.lineTo(xOf(arr[0].t), padT + plotH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
        grad.addColorStop(0, fillGrad === 'pressure'
          ? (theme === 'naked' ? 'rgba(110,163,142,0.16)' : 'rgba(85,133,112,0.12)')
          : (theme === 'naked' ? 'rgba(223,192,136,0.2)' : 'rgba(184,82,54,0.12)'));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      if (glowDot && lastValid) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(lastValid.x, lastValid.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth=1.2;
        ctx.strokeStyle=theme==='naked'?'#201f1c':'#fffefa';
        ctx.stroke();
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.arc(lastValid.x, lastValid.y, 7.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    // Ghost Shot overlay
    if (showGhost && ghostSamples.length > 1) {
      drawSeries(ghostSamples, (p) => yLeft(p.pressure), colGhost, 1.3, true, false, 0.93);
      drawSeries(ghostSamples, (p) => yRight(p.weight), colGhost, 1.3, true, false, 0.93);
    }

    // Secondary curves (thinner, lower opacity)
    drawSeries(samples, (p) => yTemp(p.temp), colTemp, 1.6, false, false, 0.75);
    drawSeries(samples, (p) => yLeft(p.cupFlow), colCupFlow, 1.75, false, false, 0.9);
    drawSeries(samples, (p) => yLeft(p.flow), colFlow, 1.9, false, false, 0.86);
    // Primary curves (Pressure + Weight with subtle glow area & endpoint dot)
    drawSeries(samples, (p) => yLeft(p.pressure), colPressure, 2.3, false, 'pressure', 0.98, true);
    drawSeries(samples, (p) => yRight(p.weight), colWeight, 2.3, false, 'weight', 1, true);

    // Dynamic live cursor at latest sample
    if (samples.length > 1 && this.scrubT === null) {
      const lx = xOf(samples[samples.length - 1].t);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = theme === 'naked' ? 'rgba(226,195,138,0.45)' : 'rgba(192,84,54,0.38)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx, padT);
      ctx.lineTo(lx, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Optional Puck Resistance curve (R = P / max(0.45, F)^2, clamped to left axis)
    if (showResistance && samples.length > 2) {
      const resSeries = samples.map((pt) => {
        const p = Number(pt.pressure) || 0;
        const f = Math.max(0.45, Number(pt.flow) || 0);
        const rVal = p > 0.3 ? Math.min(maxLeft, (p / (f * f)) * 2.2) : NaN;
        return { t: pt.t, r: rVal };
      });
      drawSeries(resSeries, (pt) => (Number.isFinite(pt.r) ? yLeft(pt.r) : NaN), colAccent, 1.8, true, false, 0.85);
    }

    // Scrub line for History / Recap view
    if (this.scrubT !== null) {
      const sx = xOf(this.scrubT);
      ctx.save();
      ctx.strokeStyle = theme === 'naked' ? '#d8b982' : '#c2593b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, padT);
      ctx.lineTo(sx, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
}

// Frozen-shot renderer. The live graph, saved samples and history graph are unchanged.
function drawReview(args){
  const {samples=[],ghostSamples=[],profileSteps=[],showGhost,showResistance,theme,targetYield}=args;
  const all=this.canvas.closest('.all-traces')!==null;
  const ctx=this.ctx, rect=this.canvas.getBoundingClientRect(), w=rect.width,h=rect.height;
  if(w<100||h<70)return;
  const dpr=cfRasterDensity(w,h);
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  if(this.canvas.width!==width||this.canvas.height!==height){
    this.canvas.width=width;
    this.canvas.height=height;
  }
  ctx.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0);
  ctx.clearRect(0,0,w,h);
  const css=getComputedStyle(this.canvas);
  const col=k=>css.getPropertyValue('--'+k).trim();
  const ghost=showGhost?ghostSamples:[];
  const left=all?75:34,right=48,top=15,bottom=h-29;
  this.bounds={left,right};
  const wide=w-left-right,high=bottom-top;
  let rawT=0,maxP=0,maxW=Number(targetYield)||0,low=80,highTemp=100;
  for(const rows of [samples,ghost])for(const p of rows){
    rawT=Math.max(rawT,p.t||0);
    maxP=Math.max(maxP,p.pressure||0,rows===samples?p.flow||0:0,all&&rows===samples?p.cupFlow||0:0);
    maxW=Math.max(maxW,p.weight||0);
    if(all&&rows===samples&&Number.isFinite(p.temp)){
      low=Math.min(low,Math.floor(p.temp/10)*10);
      highTemp=Math.max(highTemp,Math.ceil(p.temp/10)*10);
    }
  }
  if(all)for(const s of profileSteps)maxP=Math.max(maxP,Number(s.pump==='flow'?s.flow:s.pressure)||0);
  const n=high<130?2:4;
  const nice=(v,step)=>Math.ceil(v/step)*step;
  const pMax=nice(Math.max(8,maxP),n),gMax=nice(Math.max(10,maxW+1),maxW<=60?5:20);
  const maxT=args.maxT=Math.max(.1,rawT);
  const x=t=>left+wide*t/maxT, y=v=>bottom-high*v/pMax, mass=v=>bottom-high*v/gMax;
  const temp=v=>bottom-high*(v-low)/(highTemp-low);
  const stroke=(x1,y1,x2,y2,c,width=1)=>{
    ctx.strokeStyle=c;ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  };
  const font=h<200?12:w>820?15:13;
  ctx.font='500 '+font+'px system-ui, sans-serif';
  ctx.textBaseline='middle';
  function label(t,a,b,align='center',c=col('ink-soft')){
    ctx.textAlign=align;ctx.fillStyle=c;ctx.fillText(t,a,b);
  }
  for(let i=0;i<=n;i++){
    const f=i/n,py=bottom-high*f;
    stroke(left,py,w-right,py,col(i?'line':'line-strong'),.85);
    label(pMax*f,left-10,py,'right');
    label(+(gMax*f).toFixed(2)+'g',w-right+8,py,'left');
    if(all)label(+(low+(highTemp-low)*f).toFixed(1)+'°',1,py,'left',col('temp'));
  }
  const approx=maxT/Math.max(2,Math.floor(wide/(maxT>=180?82:60)));
  const step=[.1,.2,.5,1,2,5,10,15,20,30,60,90,120,180,300,600].find(i=>i>=approx)||nice(approx,300);
  for(let k=0;k*step<maxT-.8*step;k++){
    const t=+(k*step).toFixed(2);
    label(cfAxisTime(t,maxT),x(t),h-9);
  }
  label(cfAxisTime(+maxT.toFixed(1),maxT),x(maxT),h-9);
  ctx.save();
  ctx.beginPath();ctx.rect(left-3,top-4,wide+6,high+8);ctx.clip();
  ctx.lineCap='round';ctx.lineJoin='round';
  function plot(rows,get,c,width,dash=[],alpha=1,shade=false){
    ctx.save();ctx.setLineDash(dash);ctx.globalAlpha=alpha;
    ctx.lineWidth=width;ctx.strokeStyle=c;ctx.beginPath();
    let start=true,complete=true;
    for(const p of rows){
      const v=get(p);
      if(!Number.isFinite(v)){start=true;complete=false;continue}
      if(start)ctx.moveTo(x(p.t),v);else ctx.lineTo(x(p.t),v);
      start=false;
    }
    ctx.stroke();
    if(shade&&complete&&rows.length){
      ctx.lineTo(x(rows.at(-1).t),bottom);ctx.lineTo(x(rows[0].t),bottom);ctx.closePath();
      const grad=ctx.createLinearGradient(0,top,0,bottom);
      grad.addColorStop(0,c);grad.addColorStop(1,'transparent');
      ctx.fillStyle=grad;ctx.globalAlpha=.095;ctx.fill();
    }
    ctx.restore();
  }
  const pick=(prop,scale)=>p=>Number.isFinite(p[prop])?scale(p[prop]):NaN;
  const series=[['pressure',y],['flow',y],['weight',mass]];
  if(all){
    series.unshift(['temp',temp],['cupFlow',y]);
    let t=0;
    ctx.save();ctx.setLineDash([5,5]);ctx.globalAlpha=.55;
    for(const s of profileSteps){
      if(t>=maxT)break;
      const next=t+Math.max(0,Number(s.duration)||0),flow=s.pump==='flow';
      const py=y(Number(flow?s.flow:s.pressure)||0);
      stroke(x(t),py,x(Math.min(next,maxT)),py,col(flow?'flow':'ink-soft'),1.3);
      t=next;
    }
    ctx.restore();
  }
  if(ghost.length){
    for(const [name,scale] of [['pressure',y],['weight',mass]])
      plot(ghost,pick(name,scale),col('ink-soft'),1.3,[4,5],.48);
  }
  if(showResistance)plot(samples,p=>p.pressure>.3?y(Math.min(pMax,2.2*p.pressure/Math.max(.45,p.flow)**2)):NaN,
    theme==='naked'?'#c2a6ed':'#81569b',1.9,[6,4]);
  const color=k=>col(k==='cupFlow'?'cup-flow':k);
  for(const [k,scale] of series){
    const secondary=k==='temp'||k==='cupFlow';
    plot(samples,pick(k,scale),color(k),secondary?1.55:Math.min(3,2+w/1400),[],secondary ? .8 : 1,k==='pressure');
  }
  if(this.scrubT!==null&&samples.length){
    const pt=samples.reduce((a,b)=>Math.abs(a.t-this.scrubT)<=Math.abs(b.t-this.scrubT)?a:b);
    const sx=x(pt.t);
    stroke(sx,top,sx,bottom,col('ink-soft'),1.1);
    for(const [k,scale] of series)if(Number.isFinite(pt[k])){
      ctx.beginPath();ctx.arc(sx,scale(pt[k]),3.9,0,2*Math.PI);
      ctx.fillStyle=color(k);ctx.fill();ctx.strokeStyle=col('bg');ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  ctx.restore();
}

export function profilePath(profile, width, height) {
  const steps = profile?.steps || [];
  const duration = steps.reduce((total, step) => total + Math.max(0, step.duration), 0);
  let elapsed = 0;
  let path = 'M0 ' + height;
  for (const step of steps) {
    const seconds = Math.max(0, step.duration);
    const ratio = step.pump === 'flow' ? step.flow / 8 : step.pressure / 12;
    const top = (height * (1 - Math.min(1, Math.max(0, ratio)))).toFixed(1);
    const start = ((width * (elapsed + seconds * 0.2)) / duration).toFixed(1);
    elapsed += seconds;
    path += ` L${start} ${top} H${((width * elapsed) / duration).toFixed(1)}`;
  }
  return path;
}

export function renderMiniProfileSVG(profile, theme, lang = 'zh') {
  const steps = profile?.steps || [];
  const pCol = theme === 'naked' ? '#38d399' : '#3d8b68';
  const aCol = theme === 'naked' ? '#d8b982' : '#c2593b';
  const gridCol = theme === 'naked' ? 'rgba(255,255,255,0.08)' : 'rgba(35,31,28,0.09)';
  const txtCol = theme === 'naked' ? '#7f7c76' : '#8b8075';
  const labelOf = (idx, fallback) =>
    String(steps[idx]?.name?.[lang] || steps[idx]?.name?.zh || fallback)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;');

  return `
  <svg viewBox="0 0 600 100" class="w-full h-full" preserveAspectRatio="none">
    <line x1="0" y1="22" x2="600" y2="22" stroke="${gridCol}" stroke-width="1" />
    <line x1="0" y1="54" x2="600" y2="54" stroke="${gridCol}" stroke-width="1" />
    <line x1="0" y1="78" x2="600" y2="78" stroke="${gridCol}" stroke-width="1" />
    <defs>
      <linearGradient id="miniGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${pCol}" />
        <stop offset="55%" stop-color="${aCol}" />
        <stop offset="100%" stop-color="${aCol}" />
      </linearGradient>
    </defs>
    <path transform="translate(8 8)" d="${profilePath(profile, 584, 70)}"
          fill="none" stroke="url(#miniGrad)" stroke-width="2.8" stroke-linecap="round" />
    <text x="72" y="95" text-anchor="middle" fill="${txtCol}" font-size="11">${labelOf(0, 'Preinfusion')}</text>
    <text x="300" y="95" text-anchor="middle" fill="${txtCol}" font-size="11">${labelOf(1, 'Extract')}</text>
    <text x="520" y="95" text-anchor="middle" fill="${txtCol}" font-size="11">${labelOf(2, 'Decline')}</text>
  </svg>`;
}

export function renderPlanProfileSVG(profile, theme, lang = 'zh', targetYield = 36, localizeStep = null, editMode = false) {
  const steps = Array.isArray(profile?.steps) && profile.steps.length ? profile.steps : [];
  const totalDur = Math.max(.1, steps.reduce((acc, s) => acc + Math.max(0, Number(s.duration) || 0), 0));
  const maxY = Math.max(10, ...steps.map((s) => (s.pump === 'flow' ? Number(s.flow) || 0 : Number(s.pressure) || 0)));
  const maxG = Math.max(40, Math.ceil((Number(targetYield) || 36) / 10) * 10);

  const W = 640;
  const H = 224;
  const padL = 34;
  const padR = 38;
  const padT = 24;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (t) => padL + (t / totalDur) * plotW;
  const yOf = (v) => padT + plotH - (Math.max(0, Math.min(maxY, v)) / maxY) * plotH;

  const gridCol = theme === 'naked' ? 'rgba(226,195,138,0.09)' : 'rgba(31,28,25,0.08)';
  const txtCol = theme === 'naked' ? '#8e8477' : '#7a7066';
  const flowCol = theme === 'naked' ? '#6d95b8' : '#4f7494';
  const pressCol = theme === 'naked' ? '#6ea892' : '#4d826c';
  const accentCol = theme === 'naked' ? '#e2c38a' : '#c05436';
  const weightCol = theme === 'naked' ? 'rgba(226,195,138,0.52)' : 'rgba(192,84,54,0.46)';
  const bandA = theme === 'naked' ? 'rgba(255,255,255,0.018)' : 'rgba(31,28,25,0.018)';
  const bandB = theme === 'naked' ? 'rgba(226,195,138,0.032)' : 'rgba(192,84,54,0.032)';

  let gridSvg = '';
  let yLabelsHtml = '';
  const yTicks = 4;
  for (let i = 0; i <= yTicks; i++) {
    const val = (maxY / yTicks) * i;
    const gVal = Math.round((maxG / yTicks) * i);
    const y = yOf(val);
    const topPct = ((y / H) * 100).toFixed(2);
    gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${gridCol}" stroke-width="1" vector-effect="non-scaling-stroke" />`;
    if (i % 2 === 0 || yTicks === 4) {
      yLabelsHtml += `<span class="plan-axis-y is-left tabular" style="top:${topPct}%;">${val % 1 === 0 ? val : val.toFixed(1)}</span>`;
      if (i % 2 === 0) {
        yLabelsHtml += `<span class="plan-axis-y is-right tabular" style="top:${topPct}%;">${gVal}g</span>`;
      }
    }
  }

  let cursor = 0;
  let bandsSvg = '';
  let segsSvg = '';
  let areaPath = `M ${padL.toFixed(1)} ${(padT + plotH).toFixed(1)}`;
  let dividersSvg = '';
  let stageLabelsHtml = '';
  let handlesSvg = '';
  let prevX = padL;
  let prevY = yOf(0);
  let lastCol = pressCol;
  let lastLabelRight = padL - 4;

  const estTextW = (str) => {
    let w = 0;
    for (const ch of String(str || '')) {
      w += ch.charCodeAt(0) > 127 ? 10.5 : 6.2;
    }
    return w;
  };

  steps.forEach((step, idx) => {
    const dur = Math.max(0, Number(step.duration) || 0);
    const x1 = xOf(cursor);
    const x2 = xOf(cursor + dur);
    cursor += dur;
    const isFlow = step.pump === 'flow';
    const val = isFlow ? Number(step.flow) || 0 : Number(step.pressure) || 0;
    const y = yOf(val);
    const col = isFlow ? flowCol : pressCol;
    lastCol = col;
    const segW = x2 - x1;

    bandsSvg += `<rect x="${x1.toFixed(1)}" y="${padT}" width="${Math.max(0, segW).toFixed(1)}" height="${plotH}" fill="${idx % 2 === 0 ? bandA : bandB}" />`;

    if (idx > 0) {
      dividersSvg += `<line x1="${x1.toFixed(1)}" y1="${padT}" x2="${x1.toFixed(1)}" y2="${padT + plotH}" stroke="${editMode ? accentCol : gridCol}" stroke-width="${editMode ? 1.2 : 1}" stroke-dasharray="3 3" opacity="${editMode ? 0.6 : 1}" vector-effect="non-scaling-stroke" />`;
      if (editMode && steps[idx-1].duration>0 && step.duration>0) {
        handlesSvg += `<g class="plan-drag-divider" data-drag-divider="${idx - 1}" style="cursor:ew-resize;">
          <rect x="${(x1 - 9).toFixed(1)}" y="${(padT + plotH / 2 - 12).toFixed(1)}" width="18" height="24" rx="5" fill="${theme === 'naked' ? '#242019' : '#faf6ef'}" stroke="${accentCol}" stroke-width="1.3" />
          <text x="${x1.toFixed(1)}" y="${(padT + plotH / 2 + 3.5).toFixed(1)}" text-anchor="middle" fill="${accentCol}" font-size="9.5" font-weight="700">↔</text>
        </g>`;
      }
    }

    const rawName = localizeStep
      ? localizeStep(step.name)
      : String(step.name?.[lang] || step.name?.zh || step.name?.en || `Step ${idx + 1}`);
    const num = String(idx + 1).padStart(2, '0');
    const fullText = `${num} ${rawName}`.trim();
    const fullW = estTextW(fullText);
    const numW = 15;
    let labelText = '';
    let labelW = 0;
    let labelX = x1 + 4;
    let isCompactNum = false;

    if (segW >= fullW + 8) {
      labelText = fullText;
      labelW = fullW;
      labelX = x1 + 4;
    } else if (segW >= numW) {
      labelText = num;
      labelW = numW;
      labelX = x1 + Math.max(1, (segW - numW) / 2);
      isCompactNum = true;
    } else {
      labelText = num;
      labelW = numW;
      labelX = x1 + 1;
      isCompactNum = true;
    }

    if (labelText && labelX >= lastLabelRight + 3 && labelX + labelW <= W - padR + 4) {
      const safeLabel = labelText.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const leftPct = ((labelX / W) * 100).toFixed(2);
      stageLabelsHtml += `<span class="plan-stage-lbl${isCompactNum ? ' is-num-only tabular' : ''}" style="left:${leftPct}%;">${safeLabel}</span>`;
      lastLabelRight = labelX + labelW;
    }

    const rampX = x1 + Math.min(segW * 0.22, 16);
    segsSvg += `<path d="M ${prevX.toFixed(1)} ${prevY.toFixed(1)} L ${rampX.toFixed(1)} ${y.toFixed(1)} L ${x2.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />`;
    areaPath += ` L ${rampX.toFixed(1)} ${y.toFixed(1)} L ${x2.toFixed(1)} ${y.toFixed(1)}`;
    if (editMode && segW >= 18) {
      const midX = (rampX + x2) / 2;
      handlesSvg += `<g class="plan-drag-handle" data-drag-step="${idx}" style="cursor:ns-resize;">
        <circle cx="${midX.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="transparent" />
        <circle cx="${midX.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" fill="${theme === 'naked' ? '#161412' : '#f5f1ea'}" stroke="${accentCol}" stroke-width="2.2" />
        <circle cx="${midX.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="${accentCol}" />
      </g>`;
    }
    prevX = x2;
    prevY = y;
  });

  areaPath += ` L ${(W - padR).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  const areaFill = `<defs><linearGradient id="planAreaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${accentCol}" stop-opacity="${theme === 'naked' ? '0.13' : '0.10'}"/><stop offset="100%" stop-color="${accentCol}" stop-opacity="0"/></linearGradient></defs><path d="${areaPath}" fill="url(#planAreaGrad)" />`;

  // Planned yield curve hint + endpoint dot
  const yieldStartX = xOf(Math.min(totalDur * 0.22, Number(profile?.preinfusionEnd) || 5));
  const yieldEndX = W - padR;
  const yieldEndY = padT + plotH - (Math.min(maxG, Number(targetYield) || 36) / maxG) * plotH;
  const yieldCurve = `<path d="M ${yieldStartX.toFixed(1)} ${(padT + plotH).toFixed(1)} Q ${((yieldStartX + yieldEndX) / 2).toFixed(1)} ${(padT + plotH - (padT + plotH - yieldEndY) * 0.35).toFixed(1)} ${yieldEndX.toFixed(1)} ${yieldEndY.toFixed(1)}" fill="none" stroke="${weightCol}" stroke-width="1.6" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />`;

  // Endpoint dots + dynamic end cursor line
  const endCursor = `<line x1="${prevX.toFixed(1)}" y1="${padT}" x2="${prevX.toFixed(1)}" y2="${padT + plotH}" stroke="${accentCol}" stroke-width="1" stroke-dasharray="3 3" opacity="0.45" vector-effect="non-scaling-stroke" />
    <circle cx="${prevX.toFixed(1)}" cy="${prevY.toFixed(1)}" r="6.5" fill="${lastCol}" opacity="0.2" />
    <circle cx="${prevX.toFixed(1)}" cy="${prevY.toFixed(1)}" r="3.4" fill="${lastCol}" />
    <circle cx="${yieldEndX.toFixed(1)}" cy="${yieldEndY.toFixed(1)}" r="2.8" fill="${accentCol}" />`;

  let xTicksHtml = '';
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const tVal = +((totalDur / tickCount) * i).toFixed(1);
    const leftPct = ((xOf(tVal) / W) * 100).toFixed(2);
    xTicksHtml += `<span class="plan-axis-x tabular" style="left:${leftPct}%;">${cfAxisTime(tVal,totalDur)}</span>`;
  }

  return `<svg id="plan-curve-svg" viewBox="0 0 ${W} ${H}" data-total-dur="${totalDur}" data-max-y="${maxY}" class="plan-curve-svg ${editMode ? 'is-editing' : ''}" preserveAspectRatio="none">${bandsSvg}${gridSvg}${dividersSvg}${areaFill}${yieldCurve}${segsSvg}${endCursor}${handlesSvg}</svg><div class="plan-curve-labels" aria-hidden="true">${stageLabelsHtml}${yLabelsHtml}${xTicksHtml}</div>`;
}

export function renderColoredThumbSVG(profile, theme) {
  const steps = Array.isArray(profile?.steps) && profile.steps.length ? profile.steps : [];
  const w = 64;
  const h = 29;
  const duration = Math.max(1, steps.reduce((total, step) => total + Math.max(0, Number(step.duration) || 0), 0));
  const flowCol = theme === 'naked' ? '#4ca8f5' : '#4b759a';
  const pressCol = theme === 'naked' ? '#38d399' : '#3d8b68';
  let elapsed = 0;
  let prevX = 0;
  let prevY = h;
  let segs = '';
  for (const step of steps) {
    const seconds = Math.max(0, Number(step.duration) || 0); if(!seconds) continue;
    const isFlow = step.pump === 'flow';
    const ratio = isFlow ? (Number(step.flow) || 0) / 8 : (Number(step.pressure) || 0) / 12;
    const top = h * (1 - Math.min(1, Math.max(0, ratio)));
    const startX = (w * (elapsed + seconds * 0.2)) / duration;
    elapsed += seconds;
    const endX = (w * elapsed) / duration;
    segs += `<path d="M${prevX.toFixed(1)} ${prevY.toFixed(1)} L${startX.toFixed(1)} ${top.toFixed(1)} H${endX.toFixed(1)}" fill="none" stroke="${isFlow ? flowCol : pressCol}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />`;
    prevX = endX;
    prevY = top;
  }
  return `<svg viewBox="0 0 68 36" width="68" height="36"><g transform="translate(2 3)">${segs}</g></svg>`;
}
