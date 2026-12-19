// CremaFlow v1.2.0 — Dial-in Diagnostics, Shot Comparison, Coffee Insights & Share Card

export function analyzeShotDialIn(shot, tr = (zh) => zh) {
  if (!shot || !Number.isFinite(shot.duration) || shot.duration <= 0) {
    return {
      level: 'info',
      badge: tr('无诊断数据', 'No diagnostics'),
      summary: tr('该记录缺少完整的萃取时长或样本数据。', 'Missing extraction duration or telemetry samples.'),
      tip: '',
    };
  }
  const samples = Array.isArray(shot.samples) ? shot.samples : [];
  const dur = Number(shot.duration) || 0;
  const dose = Number(shot.dose) || 18;
  const actualYield = Number(shot.yield) || 0;
  const targetYield = Number(shot.requestedYield || shot.targetYield || 0);
  const issues = [];
  let channelTime = null;

  // Detect channeling after initial 6s preinfusion: sharp pressure drop + flow spike
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const cur = samples[i];
    if (!Number.isFinite(cur?.t) || cur.t < 6) continue;
    const dt = Math.max(0.2, cur.t - (prev?.t ?? cur.t - 1));
    const dP = ((Number(cur.pressure) || 0) - (Number(prev?.pressure) || 0)) / dt;
    const dF = ((Number(cur.flow) || 0) - (Number(prev?.flow) || 0)) / dt;
    if (dP <= -1.5 && dF >= 0.8 && (Number(prev?.pressure) || 0) >= 4) {
      channelTime = Math.round(cur.t);
      break;
    }
  }

  if (channelTime !== null) {
    issues.push({
      level: 'warn',
      badge: tr(`疑似通道 · ${channelTime}s`, `Channeling · ${channelTime}s`),
      summary: tr(
        `约 ${channelTime}s 出现压力骤降伴随流速突增，粉饼可能存在通道。`,
        `Pressure drop with flow spike around ${channelTime}s suggests channeling.`,
      ),
      tip: tr('建议：加强布粉均匀度或微调压粉水平，下次观察是否消除。', 'Tip: Improve WDT/distribution and level tamping.'),
    });
  }

  if (shot.interrupted) {
    issues.push({
      level: 'info',
      badge: tr('手动提前停止', 'Manually Stopped'),
      summary: tr(
        `在 ${dur.toFixed(0)}s 手动停机，实际产出 ${actualYield.toFixed(1)}g。`,
        `Manually stopped at ${dur.toFixed(0)}s with ${actualYield.toFixed(1)}g yield.`,
      ),
      tip: tr('如需复现，可将目标液重设为当前产出或微调研磨度。', 'Adjust target yield or grind if repeating this shot.'),
    });
  } else if (dur < 22 && actualYield >= dose * 1.4) {
    issues.push({
      level: 'warn',
      badge: tr('流速偏快', 'Running Fast'),
      summary: tr(
        `仅 ${dur.toFixed(0)}s 即达到 ${actualYield.toFixed(1)}g，粉饼阻力偏小。`,
        `Reached ${actualYield.toFixed(1)}g in ${dur.toFixed(0)}s — low puck resistance.`,
      ),
      tip: tr('建议：研磨调细 1–2 格，或增加粉量 +0.5g。', 'Tip: Grind 1–2 steps finer, or increase dose by +0.5g.'),
    });
  } else if (dur > 38 && actualYield > 0) {
    issues.push({
      level: 'warn',
      badge: tr('流速偏慢', 'Running Slow'),
      summary: tr(
        `耗时 ${dur.toFixed(0)}s 产出 ${actualYield.toFixed(1)}g，阻力偏高易过萃。`,
        `Took ${dur.toFixed(0)}s for ${actualYield.toFixed(1)}g — high resistance.`,
      ),
      tip: tr('建议：研磨调粗 1–2 格，或减少粉量 -0.5g。', 'Tip: Grind 1–2 steps coarser, or reduce dose by -0.5g.'),
    });
  }

  if (targetYield > 0 && Math.abs(actualYield - targetYield) > 3.5 && !shot.interrupted) {
    const diff = (actualYield - targetYield).toFixed(1);
    issues.push({
      level: 'info',
      badge: tr('液重偏差', 'Yield Drift'),
      summary: tr(
        `实际液重 ${actualYield.toFixed(1)}g 与目标 ${targetYield.toFixed(1)}g 偏差 ${Number(diff) > 0 ? '+' : ''}${diff}g。`,
        `Actual ${actualYield.toFixed(1)}g vs target ${targetYield.toFixed(1)}g (${Number(diff) > 0 ? '+' : ''}${diff}g).`,
      ),
      tip: tr('建议检查电子秤连接与停机提前量设置。', 'Check scale connection and stop-at-weight offset.'),
    });
  }

  if (issues.length) return issues[0];

  const ratio = (actualYield / Math.max(1, dose)).toFixed(1);
  return {
    level: 'ok',
    badge: tr('萃取均衡 ✓', 'Balanced Shot ✓'),
    summary: tr(
      `${dur.toFixed(0)}s 产出 ${actualYield.toFixed(1)}g（粉液比 1:${ratio}），压力与流速曲线平稳。`,
      `${dur.toFixed(0)}s for ${actualYield.toFixed(1)}g (1:${ratio}), steady pressure & flow.`,
    ),
    tip: tr('可点击「设为参考线」作为下次萃取基准。', 'Pin as Live Ghost to benchmark future shots.'),
  };
}

