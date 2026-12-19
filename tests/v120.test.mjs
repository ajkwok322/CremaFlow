import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeShotDialIn,
  computeShotComparison,
  computeCoffeeInsights,
} from '../skin/js/v120-insights.js';
import { parseImportedProfileJson } from '../skin/js/v120-ambient.js';

const tr = (zh) => zh;

test('v1.2.0 Dial-in analyzer detects fast, slow, channeling, and balanced shots', () => {
  const fast = analyzeShotDialIn({ duration: 18, dose: 18, yield: 38, samples: [] }, tr);
  assert.equal(fast.level, 'warn');
  assert.match(fast.badge, /流速偏快/);

  const slow = analyzeShotDialIn({ duration: 44, dose: 18, yield: 32, samples: [] }, tr);
  assert.equal(slow.level, 'warn');
  assert.match(slow.badge, /流速偏慢/);

  const channeling = analyzeShotDialIn(
    {
      duration: 28,
      dose: 18,
      yield: 36,
      samples: [
        { t: 10, pressure: 9.0, flow: 1.8 },
        { t: 11, pressure: 6.5, flow: 3.1 },
      ],
    },
    tr,
  );
  assert.equal(channeling.level, 'warn');
  assert.match(channeling.badge, /疑似通道/);

  const balanced = analyzeShotDialIn(
    {
      duration: 29,
      dose: 18,
      yield: 36,
      samples: [
        { t: 10, pressure: 8.8, flow: 1.5 },
        { t: 20, pressure: 8.5, flow: 1.7 },
      ],
    },
    tr,
  );
  assert.equal(balanced.level, 'ok');
  assert.match(balanced.badge, /萃取均衡/);
});

test('v1.2.0 Shot comparison computes delta time, yield, and peak pressure', () => {
  const cmp = computeShotComparison(
    { duration: 31, yield: 38, samples: [{ pressure: 8.6 }] },
    { duration: 28, yield: 36, samples: [{ pressure: 9.2 }] },
  );
  assert.equal(cmp.dTime, 3);
  assert.equal(cmp.dYield, 2);
  assert.equal(cmp.dPeak, -0.6);
  assert.match(cmp.summary, /\+3s/);
});

test('v1.2.0 Coffee insights aggregates shots, dose, ratio, like rate, and top beans with grind', () => {
  const now = Date.parse('2026-12-17T10:00:00Z');
  const history = [
    {
      id: '1',
      epochMs: now - 3600000,
      dose: 18,
      yield: 36,
      duration: 28,
      rating: 'like',
      profileTitle: { zh: '经典 9 Bar', en: 'Classic 9 Bar' },
      beanZh: '埃塞耶加雪菲',
    },
    {
      id: '2',
      epochMs: now - 86400000 * 2,
      dose: 18,
      yield: 45,
      duration: 30,
      rating: 'ok',
      profileTitle: { zh: '经典 9 Bar', en: 'Classic 9 Bar' },
      beanZh: '埃塞耶加雪菲',
    },
    {
      id: '3',
      epochMs: now - 86400000 * 40,
      dose: 20,
      yield: 40,
      duration: 32,
      rating: 'dislike',
      profileTitle: { zh: '旧方案', en: 'Old' },
      beanZh: '旧豆',
    },
  ];
  const pantry = [{ name: '埃塞耶加雪菲', grind: 'Niche 15' }];
  const res30 = computeCoffeeInsights(history, pantry, 30, now);
  assert.equal(res30.totalShots, 2);
  assert.equal(res30.todayShots, 1);
  assert.equal(res30.totalDose, 36);
  assert.equal(res30.likeRate, 50);
  assert.equal(res30.topProfiles[0].name, '经典 9 Bar');
  assert.equal(res30.topBeans[0].grind, 'Niche 15');

  const resAll = computeCoffeeInsights(history, pantry, 0, now);
  assert.equal(resAll.totalShots, 3);
});

test('v1.2.0 parseImportedProfileJson validates and clamps profile JSON safely', () => {
  const valid = parseImportedProfileJson(
    JSON.stringify({
      title: 'Turbo 6 Bar',
      target_weight: 45,
      steps: [{ name: 'Pre', pump: 'flow', pressure: 15, flow: 4, temperature: 93, seconds: 8 }],
    }),
  );
  assert.equal(valid.title, 'Turbo 6 Bar');
  assert.equal(valid.target_weight, 45);
  assert.equal(valid.steps[0].pressure, 12); // clamped
  assert.equal(valid.steps[0].pump, 'flow');

  assert.throws(() => parseImportedProfileJson('not json'), /Invalid JSON/);
  assert.throws(() => parseImportedProfileJson(JSON.stringify({ title: 'NoSteps', steps: [] })), /no steps/);
});
