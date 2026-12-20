import test from 'node:test';
import assert from 'node:assert/strict';
import { DecaidBridge } from '../skin/js/client.js';
test('selecting live profiles never writes demo dose or yield defaults', async () => {
  const bridge = setup();
  bridge.api = async () => [{ id: 'volume', profile: { ...wf().profile, target_weight: '0' } }];
  await bridge.refreshProfiles();
  bridge.queue = settings => {
    assert.deepEqual(Object.keys(settings), ['profile']);
    return true;
  };
  assert.ok(bridge.selectProfile('volume'));
});

test('live bilingual profiles keep original workflow and distinguish equal titles by ID', async () => {
  const bridge = setup();
  const records = Array.from({ length: 12 }, (_, index) => ({
    id: String(index),
    profile: { ...wf().profile, title: { zh: '方案' + index, en: 'Classic' }, notes_zh: '说明', notes_en: 'Notes' },
  }));
  const original = structuredClone(records);
  bridge.api = async () => records;
  assert.ok(await bridge.refreshProfiles());
  assert.equal(bridge.profiles.length, 12);
  bridge.applyWorkflow({ ...wf(), profile: { ...wf().profile, id: '9', title: 'Classic' } });
  const active = bridge.getActiveProfile();
  assert.equal(active.id, '9');
  assert.deepEqual(active.title, { zh: '方案9', en: 'Classic' });
  assert.deepEqual(active.notes, { zh: '说明', en: 'Notes' });
  assert.equal(active.raw.title, 'Classic');
  assert.deepEqual(records, original);
});