export function computeShotComparison(shot, compareShot) {
  if (!shot || !compareShot) return null;
  const peak = (s) =>
    (Array.isArray(s.samples) ? s.samples : []).reduce((m, p) => Math.max(m, Number(p.pressure) || 0), 0);
  const dTime = +(Number(shot.duration || 0) - Number(compareShot.duration || 0)).toFixed(1);
  const dYield = +(Number(shot.yield || 0) - Number(compareShot.yield || 0)).toFixed(1);
  const dPeak = +(peak(shot) - peak(compareShot)).toFixed(1);
  const fmt = (n, unit) => `${n > 0 ? '+' : ''}${n}${unit}`;
  return {
    dTime,
    dYield,
    dPeak,
    summary: `${fmt(dTime, 's')} · ${fmt(dYield, 'g')} · ${fmt(dPeak, ' bar')}`,
  };
}

function parseShotDateMs(shot) {
  if (Number.isFinite(shot?.epochMs) && shot.epochMs > 0) return shot.epochMs;
  const raw = String(shot?.timestamp || '').trim();
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) return parsed;
  // Support "YYYY-MM-DD HH:mm" or "MM-DD HH:mm"
  const norm = raw.replace(' ', 'T');
  const p2 = Date.parse(norm);
  if (Number.isFinite(p2)) return p2;
  return Date.now();
}

