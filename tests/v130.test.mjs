import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeShotMilestones,
  computeStageDeltas,
  renderPlanProfileSVG,
  renderColoredThumbSVG,
} from '../skin/js/chart.js';
import { playFirstDropTone } from '../skin/js/chime.js';
import { renderScreensaverOverlay } from '../skin/js/v120-ambient.js';

const sampleProfile = {
  id: 'test-6bar',
  preinfusionEnd: 6,
  steps: [
    { name: { zh: '预浸泡', en: 'Preinfusion' }, pump: 'flow', flow: 4, pressure: 0, duration: 6 },
    { name: { zh: '稳压', en: 'Hold' }, pump: 'pressure', flow: 0, pressure: 6, duration: 15 },
    { name: { zh: '降压', en: 'Decline' }, pump: 'pressure', flow: 0, pressure: 3, duration: 7 },
  ],
};

const sampleTelemetry = [
  { t: 0, pressure: 0, flow: 4.0, weight: 0, cupFlow: 0, temp: 92 },
  { t: 3, pressure: 1.8, flow: 4.1, weight: 0.1, cupFlow: 0, temp: 92 },
  { t: 4.5, pressure: 3.2, flow: 3.9, weight: 0.4, cupFlow: 0.2, temp: 92 },
  { t: 10, pressure: 6.1, flow: 2.0, weight: 10.2, cupFlow: 1.8, temp: 92.1 },
  { t: 18, pressure: 5.9, flow: 1.9, weight: 25.0, cupFlow: 1.9, temp: 92.0 },
  { t: 26, pressure: 3.2, flow: 1.5, weight: 36.2, cupFlow: 1.4, temp: 91.8 },
];

test('v1.3.0 computeShotMilestones extracts first drop, brew start, peak, and flow time accurately', () => {
  const m = computeShotMilestones(sampleTelemetry, sampleProfile);
  assert.equal(m.firstDropT, 4.5);
  assert.equal(m.brewStartT, 6);
  assert.equal(m.peakT, 10);
  assert.equal(m.peakP, 6.1);
  assert.equal(m.totalT, 26);
  assert.equal(m.flowT, 21.5);
});

test('v1.3.0 computeStageDeltas computes average control delta per stage', () => {
  const deltas = computeStageDeltas(sampleTelemetry, sampleProfile);
  assert.equal(deltas.length, 3);
  assert.equal(deltas[0].unit, 'mL/s');
  assert.ok(deltas[0].avgDelta !== null && deltas[0].avgDelta < 0.2);
  assert.equal(deltas[1].unit, 'bar');
  assert.ok(deltas[1].avgDelta !== null && deltas[1].avgDelta <= 0.15);
});

test('v1.3.0 renderPlanProfileSVG renders drag handles only when editMode is enabled', () => {
  const normalSvg = renderPlanProfileSVG(sampleProfile, 'naked', 'zh', 36, null, false);
  const editSvg = renderPlanProfileSVG(sampleProfile, 'naked', 'zh', 36, null, true);
  assert.ok(normalSvg.includes('id="plan-curve-svg"'));
  assert.ok(!normalSvg.includes('data-drag-step'));
  assert.ok(editSvg.includes('data-drag-step="0"'));
  assert.ok(editSvg.includes('data-drag-divider="0"'));
});

test('v1.3.0 renderColoredThumbSVG renders dual-color flow & pressure segments', () => {
  const svg = renderColoredThumbSVG(sampleProfile, 'naked');
  assert.ok(svg.includes('#4ca8f5'));
  assert.ok(svg.includes('#38d399'));
});

test('v1.3.0 playFirstDropTone and Ambient Screensaver 2.0 fail-safe and render silhouette', () => {
  assert.equal(playFirstDropTone(), false); // Node has no Web Audio
  const html = renderScreensaverOverlay(
    { mode: 'demo', machineState: 'idle', targetTemp: 92 },
    { screensaverActive: true, screensaverTheme: 'crema', screensaverIndex: 0 },
    { name: '古吉花魁', left: 180, grind: '2.4' },
    3,
    (s) => String(s),
    (zh) => zh,
    { title: '流行 6 bar', dose: 18, yield: 36, duration: 28, samples: sampleTelemetry },
  );
  assert.ok(html.includes('ambient-shot-card'));
  assert.ok(html.includes('流行 6 bar'));
});

import { computeConsistencyScore, computeBeanAgingWindow } from '../skin/js/v120-insights.js';

test('v1.3.0 computeConsistencyScore returns high score for identical curves and lower for drifted', () => {
  const exact = computeConsistencyScore(sampleTelemetry, sampleTelemetry);
  assert.equal(exact, 100);
  const drifted = sampleTelemetry.map((s) => ({ ...s, pressure: Math.max(0, s.pressure - 2.5), flow: s.flow + 1.5 }));
  const lower = computeConsistencyScore(sampleTelemetry, drifted);
  assert.ok(lower !== null && lower < 80);
});

test('v1.3.0 computeBeanAgingWindow buckets shots by rest days and finds peak window', () => {
  const now = Date.now();
  const roastDate = new Date(now - 10 * 86400000).toISOString().slice(0, 10);
  const pantry = [{ id: 'b1', name: '古吉花魁', roastDate }];
  const hist = [
    { beanId: 'b1', createdAt: now - 8 * 86400000, rating: 'ok' },
    { beanId: 'b1', createdAt: now, rating: 'like' },
    { beanId: 'b1', createdAt: now, rating: 'like' },
  ];
  const aging = computeBeanAgingWindow(hist, pantry);
  assert.equal(aging.hasData, true);
  assert.equal(aging.best?.key, 'd7_14');
  assert.equal(aging.best?.likeRate, 100);
});

import { DecaidBridge } from '../skin/js/client.js';

test('v1.3.0 live espresso timer waits through preparingForShot/heating and starts at 0.0s on preinfusion', () => {
  const bridge = new DecaidBridge(() => {});
  bridge.mode = 'live';
  bridge.state.mode = 'live';
  bridge.state.connected = true;
  bridge.state.machineState = 'idle';

  const t0 = Date.parse('2026-12-17T10:00:00.000Z');
  bridge.machineFrame({ timestamp: new Date(t0).toISOString(), state: { state: 'espresso', substate: 'preparingForShot' }, pressure: 0.1, flow: 0, groupTemperature: 91 });
  bridge.machineFrame({ timestamp: new Date(t0 + 8000).toISOString(), state: { state: 'espresso', substate: 'heating' }, pressure: 0.2, flow: 0, groupTemperature: 92 });
  assert.equal(bridge.state.live.elapsed, 0);
  assert.equal(bridge.state.samples.length, 0);

  bridge.machineFrame({ timestamp: new Date(t0 + 10000).toISOString(), state: { state: 'espresso', substate: 'preinfusion' }, pressure: 1.5, flow: 4.0, groupTemperature: 92, profileFrame: 0 });
  assert.equal(bridge.state.live.elapsed, 0);
  assert.equal(bridge.state.samples.length, 1);

  bridge.machineFrame({ timestamp: new Date(t0 + 13500).toISOString(), state: { state: 'espresso', substate: 'pouring' }, pressure: 6.0, flow: 2.0, groupTemperature: 92, profileFrame: 1 });
  assert.equal(bridge.state.live.elapsed, 3.5);
  assert.equal(bridge.state.samples.length, 2);
});
