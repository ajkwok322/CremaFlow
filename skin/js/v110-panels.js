// CremaFlow v1.1.0 Extended Panels: Presence/Schedules, Calibration, Display, Devices, Updates, Hardware Extras, Profile Step Editor & Steam History

export function renderBrightnessRow(ui, tr) {
  const val = Number.isFinite(ui.displayBrightness) ? ui.displayBrightness : 80;
  return `<div class="setting-row">
    <div>
      <div class="setting-row-title">${tr('屏幕亮度', 'Screen Brightness')}</div>
      <div class="setting-row-desc">${tr('直接调节 Decaid 平板屏幕亮度', 'Adjust Decaid tablet screen brightness')}</div>
    </div>
    <div style="display:flex;align-items:center;gap:10px;min-width:190px;">
      <input type="range" class="luxury-slider" min="5" max="100" step="5" value="${val}" data-v110-brightness="1" />
      <span class="tabular" style="min-width:38px;text-align:right;font-size:13px;">${val}%</span>
    </div>
  </div>`;
}

export function renderWaterRefillRow(state, tr) {
  const level = Number.isFinite(state.waterRefillLevel) ? Math.round(state.waterRefillLevel) : 10;
  return `<div class="setting-row">
    <div>
      <div class="setting-row-title">${tr('机身缺水报警阈值 (mm)', 'Low-Water Refill Threshold (mm)')}</div>
      <div class="setting-row-desc">${tr('低于此高度触发机身与顶部缺水提示（默认 10 mm）', 'Triggers low-water alert below this height (default 10 mm)')}</div>
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      <input type="number" class="settings-num" min="5" max="60" step="1" value="${level}" id="water-refill-input" />
      <button class="pill-btn sm" data-action="save-water-refill">${tr('写入机身', 'Apply')}</button>
    </div>
  </div>`;
}