test('demo preserves custom titles and localizes known names without changing raw data', async () => {
  const bridge = new DecaidBridge(() => {});
  bridge.api = async () => ['Gentle and Sweet', 'My custom roast'].map(title => ({ ...wf().profile, title }));
  assert.ok(await bridge.refreshProfiles());
  assert.equal(bridge.profiles[0].title.zh, '柔和甜美');
  assert.equal(bridge.profiles[0].raw.title, 'Gentle and Sweet');
  assert.equal(bridge.profiles[1].title.zh, 'My custom roast');
});
const wf = () => ({
  profile: {
    title: 'TEST',
    steps: [
      { temperature: 93, seconds: 2 },
      { temperature: 91, seconds: 5 },
    ],
  },
  context: { targetDoseWeight: 18, targetYield: 36 },
  steamSettings: { flow: 1.2, duration: 30, targetTemperature: 155 },
  hotWaterData: { targetTemperature: 90, volume: 110, duration: 20, flow: 5 },
});
function setup() {
  const b = new DecaidBridge(() => {});
  b.mode = 'live';
  Object.assign(b.state, { mode: 'live', connected: true, stale: false, ghcRequired: false });
  b.lastMachine = Date.now();
  b.applyWorkflow(wf());
  let current = wf();
  b.calls = [];
  b.api = async (method, path, body) => {
    b.calls.push([method, path, body]);
    if (path === '/machine/state') return { state: { state: 'idle' } };
    if (path === '/machine/info') return { GHC: false };
    if (path === '/workflow') {
      if (body) for (const key of Object.keys(body)) current[key] = { ...current[key], ...body[key] };
      return structuredClone(current);
    }
  };
  return b;
}
function flush(b) {
  clearTimeout(b.timer);
  b.timer = null;
  return b.commit();
}
function frame(state, time, extra = {}) {
  return { state: { state }, timestamp: new Date(time).toISOString(), flow: 4.5, ...extra };
}
test('stop failure preserves running state, retry needs confirmation', async () => {
  const b = setup();
  b.state.machineState = 'steam';
  const ok = b.api;
  b.api = async () => {
    throw Error();
  };
  await b.stopMachine();
  assert.equal(b.state.machineState, 'steam');
  assert.equal(b.state.stopStatus, 'failed');
  b.api = async (m, p) => (m === 'GET' ? frame('steam', 100) : null);
  await b.stopMachine();
  assert.equal(b.state.stopStatus, 'pending');
  b.stopAt -= 5000;
  b.watch();
  assert.equal(b.state.stopStatus, 'failed');
  b.machineFrame(frame('idle', 200));
  assert.equal(b.state.stopStatus, null);
  b.state.machineState = 'steam';
  b.api = ok;
  await b.stopMachine();
  assert.equal(b.state.machineState, 'idle');
});
test('never assume missing state means idle, discard old packets', () => {
  const b = setup();
  b.machineFrame(frame('steam', 1000));
  b.machineFrame({});
  b.machineFrame(frame('idle', 900));
  assert.equal(b.state.machineState, 'steam');
  b.lastMachine -= 5000;
  b.watch();
  assert.equal(b.idle, false);
});
test('GHC, unknown capabilities and running machine block starts and edits', async () => {
  const b = setup();
  for (const ghc of [true, null]) {
    b.state.ghcRequired = ghc;
    await b.startEspresso();
  }
  b.state.machineState = 'espresso';
  b.updateParam('dose', 20);
  await b.tareScale();
  b.setDemoMode(true);
  assert.equal(b.calls.length, 0);
  assert.equal(b.mode, 'live');
});
test('coalesce, submit only changed fields and shift stage temperatures together', async () => {
  const b = setup();
  b.updateParam('targetTemp', 93.5);
  b.updateParam('targetTemp', b.desired('targetTemp') + 0.5);
  b.updateParam('dose', 19);
  assert.equal(b.state.dose, 18);
  await flush(b);
  const writes = b.calls.filter((x) => x[0] === 'PUT');
  assert.equal(writes.length, 1);
  assert.deepEqual(
    writes[0][2].profile.steps.map((s) => s.temperature),
    [94, 92],
  );
  assert.deepEqual(writes[0][2].context, { targetDoseWeight: 19 });
  assert.equal(b.state.targetTemp, 94);
  assert.equal(b.state.dose, 19);
});
test('write error or conflicting readback never looks applied', async () => {
  for (const fail of [true, false]) {
    const b = setup(),
      api = b.api;
    b.api = async (m, p, body) => {
      if (m === 'PUT') {
        if (fail) throw Error();
        return;
      }
      return api(m, p, body);
    };
    b.updateParam('targetYield', 40);
    await flush(b);
    assert.equal(b.state.targetYield, 36);
    assert.equal(b.state.workflowReady, false);
  }
});
test('remote busy state closes race with scheduled write', async () => {
  const b = setup(),
    api = b.api;
  b.api = (m, p, body) => (p === '/machine/state' ? frame('espresso', 1) : api(m, p, body));
  b.updateParam('dose', 19);
  await flush(b);
  assert.equal(b.state.dose, 18);
  assert.ok(!b.calls.some((c) => c[0] === 'PUT'));
});
test('device disconnect revokes capability and readings', () => {
  const b = setup();
  b.applyDevices([]);
  assert.equal(b.state.connected, false);
  assert.equal(b.state.ghcRequired, null);
  assert.ok(b.state.scaleStale);
});
test('estimated water integrates host timestamps without rounding accumulated volume', () => {
  const b = setup();
  for (let i = 0; i <= 20; i++) b.machineFrame(frame('hotWater', 1000 + 100 * i));
  assert.equal(b.state.live.waterDispensed, 9);
  b.machineFrame(frame('hotWater', 5000));
  assert.ok(b.state.live.waterUnknown);
});
test('shot detail reads machine and scale measurements', () => {
  const b = setup();
  const shot = b.shot({
    id: 'a',
    workflow: wf(),
    measurements: [1, 2].map((i) => ({ machine: frame('espresso', i * 1000), scale: { weight: i } })),
  });
  assert.equal(shot.duration, 1);
  assert.equal(shot.yield, 2);
});
test('queued edit is discarded if a short operation begins and ends during debounce', async () => {
  const b = setup();
  b.updateParam('dose', 20);
  b.machineFrame(frame('steam', 100));
  b.machineFrame(frame('idle', 200));
  await flush(b);
  assert.equal(b.state.saving, false);
  assert.equal(b.calls.length, 0);
});
test('second edit waits for first write and readback', async () => {
  const b = setup(),
    api = b.api;
  let resume;
  const pause = new Promise((resolve) => {
    resume = resolve;
  });
  let first = true;
  b.api = async (m, p, body) => {
    if (m === 'PUT' && first) {
      first = false;
      await pause;
    }
    return api(m, p, body);
  };
  b.updateParam('dose', 19);
  const writing = flush(b);
  await new Promise((r) => setImmediate(r));
  b.updateParam('targetYield', 42);
  assert.equal(b.state.dose, 18);
  resume();
  await writing;
  await flush(b);
  assert.equal(b.state.dose, 19);
  assert.equal(b.state.targetYield, 42);
  assert.deepEqual(
    b.calls.filter(([m]) => m === 'PUT').map((c) => c[2]),
    [{ context: { targetDoseWeight: 19 } }, { context: { targetYield: 42 } }],
  );
});
test('new device must resync permissions and receive a fresh frame', async () => {
  const b = setup();
  b.applyDevices([]);
  b.applyDevices([{ type: 'machine', id: 'second', state: 'connected' }]);
  assert.equal(b.idle, false);
  await new Promise((r) => setImmediate(r));
  assert.equal(b.idle, false);
  b.machineFrame(frame('idle', 2000));
  assert.equal(b.idle, true);
  assert.equal(b.state.workflowReady, true);
});

