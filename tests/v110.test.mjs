import test from 'node:test';
import assert from 'node:assert/strict';
import { DecaidBridge } from '../skin/js/client.js';

test('v1.1.0 demo mode supports presence schedules, water refill threshold, brightness, wifi scale, calibration, profile copy, and steam history', async () => {
  const bridge = new DecaidBridge(() => {});

  const pres = await bridge.fetchPresence();
  assert.equal(pres.userPresenceEnabled, true);
  await bridge.savePresence({ sleepTimeoutMinutes: 45 });
  const sched = await bridge.addWakeSchedule({ time: '08:00', daysOfWeek: [1, 2, 3, 4, 5], enabled: true });
  assert.ok(sched.id);
  const pres2 = await bridge.fetchPresence();
  assert.equal(pres2.sleepTimeoutMinutes, 45);
  assert.ok(pres2.schedules.some((s) => s.id === sched.id));
  await bridge.deleteWakeSchedule(sched.id);

  await bridge.setWaterRefillLevel(15);
  assert.equal(bridge.state.waterRefillLevel, 15);

  const disp = await bridge.setDisplayBrightness(65);
  assert.equal(disp.brightness, 65);

  await bridge.addWifiScale('192.168.1.99:80');
  const devs = await bridge.fetchDevicesList();
  assert.ok(devs.wifiEndpoints.includes('192.168.1.99:80'));
  await bridge.removeWifiScale('192.168.1.99:80');

  const cal = await bridge.saveCalibration(1.045);
  assert.equal(cal.flowMultiplier, 1.045);

  const upd = await bridge.checkUpdates();
  assert.equal(upd.skin.checked, true);

  const steams = await bridge.fetchSteams();
  assert.ok(steams.length >= 2);

  const beforeProfiles = bridge.profiles.length;
  await bridge.saveProfileCopy({
    title: 'My Custom 1.1.0',
    target_weight: 40,
    beverage_type: 'espresso',
    steps: [{ name: 'Pre', pump: 'pressure', pressure: 3, flow: 2, temperature: 93, seconds: 8 }],
  });
  assert.equal(bridge.profiles.length, beforeProfiles + 1);
});

test('v1.1.0 live mode calls exact Decaid v0.9.5 REST endpoints', async () => {
  const calls = [];
  const bridge = new DecaidBridge(() => {});
  bridge.mode = 'live';
  bridge.state.mode = 'live';
  bridge.state.connected = true;
  bridge.state.stale = false;
  bridge.lastMachine = Date.now();
  bridge.state.machineState = 'idle';

  bridge.api = async (method, path, body) => {
    calls.push({ method, path, body });
    if (path === '/machine/waterLevels') return { refillLevel: body.refillLevel };
    if (path === '/display/brightness') return { brightness: body.brightness };
    if (path === '/machine/calibration') return { flowMultiplier: body?.flowMultiplier ?? 1.0 };
    if (path === '/store/cremaflow/prefs') return { ok: true };
    if (path === '/steams') return [{ id: 'st-1', timestamp: '2026-12-16T10:00:00Z', workflow: { steamSettings: { targetTemperature: 160, flow: 2.5, duration: 25 } } }];
    return { ok: true };
  };

  await bridge.saveKv('prefs', { theme: 'naked' });
  await bridge.setWaterRefillLevel(14);
  await bridge.setDisplayBrightness(70);
  await bridge.saveCalibration(1.02);
  await bridge.forgetDevice('dev-1');
  await bridge.saveProfileCopy({
    title: 'Live Copy',
    target_weight: 36,
    beverage_type: 'espresso',
    steps: [{ name: 'Pre', pump: 'pressure', pressure: 3, flow: 2, temperature: 92, seconds: 8 }],
  }, 'parent-1');
  const steams = await bridge.fetchSteams();

  assert.ok(calls.some((c) => c.method === 'PUT' && c.path === '/store/cremaflow/prefs'));
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/machine/waterLevels' && c.body.refillLevel === 14));
  assert.ok(calls.some((c) => c.method === 'PUT' && c.path === '/display/brightness' && c.body.brightness === 70));
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/machine/calibration' && c.body.flowMultiplier === 1.02));
  assert.ok(calls.some((c) => c.method === 'PUT' && c.path === '/devices/forget' && c.body.deviceId === 'dev-1'));
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/profiles' && c.body.profile?.title === 'Live Copy' && c.body.parentId === 'parent-1'));
  assert.equal(steams.length, 1);
  assert.equal(steams[0].temp, 160);
});

test('v1.1.2 checkLatestRelease and installSkinUpdate validate Decaid results accurately', async () => {
  const bridge = new DecaidBridge(() => {});
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ tag_name: 'v1.1.3', html_url: 'https://example.com/r' }) });
    const newer = await bridge.checkLatestRelease('1.1.2');
    assert.deepEqual(newer, { version: 'v1.1.3', url: 'https://example.com/r' });

    const same = await bridge.checkLatestRelease('1.1.3');
    assert.equal(same, null);

    globalThis.fetch = async () => ({ ok: true, json: async () => ({ tag_name: 'v1.2.0-beta.1', html_url: 'https://example.com/b' }) });
    const pre = await bridge.checkLatestRelease('1.1.2');
    assert.deepEqual(pre, { version: 'v1.2.0', url: 'https://example.com/b' });

    globalThis.fetch = async () => { throw new Error('offline'); };
    const offline = await bridge.checkLatestRelease('1.1.2');
    assert.equal(offline, null);

    // Demo mode never fakes an update
    bridge.mode = 'demo';
    const demoRes = await bridge.installSkinUpdate();
    assert.equal(demoRes.ok, false);
    assert.equal(demoRes.status, 'demo');

    // Decaid HTTP 200 partial-failure and per-item results evaluation
    assert.equal(
      DecaidBridge.evaluateSkinUpdateResponse({
        results: [{ item: 'ajkwok322/CremaFlow', status: 'updated' }],
      }).ok,
      true,
    );
    assert.equal(
      DecaidBridge.evaluateSkinUpdateResponse({
        results: [{ item: 'ajkwok322/CremaFlow', status: 'failed', error: 'GitHub unreachable' }],
      }).status,
      'failed',
    );
    assert.equal(
      DecaidBridge.evaluateSkinUpdateResponse({
        results: [{ item: 'ajkwok322/CremaFlow', status: 'alreadyCurrent' }],
      }).status,
      'not_updated',
    );
    assert.equal(
      DecaidBridge.evaluateSkinUpdateResponse({ results: [] }).status,
      'not_updated',
    );
    assert.equal(
      DecaidBridge.evaluateSkinUpdateResponse({
        results: [
          { item: 'other-skin', status: 'updated' },
          { item: 'yingbei-cremaflow', status: 'failed', error: 'checksum mismatch' },
        ],
      }).status,
      'failed',
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
