import test from 'node:test';
import assert from 'node:assert/strict';
import { t, toTrad, toSimp } from '../skin/js/i18n.js';
import { CHIME_TONES, playChime } from '../skin/js/chime.js';
import { DecaidBridge, DEMO_PROFILES } from '../skin/js/client.js';

test('all 94 default profiles have localized Chinese notes matching Chinese titles', () => {
  assert.equal(DEMO_PROFILES.length, 94);
  for (const p of DEMO_PROFILES) {
    assert.ok(/[\u4e00-\u9fff]/.test(p.notes.zh), `Missing Chinese note for: ${p.title.en}`);
    assert.ok(p.notes.en && p.notes.en.length > 0, `Missing English note for: ${p.title.en}`);
  }
});

test('i18n supports Simplified, Traditional Chinese, English and Simp/Trad search normalization', () => {
  assert.equal(t('zh', 'settingsTitle'), '系统设置');
  assert.equal(t('zh-TW', 'settingsTitle'), '系統設置');
  assert.equal(t('en', 'settingsTitle'), 'Settings');
  assert.equal(toTrad('蒸汽温度与水位显示'), '蒸汽溫度與水位顯示');
  assert.equal(toSimp('蒸汽溫度與水位顯示'), '蒸汽温度与水位显示');
});

test('chime module exports 5 synthesized tones + 3 voice clips and fails safely without Web Audio', () => {
  assert.equal(CHIME_TONES.length, 8);
  assert.equal(CHIME_TONES.filter((x) => x.file).length, 3);
  assert.equal(playChime('bell'), false);
  assert.equal(playChime('voice1'), false);
});

test('client demo mode supports Decaid settings, sleep/wake/maintenance, and shot deletion', async () => {
  const bridge = new DecaidBridge(() => {});
  assert.equal(bridge.mode, 'demo');
  assert.equal(bridge.state.waterRefillLevel, 10);

  const settings = await bridge.fetchDecaidSettings();
  assert.equal(settings.gatewayMode, 'tracking');
  const updated = await bridge.saveDecaidSettings({ stopHotWaterAtWeight: true });
  assert.equal(updated.stopHotWaterAtWeight, true);

  assert.equal(await bridge.runMachineAction('sleeping'), true);
  assert.equal(bridge.state.machineState, 'sleeping');
  assert.equal(await bridge.runMachineAction('wake'), true);
  assert.equal(bridge.state.machineState, 'idle');
  assert.equal(await bridge.runMachineAction('cleaning'), true);

  const initialCount = bridge.state.history.length;
  const firstId = bridge.state.history[0].id;
  assert.equal(await bridge.deleteShot(firstId), true);
  assert.equal(bridge.state.history.length, initialCount - 1);
});

test('client live mode validates Decaid settings readback, machine actions, and DELETE /shots', async () => {
  const calls = [];
  const bridge = new DecaidBridge(() => {});
  bridge.mode = 'live';
  bridge.state.mode = 'live';
  bridge.state.connected = true;
  bridge.state.stale = false;
  bridge.lastMachine = Date.now();
  bridge.state.machineState = 'idle';

  let remoteSettings = { gatewayMode: 'tracking', stopHotWaterAtWeight: false };
  bridge.api = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === 'GET' && path === '/settings') return { ...remoteSettings };
    if (method === 'POST' && path === '/settings') {
      remoteSettings = { ...remoteSettings, ...body };
      return { ok: true };
    }
    if (method === 'PUT' && path.startsWith('/machine/state/')) return { ok: true };
    if (method === 'DELETE' && path.startsWith('/shots/')) return { ok: true };
    throw new Error('Unexpected call: ' + method + ' ' + path);
  };

  const saved = await bridge.saveDecaidSettings({ stopHotWaterAtWeight: true });
  assert.equal(saved.stopHotWaterAtWeight, true);

  assert.equal(await bridge.runMachineAction('descaling'), true);
  assert.ok(calls.some((c) => c.method === 'PUT' && c.path === '/machine/state/descaling'));

  bridge.state.machineState = 'sleeping';
  assert.equal(await bridge.runMachineAction('cleaning'), false);
  assert.equal(await bridge.runMachineAction('wake'), true);
  assert.ok(calls.some((c) => c.method === 'PUT' && c.path === '/machine/state/idle'));

  bridge.state.history = [{ id: 'shot-live-1', dose: 18, yield: 36 }];
  assert.equal(await bridge.deleteShot('shot-live-1'), true);
  assert.equal(bridge.state.history.length, 0);
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/shots/shot-live-1'));
});