test('stop result waits for idle, retains hot water and resets on restart', async () => {
  const b = setup();
  b.machineFrame(frame('hotWater', 1000));
  b.machineFrame(frame('hotWater', 2000));
  b.api = async () => frame('hotWater', 2100);
  await b.stopMachine();
  assert.equal(b.state.stopped, null);
  assert.equal(b.state.stopStatus, 'pending');
  b.machineFrame(frame('idle', 2200));
  assert.equal(b.state.stopped.kind, 'hotwater');
  assert.equal(b.state.stopped.live.waterDispensed, 5);
  b.machineFrame(frame('hotWater', 2300));
  assert.equal(b.state.stopped, null);
  assert.equal(b.state.live.waterDispensed, 0);
});

test('failed stop cannot show result until confirmed, even after retry', async () => {
  const b = setup();
  b.machineFrame(frame('steam', 1000));
  b.machineFrame(frame('steam', 3000));
  const original = b.api;
  b.api = async () => { throw Error('offline'); };
  await b.stopMachine();
  assert.equal(b.state.stopped, null);
  b.api = original;
  await b.stopMachine();
  assert.equal(b.state.stopped.live.steamElapsed, 2);
  b.machineFrame(frame('steam', 3500));
  assert.equal(b.state.live.steamElapsed, 0);
  assert.equal(b.state.stopped, null);
});

test('automatic completion never shows manual stop actions', async () => {
  const b = setup();
  b.machineFrame(frame('steam', 1000));
  b.machineFrame(frame('idle', 5000));
  assert.equal(b.state.stopped, null);
});

test('idle scale updates cannot overwrite the stopped extraction', async () => {
  const b = setup();
  b.refreshHistory = () => {};
  b.machineFrame(frame('espresso', 1000));
  b.state.live.weight = 14;
  b.machineFrame(frame('espresso', 6000));
  await b.stopMachine();
  b.state.live.weight = 0;
  b.machineFrame(frame('idle', 7000));
  assert.equal(b.state.stopped.live.weight, 14);
  assert.equal(b.state.stopped.live.elapsed, 5);
  b.machineFrame(frame('espresso', 8000));
  assert.equal(b.state.stopped, null);
  assert.equal(b.state.live.elapsed, 0);
  assert.equal(b.state.samples.length, 1);
});