export function computeCoffeeInsights(history = [], pantryRecords = [], rangeDays = 30, nowMs = Date.now()) {
  const cutoff = rangeDays > 0 ? nowMs - rangeDays * 86400000 : 0;
  const filtered = (Array.isArray(history) ? history : []).filter((s) => !cutoff || parseShotDateMs(s) >= cutoff);

  const totalShots = filtered.length;
  let totalDose = 0;
  let ratioSum = 0;
  let ratioCount = 0;
  let ratedCount = 0;
  let likeCount = 0;

  const profileMap = new Map();
  const beanMap = new Map();
  const dayCounts = new Map();

  const dayKey = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  for (const s of filtered) {
    const dose = Number(s.dose) || 0;
    const yld = Number(s.yield) || 0;
    totalDose += dose;
    if (dose > 0 && yld > 0) {
      ratioSum += yld / dose;
      ratioCount++;
    }
    if (s.rating === 'like' || s.rating === 'ok' || s.rating === 'dislike') {
      ratedCount++;
      if (s.rating === 'like') likeCount++;
    }

    const pKey = typeof s.profileTitle === 'object'
      ? s.profileTitle?.zh || s.profileTitle?.en || 'Unknown'
      : String(s.profileTitle || 'Unknown');
    const pCur = profileMap.get(pKey) || { name: pKey, titleObj: s.profileTitle, count: 0, durSum: 0, likes: 0 };
    pCur.count++;
    pCur.durSum += Number(s.duration) || 0;
    if (s.rating === 'like') pCur.likes++;
    profileMap.set(pKey, pCur);

    const bKey = s.beanZh || s.beanEn || '';
    if (bKey) {
      const bCur = beanMap.get(bKey) || { name: bKey, count: 0, likes: 0, durSum: 0, grind: '' };
      bCur.count++;
      bCur.durSum += Number(s.duration) || 0;
      if (s.rating === 'like') bCur.likes++;
      if (!bCur.grind && Array.isArray(pantryRecords)) {
        const match = pantryRecords.find((r) => r.name === bKey || r.en === bKey);
        if (match?.grind) bCur.grind = match.grind;
      }
      beanMap.set(bKey, bCur);
    }

    const dk = dayKey(parseShotDateMs(s));
    dayCounts.set(dk, (dayCounts.get(dk) || 0) + 1);
  }

  const bars = [];
  const barDays = rangeDays === 7 ? 7 : 14;
  for (let i = barDays - 1; i >= 0; i--) {
    const ms = nowMs - i * 86400000;
    const dk = dayKey(ms);
    const d = new Date(ms);
    bars.push({
      date: dk,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      count: dayCounts.get(dk) || 0,
    });
  }

  const topProfiles = [...profileMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((p) => ({ ...p, avgDuration: p.count ? Math.round(p.durSum / p.count) : 0 }));

  const topBeans = [...beanMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((b) => ({ ...b, avgDuration: b.count ? Math.round(b.durSum / b.count) : 0 }));

  const todayStr = dayKey(nowMs);
  const todayShots = dayCounts.get(todayStr) || 0;

  return {
    totalShots,
    todayShots,
    totalDose: Math.round(totalDose),
    avgRatio: ratioCount ? +(ratioSum / ratioCount).toFixed(1) : 0,
    likeRate: ratedCount ? Math.round((likeCount / ratedCount) * 100) : null,
    bars,
    topProfiles,
    topBeans,
  };
}

export function computeConsistencyScore(samples = [], ghostSamples = []) {
  if (!Array.isArray(samples) || samples.length < 3 || !Array.isArray(ghostSamples) || ghostSamples.length < 3) {
    return null;
  }
  const endT = Math.min(
    Number(samples[samples.length - 1]?.t) || 0,
    Number(ghostSamples[ghostSamples.length - 1]?.t) || 0,
  );
  if (endT < 5) return null;
  const sampleAt = (arr, t) =>
    arr.reduce((best, cur) => (Math.abs((Number(cur.t) || 0) - t) < Math.abs((Number(best.t) || 0) - t) ? cur : best), arr[0]);

  let errSum = 0;
  let count = 0;
  for (let t = 2; t <= endT; t += Math.max(1, endT / 14)) {
    const a = sampleAt(samples, t);
    const b = sampleAt(ghostSamples, t);
    if (!a || !b) continue;
    const pErr = Math.abs((Number(a.pressure) || 0) - (Number(b.pressure) || 0)) / 9;
    const fErr = Math.abs((Number(a.flow) || 0) - (Number(b.flow) || 0)) / 4;
    errSum += Math.min(1, pErr * 0.65 + fErr * 0.35);
    count++;
  }
  if (!count) return null;
  return Math.max(0, Math.min(100, Math.round((1 - errSum / count) * 100)));
}

export function computeBeanAgingWindow(history = [], pantryRecords = []) {
  const buckets = [
    { key: 'd1_6', labelZh: '1–6 天（排气初期）', labelEn: 'Day 1–6 (Early)', min: 0, max: 6, total: 0, likes: 0 },
    { key: 'd7_14', labelZh: '7–14 天（黄金养豆）', labelEn: 'Day 7–14 (Peak)', min: 7, max: 14, total: 0, likes: 0 },
    { key: 'd15_21', labelZh: '15–21 天（甜感醇厚）', labelEn: 'Day 15–21 (Mellow)', min: 15, max: 21, total: 0, likes: 0 },
    { key: 'd22p', labelZh: '22 天+（衰减期）', labelEn: 'Day 22+ (Aging)', min: 22, max: 9999, total: 0, likes: 0 },
  ];
  const byId = new Map((pantryRecords || []).map((b) => [b.id, b]));
  const byName = new Map((pantryRecords || []).map((b) => [String(b.name || '').trim().toLowerCase(), b]));

  for (const s of history || []) {
    const bean = (s.beanId && byId.get(s.beanId)) || byName.get(String(s.beanZh || s.beanEn || '').trim().toLowerCase());
    if (!bean?.roastDate) continue;
    const roastMs = new Date(bean.roastDate).getTime();
    const shotMs = Number(s.createdAt) || Date.now();
    if (!Number.isFinite(roastMs) || shotMs < roastMs) continue;
    const days = Math.floor((shotMs - roastMs) / 86400000);
    const b = buckets.find((x) => days >= x.min && days <= x.max);
    if (!b) continue;
    b.total += 1;
    if (s.rating === 'like') b.likes += 1;
  }
  const active = buckets.filter((b) => b.total > 0).map((b) => ({ ...b, likeRate: Math.round((b.likes / b.total) * 100) }));
  const best = active.length ? active.slice().sort((a, b) => b.likeRate - a.likeRate || b.total - a.total)[0] : null;
  return { buckets: buckets.map((b) => ({ ...b, likeRate: b.total ? Math.round((b.likes / b.total) * 100) : 0 })), hasData: active.length > 0, best };
}

export function renderInsightsView(history, pantryRecords, ui, esc, tr, localize) {
  const range = [7, 30, 0].includes(ui.insightsRange) ? ui.insightsRange : 30;
  const data = computeCoffeeInsights(history, pantryRecords, range);
  const aging = computeBeanAgingWindow(history, pantryRecords);
  const maxBar = Math.max(1, ...data.bars.map((b) => b.count));

  return `
  <main class="page-scroll insights-page">
    <div class="insights-head">
      <div>
        <div class="eyebrow">${tr('咖啡日记 · 统计看板', 'COFFEE INSIGHTS')}</div>
        <h2 style="font-family:var(--font-display);font-size:22px;margin:4px 0 0;">${tr('萃取消耗与风味概览', 'Extraction & Bean Overview')}</h2>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="segmented">
          <button data-action="history-mode" data-mode="espresso">${tr('萃取', 'Shots')}</button>
          <button data-action="history-mode" data-mode="steam">${tr('蒸汽', 'Steam')}</button>
          <button class="active" data-action="history-mode" data-mode="insights">${tr('统计看板', 'Insights')}</button>
        </div>
        <div class="segmented">
          ${[
            [7, tr('近 7 天', '7D')],
            [30, tr('近 30 天', '30D')],
            [0, tr('全部', 'All')],
          ]
            .map(([d, label]) => `<button class="${range === d ? 'active' : ''}" data-action="v120-insights-range" data-days="${d}">${label}</button>`)
            .join('')}
        </div>
      </div>
    </div>

    <div class="insights-kpis">
      <div class="insights-kpi-card">
        <div class="eyebrow">${tr('萃取杯数', 'TOTAL SHOTS')}</div>
        <div class="insights-kpi-val tabular">${data.totalShots}</div>
        <div class="insights-kpi-sub">${tr(`今日 ${data.todayShots} 杯`, `${data.todayShots} today`)}</div>
      </div>
      <div class="insights-kpi-card">
        <div class="eyebrow">${tr('累计耗豆', 'BEANS USED')}</div>
        <div class="insights-kpi-val tabular">${data.totalDose} <small>g</small></div>
        <div class="insights-kpi-sub">${tr('按实际粉重统计', 'By shot dose')}</div>
      </div>
      <div class="insights-kpi-card">
        <div class="eyebrow">${tr('平均粉液比', 'AVG RATIO')}</div>
        <div class="insights-kpi-val tabular">${data.avgRatio ? `1:${data.avgRatio}` : '—'}</div>
        <div class="insights-kpi-sub">${tr('意式浓缩均比', 'Mean brew ratio')}</div>
      </div>
      <div class="insights-kpi-card">
        <div class="eyebrow">${tr('好评率', 'LIKE RATE')}</div>
        <div class="insights-kpi-val tabular">${data.likeRate !== null ? `${data.likeRate}%` : '—'}</div>
        <div class="insights-kpi-sub">${tr('已评分杯中「喜欢」占比', 'Of rated shots')}</div>
      </div>
    </div>

    <section class="insights-card">
      <div class="eyebrow" style="margin-bottom:10px;">${tr(`每日出杯趋势（近 ${data.bars.length} 天）`, `DAILY SHOTS (LAST ${data.bars.length}D)`)}</div>
      <div class="insights-bars">
        ${data.bars
          .map(
            (b) => `
          <div class="insights-bar-col" title="${esc(b.date)}: ${b.count}">
            <div class="insights-bar-num tabular">${b.count || ''}</div>
            <div class="insights-bar-track">
              <div class="insights-bar-fill" style="height:${Math.round((b.count / maxBar) * 100)}%;"></div>
            </div>
            <div class="insights-bar-lbl tabular">${esc(b.label)}</div>
          </div>`,
          )
          .join('')}
      </div>
    </section>

    <div class="insights-grid-2">
      <section class="insights-card">
        <div class="eyebrow" style="margin-bottom:10px;">${tr('最常用方案 Top 3', 'TOP PROFILES')}</div>
        ${
          data.topProfiles.length
            ? data.topProfiles
                .map(
                  (p, i) => `
            <div class="insights-rank-row">
              <span class="insights-rank-idx">${i + 1}</span>
              <span class="insights-rank-name">${p.titleObj ? localize(p.titleObj) : esc(p.name)}</span>
              <span class="insights-rank-meta tabular">${p.count} ${tr('杯', 'shots')} · ${p.avgDuration}s</span>
            </div>`,
                )
                .join('')
            : `<div class="profile-sub">${tr('暂无萃取数据', 'No shot data yet')}</div>`
        }
      </section>

      <section class="insights-card">
        <div class="eyebrow" style="margin-bottom:10px;">${tr('最常喝咖啡豆 Top 3', 'TOP BEANS')}</div>
        ${
          data.topBeans.length
            ? data.topBeans
                .map(
                  (b, i) => `
            <div class="insights-rank-row">
              <span class="insights-rank-idx">${i + 1}</span>
              <span class="insights-rank-name">${esc(b.name)}${b.grind ? ` <small class="insights-grind-tag">${tr('研磨', 'Grind')} ${esc(b.grind)}</small>` : ''}</span>
              <span class="insights-rank-meta tabular">${b.count} ${tr('杯', 'shots')} · ${b.avgDuration}s</span>
            </div>`,
                )
                .join('')
            : `<div class="profile-sub">${tr('萃取时选择豆种即可自动统计', 'Select a coffee bean before brewing to track')}</div>`
        }
      </section>
    </div>

    <section class="insights-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap;">
        <div class="eyebrow">${tr('养豆巅峰赏味窗口（按烘焙后天数统计好评率）', 'BEAN AGING PEAK WINDOW (LIKE RATE BY REST DAYS)')}</div>
        ${aging.best ? `<span class="insights-grind-tag" style="color:var(--accent);">${tr('最佳窗口：' + aging.best.labelZh, 'Peak: ' + aging.best.labelEn)} · ${aging.best.likeRate}%</span>` : ''}
      </div>
      ${
        aging.hasData
          ? `<div class="insights-kpis">
              ${aging.buckets
                .map(
                  (b) => `
                <div class="insights-kpi-card">
                  <div class="eyebrow">${tr(b.labelZh, b.labelEn)}</div>
                  <div class="insights-kpi-val tabular">${b.total ? `${b.likeRate}%` : '—'}</div>
                  <div class="insights-kpi-sub tabular">${b.total} ${tr('杯记录', 'shots')} · ${b.likes} ${tr('好评', 'likes')}</div>
                </div>`,
                )
                .join('')}
            </div>`
          : `<div class="profile-sub">${tr('在豆仓填好烘焙日期并给萃取打分后，自动绘出最佳养豆赏味窗口。', 'Add roast dates in My Beans and rate shots to unlock peak aging insights.')}</div>`
      }
    </section>
  </main>`;
}

export function renderShareCardToDataUrl(shot, { theme = 'crema', title = '', beanLabel = '', diag = null, tr = (z) => z } = {}) {
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const dark = theme === 'naked';
  const bg = dark ? '#161311' : '#F7F3EC';
  const cardBg = dark ? '#201B18' : '#FFFFFF';
  const ink = dark ? '#F3ECE2' : '#231F1C';
  const muted = dark ? '#A69A8E' : '#786F66';
  const accent = dark ? '#D8B982' : '#C2593B';
  const line = dark ? 'rgba(243,236,226,0.12)' : 'rgba(35,31,28,0.1)';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  ctx.fillStyle = cardBg;
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(56, 56, W - 112, H - 112, 36) : ctx.rect(56, 56, W - 112, H - 112);
  ctx.fill();
  ctx.stroke();

  // Header brand
  ctx.fillStyle = accent;
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('映杯 · 鎏金  |  CremaFlow', 108, 134);
  ctx.fillStyle = muted;
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(shot.timestamp || ''), 108, 174);

  // Title & Bean
  ctx.fillStyle = ink;
  ctx.font = '700 50px Georgia, serif';
  ctx.fillText(String(title || 'Espresso').slice(0, 24), 108, 260);
  if (beanLabel) {
    ctx.fillStyle = muted;
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(beanLabel).slice(0, 38), 108, 308);
  }

  // Metrics row
  const ratio = (Number(shot.yield || 0) / Math.max(1, Number(shot.dose || 18))).toFixed(1);
  const metrics = [
    [tr('粉重', 'DOSE'), `${Number(shot.dose || 0).toFixed(1)} g`],
    [tr('液重', 'YIELD'), `${Number(shot.yield || 0).toFixed(1)} g`],
    [tr('粉液比', 'RATIO'), `1:${ratio}`],
    [tr('时长', 'TIME'), `${Number(shot.duration || 0).toFixed(0)} s`],
  ];
  const colW = (W - 216) / 4;
  metrics.forEach(([k, v], i) => {
    const x = 108 + i * colW;
    ctx.fillStyle = muted;
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(k, x, 384);
    ctx.fillStyle = ink;
    ctx.font = '700 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(v, x, 434);
  });

  // Chart area
  const cx = 108;
  const cy = 490;
  const cw = W - 216;
  const ch = 440;
  ctx.fillStyle = dark ? '#181412' : '#FAF7F2';
  ctx.strokeStyle = line;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(cx, cy, cw, ch, 22) : ctx.rect(cx, cy, cw, ch);
  ctx.fill();
  ctx.stroke();

  const samples = Array.isArray(shot.samples) ? shot.samples : [];
  if (samples.length > 1) {
    const maxT = Math.max(25, Number(samples[samples.length - 1]?.t) || 30);
    const drawCurve = (key, maxVal, color, width) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      samples.forEach((s, idx) => {
        const x = cx + 24 + ((Number(s.t) || 0) / maxT) * (cw - 48);
        const y = cy + ch - 28 - (Math.min(maxVal, Math.max(0, Number(s[key]) || 0)) / maxVal) * (ch - 56);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    drawCurve('pressure', 12, accent, 5);
    drawCurve('flow', 8, '#4E8F85', 4);
    drawCurve('weight', Math.max(40, Number(shot.yield || 40) * 1.15), '#8A6F5A', 3);
  }

  // Legend
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(`● ${tr('压力 bar', 'Pressure bar')}`, cx, cy + ch + 46);
  ctx.fillStyle = '#4E8F85';
  ctx.fillText(`● ${tr('流速 mL/s', 'Flow mL/s')}`, cx + 210, cy + ch + 46);
  ctx.fillStyle = '#8A6F5A';
  ctx.fillText(`● ${tr('液重 g', 'Weight g')}`, cx + 430, cy + ch + 46);

  // Diagnosis & Rating
  let yCursor = cy + ch + 110;
  if (diag?.badge) {
    ctx.fillStyle = accent;
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${diag.badge}`, cx, yCursor);
    yCursor += 40;
    ctx.fillStyle = muted;
    ctx.font = '500 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(diag.summary || '').slice(0, 44), cx, yCursor);
    yCursor += 56;
  }

  const ratingMap = { like: tr('评价：喜欢 ★', 'Rating: Loved ★'), ok: tr('评价：一般', 'Rating: OK'), dislike: tr('评价：待改进', 'Rating: Needs work') };
  ctx.fillStyle = ink;
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${ratingMap[shot.rating] || tr('评价：未评分', 'Rating: Unrated')}   ·   ${tr('酸', 'Acid')} ${shot.acidity ?? 5}/10   ${tr('甜', 'Sweet')} ${shot.sweetness ?? 5}/10   ${tr('苦', 'Bitter')} ${shot.bitterness ?? 5}/10`,
    cx,
    yCursor,
  );
  yCursor += 52;

  if (shot.note) {
    ctx.fillStyle = muted;
    ctx.font = '500 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(`“${String(shot.note).replace(/\s+/g, ' ').slice(0, 46)}”`, cx, yCursor);
  }

  // Footer
  ctx.fillStyle = muted;
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('CremaGlass · NakedFlow · Decaid Skin', 108, H - 96);

  return canvas.toDataURL('image/png');
}