export function renderDevicesManagerBlock(ui, esc, tr) {
  const devs = ui.devicesList || [];
  const wifi = ui.wifiScales || [];
  return `
  <div class="settings-section" data-section="devices">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
      <div class="eyebrow">${tr('设备连接管理', 'DEVICE CONNECTION MANAGER')}</div>
      <button class="pill-btn sm" data-action="v110-load-devices">${tr('↻ 刷新设备', '↻ Refresh')}</button>
    </div>
    ${
      devs.length
        ? devs
            .map(
              (d) => `<div class="setting-row">
          <div>
            <div class="setting-row-title">${esc(d.name || d.id)} <small style="color:var(--ink-muted);">(${esc(d.type || 'device')})</small></div>
            <div class="setting-row-desc">${esc(d.state || 'unknown')}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${
              d.state === 'connected'
                ? `<button class="pill-btn sm" data-action="v110-dev-disconnect" data-id="${esc(d.id)}">${tr('断开', 'Disconnect')}</button>`
                : `<button class="pill-btn sm" data-action="v110-dev-connect" data-id="${esc(d.id)}">${tr('连接', 'Connect')}</button>`
            }
            <button class="pill-btn sm danger" data-action="v110-dev-forget" data-id="${esc(d.id)}">${tr('忘记', 'Forget')}</button>
          </div>
        </div>`,
            )
            .join('')
        : `<div class="setting-row-desc">${tr('点击「刷新设备」读取已发现/已记住的咖啡机与电子秤。', 'Click Refresh to manage discovered or remembered devices.')}</div>`
    }
    <div class="setting-row" style="margin-top:8px;flex-wrap:wrap;gap:8px;">
      <div>
        <div class="setting-row-title">${tr('手动添加 WiFi 电子秤', 'Manual WiFi Scale')}</div>
        <div class="setting-row-desc">${wifi.length ? wifi.map((h) => esc(h)).join(' · ') : tr('例如 192.168.1.50:80', 'e.g. 192.168.1.50:80')}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        <input type="text" id="wifi-scale-host" class="settings-select" placeholder="192.168.1.x:80" style="width:155px;" />
        <button class="pill-btn sm" data-action="v110-add-wifi-scale">${tr('添加', 'Add')}</button>
      </div>
    </div>
    ${
      wifi.length
        ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
            ${wifi.map((h) => `<button class="pill-btn sm danger" data-action="v110-rm-wifi-scale" data-host="${esc(h)}">${esc(h)} ×</button>`).join('')}
          </div>`
        : ''
    }
  </div>`;
}

export function renderScheduleAndCalSections(ui, esc, tr) {
  const pres = ui.presenceData;
  const cal = ui.calibrationData;
  const hw = ui.hardwareExtras;
  const daysText = (days) => {
    if (!Array.isArray(days) || !days.length) return tr('每天', 'Every day');
    const s = [...days].sort().join(',');
    if (s === '1,2,3,4,5') return tr('工作日', 'Weekdays');
    if (s === '6,7') return tr('周末', 'Weekends');
    const map = [tr('一','M'), tr('二','T'), tr('三','W'), tr('四','T'), tr('五','F'), tr('六','S'), tr('日','S')];
    return days.map((d) => map[d - 1] || d).join(' ');
  };

  return `
  <div class="settings-section" data-section="schedule">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
      <div class="eyebrow">${tr('定时唤醒与自动休眠', 'WAKE SCHEDULES & AUTO-SLEEP')}</div>
      <button class="pill-btn sm" data-action="v110-load-presence">${tr('↻ 读取日程', '↻ Load')}</button>
    </div>
    ${
      pres
        ? `
      <div class="setting-row">
        <div>
          <div class="setting-row-title">${tr('无人操作自动休眠', 'Auto-Sleep on Inactivity')}</div>
          <div class="setting-row-desc">${tr('检测到长时间无操作后自动让咖啡机休眠', 'Automatically sleep DE1 after idle timeout')}</div>
        </div>
        <button class="toggle ${pres.userPresenceEnabled ? 'on' : ''}" data-action="v110-toggle-presence"></button>
      </div>
      <div class="setting-row">
        <div class="setting-row-title">${tr('自动休眠超时（分钟）', 'Idle Sleep Timeout (min)')}</div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="number" class="settings-num" id="presence-timeout-input" min="5" max="480" step="5" value="${pres.sleepTimeoutMinutes}" />
          <button class="pill-btn sm" data-action="v110-save-timeout">${tr('保存', 'Save')}</button>
        </div>
      </div>
      ${(pres.schedules || [])
        .map(
          (s) => `<div class="setting-row">
          <div>
            <div class="setting-row-title tabular" style="font-size:16px;">${esc(s.time)} <small style="font-size:12px;color:var(--ink-muted);margin-left:6px;">${daysText(s.daysOfWeek)}</small></div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button class="toggle ${s.enabled ? 'on' : ''}" data-action="v110-toggle-sched" data-id="${esc(s.id)}"></button>
            <button class="pill-btn sm danger" data-action="v110-del-sched" data-id="${esc(s.id)}">×</button>
          </div>
        </div>`,
        )
        .join('')}
      <div class="setting-row" style="flex-wrap:wrap;gap:8px;">
        <div class="setting-row-title">${tr('新增定时唤醒', 'Add Wake Schedule')}</div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <input type="time" id="new-sched-time" class="settings-select" value="07:30" />
          <select id="new-sched-days" class="settings-select">
            <option value="all">${tr('每天', 'Every day')}</option>
            <option value="weekdays">${tr('工作日 (一至五)', 'Weekdays')}</option>
            <option value="weekends">${tr('周末 (六、日)', 'Weekends')}</option>
          </select>
          <button class="pill-btn sm" data-action="v110-add-sched">＋ ${tr('添加', 'Add')}</button>
        </div>
      </div>`
        : `<div class="setting-row-desc">${tr('点击右上角「读取日程」加载或设置每日定时预热与自动休眠。', 'Click Load to manage wake schedules and auto-sleep.')}</div>`
    }
  </div>

  <div class="settings-section" data-section="schedule">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
      <div class="eyebrow">${tr('流量传感器校准', 'FLOW CALIBRATION')}</div>
      <button class="pill-btn sm" data-action="v110-load-cal">${tr('↻ 读取系数', '↻ Read')}</button>
    </div>
    ${
      cal
        ? `<div class="setting-row">
            <div>
              <div class="setting-row-title">${tr('流量估算系数 (flowMultiplier)', 'Flow Multiplier')}</div>
              <div class="setting-row-desc">${tr('常规范围 0.800–1.200；建议配合「测试 · 流量校准」方案微调。', 'Typical 0.800–1.200; use with Flow Calibration test profile.')}</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <input type="number" class="settings-num" id="cal-flow-input" min="0.5" max="2.0" step="0.01" value="${Number(cal.flowMultiplier ?? 1).toFixed(3)}" />
              <button class="pill-btn sm" data-action="v110-save-cal">${tr('写入校准', 'Write')}</button>
            </div>
          </div>`
        : `<div class="setting-row-desc">${tr('点击「读取系数」从 DE1 读取当前流量估算校准系数。', 'Click Read to fetch current DE1 flow estimation multiplier.')}</div>`
    }
  </div>

  ${
    hw && (hw.cupWarmer || hw.ledStrip || hw.grinders?.length)
      ? `<div class="settings-section" data-section="schedule">
          <div class="eyebrow" style="margin-bottom:6px;">${tr('扩展硬件（已检测到）', 'DETECTED HARDWARE EXTRAS')}</div>
          ${
            hw.cupWarmer
              ? `<div class="setting-row">
                  <div class="setting-row-title">${tr('温杯器', 'Cup Warmer')} · ${esc(hw.cupWarmer.temperature ?? hw.cupWarmer.setpoint ?? '—')}°C</div>
                  <button class="toggle ${hw.cupWarmer.enabled ? 'on' : ''}" data-action="v110-toggle-cupwarmer"></button>
                </div>`
              : ''
          }
          ${
            hw.ledStrip
              ? `<div class="setting-row">
                  <div class="setting-row-title">${tr('机身 LED 灯带', 'LED Strip')}</div>
                  <button class="pill-btn sm" data-action="v110-sync-led-theme">${tr('同步当前主题色', 'Match Theme Color')}</button>
                </div>`
              : ''
          }
          ${
            hw.grinders?.length
              ? `<div class="setting-row">
                  <div class="setting-row-title">${tr('已登记磨豆机', 'Registered Grinders')}</div>
                  <div class="setting-row-desc">${hw.grinders.map((g) => esc(g.name || g.model || g.id)).join(' · ')}</div>
                </div>`
              : ''
          }
        </div>`
      : ''
  }`;
}

export function renderUpdatesAndSyncBlock(ui, bridge, esc, tr) {
  const upd = ui.updateStatus;
  return `
  <div class="settings-section" data-section="about">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
      <div class="eyebrow">${tr('更新与数据同步', 'UPDATES & DATA SYNC')}</div>
      <button class="pill-btn sm" data-action="v110-check-updates" ${ui.checkingUpdates ? 'disabled' : ''}>${ui.checkingUpdates ? tr('检查中…', 'Checking…') : tr('↻ 检查更新', '↻ Check Updates')}</button>
    </div>
    ${
      upd
        ? `<div class="setting-row-desc" style="margin-bottom:8px;">
            ${tr('皮肤更新', 'Skin')}: ${upd.skin ? tr('已触发检查', 'Checked') : '—'} ·
            ${tr('Decaid 软件', 'App')}: ${upd.app?.updateAvailable ? tr('有新版本可用', 'Update available') : tr('已是最新', 'Up to date')} ·
            ${tr('机器固件', 'Firmware')}: ${upd.firmware?.updateAvailable ? tr('有可用固件', 'Update available') : tr('已是最新', 'Up to date')}
          </div>`
        : ''
    }
    <div class="setting-row" style="flex-wrap:wrap;gap:8px;">
      <button class="pill-btn sm" data-action="v110-sync-beans">${tr('同步 Decaid 原生豆库', 'Sync Decaid Beans')}</button>
      <button class="pill-btn sm" data-action="v110-export-all-data">${tr('导出 Decaid 全量备份', 'Export All Data')}</button>
    </div>
    <div class="setting-row-desc" style="margin-top:6px;">${tr('皮肤偏好设置（自选方案位、水位标定、提示音）在连接 Decaid 时自动镜像至 KV 存储，防止清理浏览器缓存丢失。', 'Skin preferences automatically mirror to Decaid KV store while connected.')}</div>
  </div>`;
}

export function renderSteamHistoryView(ui, esc, tr) {
  const list = ui.steamHistory || [];
  return `
  <main class="page-scroll" style="padding:20px 26px;">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
      <div>
        <div class="eyebrow">${tr('蒸汽打奶历史', 'STEAM HISTORY')}</div>
        <h2 style="font-family:var(--font-display);font-size:22px;margin:4px 0;">${tr('蒸汽记录', 'Steam Sessions')}</h2>
      </div>
      <div class="segmented">
        <button data-action="history-mode" data-mode="espresso">${tr('萃取记录', 'Espresso')}</button>
        <button class="active" data-action="history-mode" data-mode="steam">${tr('蒸汽记录', 'Steam')}</button>
        <button data-action="history-mode" data-mode="insights">${tr('统计看板', 'Insights')}</button>
      </div>
    </div>
    <div style="display:grid;gap:10px;max-width:780px;">
      ${
        list.length
          ? list
              .map(
                (item) => `<div class="history-item" style="cursor:default;">
                <div style="display:flex;justify-content:space-between;font-weight:600;font-size:14px;">
                  <span>${esc(item.timestamp)}</span>
                  <span class="tabular" style="color:var(--accent);">${esc(item.temp)}°C · ${esc(item.flow)} mL/s · ${esc(item.duration)}s</span>
                </div>
                ${item.note ? `<div style="font-size:12.5px;color:var(--ink-muted);margin-top:4px;">${esc(item.id==='steam-demo-1'?tr(item.note,'Silky latte microfoam'):item.id==='steam-demo-2'?tr(item.note,'Thin flat white microfoam'):item.note)}</div>` : ''}
              </div>`,
              )
              .join('')
          : `<div class="profile-sub">${tr('暂无蒸汽记录', 'No steam records available')}</div>`
      }
    </div>
  </main>`;
}

export function renderProfileEditorModal(draft, esc, tr) {
  if (!draft) return '';
  return `<div class="confirm-overlay" role="dialog" aria-modal="true" style="position:fixed;inset:0;background:rgba(0,0,0,0.56);display:flex;align-items:center;justify-content:center;z-index:130;padding:16px;">
    <div class="profile-editor-card">
      <header class="profile-editor-head">
        <div>
          <div class="eyebrow">${tr('分段曲线编辑器', 'STEP PROFILE EDITOR')}</div>
          <h2 style="margin:2px 0 0;font-size:18px;">${esc(draft.title)}</h2>
        </div>
        <button class="pill-btn sm" data-action="pe-close">✕</button>
      </header>
      <div class="profile-editor-body">
        <div class="pe-meta-grid">
          <label>${tr('方案名称', 'Profile Title')}<input type="text" class="settings-select" value="${esc(draft.title)}" data-pe-meta="title" /></label>
          <label>${tr('目标液重 (g)', 'Target Weight (g)')}<input type="number" class="settings-num" min="10" max="500" step="1" value="${esc(draft.target_weight)}" data-pe-meta="target_weight" style="width:100%;" /></label>
        </div>
        <div class="pe-steps-list">
          ${draft.steps
            .map(
              (s, i) => `<div class="pe-step-card">
              <div class="pe-step-top">
                <strong>#${i + 1}</strong>
                <input type="text" class="settings-select" value="${esc(s.name || '')}" data-pe-step="${i}" data-pe-field="name" style="flex:1;" />
                <select class="settings-select" data-pe-step="${i}" data-pe-field="pump">
                  <option value="pressure" ${s.pump === 'pressure' ? 'selected' : ''}>${tr('压力模式', 'Pressure')}</option>
                  <option value="flow" ${s.pump === 'flow' ? 'selected' : ''}>${tr('流量模式', 'Flow')}</option>
                </select>
                ${draft.steps.length > 1 ? `<button class="pill-btn sm danger" data-action="pe-del-step" data-idx="${i}">×</button>` : ''}
              </div>
              <div class="pe-step-grid">
                <label>${tr('压力 (bar)', 'Pressure')}<input type="number" class="settings-num" min="0" max="12" step="0.2" value="${Number(s.pressure || 0)}" data-pe-step="${i}" data-pe-field="pressure" /></label>
                <label>${tr('流速 (mL/s)', 'Flow')}<input type="number" class="settings-num" min="0" max="8" step="0.1" value="${Number(s.flow || 0)}" data-pe-step="${i}" data-pe-field="flow" /></label>
                <label>${tr('水温 (°C)', 'Temp')}<input type="number" class="settings-num" min="70" max="100" step="0.5" value="${Number(s.temperature || 92)}" data-pe-step="${i}" data-pe-field="temperature" /></label>
                <label>${tr('时长 (s)', 'Seconds')}<input type="number" class="settings-num" min="0" max="180" step="0.1" value="${Number(s.seconds ?? 10)}" data-pe-step="${i}" data-pe-field="seconds" /></label>
              </div>
            </div>`,
            )
            .join('')}
        </div>
        <button class="pill-btn sm" data-action="pe-add-step" style="margin-top:8px;">＋ ${tr('新增阶段', 'Add Step')}</button>
      </div>
      <footer class="profile-editor-foot">
        <button class="pill-btn sm" data-action="pe-export-json">${tr('导出 JSON', 'Export JSON')}</button>
        <div style="display:flex;gap:8px;">
          <button class="pill-btn sm" data-action="pe-close">${tr('取消', 'Cancel')}</button>
          <button class="btn-primary sm" data-action="pe-save">${tr('另存为新方案', 'Save as Copy')}</button>
        </div>
      </footer>
    </div>
  </div>`;
}