test('demo allowed on initial empty inventory, never after losing an active machine', () => {
  const b = setup();
  Object.assign(b.state, { machineState: 'unknown', connected: false, stale: true });
  assert.equal(b.canSwitchDemo, false);
  b.applyDevices([]);
  assert.equal(b.canSwitchDemo, true);
  assert.equal(b.idle, false);
  b.applyDevices([{ type: 'machine', state: 'connected', id: 'one' }]);
  b.machineFrame(frame('steam', 1000));
  assert.equal(b.canSwitchDemo, false);
  b.applyDevices([]);
  assert.equal(b.canSwitchDemo, false);
  b.setDemoMode(true);
  assert.equal(b.mode, 'live');
});

test('discovered and remembered devices permit demo without enabling machine operations', () => {
  for (const state of ['disconnected', 'discovered', 'connecting', 'disconnecting']) {
    const b = setup();
    Object.assign(b.state, { machineState: 'unknown', connected: false, stale: true });
    b.applyDevices([{ type: 'machine', state }]);
    assert.equal(b.canSwitchDemo, ['discovered', 'disconnected'].includes(state));
    assert.equal(b.idle, false);
    b.applyDevices([], false);
    assert.equal(b.canSwitchDemo, false);
  }
});

test('passive states allow only demo while telemetry is fresh and commands are settled', () => {
  for (const state of ['sleeping', 'heating', 'preheating']) {
    const b = setup();
    b.machineFrame(frame(state, 1000));
    assert.equal(b.canSwitchDemo, true);
    assert.equal(b.idle, false);
    b.state.stopStatus = 'pending';
    assert.equal(b.canSwitchDemo, false);
    b.state.stopStatus = null;
    b.state.stale = true;
    assert.equal(b.canSwitchDemo, false);
  }
});

test('failed demo exit restores the switch on every retry without a machine write', async () => {
  const enabled = [];
  const notices = [];
  const bridge = new DecaidBridge(() => enabled.push(bridge.canSwitchDemo), n => notices.push(n));
  bridge.probeDecaid = async () => false;
  bridge.api = () => assert.fail('no machine command expected');
  for (let i = 0; i < 2; i++) {
    bridge.setDemoMode(false);
    assert.equal(bridge.canSwitchDemo, false);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(bridge.mode, 'demo');
    assert.equal(bridge.canSwitchDemo, true);
  }
  assert.deepEqual(enabled, [false, true, false, true]);
  assert.equal(notices.length, 2);
});

test('GHC unknown blocks all four starts with resync notice and zero API calls', async () => {
  const notices = [];
  const b = setup();
  b.onNotice = (n) => notices.push(n);
  b.state.ghcRequired = null;
  await b.startEspresso();
  await b.startSteam();
  await b.startHotWater();
  await b.startFlush(async () => true);
  assert.equal(b.calls.length, 0);
  assert.equal(notices.length, 4);
  assert.ok(notices.every((n) => n.zh.includes('重新同步') && n.en.includes('Resync')));
});

test('GHC=true gives physical guidance for espresso, steam, hotWater without remote start', async () => {
  const notices = [];
  const b = setup();
  b.onNotice = (n) => notices.push(n);
  b.state.ghcRequired = true;
  await b.startEspresso();
  await b.startSteam();
  await b.startHotWater();
  assert.equal(b.calls.length, 0);
  assert.equal(notices.length, 3);
  assert.ok(notices[0].zh.includes('萃取'));
  assert.ok(notices[1].zh.includes('蒸汽'));
  assert.ok(notices[2].zh.includes('热水'));
});

test('flush is independent of workflowReady and one-click starts when GHC=false and flushTimeout=3', async () => {
  const b = setup();
  b.state.workflowReady = false;
  const orig = b.api;
  b.api = async (m, p, body) => {
    if (p === '/machine/settings') {
      b.calls.push([m, p, body]);
      return { flushTimeout: 3 };
    }
    return orig(m, p, body);
  };
  const ok = await b.startFlush(async () => assert.fail('should not prompt when already 3s'));
  assert.equal(ok, true);
  assert.ok(!b.calls.some((c) => c[1] === '/workflow'));
  assert.ok(!b.calls.some((c) => c[0] === 'POST' && c[1] === '/machine/settings'));
  assert.ok(b.calls.some((c) => c[0] === 'PUT' && c[1] === '/machine/state/flush'));
});

