import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { t, toTrad } from '../skin/js/i18n.js';

const source = readFileSync(new URL('../skin/js/app.js', import.meta.url), 'utf8');
const renderer = source.slice(source.indexOf('function isActiveRunState'), source.indexOf('function dismissOverlaysForRun')) +
  source.slice(source.indexOf('function renderProcessDock'), source.indexOf('function renderReadyPage'));
const idle = { mode: 'live', machineState: 'idle', ghcRequired: true };
function dock(mode, state = idle, lang = 'zh') {
  const icons = ['iconCup','iconDockSteam','iconDockWater','iconDockFlush','iconDockTare','iconGhc','iconPlay'];
  return vm.runInNewContext(renderer + '\nrenderProcessDock(state, mode)', {
    state, mode, t, ui: { lang }, tr: (zh, en) => lang === 'en' ? en : lang === 'zh-TW' ? toTrad(zh) : zh,
    ...Object.fromEntries(icons.map(key => [key, () => ''])),
  });
}
const actions = html => [...html.matchAll(/data-action="([^"]+)"/g)].map(m => m[1]);
const navigation = ['go','go','open-water','flush','tare'];

test('all three modes share six controls in order with a single active tab and no power action', () => {
  for (const [mode, start] of Object.entries({espresso:'start-espresso',steam:'start-steam',water:'hotwater-go'})) {
    for (const lang of ['zh','zh-TW','en']) {
      const html = dock(mode, idle, lang);
      assert.deepEqual(actions(html), [...navigation, start]);
      assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
      assert.ok(html.includes(`data-mode="${mode}" aria-pressed="true"`));
    }
  }
  assert.deepEqual([...dock('espresso').matchAll(/<span>(.*?)<\/span>/g)].map(m=>m[1]),
    ['萃取','蒸汽','热水','机身冲洗','去皮','机身启动萃取']);
});

test('running and unconfirmed commands preserve stop position and lock mode switching', () => {
  for (const patch of [{machineState:'espresso'}, {machineState:'steam'}, {machineState:'hotwater'},
    {machineState:'flush'}, {starting:'uncertain'}, {stopStatus:'failed'}]) {
    const html = dock('espresso',{...idle,...patch});
    assert.deepEqual(actions(html), [...navigation,'stop']);
    assert.equal(html.match(/aria-pressed="\w+" disabled/g)?.length, 3);
  }
});

test('software, unknown and demo start labels respect the control mode', () => {
  assert.match(dock('espresso',{...idle,ghcRequired:false}),/开始萃取/);
  assert.match(dock('steam',{...idle,ghcRequired:null}),/data-action="start-steam" disabled/);
  assert.match(dock('espresso',{...idle,mode:'demo'}),/模拟萃取/);
});