test('flush prompts when flushTimeout != 3: cancel does nothing, confirm writes only flushTimeout:3 and never auto-starts', async () => {
  // Cancel branch
  const b1 = setup();
  let timeoutVal = 5;
  const orig1 = b1.api;
  b1.api = async (m, p, body) => {
    if (p === '/machine/settings') {
      b1.calls.push([m, p, body]);
      if (m === 'POST') timeoutVal = body.flushTimeout;
      return { flushTimeout: timeoutVal };
    }
    return orig1(m, p, body);
  };
  const resCancel = await b1.startFlush(async () => false);
  assert.equal(resCancel, false);
  assert.ok(!b1.calls.some((c) => c[0] === 'POST'));
  assert.ok(!b1.calls.some((c) => c[1] === '/machine/state/flush'));

  // Confirm branch (GHC=false)
  const notices = [];
  const b2 = setup();
  b2.onNotice = (n) => notices.push(n);
  let t2 = 8;
  const orig2 = b2.api;
  b2.api = async (m, p, body) => {
    if (p === '/machine/settings') {
      b2.calls.push([m, p, body]);
      if (m === 'POST') t2 = body.flushTimeout;
      return { flushTimeout: t2 };
    }
    return orig2(m, p, body);
  };
  const resOk = await b2.startFlush(async (cur) => {
    assert.equal(cur, 8);
    return true;
  });
  assert.equal(resOk, true);
  const posts = b2.calls.filter((c) => c[0] === 'POST' && c[1] === '/machine/settings');
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0][2], { flushTimeout: 3 });
  assert.ok(!b2.calls.some((c) => c[1] === '/machine/state/flush'));
  assert.ok(notices.at(-1).zh.includes('再次点击'));
});

test('flush readback mismatch fails safely and never starts', async () => {
  const b = setup();
  const orig = b.api;
  b.api = async (m, p, body) => {
    if (p === '/machine/settings') {
      b.calls.push([m, p, body]);
      return { flushTimeout: 6 }; // always returns 6 even after POST
    }
    return orig(m, p, body);
  };
  const ok = await b.startFlush(async () => true);
  assert.equal(ok, false);
  assert.ok(!b.calls.some((c) => c[1] === '/machine/state/flush'));
});

test('GHC=true flush writes 3s on confirm and gives physical flush guidance without remote start', async () => {
  const notices = [];
  const b = setup();
  b.onNotice = (n) => notices.push(n);
  b.state.ghcRequired = true;
  let t = 5;
  const orig = b.api;
  b.api = async (m, p, body) => {
    if (p === '/machine/info') {
      b.calls.push([m, p, body]);
      return { GHC: true };
    }
    if (p === '/machine/settings') {
      b.calls.push([m, p, body]);
      if (m === 'POST') t = body.flushTimeout;
      return { flushTimeout: t };
    }
    return orig(m, p, body);
  };
  const ok1 = await b.startFlush(async () => true);
  assert.equal(ok1, true);
  assert.ok(b.calls.some((c) => c[0] === 'POST' && c[1] === '/machine/settings'));
  assert.ok(!b.calls.some((c) => c[1] === '/machine/state/flush'));
  assert.ok(notices.at(-1).zh.includes('冲煮头'));

  // Second click when already 3s: no POST, no PUT /machine/state/flush, physical guidance
  b.calls = [];
  const ok2 = await b.startFlush(async () => assert.fail('should not prompt'));
  assert.equal(ok2, true);
  assert.ok(!b.calls.some((c) => c[0] === 'POST'));
  assert.ok(!b.calls.some((c) => c[1] === '/machine/state/flush'));
  assert.ok(notices.at(-1).zh.includes('冲煮头'));
});

test('flush blocks duplicate clicks while awaiting confirm and aborts if epoch changes', async () => {
  const b = setup();
  let release;
  const orig = b.api;
  b.api = async (m, p, body) => {
    if (p === '/machine/settings') {
      b.calls.push([m, p, body]);
      return { flushTimeout: 5 };
    }
    return orig(m, p, body);
  };
  const p1 = b.startFlush(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  // Duplicate click while busy must be rejected immediately
  const dup = await b.startFlush(async () => true);
  assert.equal(dup, false);
  // Disconnect / epoch bump during confirm aborts write
  b.epoch++;
  release(true);
  const res = await p1;
  assert.equal(res, false);
  assert.ok(!b.calls.some((c) => c[0] === 'POST'));
  assert.ok(!b.calls.some((c) => c[1] === '/machine/state/flush'));
});

test('history updates during initial sync must not discard a valid workflow', async () => {
  const b = setup();
  b.state.workflowReady = false;
  b.workflow = null;
  const sync = b.syncMachine();
  b.state.revision++; // a parallel history response
  await sync;
  assert.equal(b.state.workflowReady, true);
  assert.equal(b.state.targetYield, 36);
});

test('a delayed sync never replaces a newer recipe or a failed write', async () => {
  const b = setup();
  const first = b.syncMachine();
  const newer = wf();
  newer.context.targetYield = 42;
  b.applyWorkflow(newer);
  await first;
  assert.equal(b.state.targetYield, 42);
  const second = b.syncMachine();
  b.api = async () => { throw Error('offline'); };
  assert.ok(b.queue({ targetYield: 38 }));
  await flush(b);
  await second;
  assert.equal(b.state.workflowReady, false);
});

test('only the most recent concurrent sync may set the profile', async () => {
  const b = setup();
  const first = b.syncMachine();
  const newer = wf();
  newer.context.targetYield = 41;
  b.api = async (_, path) => path === '/workflow' ? newer : { GHC: false };
  await Promise.all([first, b.syncMachine()]);
  assert.equal(b.state.targetYield, 41);
});

test('5s and 7s flush changes need confirmation and readback before a separate start', async () => {
  for (const seconds of [5, 7]) {
    const b = setup();
    let duration = 3;
    const api = b.api;
    b.api = async (method, path, body) => {
      if (path !== '/machine/settings') return api(method, path, body);
      if (method === 'POST') duration = body.flushTimeout;
      return { flushTimeout: duration };
    };
    assert.equal(await b.startFlush(() => false, seconds), false);
    assert.equal(duration, 3);
    assert.equal(await b.startFlush((current, next) => current === 3 && next === seconds, seconds), true);
    assert.equal(duration, seconds);
    assert.ok(!b.calls.some(c => c[1] === '/machine/state/flush'));
    assert.equal(await b.startFlush(null, seconds), true);
    assert.equal(b.calls.filter(c => c[1] === '/machine/state/flush').length, 1);
  }
  for (const invalid of [0, 4, 60, NaN]) {
    const b = setup();
    assert.equal(await b.startFlush(() => true, invalid), false);
    assert.equal(b.calls.length, 0);
  }
});

test('a merged workflow with a stale ID displays the new curve title', async () => {
  const bridge = setup();
  bridge.api = async () => [{ id: 'old', profile: { ...wf().profile, title: 'Original' } }];
  await bridge.refreshProfiles();
  bridge.applyWorkflow({ ...wf(), profile: { ...wf().profile, id: 'old', title: 'New copy' } });
  assert.equal(bridge.getActiveProfile().title.en, 'New copy');
  await bridge.refreshProfiles();
  assert.equal(bridge.getActiveProfile().title.en, 'New copy');
});

test('history keeps the original workflow yield, never the currently active one', () => {
  const b = setup();
  const shot = b.shot({ id:'archive', workflow:wf() });
  b.state.targetYield=50;
  assert.equal(shot.requestedYield,36);
  assert.equal(b.shot({id:'unknown'}).requestedYield,undefined);
});
